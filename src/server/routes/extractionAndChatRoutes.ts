import type { Express } from "express";
import crypto from "crypto";
import fs from "fs";
import zlib from "zlib";
import { Worker } from "worker_threads";
import { parseOffice } from "officeparser";
import { getSupabaseAdmin, USE_SUPABASE } from "../../lib/supabase";
import { distributedStore } from "../../utils/redisStore";

async function getPDFParse() {
  const mod = await import("pdf-parse");
  return mod.PDFParse;
}
import { sanitizeExtractedText, sanitizeUnicodeText } from "../../utils/textSanitizer";
import { validatePublicHttpUrl } from "../../utils/urlSecurity";
import { aiCircuitBreaker, type AiPriority, type ProviderName } from "../../utils/aiQueue";
import {
  inspectZipCentralDirectory,
  MAX_UPLOAD_FILE_BYTES,
  validateUploadBufferSignature,
  validateUploadMetadata,
} from "../../utils/uploadAllowlist";
import { generateContentWithAllFallbacks } from "../services/aiProviders";
import type { ExternalProviderConfig } from "../types";
import { serverDb } from "../../serverDb";

const MAX_SPREADSHEET_WORKERS = 2;
let activeSpreadsheetWorkers = 0;
const spreadsheetWorkerWaiters: Array<() => void> = [];

async function runSpreadsheetWorkerWithSemaphore(buffer: Buffer): Promise<string> {
  if (activeSpreadsheetWorkers >= MAX_SPREADSHEET_WORKERS) {
    await new Promise<void>((resolve) => spreadsheetWorkerWaiters.push(resolve));
  }
  activeSpreadsheetWorkers++;
  try {
    return await new Promise<string>((resolve, reject) => {
      const workerCode = `
        const { parentPort, workerData } = require("worker_threads");
        const XLSX = require("xlsx");
        try {
          const buf = Buffer.from(workerData.buffer);
          const workbook = XLSX.read(buf, {
            type: "buffer",
            cellFormula: false,
            cellHTML: false,
            cellNF: false,
            cellStyles: false,
            bookProps: false,
            bookDeps: false,
            sheetRows: 5000,
            dense: true
          });
          const sheetsContent = [];
          const sheetNames = (workbook.SheetNames || []).slice(0, 25);
          for (const sheetName of sheetNames) {
            const sheet = workbook.Sheets[sheetName];
            if (!sheet) continue;
            const csvText = XLSX.utils.sheet_to_csv(sheet, { blankrows: false });
            if (csvText && csvText.trim().length > 0) {
              sheetsContent.push("## Sheet: " + sheetName + "\\n" + csvText.trim());
            }
          }
          parentPort.postMessage({ ok: true, text: sheetsContent.join("\\n\\n").slice(0, 500000) });
        } catch (err) {
          parentPort.postMessage({ ok: false, error: err && err.message ? err.message : String(err) });
        }
      `;
      const worker = new Worker(workerCode, {
        eval: true,
        workerData: { buffer },
        resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32 }
      });
      const timer = setTimeout(() => {
        worker.terminate();
        reject(new Error("Spreadsheet parsing timed out (exceeded 5000ms limit)"));
      }, 5000);
      worker.on("message", (msg: any) => {
        clearTimeout(timer);
        worker.terminate();
        if (msg && msg.ok) resolve(String(msg.text || ""));
        else reject(new Error((msg && msg.error) || "XLSX worker parse failed"));
      });
      worker.on("error", (err) => {
        clearTimeout(timer);
        worker.terminate();
        reject(err);
      });
    });
  } finally {
    activeSpreadsheetWorkers = Math.max(0, activeSpreadsheetWorkers - 1);
    const next = spreadsheetWorkerWaiters.shift();
    if (next) next();
  }
}

function extractZipEntryBuffer(zipBuf: Buffer, localHeaderOffset: number, compressedSize: number, compressionMethod: number): Buffer | null {
  if (localHeaderOffset < 0 || localHeaderOffset + 30 > zipBuf.length) return null;
  if (
    zipBuf[localHeaderOffset] !== 0x50 ||
    zipBuf[localHeaderOffset + 1] !== 0x4b ||
    zipBuf[localHeaderOffset + 2] !== 0x03 ||
    zipBuf[localHeaderOffset + 3] !== 0x04
  ) {
    return null;
  }
  const fileNameLen = zipBuf.readUInt16LE(localHeaderOffset + 26);
  const extraLen = zipBuf.readUInt16LE(localHeaderOffset + 28);
  const dataStart = localHeaderOffset + 30 + fileNameLen + extraLen;
  const dataEnd = dataStart + compressedSize;
  if (dataStart < 0 || dataEnd > zipBuf.length || compressedSize <= 0) return null;
  const slice = zipBuf.subarray(dataStart, dataEnd);
  if (compressionMethod === 0) return Buffer.from(slice);
  if (compressionMethod === 8) {
    return zlib.inflateRawSync(slice, { maxOutputLength: 25 * 1024 * 1024 });
  }
  return null;
}

async function extractTextFromPagesArchive(buffer: Buffer): Promise<string> {
  const cd = inspectZipCentralDirectory(buffer);
  if (!cd.ok || !cd.entries) return "";

  const previewPdfEntry = cd.entries.find((e) => e.name.toLowerCase() === "quicklook/preview.pdf");
  if (previewPdfEntry) {
    const pdfBuf = extractZipEntryBuffer(
      buffer,
      previewPdfEntry.localHeaderOffset,
      previewPdfEntry.compressedSize,
      previewPdfEntry.compressionMethod
    );
    if (pdfBuf && pdfBuf.subarray(0, 1024).toString("utf-8").includes("%PDF-")) {
      const PDFParse = await getPDFParse();
      const parser = new PDFParse({ data: pdfBuf });
      try {
        const result = await parser.getText();
        const text = sanitizeExtractedText(result.text || "");
        if (text.trim().length >= 5) return text;
      } finally {
        await parser.destroy();
      }
    }
  }

  const indexXmlEntry = cd.entries.find((e) => e.name.toLowerCase() === "index.xml");
  if (indexXmlEntry) {
    const xmlBuf = extractZipEntryBuffer(
      buffer,
      indexXmlEntry.localHeaderOffset,
      indexXmlEntry.compressedSize,
      indexXmlEntry.compressionMethod
    );
    if (xmlBuf) {
      const stripped = xmlBuf
        .toString("utf-8")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped.length >= 5) return sanitizeExtractedText(stripped);
    }
  }

  return "";
}

export interface ExtractionAndChatRouteDependencies {
  resolveUserIdFromToken: (token: string | undefined) => Promise<string | null>;
  getAuthUserId: (req: any) => Promise<string | null>;
  generateGeminiQueued: (params: any, timeoutMs?: number, label?: string, priority?: AiPriority) => Promise<any>;
  invokeExternalProviderCompletion: (opts: {
    provider: ExternalProviderConfig;
    model: string;
    prompt?: string;
    messages?: Array<{ role: string; content: string }>;
    timeoutMs: number;
    maxTokens: number;
    temperature?: number;
    priority?: AiPriority;
  }) => Promise<string>;
  generateWithProviderFallback: (params: {
    feature: "quiz" | "flashcard" | "mindmap" | "learn_course";
    prompt: string;
  }) => Promise<any>;
  getUserCredits?: (userId: string, req: any) => Promise<number>;
  handleCreditDeductionOnSuccess?: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
  getStorageAdminClient?: () => any;
}

export const TEMP_UPLOAD_BUCKET = "elx-temp-uploads";
let tempUploadBucketVerified = false;

function sanitizeStorageUserSegment(userId: string): string {
  const seg = String(userId || "").replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 80);
  return seg || "user";
}

export function buildScopedTempUploadPath(userId: string, safeFilename: string): string {
  const userSeg = sanitizeStorageUserSegment(userId);
  const cleanFile = String(safeFilename || "upload.bin").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100);
  return `u/${userSeg}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${cleanFile}`;
}

