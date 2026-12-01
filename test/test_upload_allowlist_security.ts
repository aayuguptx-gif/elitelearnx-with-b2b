import assert from "assert";
import express from "express";
import fs from "fs";
import zlib from "zlib";
import {
  ALLOWED_UPLOAD_EXTENSIONS,
  MAX_UPLOAD_FILE_BYTES,
  validateUploadBufferSignature,
  validateUploadMetadata,
} from "../src/utils/uploadAllowlist";
import { registerExtractionAndChatRoutes } from "../src/server/routes/extractionAndChatRoutes";

/** Build a minimal valid uncompressed ZIP buffer for testing OOXML/ODF/Pages containers */
function buildTestZip(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const localParts: Buffer[] = [];
  const cdParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf-8");
    const crc = zlib.crc32 ? zlib.crc32(entry.content) : 0;
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8); // store
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc >>> 0, 14);
    localHeader.writeUInt32LE(entry.content.length, 18);
    localHeader.writeUInt32LE(entry.content.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, entry.content);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(0, 10); // store
    cdHeader.writeUInt16LE(0, 12);
    cdHeader.writeUInt16LE(0, 14);
    cdHeader.writeUInt32LE(crc >>> 0, 16);
    cdHeader.writeUInt32LE(entry.content.length, 20);
    cdHeader.writeUInt32LE(entry.content.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt16LE(0, 34);
    cdHeader.writeUInt16LE(0, 36);
    cdHeader.writeUInt32LE(0, 38);
    cdHeader.writeUInt32LE(offset, 42);

    cdParts.push(cdHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + entry.content.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

async function run() {
  console.log("=== UPLOAD ALLOWLIST & BINARY SIGNATURE SECURITY TESTS ===");

  // 1. Metadata allowlist checks
  for (const ext of ALLOWED_UPLOAD_EXTENSIONS) {
    const res = validateUploadMetadata(`study_notes.${ext}`, "", 1024);
    assert.strictEqual(res.ok, true, `Expected .${ext} metadata to be allowed`);
  }

  const blockedNames = [
    "malware.exe",
    "shell.sh",
    "payload.php",
    "xss.html",
    "vector.svg",
    "script.js",
    "macro.docm",
    "macro.xlsm",
    "macro.pptm",
    "archive.zip",
    "video.mp4",
    "config.env",
    "noextension",
    "bad\0.pdf",
  ];
  for (const name of blockedNames) {
    const res = validateUploadMetadata(name, "", 1024);
    assert.strictEqual(res.ok, false, `Expected ${name} to be blocked`);
  }

  // MIME mismatch / spoofing
  assert.strictEqual(validateUploadMetadata("notes.txt", "text/html", 100).ok, false);
  assert.strictEqual(validateUploadMetadata("notes.txt", "image/svg+xml", 100).ok, false);
  assert.strictEqual(validateUploadMetadata("slides.pdf", "application/javascript", 100).ok, false);
  assert.strictEqual(validateUploadMetadata("too_big.pdf", "application/pdf", MAX_UPLOAD_FILE_BYTES + 1).ok, false);

  // 2. Signature / magic-byte checks
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("%PDF-1.7\n..."), "pdf").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("MZ\x90\x00fake pdf"), "pdf").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<html><script>alert(1)</script></html>"), "pdf").ok, false);

  // Valid vs malicious TXT / CSV
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("Chapter 1: Supply and Demand notes."), "txt").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("name,score\nAlice,95\nBob,88"), "csv").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("MZ\x90\x00PE executable"), "txt").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("\x7fELF\x02\x01linux binary"), "csv").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("#!/bin/bash\nrm -rf /"), "txt").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<!DOCTYPE html><script>alert(1)</script>"), "txt").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<svg onload=alert(1)>"), "csv").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<?php system($_GET['c']); ?>"), "txt").ok, false);

  // Valid OOXML / Pages / ODF vs disguised generic ZIP or VBA macro ZIP
  const validDocxZip = buildTestZip([{ name: "[Content_Types].xml", content: Buffer.from("<Types/>") }, { name: "word/document.xml", content: Buffer.from("<w:document/>") }]);
  const validPagesZip = buildTestZip([{ name: "Index/Document.iwa", content: Buffer.from("iwa") }]);
  const disguisedZip = buildTestZip([{ name: "payload.exe", content: Buffer.from("MZ") }]);
  const macroDocxZip = buildTestZip([
    { name: "[Content_Types].xml", content: Buffer.from("<Types/>") },
    { name: "word/vbaProject.bin", content: Buffer.from("macro") },
  ]);

  assert.strictEqual(validateUploadBufferSignature(validDocxZip, "docx").ok, true);
  assert.strictEqual(validateUploadBufferSignature(validPagesZip, "pages").ok, true);
  assert.strictEqual(validateUploadBufferSignature(disguisedZip, "docx").ok, false);
  assert.strictEqual(validateUploadBufferSignature(disguisedZip, "pages").ok, false);
  assert.strictEqual(validateUploadBufferSignature(macroDocxZip, "docx").ok, false);

  // OLE2 legacy office
  const ole2Header = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00, 0x00]);
  assert.strictEqual(validateUploadBufferSignature(ole2Header, "doc").ok, true);
  assert.strictEqual(validateUploadBufferSignature(ole2Header, "xls").ok, true);
  assert.strictEqual(validateUploadBufferSignature(ole2Header, "ppt").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<script>alert(1)</script>"), "doc").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("{\\rtf1\\ansi Hello World}"), "rtf").ok, true);

  // Valid vs spoofed raster images (SVG remains blocked)
  assert.strictEqual(validateUploadBufferSignature(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]), "png").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), "jpg").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("RIFF\x00\x00\x00\x00WEBP"), "webp").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("GIF89a\x01\x00"), "gif").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("BM\x00\x00\x00\x00"), "bmp").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("MZ\x90\x00fake png"), "png").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<svg onload=alert(1)>"), "png").ok, false);

  // Valid vs spoofed audio
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("ID3\x03\x00\x00\x00"), "mp3").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("RIFF\x00\x00\x00\x00WAVE"), "wav").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("\x00\x00\x00\x18ftypM4A "), "m4a").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("OggS\x00\x02"), "ogg").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("fLaC\x00\x00\x00"), "flac").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f]), "webm").ok, true);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("MZ\x90\x00fake mp3"), "mp3").ok, false);
  assert.strictEqual(validateUploadBufferSignature(Buffer.from("<html>hack</html>"), "wav").ok, false);

  // 3. UI check: ensure no <input type="file" accept="*/*" or accept="audio/*" remains in src/
  const uiFiles = [
    "src/components/EliteHomeView.tsx",
    "src/components/HomeView.tsx",
    "src/components/SourceSelector.tsx",
    "src/components/institute/tabs/InstituteLibraryTab.tsx",
  ];
  for (const filePath of uiFiles) {
    const content = fs.readFileSync(filePath, "utf-8");
    assert.strictEqual(content.includes('accept="*/*"'), false, `${filePath} must not contain accept="*/*"`);
    assert.strictEqual(content.includes('accept="audio/*"'), false, `${filePath} must not contain accept="audio/*"`);
  }

  // 4. Live Express HTTP enforcement tests
  const app = express();
  app.use(express.json({ limit: "25mb" }));
  registerExtractionAndChatRoutes(app, {
    resolveUserIdFromToken: async (t) => (t === "valid-user-token" ? "user-1" : null),
    getAuthUserId: async (req) => (req.headers.authorization === "Bearer valid-user-token" ? "user-1" : null),
    generateGeminiQueued: async () => ({ text: "" }),
    invokeExternalProviderCompletion: async () => "",
    generateWithProviderFallback: async () => ({}),
  });

  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  try {
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    // Blocked extension (.html) and (.svg) -> 400
    const htmlRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "exploit.html",
        mimeType: "text/html",
        base64: Buffer.from("<script>alert(1)</script>").toString("base64"),
      }),
    });
    assert.strictEqual(htmlRes.status, 400);

    const svgRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "xss.svg",
        mimeType: "image/svg+xml",
        base64: Buffer.from("<svg onload=alert(1)/>").toString("base64"),
      }),
    });
    assert.strictEqual(svgRes.status, 400);

    // Spoofed .png with MZ executable header -> 400
    const spoofPngRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "payload.png",
        mimeType: "image/png",
        base64: Buffer.from("MZ\x90\x00not a real png").toString("base64"),
      }),
    });
    assert.strictEqual(spoofPngRes.status, 400);

    // Spoofed .pdf with MZ executable header -> 400
    const spoofPdfRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "malware.pdf",
        mimeType: "application/pdf",
        base64: Buffer.from("MZ\x90\x00not a real pdf").toString("base64"),
      }),
    });
    assert.strictEqual(spoofPdfRes.status, 400);

    // Spoofed /api/ai-teacher/upload-pdf with HTML instead of %PDF- -> 400
    const spoofTeacherPdf = await fetch(`${baseUrl}/api/ai-teacher/upload-pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "notes.pdf",
        base64: Buffer.from("<html>hack</html>").toString("base64"),
      }),
    });
    assert.strictEqual(spoofTeacherPdf.status, 400);

    // Valid CSV upload -> 200
    const validCsvRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "economics.csv",
        mimeType: "text/csv",
        base64: Buffer.from("Topic,Notes\nElasticity,Price sensitivity of demand").toString("base64"),
      }),
    });
    assert.strictEqual(validCsvRes.status, 200);
    const validCsvJson: any = await validCsvRes.json();
    assert.strictEqual(validCsvJson.success, true);
    assert.ok(validCsvJson.text.includes("Elasticity"));

    // Valid TXT upload -> 200
    const validTxtRes = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer valid-user-token" },
      body: JSON.stringify({
        filename: "chapter1.txt",
        mimeType: "text/plain",
        base64: Buffer.from("Thermodynamics First Law: Energy cannot be created or destroyed.").toString("base64"),
      }),
    });
    assert.strictEqual(validTxtRes.status, 200);
  } finally {
    server.close();
  }

  console.log("✅ ALL UPLOAD ALLOWLIST & BINARY SIGNATURE SECURITY TESTS PASSED");
}

run().catch((err) => {
  console.error("❌ TEST FAILED:", err);
  process.exit(1);
});