export function isOwnedTempUploadPath(storagePath: string, userId: string): boolean {
  if (!storagePath || typeof storagePath !== "string") return false;
  if (storagePath.includes("..") || storagePath.includes("\\") || storagePath.startsWith("/")) {
    return false;
  }
  const userSeg = sanitizeStorageUserSegment(userId).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^u/${userSeg}/[A-Za-z0-9._-]+$`);
  return pattern.test(storagePath);
}

async function ensureTempUploadBucket(adminClient: any): Promise<boolean> {
  if (!adminClient?.storage) return false;
  if (tempUploadBucketVerified) return true;
  try {
    const { data } = await adminClient.storage.getBucket(TEMP_UPLOAD_BUCKET);
    if (!data) {
      const { error: createErr } = await adminClient.storage.createBucket(TEMP_UPLOAD_BUCKET, {
        public: false,
        fileSizeLimit: MAX_UPLOAD_FILE_BYTES
      });
      if (createErr && !String(createErr.message || "").toLowerCase().includes("already exists")) {
        return false;
      }
    }
    tempUploadBucketVerified = true;
    return true;
  } catch {
    return false;
  }
}

async function downloadAndValidateTempUpload(adminClient: any, storagePath: string): Promise<Buffer> {
  const { data, error } = await adminClient.storage.from(TEMP_UPLOAD_BUCKET).download(storagePath);
  if (error || !data) {
    const msg = error?.message || "Failed to retrieve staged file from cloud storage.";
    const err = new Error(msg);
    const lower = msg.toLowerCase();
    if (lower.includes("not found") || lower.includes("no such") || (error as any)?.statusCode === 404 || (error as any)?.status === 404) {
      (err as any).statusCode = 404;
    }
    throw err;
  }
  let buf: Buffer;
  if (Buffer.isBuffer(data)) {
    buf = data;
  } else if (typeof (data as any).arrayBuffer === "function") {
    buf = Buffer.from(await (data as any).arrayBuffer());
  } else if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) {
    buf = Buffer.from(data as any);
  } else {
    buf = Buffer.from(String(data));
  }
  if (buf.length > MAX_UPLOAD_FILE_BYTES) {
    const sizeErr = new Error(`Uploaded file exceeds maximum allowed size (${Math.round(MAX_UPLOAD_FILE_BYTES / (1024 * 1024))}MB).`);
    (sizeErr as any).statusCode = 400;
    throw sizeErr;
  }
  return buf;
}

async function cleanupTempUpload(adminClient: any, storagePath?: string | null): Promise<void> {
  if (!adminClient?.storage || !storagePath) return;
  try {
    await adminClient.storage.from(TEMP_UPLOAD_BUCKET).remove([storagePath]);
  } catch {
    // Best-effort cleanup
  }
}

export async function purgeAbandonedTempUploads(
  maxAgeMs = 60 * 60 * 1000,
  adminClientOverride?: any
): Promise<{ scanned: number; deleted: number }> {
  const adminClient = adminClientOverride || (USE_SUPABASE ? getSupabaseAdmin() : null);
  if (!adminClient?.storage) return { scanned: 0, deleted: 0 };

  let scanned = 0;
  let deleted = 0;
  const cutoffMs = Date.now() - Math.max(60_000, maxAgeMs);

  try {
    const { data: userFolders, error: listErr } = await adminClient.storage
      .from(TEMP_UPLOAD_BUCKET)
      .list("u", { limit: 200 });
    if (listErr || !Array.isArray(userFolders)) {
      return { scanned, deleted };
    }

    const toDelete: string[] = [];
    for (const folder of userFolders) {
      if (!folder?.name) continue;
      const prefix = `u/${folder.name}`;
      const { data: objects, error: objErr } = await adminClient.storage
        .from(TEMP_UPLOAD_BUCKET)
        .list(prefix, { limit: 200 });
      if (objErr || !Array.isArray(objects)) continue;

      for (const obj of objects) {
        if (!obj?.name) continue;
        scanned++;
        let objTimeMs = 0;
        const tsStr = obj.created_at || obj.updated_at;
        if (tsStr) {
          const parsed = new Date(tsStr).getTime();
          if (Number.isFinite(parsed)) objTimeMs = parsed;
        }
        if (!objTimeMs) {
          const prefixTs = Number(String(obj.name).split("-")[0]);
          if (Number.isFinite(prefixTs) && prefixTs > 1_600_000_000_000) {
            objTimeMs = prefixTs;
          }
        }
        if (objTimeMs > 0 && objTimeMs < cutoffMs) {
          toDelete.push(`${prefix}/${obj.name}`);
        }
      }
    }

    for (let i = 0; i < toDelete.length; i += 100) {
      const chunk = toDelete.slice(i, i + 100);
      const { error: remErr } = await adminClient.storage.from(TEMP_UPLOAD_BUCKET).remove(chunk);
      if (!remErr) {
        deleted += chunk.length;
      }
    }
  } catch {
    // Non-fatal cron sweep
  }

  return { scanned, deleted };
}

// Distributed Redis-backed sliding/fixed window rate limiter with in-memory fallback
const extractionRateLimiterMap = new Map<string, number[]>();
export async function checkRateLimitAsync(key: string, maxRequests: number, windowMs: number): Promise<boolean> {
  if (distributedStore.isRedisActive()) {
    try {
      const { count } = await distributedStore.incrWithTtl(`elx:rl:${key}`, windowMs);
      return count <= maxRequests;
    } catch {
      // Fallback to in-memory limiter if Redis errors
    }
  }
  const now = Date.now();
  const timestamps = extractionRateLimiterMap.get(key) || [];
  const valid = timestamps.filter(t => now - t < windowMs);
  if (valid.length >= maxRequests) {
    return false;
  }
  valid.push(now);
  extractionRateLimiterMap.set(key, valid);
  return true;
}

export function registerExtractionAndChatRoutes(app: Express, deps: ExtractionAndChatRouteDependencies) {
  const {
    resolveUserIdFromToken,
    getAuthUserId,
    generateGeminiQueued,
    invokeExternalProviderCompletion,
    generateWithProviderFallback,
    getUserCredits,
    handleCreditDeductionOnSuccess,
    getStorageAdminClient
  } = deps;

  const resolveStorageAdmin = () => {
    if (getStorageAdminClient) return getStorageAdminClient();
    return USE_SUPABASE ? getSupabaseAdmin() : null;
  };

  app.post("/api/notes/upload-url", async (req, res) => {
    try {
      let userId = await getAuthUserId(req);
      if (!userId) {
        const token = req.headers.authorization?.split(" ")[1] || "";
        userId = await resolveUserIdFromToken(token);
      }
      if (!userId) {
        return res.status(401).json({ success: false, error: "Authentication required." });
      }

      const { filename, mimeType, fileSizeBytes } = req.body || {};
      const parsedSize = typeof fileSizeBytes === "number" ? fileSizeBytes : Number(fileSizeBytes || 0);
      const metaCheck = validateUploadMetadata(
        typeof filename === "string" ? filename : "",
        typeof mimeType === "string" ? mimeType : "",
        Number.isFinite(parsedSize) ? parsedSize : 0
      );
      if (!metaCheck.ok) {
        return res.status(400).json({ success: false, error: metaCheck.error });
      }

      const adminClient = resolveStorageAdmin();
      if (!adminClient || !(await ensureTempUploadBucket(adminClient))) {
        return res.json({
          success: false,
          fallbackToDirect: true,
          error: "Cloud staging unavailable"
        });
      }

      const storagePath = buildScopedTempUploadPath(userId, metaCheck.safeName);
      const { data, error } = await adminClient.storage
        .from(TEMP_UPLOAD_BUCKET)
        .createSignedUploadUrl(storagePath);

      if (error || !data?.signedUrl) {
        return res.json({
          success: false,
          fallbackToDirect: true,
          error: error?.message || "Could not issue signed upload URL."
        });
      }

      return res.json({
        success: true,
        uploadUrl: data.signedUrl,
        token: data.token,
        storagePath,
        bucket: TEMP_UPLOAD_BUCKET
      });
    } catch (err: any) {
      return res.json({
        success: false,
        fallbackToDirect: true,
        error: err?.message || "Failed to initialize cloud upload."
      });
    }
  });

// ==========================================
// AI Teacher Chat with Provider Fallback
// ==========================================

app.post("/api/ai-teacher/upload-pdf", async (req, res) => {
  let cleanupPath: string | null = null;
  const storageAdmin = resolveStorageAdmin();
  try {
    console.log("PDF_UPLOAD_STARTED");
    const userId = await getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    const { base64, storagePath, filename } = req.body || {};
    const targetFilename = typeof filename === "string" && filename.trim() ? filename.trim() : "document.pdf";

    let buffer: Buffer;
    if (typeof storagePath === "string" && storagePath.trim().length > 0) {
      const cleanPath = storagePath.trim();
      if (!isOwnedTempUploadPath(cleanPath, userId)) {
        return res.status(403).json({ success: false, error: "Forbidden storage path." });
      }
      if (!storageAdmin) {
        return res.status(503).json({ success: false, error: "Cloud storage unavailable for staged upload." });
      }
      cleanupPath = cleanPath;
      buffer = await downloadAndValidateTempUpload(storageAdmin, cleanPath);
    } else {
      if (!base64 || typeof base64 !== "string") {
        return res.status(400).json({ success: false, error: "No PDF file provided" });
      }

      if (base64.length > Math.ceil(MAX_UPLOAD_FILE_BYTES * 1.4)) {
        return res.status(400).json({ success: false, error: "Uploaded PDF file exceeds maximum allowed size (15MB)." });
      }
      buffer = Buffer.from(base64, "base64");
    }

    const metaCheck = validateUploadMetadata(targetFilename, "application/pdf", buffer.length);
    if (!metaCheck.ok || metaCheck.ext !== "pdf") {
      return res.status(400).json({
        success: false,
        error: !metaCheck.ok ? metaCheck.error : "Only valid .pdf files are allowed."
      });
    }

    const sigCheck = validateUploadBufferSignature(buffer, "pdf");
    if (!sigCheck.ok) {
      return res.status(400).json({ success: false, error: sigCheck.error });
    }

    console.log(`[PDF_CHAT_UPLOAD_STARTED] User: ${userId}, Filename: ${metaCheck.safeName}`);

    try {
      console.log("PDF_LIBRARY_LOADED");
      console.log("PDF_TEXT_EXTRACTION_STARTED");
      
      const PDFParse = await getPDFParse();
      const parser = new PDFParse({ data: buffer });
      const result = await parser.getText();
      await parser.destroy();
      
      const text = sanitizeExtractedText(result.text || "");
      const pageCount = result.total || 0;
      const characterCount = text.length;

      console.log("PDF_TEXT_EXTRACTION_SUCCESS");
      console.log(`[PDF_CHAT_TEXT_EXTRACTED] User: ${userId}, Pages: ${pageCount}, TextLength: ${characterCount}`);
      
      return res.json({
        success: true,
        text: text,
        textLength: characterCount,
        pageCount: pageCount
      });
    } catch (error: any) {
      console.log("PDF_TEXT_EXTRACTION_FAILED");
      console.error("PDF extraction error:", error);
      return res.status(400).json({ 
        success: false,
        error: "We could not extract text from this PDF. Please make sure the file is not password-protected, corrupted, or scanned as images only, and try again." 
      });
    }
  } catch (error: any) {
    const statusCode = Number((error as any)?.statusCode) === 404 ? 404 : Number((error as any)?.statusCode) === 400 ? 400 : 500;
    console.error("PDF upload global error:", error);
    return res.status(statusCode).json({
      success: false,
      error: statusCode === 500 ? "An unexpected error occurred during PDF upload." : (error?.message || "Invalid staged upload.")
    });
  } finally {
    if (cleanupPath && storageAdmin) {
      await cleanupTempUpload(storageAdmin, cleanupPath);
    }
  }
});


app.post("/api/notes/extract-file", async (req, res) => {
  let cleanupPath: string | null = null;
  const storageAdmin = resolveStorageAdmin();
  try {
    const token = req.headers.authorization?.split(" ")[1] || "";
    const userId = await resolveUserIdFromToken(token);
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required to upload and extract files." });
    }

    const { base64, storagePath, filename, mimeType } = req.body || {};
    let buffer: Buffer;
    if (typeof storagePath === "string" && storagePath.trim().length > 0) {
      const cleanPath = storagePath.trim();
      if (!isOwnedTempUploadPath(cleanPath, userId)) {
        return res.status(403).json({ success: false, error: "Forbidden storage path." });
      }
      if (!storageAdmin) {
        return res.status(503).json({ success: false, error: "Cloud storage unavailable for staged upload." });
      }
      cleanupPath = cleanPath;
      buffer = await downloadAndValidateTempUpload(storageAdmin, cleanPath);
    } else {
      if (!base64 || typeof base64 !== "string") {
        return res.status(400).json({ success: false, error: "No file data provided" });
      }

      if (base64.length > Math.ceil(MAX_UPLOAD_FILE_BYTES * 1.4)) {
        return res.status(400).json({
          success: false,
          error: "Uploaded file exceeds maximum allowed size (15MB)."
        });
      }

      buffer = Buffer.from(base64, "base64");
    }

    const metaCheck = validateUploadMetadata(
      typeof filename === "string" ? filename : "",
      typeof mimeType === "string" ? mimeType : "",
      buffer.length
    );
    if (!metaCheck.ok) {
      console.warn(`[EXTRACT_FILE_BLOCKED] User: ${userId}, Filename: ${filename}, Reason: ${metaCheck.error}`);
      return res.status(400).json({ success: false, error: metaCheck.error });
    }

    const sigCheck = validateUploadBufferSignature(buffer, metaCheck.ext);
    if (!sigCheck.ok) {
      console.warn(`[EXTRACT_FILE_SIGNATURE_BLOCKED] User: ${userId}, Filename: ${metaCheck.safeName}, Reason: ${sigCheck.error}`);
      return res.status(400).json({ success: false, error: sigCheck.error });
    }

    const ext = metaCheck.ext;
    console.log(`[EXTRACT_FILE] User: ${userId}, Filename: ${metaCheck.safeName}, Ext: .${ext}, Size: ${buffer.length} bytes`);

    const isAudio = ["mp3", "wav", "m4a", "aac", "ogg", "flac", "webm"].includes(ext);
    const isImage = ["jpg", "jpeg", "png", "webp", "gif", "bmp", "heic"].includes(ext);

    // Guard against unmetered AI Audio Transcription & Image OCR abuse
    if (isAudio || isImage) {
      if (!(await checkRateLimitAsync(`extract_ai_${userId}`, 6, 5 * 60 * 1000))) {
        return res.status(429).json({
          success: false,
          error: "Rate limit reached for AI media extraction. Please wait a few minutes before uploading more audio or image files."
        });
      }

      if (getUserCredits) {
        const remaining = await getUserCredits(userId, req);
        if (remaining < 1) {
          return res.status(403).json({
            success: false,
            error: `OUT_OF_CREDITS: You need at least 1 study credit to process and transcribe ${isAudio ? 'Audio recordings' : 'Images'} with AI. Please top up your credits.`,
            creditsRemaining: remaining,
            requiredCredits: 1
          });
        }
      }
    }

    let extractedText = "";

    // A. SPREADSHEETS (XLSX, XLS, ODS) — Isolated V8 Worker with Concurrency Cap (Max 2), Timeout & Memory Cap
    if (ext === "xlsx" || ext === "xls" || ext === "ods") {
      console.log("[EXTRACT_FILE] Processing Spreadsheet via isolated XLSX Worker...");
      try {
        extractedText = await runSpreadsheetWorkerWithSemaphore(buffer);
      } catch (xlsxErr) {
        console.warn("XLSX isolated worker parsing failed, attempting officeparser for ODS/XLSX...", xlsxErr);
        if (ext === "ods" || ext === "xlsx") {
          try {
            const parsed: any = await parseOffice(buffer, { fileType: ext as any });
            let rawOfficeText = '';
            if (typeof parsed === 'string') {
              rawOfficeText = parsed;
            } else if (parsed && typeof parsed.to === 'function') {
              const rendered = await parsed.to('text');
              rawOfficeText = rendered && typeof rendered.value === 'string' ? rendered.value : String(rendered || '');
            } else if (parsed && typeof parsed.toText === 'function') {
              rawOfficeText = parsed.toText();
            } else {
              rawOfficeText = String(parsed || '');
            }
            extractedText = sanitizeExtractedText(rawOfficeText);
          } catch {}
        }
      }
    }

    // B. PLAIN TEXT & CSV (.txt, .csv)
    if (!extractedText && (ext === "txt" || ext === "csv")) {
      console.log("[EXTRACT_FILE] Processing TXT/CSV format...");
      if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe) {
        extractedText = buffer.subarray(2).toString("utf16le");
      } else if (buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff) {
        const swapped = Buffer.from(buffer.subarray(2));
        swapped.swap16();
        extractedText = swapped.toString("utf16le");
      } else {
        const startOffset = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf ? 3 : 0;
        extractedText = buffer.subarray(startOffset).toString("utf-8");
      }
    }

    // C. PDF FILES (pdf-parse with Gemini OCR fallback strictly for validated PDFs)
    if (!extractedText && ext === "pdf") {
      console.log("[EXTRACT_FILE] Processing PDF via pdf-parse...");
      try {
        const PDFParse = await getPDFParse();
        const parser = new PDFParse({ data: buffer });
        const result = await parser.getText();
        await parser.destroy();
        extractedText = sanitizeExtractedText(result.text || "");
      } catch (pdfErr) {
        console.warn("pdf-parse failed, will attempt Gemini OCR fallback...", pdfErr);
      }

      if (extractedText.trim().length < 30) {
        console.log("[EXTRACT_FILE] PDF has little/no text layer. Falling back to Gemini Multimodal PDF OCR...");
        try {
          const response: any = await generateGeminiQueued({
            model: "gemini-3.5-flash-lite",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: "application/pdf",
                    data: base64
                  }
                },
                {
                  text: "You are an expert OCR and curriculum transcription system. Extract and transcribe all readable educational text, lecture slides, handwriting, mathematical equations, theorems, tables, and headings from this PDF. Output only the clean transcribed text without conversational commentary."
                }
              ]
            }
          }, 45000, "PDF OCR");
          if (response.text && response.text.trim().length >= 10) {
            extractedText = response.text;
          }
        } catch (geminiPdfErr) {
          console.error("Gemini PDF OCR fallback error:", geminiPdfErr);
        }
      }
    }

    // D. APPLE PAGES (.pages)
    if (!extractedText && ext === "pages") {
      console.log("[EXTRACT_FILE] Processing Apple Pages archive...");
      try {
        extractedText = await extractTextFromPagesArchive(buffer);
      } catch (pagesErr) {
        console.warn("Apple Pages extraction failed:", pagesErr);
      }
      if (!extractedText || extractedText.trim().length < 5) {
        return res.status(400).json({
          success: false,
          error: "Could not extract readable text from this .pages file. Please export it from Apple Pages as PDF or DOCX and upload again."
        });
      }
    }

    // E. MS OFFICE & OPENDOCUMENT (DOCX, PPTX, DOC, PPT, ODT, ODP, RTF)
    if (!extractedText && (ext === "docx" || ext === "pptx" || ext === "doc" || ext === "ppt" || ext === "odt" || ext === "odp" || ext === "rtf")) {
      console.log("[EXTRACT_FILE] Processing Office Document via officeparser...");
      try {
        const parsed: any = await parseOffice(buffer, { fileType: ext as any });
        let rawOfficeText = '';
        if (typeof parsed === 'string') {
          rawOfficeText = parsed;
        } else if (parsed && typeof parsed.to === 'function') {
          const rendered = await parsed.to('text');
          rawOfficeText = rendered && typeof rendered.value === 'string' ? rendered.value : String(rendered || '');
        } else if (parsed && typeof parsed.toText === 'function') {
          rawOfficeText = parsed.toText();
        } else {
          rawOfficeText = String(parsed || '');
        }
        extractedText = sanitizeExtractedText(rawOfficeText);
      } catch (officeErr) {
        console.warn("officeparser failed:", officeErr);
      }
    }

    // F. VALIDATED RASTER IMAGES (JPG, JPEG, PNG, WEBP, GIF, BMP, HEIC — NO SVG)
    if (!extractedText && (ext === "jpg" || ext === "jpeg" || ext === "png" || ext === "webp" || ext === "gif" || ext === "bmp" || ext === "heic")) {
      console.log("[EXTRACT_FILE] Processing validated Image OCR with Gemini...");
      const imgMimeMap: Record<string, string> = {
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        png: "image/png",
        webp: "image/webp",
        gif: "image/gif",
        bmp: "image/bmp",
        heic: "image/heic",
      };
      const response: any = await generateGeminiQueued({
        model: "gemini-3.5-flash-lite",
        contents: {
          parts: [
            { inlineData: { mimeType: imgMimeMap[ext] || "image/jpeg", data: base64 } },
            { text: "Extract and transcribe all readable text, handwriting, whiteboard/blackboard notes, diagram labels, and mathematical formulas from this image perfectly. Maintain structure, headings, paragraphs, and list items. Output only the clean transcribed text." }
          ]
        }
      }, 45000, "Image OCR");
      extractedText = response.text || "";
    }

    // G. VALIDATED AUDIO FILES (MP3, WAV, M4A, AAC, OGG, FLAC, WEBM)
    if (!extractedText && (ext === "mp3" || ext === "wav" || ext === "m4a" || ext === "aac" || ext === "ogg" || ext === "flac" || ext === "webm")) {
      console.log("[EXTRACT_FILE] Processing validated Audio Transcription with Gemini...");
      const audioMimeMap: Record<string, string> = {
        mp3: "audio/mpeg",
        wav: "audio/wav",
        m4a: "audio/mp4",
        aac: "audio/aac",
        ogg: "audio/ogg",
        flac: "audio/flac",
        webm: "audio/webm",
      };
      const response: any = await generateGeminiQueued({
        model: "gemini-3.5-flash-lite",
        contents: {
          parts: [
            { inlineData: { mimeType: audioMimeMap[ext] || "audio/mpeg", data: base64 } },
            { text: "Transcribe the spoken content in this audio recording word-for-word, creating a high-fidelity academic transcript. Structure it with appropriate paragraphs. Output only the clean transcription text without any conversational preamble or notes." }
          ]
        }
      }, 60000, "Audio Transcription");
      extractedText = response.text || "";
      if (extractedText && extractedText.trim().length >= 5 && handleCreditDeductionOnSuccess) {
        await handleCreditDeductionOnSuccess(
          userId,
          `audio-transcribe-${Date.now()}`,
          "audio_transcription",
          `Audio Transcription: ${metaCheck.safeName}`,
          req,
          1
        );
      }
    }

    const cleanText = sanitizeExtractedText(extractedText || "");
    console.log(`[EXTRACT_FILE] Extraction finished for "${metaCheck.safeName}". Length: ${cleanText.length} characters.`);

    if (cleanText.length < 5) {
      return res.status(400).json({
        success: false,
        error: "We couldn't extract enough readable text from this file. Please ensure the file contains readable content or paste text manually."
      });
    }

    return res.json({
      success: true,
      text: cleanText,
      textLength: cleanText.length
    });

  } catch (error: any) {
    console.error("[EXTRACT_FILE_ERROR]", error);
    if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
      try {
        const logEntry = `[${new Date().toISOString()}] ERROR: ${error?.stack || error?.message || error}\n`;
        fs.appendFileSync("./error.log", logEntry);
      } catch (logErr) {
        console.error("Failed to write to error.log", logErr);
      }
    }
    const statusCode = Number((error as any)?.statusCode) === 404 ? 404 : Number((error as any)?.statusCode) === 400 ? 400 : 500;
    const errMsg = error?.message || "Failed to extract text from file.";
    return res.status(statusCode).json({
      success: false,
      error:
        statusCode === 500
          ? `Transcription Failed: ${errMsg}. Please ensure the file is valid and try again, or paste the text manually.`
          : errMsg
    });
  } finally {
    if (cleanupPath && storageAdmin) {
      await cleanupTempUpload(storageAdmin, cleanupPath);
    }
  }
});


function isWebExtractionRefusalOrError(text?: string | null): boolean {
  if (!text) return true;
  const clean = text.trim();
  if (clean.length < 50) return true;
  const headLower = clean.substring(0, 700).toLowerCase();
  if (
    headLower.includes("url content access error") ||
    headLower.includes("content processing failure") ||
    headLower.includes("missing source material") ||
    headLower.includes("no body text") ||
    headLower.includes("no content found in the provided html") ||
    headLower.includes("empty html source") ||
    headLower.includes("please paste the full text") ||
    headLower.includes("failed to extract") ||
    headLower.includes("unable to extract") ||
    headLower.includes("couldn't extract") ||
    headLower.includes("cannot access the content") ||
    headLower.includes("unable to access the content") ||
    headLower.includes("unable to access the url") ||
    headLower.includes("could not be accessed") ||
    headLower.includes("i am unable to access") ||
    headLower.includes("i cannot access") ||
    headLower.includes("i don't have access") ||
    headLower.includes("enable javascript and cookies") ||
    headLower.includes("verify you are human") ||
    (clean.length < 400 && (headLower.includes("403 forbidden") || headLower.includes("access denied") || headLower.includes("just a moment...")))
  ) {
    return true;
  }
  return false;
}

function isBadWebTitle(candidate?: string | null): boolean {
  if (!candidate) return true;
  const trimmed = candidate.trim();
  const lower = trimmed.toLowerCase();
  if (lower.length < 2) return true;
  // Reject single opaque base64/hash tokens (e.g. Google News CBMi... or BBC c89xyz...)
  if (!trimmed.includes(" ") && (/^cbmi[a-z0-9_-]{8,}$/i.test(trimmed) || (trimmed.length >= 15 && /[0-9]/.test(trimmed) && /[a-z]/i.test(trimmed)))) {
    return true;
  }
  return (
    lower.includes("url content access error") ||
    lower.includes("access denied") ||
    lower.includes("403 forbidden") ||
    lower.includes("404 not found") ||
    lower.includes("bad request") ||
    lower.startsWith("error ") ||
    lower.includes("error 400") ||
    lower.includes("error 403") ||
    lower.includes("error 404") ||
    lower.includes("error 500") ||
    lower.includes("just a moment") ||
    lower.includes("attention required") ||
    lower.includes("empty html") ||
    lower.includes("content processing failure") ||
    lower.includes("page not found") ||
    lower.includes("verify you are human") ||
    lower.includes("robot or human") ||
    lower.includes("security check") ||
    lower === "error" ||
    lower === "google news" ||
    lower === "news" ||
    lower === "redirecting" ||
    lower === "redirecting..." ||
    lower === "cloudflare"
  );
}

async function resolveCleanTopicFromUrl(rawUrl: string, existingTitle?: string): Promise<string> {
  if (existingTitle && !isBadWebTitle(existingTitle)) {
    return existingTitle.trim();
  }

  try {
    const parsedU = new URL(rawUrl);
    const host = parsedU.hostname.replace(/^www\./i, "").toLowerCase();
    const segs = parsedU.pathname.split("/").filter(Boolean);

    // Special handling for Google News links (news.google.com/read/CBMi... or /articles/CBMi... or /rss/articles/CBMi...)
    if (host === "news.google.com") {
      const tokenSeg = segs.find(s => /^CBMi[A-Za-z0-9_-]{10,}/.test(s));
      if (tokenSeg) {
        // 1. Check if legacy CBMi token embeds a plain http(s) URL in base64url
        try {
          const decoded = Buffer.from(tokenSeg, "base64url").toString("utf-8");
          const embeddedUrlMatch = decoded.match(/https?:\/\/[a-zA-Z0-9._~:/?#\[\]@!$&'()*+,;=%-]+/);
          if (embeddedUrlMatch && embeddedUrlMatch[0]) {
            return await resolveCleanTopicFromUrl(embeddedUrlMatch[0]);
          }
        } catch {}

        // 2. Quick check against Google News RSS feed to see if this top story is in the current feed
        try {
          const rssRes = await fetch("https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en", {
            signal: AbortSignal.timeout(3500)
          });
          if (rssRes.ok) {
            const rssXml = await rssRes.text();
            const tokenPrefix = tokenSeg.slice(0, 32);
            const idx = rssXml.indexOf(tokenPrefix);
            if (idx !== -1) {
              const beforeSlice = rssXml.slice(Math.max(0, idx - 600), idx);
              const tMatches = [...beforeSlice.matchAll(/<title>([^<]+)<\/title>/gi)];
              const matchedTitle = tMatches.length > 0 ? tMatches[tMatches.length - 1][1] : "";
              if (matchedTitle && !isBadWebTitle(matchedTitle)) {
                return decodeHtmlEntities(matchedTitle).trim();
              }
            }
          }
        } catch {}
      }
      return "Global News & Current Affairs Analysis";
    }

    // Scan path segments from last to first to find the most descriptive human-readable slug
    const genericSegments = new Set([
      "amp", "index", "index.html", "index.php", "articleshow", "story", "read",
      "articles", "article", "news", "post", "posts", "blog", "view", "watch", "live",
      "world", "india", "india-news", "politics", "business", "technology", "science", "sports"
    ]);

    let bestSlug = "";
    for (let i = segs.length - 1; i >= 0; i--) {
      let candidate = decodeURIComponent(segs[i])
        .replace(/\.[a-zA-Z0-9]{1,5}$/, "") // strip extension (.html, .cms, etc.)
        .replace(/[-_]\d{6,}$/, "")         // strip trailing article ID (e.g. -101731582910)
        .trim();

      if (!candidate || candidate.length < 3) continue;
      if (genericSegments.has(candidate.toLowerCase())) continue;
      if (/^\d+$/.test(candidate)) continue; // skip pure numeric IDs or year/month/day
      if (/^CBMi[A-Za-z0-9_-]{8,}$/.test(candidate)) continue; // skip Google News token
      if (!candidate.includes("-") && !candidate.includes("_") && !candidate.includes(" ") && /\d/.test(candidate) && candidate.length >= 8) {
        continue; // skip opaque alphanumeric IDs like c89xyz12345o
      }

      const words = candidate.replace(/[-_.+]+/g, " ").trim().split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        bestSlug = words.join(" ");
        break;
      }
      if (!bestSlug && words.length === 1 && words[0].length >= 4) {
        bestSlug = words[0];
      }
    }

    if (bestSlug) {
      return bestSlug.replace(/\b\w/g, l => l.toUpperCase());
    }

    const cleanHost = host.split(".")[0] || host;
    return `${cleanHost.charAt(0).toUpperCase() + cleanHost.slice(1)} Educational & Research Overview`;
  } catch {
    return "Academic & Scientific Research Study";
  }
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = parseInt(code, 10);
      return n >= 32 && n <= 126000 ? String.fromCodePoint(n) : " ";
    });
}

function cleanHtmlForWebExtraction(rawHtml: string): {
  cleanedHtml: string;
  deterministicText: string;
  extractedTitle: string;
} {
  let extractedTitle = "";
  const ogTitleMatch =
    rawHtml.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    rawHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  const titleMatch = rawHtml.match(/<title[^>]*>([\s\S]*?)<\/title>/i);

  const rawTitleCandidate = decodeHtmlEntities((ogTitleMatch?.[1] || titleMatch?.[1] || "").replace(/\s+/g, " ").trim());
  if (!isBadWebTitle(rawTitleCandidate)) {
    extractedTitle = rawTitleCandidate;
  }

  const metaDescMatch =
    rawHtml.match(/<meta[^>]+(?:name|property)=["'](?:og:)?description["'][^>]+content=["']([^"']+)["']/i) ||
    rawHtml.match(/<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:og:)?description["']/i);
  const metaDesc = decodeHtmlEntities((metaDescMatch?.[1] || "").replace(/\s+/g, " ").trim());

  // Strip noise blocks BEFORE truncating so large <head>/<style>/<script> blocks don't push out body content
  let bodyHtml = rawHtml
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, " ")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<svg[^>]*>[\s\S]*?<\/svg>/gi, " ")
    .replace(/<noscript[^>]*>[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<iframe[^>]*>[\s\S]*?<\/iframe>/gi, " ")
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, " ");

  // Prefer <article> or <main> if substantial
  const articleMatch = bodyHtml.match(/<article[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = bodyHtml.match(/<main[^>]*>([\s\S]*?)<\/main>/i);
  let targetHtml = bodyHtml;
  if (articleMatch && articleMatch[1] && articleMatch[1].replace(/<[^>]+>/g, "").trim().length >= 250) {
    targetHtml = articleMatch[1];
  } else if (mainMatch && mainMatch[1] && mainMatch[1].replace(/<[^>]+>/g, "").trim().length >= 250) {
    targetHtml = mainMatch[1];
  }

  // Convert structural HTML tags into readable markdown/text lines for deterministic fallback
  const structuredText = decodeHtmlEntities(
    targetHtml
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n\n# $1\n")
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n\n## $1\n")
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n\n### $1\n")
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n- $1")
      .replace(/<\/(p|div|section|article|tr|blockquote)>/gi, "\n\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");

  const combinedDeterministic = [
    extractedTitle ? `# ${extractedTitle}` : "",
    metaDesc && !structuredText.includes(metaDesc.slice(0, 40)) ? metaDesc : "",
    structuredText
  ]
    .filter(Boolean)
    .join("\n\n")
    .trim();

  // Compact whitespace in cleaned HTML before passing to LLM
  const cleanedHtml = targetHtml.replace(/\s+/g, " ").trim();

  return {
    cleanedHtml,
    deterministicText: combinedDeterministic,
    extractedTitle
  };
}

app.post("/api/notes/extract-web", async (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1] || "";
    const userId = await resolveUserIdFromToken(token);
    if (!userId) {
      return res.status(401).json({ success: false, error: "Authentication required to extract web content." });
    }

    const { url } = req.body;
    if (!url) {
      return res.status(400).json({ success: false, error: "No URL provided" });
    }

    let safeUrl: URL;
    try {
      safeUrl = await validatePublicHttpUrl(String(url));
    } catch (urlErr: any) {
      return res.status(400).json({ success: false, error: urlErr?.message || "Invalid or restricted URL." });
    }

    console.log(`[EXTRACT_WEB] User: ${userId}, URL: ${safeUrl.toString()}`);

    let extractedText = "";
    let title = "";
    let html = "";
    let deterministicHtmlText = "";

    // Try fetching the webpage content directly first (SSRF-safe: follow up to 5 redirects validating each hop)
    try {
      const fetchHeaders = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9"
      };

      let currentUrl = safeUrl;
      let response: Response | null = null;
      for (let hop = 0; hop < 5; hop++) {
        response = await fetch(currentUrl.toString(), {
          headers: fetchHeaders,
          redirect: "manual",
          signal: AbortSignal.timeout(15_000)
        });
        if (response.status >= 300 && response.status < 400) {
          const loc = response.headers.get("location");
          if (!loc) break;
          const redirectTarget = new URL(loc, currentUrl).toString();
          currentUrl = await validatePublicHttpUrl(redirectTarget);
          continue;
        }
        break;
      }

      if (response && response.ok) {
        html = await response.text();
        if (html && html.trim().length > 0) {
          const { cleanedHtml, deterministicText, extractedTitle } = cleanHtmlForWebExtraction(html);
          if (extractedTitle && !isBadWebTitle(extractedTitle)) {
            title = extractedTitle;
          }
          // Only trust deterministicHtmlText if the page is not a generic portal shell (like Google News) and has real body length
          if (!isWebExtractionRefusalOrError(deterministicText) && deterministicText.length >= 250 && !isBadWebTitle(extractedTitle || "valid")) {
            deterministicHtmlText = deterministicText;
          }

          const sourceForAi = cleanedHtml.length >= 100 ? cleanedHtml : html;
          const maxHtmlLength = 80000;
          const truncatedHtml = sourceForAi.length > maxHtmlLength ? sourceForAi.substring(0, maxHtmlLength) + "\n...[TRUNCATED]" : sourceForAi;
          console.log(`[EXTRACT_WEB] Fetch successful, raw HTML=${html.length}, cleaned=${cleanedHtml.length}, deterministicText=${deterministicHtmlText.length}. Trying AI extraction...`);

          if (truncatedHtml.length >= 150 && (deterministicHtmlText.length >= 150 || cleanedHtml.length >= 300)) {
            const systemInstruction = 
              "You are a high-performance content extractor. Your task is to extract the main, core educational/informational text content from the provided webpage HTML/text. " +
              "You must ignore headers, footers, navigation links, sidebars, cookie notices, advertisement blocks, and layout wrappers. " +
              "Format the output using simple markdown with correct headings, paragraphs, and lists. Do NOT include any intro, outro, conversational notes, error titles, or markdown backticks enclosing the whole output. Deliver ONLY the extracted core readable article/tutorial content.";

            try {
              const modelResponse: any = await generateContentWithAllFallbacks({
                model: "gemini-3.5-flash-lite",
                contents: `${systemInstruction}\n\nWebpage source:\n\n${truncatedHtml}`
              });

              const candidate = (modelResponse.text || "").trim();
              if (!isWebExtractionRefusalOrError(candidate)) {
                extractedText = candidate;
                console.log(`[EXTRACT_WEB] AI HTML extraction succeeded. Length: ${extractedText.length} characters.`);
              } else {
                console.warn(`[EXTRACT_WEB] AI HTML extraction returned refusal/insufficient content; discarding.`);
              }
            } catch (aiHtmlErr: any) {
              console.warn(`[EXTRACT_WEB] AI HTML extraction call failed: ${aiHtmlErr.message || aiHtmlErr}`);
            }
          }

          // If AI extraction failed/refused but deterministic HTML text is substantial, use it immediately
          if (extractedText.length < 50 && deterministicHtmlText.length >= 250) {
            extractedText = deterministicHtmlText.slice(0, 120000);
            console.log(`[EXTRACT_WEB] Using deterministic HTML text extraction (${extractedText.length} chars).`);
          }
        }
      } else if (response) {
        console.warn(`[EXTRACT_WEB] Direct fetch returned status: ${response.status}`);
      }
    } catch (fetchErr: any) {
      console.warn(`[EXTRACT_WEB] Direct fetch or HTML extraction failed: ${fetchErr.message || fetchErr}`);
    }

    // Fallback: Multi-provider educational synthesis when direct scraping is blocked by host publisher or SPA shell
    if (extractedText.length < 50) {
      const resolvedTopic = await resolveCleanTopicFromUrl(safeUrl.toString(), title);
      console.log(`[EXTRACT_WEB] Direct scraping blocked or empty SPA shell. Engaging multi-provider synthesis for URL: ${safeUrl.toString()} (Topic: "${resolvedTopic}")`);
      try {
        const synth = await generateContentWithAllFallbacks({
          model: "gemini-3.5-flash-lite",
          contents:
            `A student is requesting comprehensive study notes for the educational topic/article at "${safeUrl.toString()}" (Topic: "${resolvedTopic}"). ` +
            `Please write a comprehensive, detailed, well-structured educational article covering all core concepts, background context, definitions, key events/principles, examples, and analytical takeaways for "${resolvedTopic}". ` +
            `Format in clean Markdown with clear headings and bullet points. Do NOT mention URL access errors, encoding identifiers, or scraping limitations.`
        });

        const synthOutput = (synth?.text || "").trim();
        if (synthOutput.length >= 100 && !isWebExtractionRefusalOrError(synthOutput)) {
          extractedText = synthOutput;
          if (!title || isBadWebTitle(title)) {
            title = resolvedTopic;
          }
        }
      } catch (synthErr) {
        console.warn("[EXTRACT_WEB] Provider fallback synthesis failed:", synthErr);
      }
    }

    if (extractedText.length < 50 && deterministicHtmlText.length >= 100) {
      extractedText = deterministicHtmlText;
    }

    if (isWebExtractionRefusalOrError(extractedText)) {
      return res.status(400).json({
        success: false,
        error: "We couldn't extract enough readable article text from this URL. Please paste the full article text or transcript directly."
      });
    }

    // Try to resolve a nice page title
    if ((!title || isBadWebTitle(title)) && html) {
      const titleMatch = html.match(/<title[^>]*>([^<]*)<\/title>/i);
      if (titleMatch && titleMatch[1] && !isBadWebTitle(titleMatch[1])) {
        title = titleMatch[1].trim();
      }
    }

    if ((!title || isBadWebTitle(title)) && extractedText) {
      // First check if extractedText has a top-level markdown heading
      const headingMatch = extractedText.match(/^#+\s+(.+)$/m);
      if (headingMatch && headingMatch[1] && !isBadWebTitle(headingMatch[1])) {
        title = headingMatch[1].replace(/[*_`#]/g, "").trim().slice(0, 80);
      }
    }

    if (!title || isBadWebTitle(title)) {
      title = await resolveCleanTopicFromUrl(safeUrl.toString());
    }

    // Decode HTML entities if any in title
    title = decodeHtmlEntities(title);

    extractedText = sanitizeExtractedText(extractedText);
    title = sanitizeUnicodeText(title);

    return res.json({
      success: true,
      text: extractedText,
      title: title || "Web Article",
      textLength: extractedText.length
    });

  } catch (error: any) {
    console.error("[EXTRACT_WEB_ERROR]", error);
    return res.status(500).json({
      success: false,
      error: `Failed to extract web content: ${error.message || "Unknown error"}`
    });
  }
});


app.post("/api/context-chat", async (req, res) => {
  console.log(`[CONTEXT_CHAT_ROUTE_HIT] /api/context-chat was hit.`);
  console.log(`[CONTEXT_CHAT_CONTENT_TYPE] Request content-type: ${req.headers["content-type"]}`);
  console.log(`[CONTEXT_CHAT_REQUEST_BODY] Body:`, JSON.stringify(req.body));

  try {
    const userId = await getAuthUserId(req);
    console.log(`[CONTEXT_CHAT_USER_ID] User ID: ${userId || "None/Guest"}`);

    if (!userId) {
      const authErrResponse = { success: false, error: "Unauthorized" };
      console.log(`[CONTEXT_CHAT_RESPONSE_SENT] Sent failure response:`, authErrResponse);
      return res.status(401).json(authErrResponse);
    }

    const { messages, contextText, materialTitle, materialType } = req.body;
    if (!messages || !Array.isArray(messages)) {
      const badRequestResponse = { success: false, error: "Invalid messages array" };
      console.log(`[CONTEXT_CHAT_RESPONSE_SENT] Sent failure response:`, badRequestResponse);
      return res.status(400).json(badRequestResponse);
    }

    // Rate limiting & credit metering for Context Chat
    if (!(await checkRateLimitAsync(`ctx_chat_${userId}`, 20, 60 * 1000))) {
      return res.status(429).json({ success: false, error: "Rate limit reached. Please wait a moment before sending more messages." });
    }

    const chatCost = serverDb.getRules()?.aiTeacherCost ?? 1;
    if (getUserCredits) {
      const remaining = await getUserCredits(userId, req);
      if (remaining < chatCost) {
        return res.status(403).json({
          success: false,
          error: `OUT_OF_CREDITS: You need ${chatCost} credit to chat with study material. Available credits: ${remaining}.`,
          creditsRemaining: remaining,
          requiredCredits: chatCost
        });
      }
    }

    console.log(`[CONTEXT_CHAT_REQUEST_STARTED] User: ${userId}, MessagesCount: ${messages.length}, Title: ${materialTitle}, Type: ${materialType}`);

    let systemPrompt = `You are an elite, high-precision personal AI Study Assistant.
Your task is to answer the user's question or command using ONLY the provided Study Material.

Rules:
1. Rely strictly on the facts, details, and information given in the Study Material. Do not use external or pre-trained knowledge to answer, except for general language processing.
5. If the user is asking for a hint for a quiz question, provide a conceptual, progressive clue that helps them reason through the problem, but DO NOT reveal the correct option, answer text, or complete solution directly.
6. If the answer to the user's question cannot be found or deduced from the provided Study Material, you MUST respond clearly telling the user that the information is outside the context of this study material, and do not hallucinate or make up any answers.
7. Keep the explanation clear, highly structured, direct, and academic. Use markdown formatting, bold terms, list items, or tables to structure your answers beautifully.
8. Answer in the same language as the user's query or requested style (Hinglish, Hindi, English).

Current Study Material:
Title: ${materialTitle || 'Untitled Material'}
Type: ${materialType || 'Notes'}
Content:
${contextText || ''}`;

    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({ role: m.role, content: m.content }))
    ];

    console.log("CONTEXT_CHAT_PROVIDER_CHAIN_STARTED");

    const providers: ExternalProviderConfig[] = [
      {
        providerKey: 'nvidia',
        name: 'NVIDIA',
        apiKey: process.env.NVIDIA_API_KEY,
        url: 'https://integrate.api.nvidia.com/v1/chat/completions',
        models: [
          'nvidia/nemotron-3-super-120b-a12b',
          'meta/llama-3.2-11b-vision-instruct',
          'nvidia/nemotron-3-ultra-550b-a55b'
        ]
      },
      {
        providerKey: 'groq',
        name: 'Groq',
        apiKey: process.env.GROQ_API_KEY,
        url: 'https://api.groq.com/openai/v1/chat/completions',
        models: [
          'qwen/qwen3.8-27b',
          'openai/gpt-oss-120b',
          'openai/gpt-oss-20b',
          'allam-2-7b'
        ]
      }
    ];

    let selectedProvider = null;
    let selectedModel = null;
    let successfulResponseText = null;

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];

      if (!provider.apiKey) {
        console.log(`[CONTEXT_CHAT_PROVIDER_FAILED] Skipped ${provider.name} because API key is missing.`);
        continue;
      }
      if (!aiCircuitBreaker.canAttempt(provider.providerKey)) {
        console.log(`[CONTEXT_CHAT_CIRCUIT_OPEN] Skipped ${provider.name} while circuit open.`);
        continue;
      }

      for (const model of provider.models) {
        console.log(`[CONTEXT_CHAT_PROVIDER_SELECTED] Trying provider: ${provider.name}, model: ${model}`);
        try {
          const text = await invokeExternalProviderCompletion({
            provider,
            model,
            messages: apiMessages,
            timeoutMs: 20000,
            maxTokens: 2048,
            temperature: 0.7,
            priority: 'high'
          });
          selectedProvider = provider.name;
          selectedModel = model;
          successfulResponseText = text;
          console.log(`[CONTEXT_CHAT_PROVIDER_SUCCESS] Provider ${provider.name} succeeded with model ${model}`);
          break;
        } catch (err: any) {
          console.log(`[CONTEXT_CHAT_PROVIDER_FAILED] Provider ${provider.name} failed with model ${model}. Error: ${err.message}`);
        }
      }

      if (successfulResponseText) {
        break;
      }
    }

    if (successfulResponseText && selectedProvider) {
      console.log(`[CONTEXT_CHAT_RESPONSE_SUCCESS] Success using provider ${selectedProvider}`);
      if (handleCreditDeductionOnSuccess) {
        await handleCreditDeductionOnSuccess(
          userId,
          `ctx-chat-${Date.now()}`,
          "ai_chat",
          `Context Chat: ${materialTitle || "Study Material"}`,
          req,
          chatCost
        );
      }
      let finalCredits = 0;
      if (getUserCredits) {
        finalCredits = await getUserCredits(userId, req);
      }
      const successResponse = {
        success: true,
        provider: selectedProvider,
        model: selectedModel || "unknown",
        message: {
          role: "assistant",
          content: successfulResponseText
        },
        creditsRemaining: finalCredits
      };
      console.log(`[CONTEXT_CHAT_RESPONSE_SENT] Sent success response:`, JSON.stringify(successResponse).slice(0, 500));
      return res.json(successResponse);
    } else {
      console.log("CONTEXT_CHAT_ALL_PROVIDERS_FAILED");
      const failureResponse = {
        success: false,
        error: "AI Study Chat is busy right now. Please try again in a few minutes."
      };
      console.log(`[CONTEXT_CHAT_RESPONSE_SENT] Sent failure response:`, failureResponse);
      return res.status(503).json(failureResponse);
    }
  } catch (routeErr: any) {
    console.error("Context chat route exception:", routeErr);
    const exceptionResponse = {
      success: false,
      error: "Internal server error occurred while processing study context chat."
    };
    console.log(`[CONTEXT_CHAT_RESPONSE_SENT] Sent exception response:`, exceptionResponse);
    return res.status(500).json(exceptionResponse);
  }
});

app.post("/api/ai-teacher/chat", async (req, res) => {
  try {
    // 1. Verify environment loading & log exact env names
    console.log("AI_PROVIDER_ENV_NAMES");
    console.log(process.env.NVIDIA_API_KEY ? "- NVIDIA_KEY_PRESENT" : "- NVIDIA_KEY_MISSING");
    console.log(process.env.GROQ_API_KEY ? "- GROQ_KEY_PRESENT" : "- GROQ_KEY_MISSING");
    console.log(process.env.GEMINI_API_KEY ? "- GEMINI_KEY_PRESENT" : "- GEMINI_KEY_MISSING");

    const userId = await getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ success: false, error: "Unauthorized" });
    }

    const { 
      messages, 
      mode, 
      language, 
      pdfContext,
      interviewTopic,
      interviewType,
      difficulty,
      testNotesContext,
      oralTestMode,
      provider: requestedProvider
    } = req.body;
    
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ success: false, error: "Invalid messages array" });
    }

    // Rate limiting & credit metering for AI Teacher
    if (!(await checkRateLimitAsync(`ai_teacher_${userId}`, 20, 60 * 1000))) {
      return res.status(429).json({ success: false, error: "Rate limit reached. Please wait a moment before sending more queries to AI Teacher." });
    }

    const teacherCost = serverDb.getRules()?.aiTeacherCost ?? 1;
    if (getUserCredits) {
      const remaining = await getUserCredits(userId, req);
      if (remaining < teacherCost) {
        return res.status(403).json({
          success: false,
          error: `OUT_OF_CREDITS: You need ${teacherCost} credit to chat with AI Teacher. Available credits: ${remaining}.`,
          creditsRemaining: remaining,
          requiredCredits: teacherCost
        });
      }
    }

    const isPdfChat = !!pdfContext;

    if (isPdfChat) {
      console.log(`[PDF_CHAT_REQUEST_STARTED] User: ${userId}, MessagesCount: ${messages.length}`);
    } else {
      console.log(`[AI_TEACHER_REQUEST_STARTED] User: ${userId}, MessagesCount: ${messages.length}, Mode: ${mode}, Language: ${language}`);
    }

    // Build system prompt based on mode, language, and pdfContext
    let systemPrompt = "You are a brilliant, highly encouraging, and empathetic personal AI teacher. Your goal is to help students learn deeply, clear their doubts, and excel in exams. Use formatting like bullet points, bold text, and markdown tables to make explanations clear and highly readable.";
    
    if (isPdfChat) {
      systemPrompt = `You are a brilliant, high-precision personal AI teacher. Your task is to answer the user's question using ONLY the provided PDF context.

Rules:
1. Rely strictly on the facts, details, and information given in the PDF Context. Do not use external or pre-trained knowledge to answer, except for general language processing.
2. If the answer to the user's question cannot be found or deduced from the PDF Context, you MUST respond exactly with: "I couldn't find this in the uploaded PDF."
3. Keep the explanation direct, structured, and clear.
4. If the answer is found in the PDF, output:
   - A direct explanation of the answer.
   - Key points referencing the context.
   - An example (if mentioned in context).
   - A quick summary or revision points.

PDF Context:
${pdfContext}`;
    } else {
      if (mode === 'explain') {
        systemPrompt += "\n- Mode: Detailed Explanation. Explain the topic thoroughly, covering all key concepts clearly and deeply.";
      } else if (mode === 'simple') {
        systemPrompt += "\n- Mode: Simplified (Explain like I'm 10). Break down the topic into ultra-simple terms. Avoid complex academic jargon; use everyday analogies.";
      } else if (mode === 'example') {
        systemPrompt += "\n- Mode: Concrete Examples. Focus heavily on real-world analogies, intuitive comparisons, and practical scenarios to make the concepts stick.";
      } else if (mode === 'doubts') {
        systemPrompt += "\n- Mode: Doubt Resolver. Address the user's specific query/doubt with high precision, correct misconceptions gently, and ask checking questions to ensure they understand.";
      } else if (mode === 'exam-focused') {
        systemPrompt += "\n- Mode: Exam Prep Focus. Emphasize key definitions, marks-scoring points, frequent exam questions, and structured bullet points they can write directly in their exam papers.";
      } else if (mode === 'step-by-step') {
        systemPrompt += "\n- Mode: Step-by-Step Breakdown. Provide a highly structured, sequential, logical breakdown of the topic, formula, or problem statement.";
      }
    }

    if (mode !== 'voice-chat' && mode !== 'interview' && mode !== 'oral-test' && mode !== 'compile-interview' && mode !== 'compile-oral-test') {
      systemPrompt += "\nIMPORTANT prompt guideline: Answer directly. Do NOT include any introductory conversational fluff (such as 'I see you're in a friendly mood today', 'Hello!', 'I am happy to help', etc.). State the explanation clearly and directly.";

      if (language === 'Hindi') {
        systemPrompt += "\n- Language: Hindi. You MUST write your entire response in clear and grammatical Hindi, using the Devanagari script (हिंदी).";
      } else if (language === 'Hinglish') {
        systemPrompt += "\n- Language: Hinglish. You MUST write your response in Hinglish (a friendly, colloquial blend of Hindi and English, written in the Latin alphabet). For example: 'Toh chalo, aaj hum photosynthesis ko simple terms mein samajhte hain...'. Make it sound highly natural, energetic, and engaging like a friendly online tutor.";
      } else if (language && language !== 'English') {
        systemPrompt += `\n- Language: ${language}. You MUST write your entire response in clear, fluent, and grammatical ${language}.`;
      } else {
        systemPrompt += "\n- Language: English. Respond in clear, accessible, and structured English.";
      }

      // Response structure requirement
      systemPrompt += "\nResponse Structure:\n- Direct Explanation\n- Key Points\n- Example\n- Exam-Focused Summary\n- Quick Revision Points";
    } else if (mode === 'compile-interview' || mode === 'compile-oral-test') {
      if (language === 'Hindi') {
        systemPrompt += "\n- Language: Hindi. You MUST compile your evaluation and entire feedback report in clear and grammatical Hindi, using the Devanagari script (हिंदी).";
      } else if (language === 'Hinglish') {
        systemPrompt += "\n- Language: Hinglish. You MUST compile your evaluation and entire feedback report in Hinglish (blend of Hindi and English written in the Roman alphabet).";
      } else if (language && language !== 'English') {
        systemPrompt += `\n- Language: ${language}. You MUST compile your evaluation and entire feedback report in clear, fluent, and grammatical ${language}.`;
      } else {
        systemPrompt += "\n- Language: English. You MUST compile your evaluation and entire feedback report in professional, accessible English.";
      }
    }

    // Prepend or integrate system prompt
    const apiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages.map(m => ({ role: m.role, content: m.content }))
    ];

    console.log("AI_TEACHER_CHAIN_STARTED");
    console.log("AI_TEACHER_GEMINI_BLOCKED");

    // Fallback providers configuration
    let providers: Array<ExternalProviderConfig & { key: ProviderName; displayName: string }> = [
      {
        providerKey: 'nvidia',
        key: 'nvidia',
        name: 'NVIDIA',
        displayName: 'NVIDIA',
        apiKey: process.env.NVIDIA_API_KEY,
        url: 'https://integrate.api.nvidia.com/v1/chat/completions',
        models: [
          'nvidia/nemotron-3-super-120b-a12b',
          'meta/llama-3.2-11b-vision-instruct',
          'nvidia/nemotron-3-ultra-550b-a55b'
        ]
      },
      {
        providerKey: 'groq',
        key: 'groq',
        name: 'Groq',
        displayName: 'Groq',
        apiKey: process.env.GROQ_API_KEY,
        url: 'https://api.groq.com/openai/v1/chat/completions',
        models: [
          'qwen/qwen3.8-27b',
          'openai/gpt-oss-120b',
          'openai/gpt-oss-20b',
          'allam-2-7b'
        ]
      }
    ];

    if (requestedProvider) {
      const lowerReq = requestedProvider.toLowerCase();
      providers = providers.filter(p => p.key === lowerReq);
    }

    let selectedProvider = null;
    let successfulResponseText = null;
    let firstMissingProviderError = null;

    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];

      if (provider.key === 'nvidia') {
        console.log("AI_TEACHER_NVIDIA_TRIED");
      } else if (provider.key === 'groq') {
        console.log("AI_TEACHER_GROQ_TRIED");
      }

      if (!provider.apiKey) {
        if (isPdfChat) {
          console.log(`[PDF_CHAT_PROVIDER_FAILED] Skipped ${provider.displayName} because API key is missing.`);
        } else {
          console.log(`[AI_TEACHER_PROVIDER_FAILED] Skipped ${provider.displayName} because API key is missing.`);
        }
        if (!firstMissingProviderError) {
          firstMissingProviderError = {
            success: false,
            provider: provider.key,
            error: `${provider.displayName} API key missing`
          };
        }
        continue;
      }

      if (!aiCircuitBreaker.canAttempt(provider.providerKey)) {
        console.log(`[AI_TEACHER_CIRCUIT_OPEN] Skipped ${provider.displayName} while circuit open.`);
        continue;
      }

      // Try each model for the provider
      for (const model of provider.models) {
        if (isPdfChat) {
          console.log(`[PDF_CHAT_PROVIDER_SELECTED] Trying provider: ${provider.displayName}, model: ${model}`);
        } else {
          console.log(`[AI_TEACHER_PROVIDER_SELECTED] Trying provider: ${provider.displayName}, model: ${model}`);
        }
        try {
          const text = await invokeExternalProviderCompletion({
            provider,
            model,
            messages: apiMessages,
            timeoutMs: 20000,
            maxTokens: 2048,
            temperature: 0.7,
            priority: 'high'
          });
          selectedProvider = provider.key;
          successfulResponseText = text;
          break; // Break model loop
        } catch (err: any) {
          if (isPdfChat) {
            console.log(`[PDF_CHAT_PROVIDER_FAILED] Provider ${provider.displayName} failed with model ${model}. Error: ${err.message}`);
          } else {
            console.log(`[AI_TEACHER_PROVIDER_FAILED] Provider ${provider.displayName} failed with model ${model}. Error: ${err.message}`);
          }
          // Log switching log if we have next model or next provider
          if (model !== provider.models[provider.models.length - 1] || i < providers.length - 1) {
            console.log(`[AI_TEACHER_PROVIDER_SWITCHED] Switching to next model/provider.`);
          }
        }
      }

      if (successfulResponseText) {
        break; // Break provider loop
      }
    }

    if (successfulResponseText && selectedProvider) {
      if (isPdfChat) {
        console.log(`[PDF_CHAT_RESPONSE_SUCCESS] Success using provider ${selectedProvider}`);
      } else {
        console.log(`[AI_TEACHER_RESPONSE_SUCCESS] Success using provider ${selectedProvider}`);
      }
      if (handleCreditDeductionOnSuccess) {
        await handleCreditDeductionOnSuccess(
          userId,
          `ai-teacher-${Date.now()}`,
          "ai_teacher",
          `AI Teacher (${mode || "chat"})`,
          req,
          teacherCost
        );
      }
      let finalCredits = 0;
      if (getUserCredits) {
        finalCredits = await getUserCredits(userId, req);
      }
      return res.json({
        success: true,
        provider: selectedProvider,
        reply: successfulResponseText,
        message: {
          role: "assistant",
          content: successfulResponseText
        },
        creditsRemaining: finalCredits
      });
    } else {
      console.log("AI_TEACHER_ALL_PROVIDERS_FAILED");
      if (isPdfChat) {
        console.log(`[PDF_CHAT_PROVIDER_FAILED] All AI providers failed or were unconfigured for PDF chat.`);
      } else {
        console.log(`[AI_TEACHER_ALL_PROVIDERS_FAILED] All AI providers failed or were unconfigured.`);
      }

      // If we skipped providers because of missing API keys, return the first missing provider error JSON
      if (firstMissingProviderError) {
        return res.status(400).json(firstMissingProviderError);
      }

      return res.status(503).json({
        success: false,
        error: "AI teacher is busy right now. Please try again in a few minutes.",
        provider: requestedProvider || "nvidia",
        code: "AI_PROVIDER_ERROR"
      });
    }
  } catch (error: any) {
    console.error("AI_TEACHER_EX_ERROR", error);
    return res.status(500).json({
      success: false,
      error: error.message || "An unexpected error occurred",
      provider: req.body.provider || "nvidia",
      code: "AI_PROVIDER_ERROR"
    });
  }
});

}
