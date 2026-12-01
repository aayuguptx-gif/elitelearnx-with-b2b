import type { Express, Request, Response } from "express";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import { classifyError } from "../../utils/errorMapper";
import { validateGeneratedNotesOutput, validateStudyMaterial, cleanTitleFromFilename, countWords } from "../../utils/validation";
import { extractTitleFromContent } from "../../utils/titleFormatter";
import { sanitizeUnicodeText } from "../../utils/textSanitizer";
import { getAiRuntimeStats } from "../../utils/aiQueue";
import { generateId, computeDeviceKey, getGuestCredits, setGuestCredits, isAdmin } from "../services/coreHelpers";
import { generateWithProviderFallback, generateContentWithAllFallbacks, activePromises } from "../services/aiProviders";
import { extractVideoId, fetchYoutubeVideoDurationSec, fetchTranscriptFallbackAll } from "../services/youtubeService";
import { generatePremiumHandwrittenBackupHTML, renderMathInHtml } from "../services/handwrittenRenderer";
import type { ActiveJob, Note, User } from "../../types";

export interface NotesRouteDependencies {
  useSupabase: boolean;
  resolveUserIdFromToken: (token: string | undefined) => Promise<string | null>;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  enrichUser: (user: User) => Promise<User>;
  awardUserXpAndStreak: (userId: string, xpAmount: number, actionType: string, req: any, meta?: any) => Promise<{ earnedXp: number; isNewReward: boolean; totalXp: number }>;
  isUserSuperAdmin: (userId: string) => Promise<boolean>;
  getUserCredits: (userId: string, req: any) => Promise<number>;
  calculateRequiredCredits: (type: any, options?: any) => number;
  checkCreditsBeforeGeneration: (userId: string, req: any, requiredCredits?: number) => Promise<{ passed: boolean; credits: number }>;
  handleCreditDeductionOnSuccess: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
  refundCreditOnFailure?: (userId: string, generationId: string, req: any, amount?: number, reason?: string) => Promise<{ refunded: boolean; creditsRemaining?: number }>;
  addJobToDb: (job: ActiveJob) => void;
  updateJobInDb: (job: ActiveJob) => void;
  mapSupabaseNoteToLocal: (dbNote: any) => Note;
}

export function registerNotesRoutes(app: Express, deps: NotesRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    resolveUserIdFromToken,
    getAuthUserId,
    ensureUserInSupabase,
    enrichUser,
    awardUserXpAndStreak,
    isUserSuperAdmin,
    getUserCredits,
    calculateRequiredCredits,
    checkCreditsBeforeGeneration,
    handleCreditDeductionOnSuccess,
    refundCreditOnFailure,
    addJobToDb,
    updateJobInDb,
    mapSupabaseNoteToLocal
  } = deps;

const completedJobCache = new Map<string, { result: any; timestamp: number }>();
function pruneCompletedJobCache() {
  const cutoff = Date.now() - 15 * 60 * 1000;
  for (const [key, entry] of completedJobCache.entries()) {
    if (entry.timestamp < cutoff) completedJobCache.delete(key);
  }
}

function upsertNote(noteData: Note): Note {
  const notes = serverDb.getNotes();
  const index = notes.findIndex(n => 
    n.userId === noteData.userId && 
    n.videoId === noteData.videoId && 
    n.notesType === noteData.notesType && 
    (n as any).generationId === (noteData as any).generationId
  );

  if (index !== -1) {
    console.log("DUPLICATE_NOTE_PREVENTED");
    console.log("SECOND_INSERT_BLOCKED");
    notes[index] = {
      ...notes[index],
      title: noteData.title,
      youtubeUrl: noteData.youtubeUrl,
      thumbnail: noteData.thumbnail,
      date: noteData.date,
      language: noteData.language,
      customLanguageText: noteData.customLanguageText,
      notesText: noteData.notesText,
      handwrittenText: noteData.handwrittenText,
      transcriptText: noteData.transcriptText,
      source: noteData.source,
      isDeleted: false,
    };
    serverDb.setNotes(notes);
    console.log("NOTE_RECORD_UPSERTED", noteData.id);
    return notes[index];
  } else {
    notes.push(noteData);
    serverDb.setNotes(notes);
    console.log("NOTE_RECORD_UPSERTED", noteData.id);
    return noteData;
  }
}

function sanitizeNullableText(text: string | null | undefined): string | null {
  if (text == null) return null;
  return sanitizeUnicodeText(text);
}

async function saveNoteAndDeductCreditAtomic(
  userId: string,
  savedNote: Note,
  requiredCredits: number,
  req: any,
  job: ActiveJob
): Promise<{ success: boolean; noteId: string }> {
  if (!userId || !userId.trim() || userId === "00000000-0000-4000-a000-000000000000") {
    throw new Error("INVALID_USER_ID: Valid non-empty user identifier is required");
  }
  if (!savedNote || !savedNote.id || !String(savedNote.id).trim() || savedNote.id === "00000000-0000-4000-a000-000000000000") {
    throw new Error("INVALID_NOTE_ID: Valid non-empty note identifier is required");
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    const client = supabaseAdmin || supabase;
    const userUuid = toUuid(userId);
    const noteUuid = toUuid(savedNote.id);

    const isYoutube = !job.extractedText && job.youtubeUrl && job.youtubeUrl !== "text-source";
    const sourceType = job.source_type || (job.studySource || (job.extractedText ? "plain_text" : "youtube"));

    const sanitizedTitle = sanitizeNullableText(savedNote.title) || "Study Notes";
    const sanitizedTranscript = sanitizeNullableText(savedNote.transcriptText || job.extractedText) || null;
    const sanitizedPass1 = sanitizeNullableText(savedNote.notesText) || null;
    const sanitizedPass2 = sanitizeNullableText(savedNote.handwrittenText) || null;
    const sanitizedSourceName = sanitizeNullableText((savedNote as any).source_name || job.videoTitle) || "Source";
    const sanitizedFileName = sanitizeNullableText((savedNote as any).file_name) || null;

    const intVideoDuration =
      job.videoDurationMinutes && Number.isFinite(Number(job.videoDurationMinutes)) && Number(job.videoDurationMinutes) > 0
        ? Math.max(1, Math.round(Number(job.videoDurationMinutes)))
        : null;
    const rawAudioDur = (savedNote as any).audio_duration;
    const intAudioDuration =
      rawAudioDur !== undefined && rawAudioDur !== null && Number.isFinite(Number(rawAudioDur)) && Number(rawAudioDur) > 0
        ? Math.max(1, Math.round(Number(rawAudioDur)))
        : null;
    const intRequiredCredits = Math.max(1, Math.round(Number(requiredCredits) || 1));

    const notePayload = {
      id: noteUuid,
      user_id: userUuid,
      youtube_url: isYoutube ? urlToYoutubeWatch(job.youtubeUrl) : null,
      title: sanitizedTitle,
      transcript: sanitizedTranscript,
      pass1_content: sanitizedPass1,
      pass2_content: sanitizedPass2,
      language: savedNote.language || "English",
      is_deleted: false,
      is_public: false,
      share_id: null,
      source_type: sourceType,
      source_name: sanitizedSourceName,
      file_name: sanitizedFileName,
      mime_type: (savedNote as any).mime_type || null,
      audio_duration: intAudioDuration,
      created_at: (savedNote as any).created_at || new Date().toISOString()
    };

    const ledgerPayload = {
      user_id: userUuid,
      amount: -intRequiredCredits,
      type: "deduction",
      description: `Credit deducted for generating study notes`,
      created_at: new Date().toISOString(),
      feature_type: job.notesMode === "FAST_HTML" ? "Fast Notes" : "Premium Notes",
      source_type: "YouTube",
      resource_id: noteUuid,
      resource_title: sanitizedTitle,
      generation_mode: job.notesMode || "PREMIUM_AI",
      video_duration_minutes: intVideoDuration,
      request_id: job.id || null
    };

    const { data: rpcResult, error: rpcError } = await client.rpc("save_note_and_deduct_credit", {
      p_user_id: userUuid,
      p_note_id: noteUuid,
      p_required_credits: intRequiredCredits,
      p_note_payload: notePayload,
      p_ledger_payload: ledgerPayload,
      p_title: sanitizedTitle,
      p_youtube_url: isYoutube ? urlToYoutubeWatch(job.youtubeUrl) : null,
      p_transcript: sanitizedTranscript,
      p_pass1_content: sanitizedPass1,
      p_pass2_content: sanitizedPass2,
      p_language: savedNote.language || "English",
      p_description: `Credit deducted for generating study notes`,
      p_feature_type: job.notesMode === "FAST_HTML" ? "Fast Notes" : "Premium Notes",
      p_source_type: sourceType,
      p_generation_mode: job.notesMode || "PREMIUM_AI",
      p_video_duration_minutes: intVideoDuration,
      p_request_id: job.id || null
    });

    if (rpcError) {
      const notes = serverDb.getNotes().filter(n => n.id !== savedNote.id && n.id !== noteUuid);
      serverDb.setNotes(notes);
      console.error("[RPC Error] save_note_and_deduct_credit transaction failed:", rpcError.message || rpcError);
      throw new Error(`Database persistence unavailable: Atomic note transaction failed (${rpcError.message || "RPC error"}). Credits were not deducted.`);
    }

    if (rpcResult && rpcResult.success) {
      console.log(`[ATOMIC PERSISTENCE SUCCESS] note_id=${rpcResult.note_id}, already_exists=${!!rpcResult.already_exists}, new_balance=${rpcResult.new_credits_remaining}`);
      savedNote.id = rpcResult.note_id;

      const notes = serverDb.getNotes();
      const idx = notes.findIndex(n => n.generationId === job.id || n.id === savedNote.id);
      if (idx !== -1) {
        notes[idx].id = rpcResult.note_id;
        serverDb.setNotes(notes);
      }

      if (!rpcResult.already_exists) {
        const ledger = serverDb.getCreditLedger();
        ledger[job.id] = true;
        serverDb.setCreditLedger(ledger);
      }

      // Safe recovery: Award XP with explicit idempotency key so failed awards recover on retry without duplicates
      try {
        await awardUserXpAndStreak(userId, 50, "generate_notes", req, {
          sourceId: savedNote.id,
          idempotencyKey: `generate_notes_${userId}_${savedNote.id}`
        });
      } catch (xpErr) {
        console.warn("[XP_AWARD_NONFATAL] awardUserXpAndStreak deferred or failed:", xpErr);
      }

      return { success: true, noteId: rpcResult.note_id };
    } else {
      const notes = serverDb.getNotes().filter(n => n.id !== savedNote.id && n.id !== noteUuid);
      serverDb.setNotes(notes);
      const reason = rpcResult?.message || rpcResult?.error || rpcResult?.reason || "Atomic transaction failed";
      console.error(`[ATOMIC PERSISTENCE FAILED] reason: ${reason}`);
      throw new Error(`Failed atomic note and credit transaction: ${reason}`);
    }
  } else {
    try {
      await deductCredit(userId, job.id, req, requiredCredits);
      return { success: true, noteId: savedNote.id };
    } catch (deductErr) {
      const notes = serverDb.getNotes().filter(n => n.id !== savedNote.id);
      serverDb.setNotes(notes);
      throw deductErr;
    }
  }
}

async function deductCredit(userId: string, generationId: string, req: any, requiredCredits: number = 1) {
  const ledger = serverDb.getCreditLedger();
  if (ledger[generationId]) {
    console.log("CREDIT_ALREADY_DEDUCTED_SKIP", generationId);
    return;
  }
  await handleCreditDeductionOnSuccess(userId, generationId, "note", "Credit deducted for generating study notes", req, requiredCredits);
  await awardUserXpAndStreak(userId, 50, "generate_notes", req);
}

async function refundCredit(userId: string, generationId: string, req: any, amount: number = 1) {
  if (refundCreditOnFailure) {
    await refundCreditOnFailure(userId, generationId, req, amount, "Automatic refund: AI note generation failed");
    return;
  }
  const ledger = serverDb.getCreditLedger();
  if (!ledger[generationId]) {
    return;
  }

  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    const currentCredits = getGuestCredits(deviceKey);
    const newCredits = currentCredits + amount;
    setGuestCredits(deviceKey, newCredits);

    const users = serverDb.getUsers();
    const idx = users.findIndex(u => u.id === userId);
    if (idx !== -1) {
      users[idx].creditsRemaining = newCredits;
      serverDb.setUsers(users);
    }
  }

  ledger[generationId] = false;
  serverDb.setCreditLedger(ledger);
  console.log("CREDIT_REFUNDED_PASS1", generationId);
}

function urlToYoutubeWatch(url: string): string {
  const vid = extractVideoId(url);
  return `https://www.youtube.com/watch?v=${vid}`;
}

interface TranscriptChunk {
  chunk_index: number;
  total_chunks: number;
  start_time: string;
  end_time: string;
  transcript_text: string;
}

function formatSecondsToTime(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function chunkTimestampedSegments(
  segments: Array<{ text: string; offset: number; duration?: number }>,
  numChunks: number
): TranscriptChunk[] {
  const chunks: TranscriptChunk[] = [];
  const totalDurationSec = segments[segments.length - 1].offset + (segments[segments.length - 1].duration || 0) - segments[0].offset;
  const targetChunkDurationSec = totalDurationSec / numChunks;

  let currentChunkIndex = 0;
  let currentChunkText: string[] = [];
  let currentStartOffset = segments[0].offset;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    currentChunkText.push(seg.text);

    const isLastSegment = i === segments.length - 1;
    const currentOffsetFromStart = seg.offset - segments[0].offset;
    const shouldCloseChunk = isLastSegment || 
      (currentOffsetFromStart >= (currentChunkIndex + 1) * targetChunkDurationSec && currentChunkIndex < numChunks - 1);

    if (shouldCloseChunk) {
      const endOffset = seg.offset + (seg.duration || 0);
      chunks.push({
        chunk_index: currentChunkIndex + 1,
        total_chunks: numChunks,
        start_time: formatSecondsToTime(currentStartOffset),
        end_time: formatSecondsToTime(endOffset),
        transcript_text: currentChunkText.join(" ").trim()
      });

      currentChunkIndex++;
      currentChunkText = [];
      currentStartOffset = endOffset;
    }
  }

  return chunks;
}

function chunkPlainTranscriptText(
  rawText: string,
  totalDurationMinutes: number
): TranscriptChunk[] {
  const numChunks = Math.min(6, Math.max(2, Math.ceil(totalDurationMinutes / 45)));
  let sentences = rawText.split(/(?<=[.?!।])\s+/).filter(s => s.trim().length > 0);

  // Auto-generated captions (especially Hindi/regional ASR) often lack sentence punctuation.
  // Split into ~200-word segments when punctuation-based splitting yields too few segments.
  if (sentences.length < numChunks * 4) {
    const allWords = rawText.split(/\s+/).filter(w => w.length > 0);
    const wordsPerSeg = Math.max(50, Math.min(250, Math.ceil(allWords.length / (numChunks * 8))));
    sentences = [];
    for (let i = 0; i < allWords.length; i += wordsPerSeg) {
      sentences.push(allWords.slice(i, i + wordsPerSeg).join(" "));
    }
  }

  if (sentences.length === 0) {
    sentences.push(rawText);
  }

  const totalWords = rawText.split(/\s+/).filter(w => w.length > 0).length || 1;
  const durationSec = totalDurationMinutes * 60;
  
  let currentOffset = 0;
  const segments = sentences.map(sentence => {
    const wordCount = sentence.split(/\s+/).filter(w => w.length > 0).length;
    const sentenceDuration = (wordCount / totalWords) * durationSec;
    const seg = {
      text: sentence,
      offset: currentOffset,
      duration: sentenceDuration
    };
    currentOffset += sentenceDuration;
    return seg;
  });

  return chunkTimestampedSegments(segments, numChunks);
}

function getChunksForTranscript(
  rawChunks: any[] | null,
  realTranscriptText: string,
  videoDurationMinutes: number
): TranscriptChunk[] {
  if (rawChunks && rawChunks.length > 0) {
    const numChunks = Math.min(12, Math.max(2, Math.ceil(videoDurationMinutes / 32.5)));
    const formattedChunks = rawChunks.map(c => ({
      text: c.text || "",
      offset: typeof c.offset === 'number' ? c.offset : 0,
      duration: typeof c.duration === 'number' ? c.duration : 0
    }));

    const maxOffset = formattedChunks[formattedChunks.length - 1]?.offset || 0;
    if (maxOffset > videoDurationMinutes * 60 * 5) {
      for (const c of formattedChunks) {
        c.offset = c.offset / 1000;
        c.duration = c.duration / 1000;
      }
    }

    return chunkTimestampedSegments(formattedChunks, numChunks);
  } else {
    return chunkPlainTranscriptText(realTranscriptText, videoDurationMinutes);
  }
}

function isUrlOrLinkString(str?: string | null): boolean {
  if (!str) return false;
  const s = str.trim();
  if (/^https?:\/\//i.test(s)) return true;
  if (/^(?:www\.)|(?:youtu\.be\/)|(?:m\.youtube\.com\/)/i.test(s)) return true;
  return false;
}

function isDiagnosticErrorText(text?: string | null): boolean {
  if (!text) return true;
  const clean = text.trim();
  if (clean.length < 50) return true;
  if (isUrlOrLinkString(clean)) return true;
  if (clean.length < 800) {
    const lower = clean.toLowerCase();
    if (
      lower.includes("url content access error") ||
      lower.includes("content processing failure") ||
      lower.includes("missing source material") ||
      lower.includes("no body text") ||
      lower.includes("no content found in the provided html") ||
      lower.includes("empty html source") ||
      lower.includes("please paste the full text") ||
      lower.includes("failed to extract") ||
      lower.includes("unable to extract") ||
      lower.includes("couldn't extract") ||
      lower.includes("cannot access the content") ||
      lower.includes("i am unable to access") ||
      lower.includes("i cannot access")
    ) {
      return true;
    }
  }
  return false;
}

const UNIVERSAL_MASTER_PROMPT = `Transform this transcript into lucrative, premium-quality, highly structured, comprehensive, exam-ready study notes in English. Preserve all important concepts without omitting critical information, improve clarity, maintain a logical flow, simplify complex ideas without sacrificing accuracy. Ensure the notes are easy to understand, visually well-structured, revision-friendly, and professionally formatted for long-term learning. Highlight key definitions, important facts, formulas, examples, and exam-relevant insights wherever appropriate. Remove unnecessary repetition, correct grammatical inconsistencies, and enhance readability while strictly preserving the original meaning. Use clear Markdown formatting with appropriate headings, subheadings, bullet points, tables (when beneficial), callout boxes, and emphasis for important information.

STRICT LENGTH AND BOUNDARY RULES:
1. Maximum output length: Under no circumstances should the generated Revision Note exceed 4,000 words.
2. Natural scaling: The actual output length must strictly depend on the source material complexity and the user-selected detail level. Do not pad short or simple source texts unnecessarily, and do not force every note toward the 4,000-word maximum. For example, a 5,000-word source may require only 800–1,200 words of notes, while a complex 15,000-word source may require 1,500–2,500 words.

CRITICAL ANTI-HALLUCINATION & VALIDATION RULE:
If the user-provided topic or source text is meaningless gibberish, keyboard mashing, placeholder text (e.g. "hjhh", "asdfghjkl", "[Insert topic]"), or completely lacks educational content, respond ONLY with: "INVALID_TOPIC: The provided topic is invalid or gibberish. Please provide a clear academic topic or study text." Do NOT invent or fabricate study notes, formulas, or glossaries for meaningless text.

CRITICAL MATHEMATICAL & HIGHLIGHTING RULES:
1. For mathematical equations and formulas, use clean standard LaTeX (e.g., $$Q_d = 1,000 - 20P$$ or $P^* = 20$).
2. NEVER put HTML tags, CSS classes, or highlighting commands (such as \\hl-yellow) inside LaTeX expressions or inside \\text{...}.
3. For highlighting final answers, key results, and equilibrium values (e.g., Equilibrium Price = ₹20), use HTML mark tags outside math blocks: <mark style="background-color: #fef08a; color: #1e1b4b; padding: 2px 6px; border-radius: 4px; font-weight: bold;">₹20</mark>.
4. Keep Indian currency symbols (₹), percentages (%), subscripts, superscripts, and units (e.g., 600 units) clear, readable, and well-formatted.`;

function getNotesStylePrompt(_notesType?: string): string {
  return UNIVERSAL_MASTER_PROMPT;
}

async function runGenerationPipelineForJob(job: ActiveJob, req: any): Promise<any> {
  let rawChunks: any[] | null = null;

  if (job.notesMode === "FAST_HTML") {
    console.log("FAST_NOTES_MODE_SELECTED");
  }

  const videoId = job.videoId;
  const targetLanguage = ((job.language as string) === "Custom" || (job.language as string) === "Other") ? (job.customLanguageText || "English") : job.language;
  const notesType = job.notesType;
  const youtubeUrl = job.youtubeUrl;

  try {
    // 1. TRANSCRIPT STAGE
    job.status = 'Processing';
    job.statusText = job.extractedText ? 'Processing study material...' : 'Extracting timed captions...';
    job.progress = 15;
    updateJobInDb(job);

    let realTranscriptText = job.extractedText || "";
    let fetchedReal = !!job.extractedText;

    if (!fetchedReal) {
      try {
        const transcriptRes = await fetchTranscriptFallbackAll(videoId, youtubeUrl);
        realTranscriptText = transcriptRes.text;
        fetchedReal = true;
        console.log(`[Transcript Source Confirmation] Transcript successfully retrieved from: ${transcriptRes.layer}`);
      } catch (err: any) {
        console.error(`[YouTube Pipeline] fetchTranscriptFallbackAll failed: ${err.message || err}`);
      }
    }

    const isTopicPrompt = job.studySource === 'topic' || job.source_type === 'topic';

    const isFileSource = job.studySource === 'pdf' || job.studySource === 'file' || job.source_type === 'pdf' || job.source_type === 'file' || job.studySource === 'document' || job.source_type === 'document';

    if (!isTopicPrompt && (!realTranscriptText || realTranscriptText.length < 50)) {
      if (job.extractedText && job.extractedText.length >= 50) {
        realTranscriptText = job.extractedText;
      } else if (isFileSource) {
        throw new Error("We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly.");
      } else if (job.youtubeUrl && job.youtubeUrl !== 'text-source') {
        throw new Error("Subtitles or closed captions are disabled or unavailable for this YouTube video. Please choose another video with captions enabled, or paste the source text manually.");
      } else if (job.source_type === 'audio' || job.studySource === 'audio' || job.source_type === 'recording') {
        throw new Error("Could not transcribe audio. Please ensure the audio recording is clear and contains speech, or paste notes manually.");
      } else {
        throw new Error("We couldn't extract enough readable text from this source. Please ensure your input file, link, or text has valid readable content.");
      }
    }

    const cleanSourceText = (realTranscriptText || "").trim();
    if (!isTopicPrompt && isDiagnosticErrorText(cleanSourceText)) {
      console.log(`[Job Validation Failed] Source text is empty, a bare URL, or diagnostic error text for job: ${job.id}`);
      throw new Error("We couldn't extract enough readable source text. Please paste the article text or transcript directly.");
    }

    // Validate 50,000-word input cap
    const inputWordCount = countWords(cleanSourceText);
    if (!isTopicPrompt && inputWordCount > 50000) {
      console.log(`[Job Validation Failed] Source text word count (${inputWordCount}) exceeds maximum limit of 50,000 words for job: ${job.id}`);
      refundCredit(job.userId, job.id, req);
      throw new Error("Source text exceeds maximum limit of 50,000 words per note. Please provide a shorter document or transcript.");
    }

    // Authoritative pipeline pre-validation check separated by input type before starting DB transaction or calling AI
    const inputVal = validateStudyMaterial({
      sourceType: job.studySource || job.source_type || (job.youtubeUrl && job.youtubeUrl !== 'text-source' ? 'youtube' : 'topic'),
      extractedText: cleanSourceText,
      topicOrText: isTopicPrompt ? (job.videoTitle || cleanSourceText) : (job.videoTitle || null),
      filename: job.file_name || job.videoTitle,
      youtubeUrl: job.youtubeUrl && job.youtubeUrl !== 'text-source' ? job.youtubeUrl : undefined
    });
    if (!inputVal.isValid) {
      console.log(`[Input Pre-Validation Failed] ${inputVal.reason} for job: ${job.id}`);
      refundCredit(job.userId, job.id, req);
      throw new Error(inputVal.reason);
    }

    if (job.notesMode === "FAST_HTML") {
      console.log("FAST_NOTES_TRANSCRIPT_SUCCESS");
    }

    // Safe operational metadata logging (no raw user content or tokens logged)
    console.log("[Pipeline Source Validated]", {
      jobId: job.id,
      sourceType: job.studySource || job.source_type || 'text',
      textLength: cleanSourceText.length,
      wordCount: inputWordCount,
      validation: "Passed"
    });

    // 2. PASS 1 STAGE
    let step1Notes = "";

    let videoDurationMinutes = job.videoDurationMinutes ? Math.max(1, Math.round(Number(job.videoDurationMinutes))) : 15;
    if (videoDurationMinutes <= 0 && realTranscriptText) {
      videoDurationMinutes = Math.max(1, Math.ceil(realTranscriptText.split(/\s+/).filter(Boolean).length / 150));
    }
    job.videoDurationMinutes = videoDurationMinutes;

    if (videoDurationMinutes > 60) {
      console.log("NOTES_CHUNKING_STARTED");
      job.status = 'Pass1';
      job.statusText = 'Chunking lecture...';
      job.progress = 20;
      updateJobInDb(job);

      const chunks = getChunksForTranscript(rawChunks, realTranscriptText, videoDurationMinutes);
      console.log("NOTES_CHUNKS_CREATED", `Total chunks: ${chunks.length}`);

      const chunkOutputs: string[] = new Array(chunks.length);
      let completedChunks = 0;
      const MAX_CONCURRENCY = 4;

      const processChunk = async (i: number): Promise<string> => {
        const chunk = chunks[i];
        console.log(`NOTES_CHUNK_PROCESSING_STARTED`, `Chunk ${i + 1} of ${chunks.length}`);

        let chunkSuccess = false;
        let chunkNotes = "";

        for (let attempt = 1; attempt <= 3; attempt++) {
          try {
            const chunkPrompt = `You are processing chunk ${chunk.chunk_index} of ${chunk.total_chunks}. Create structured notes for only this chunk.
The time range for this chunk is from ${chunk.start_time} to ${chunk.end_time}.

Your primary focus is high-quality, comprehensive notes curation. Keep this chunk's output between 500 and 850 words so all chunks merge cleanly within the 4,000-word master note limit while preserving key details, examples, and explanations.

The notes for this chunk MUST strictly include:
1. Title (for this section/chunk)
2. Key Concepts (detailed explanations of new concepts introduced)
3. Detailed Notes (comprehensive section-by-section breakdown of information in this chunk)
4. Definitions (precise terms and definitions from the chunk)
5. Examples (any real-world examples, use-cases, or code examples mentioned)
6. Formulas if any (any mathematical formulas, equations, or rules mentioned)
7. Exam Points (critical points frequently tested in exams)
8. Important Questions (conceptual or numeric questions from this chunk with brief answers)
9. Summary (a cohesive summary of the topics covered in this chunk)

Translate the entire output strictly to the target language: **${targetLanguage}**.

---
CHUNK TRANSCRIPT CONTENT:
${chunk.transcript_text}
---`;

            const chunkResponse = await generateContentWithAllFallbacks({
              model: "gemini-3.5-flash-lite",
              contents: chunkPrompt
            });

            chunkNotes = chunkResponse.text || "";
            if (chunkNotes.trim().length > 100) {
              chunkSuccess = true;
              console.log(`NOTES_CHUNK_PROCESSING_SUCCESS`, `Chunk ${i + 1} succeeded`);
              break;
            } else {
              throw new Error("Chunk returned insufficient content length");
            }
          } catch (err: any) {
            console.log(`NOTES_CHUNK_PROCESSING_FAILED`, `Chunk ${i + 1} failed on attempt ${attempt}. Error: ${err.message || err}`);
            if (attempt < 3) {
              console.log("NOTES_CHUNK_RETRY", `Retrying chunk ${i + 1} in attempt ${attempt + 1}...`);
              await new Promise(r => setTimeout(r, 1000));
            }
          }
        }

        if (!chunkSuccess) {
          throw new Error(`Notes generation failed while processing chunk ${i + 1}. No credit deduction.`);
        }

        completedChunks++;
        job.statusText = `Processing chunk ${completedChunks} of ${chunks.length}`;
        job.progress = Math.floor(20 + (completedChunks / chunks.length) * 50);
        updateJobInDb(job);

        return chunkNotes;
      };

      let nextIndex = 0;
      let firstError: any = null;

      const worker = async () => {
        while (nextIndex < chunks.length && !firstError) {
          const currentIndex = nextIndex++;
          try {
            const notes = await processChunk(currentIndex);
            chunkOutputs[currentIndex] = notes;
          } catch (err: any) {
            if (!firstError) {
              firstError = err;
            }
          }
        }
      };

      const workers = Array.from({ length: Math.min(MAX_CONCURRENCY, chunks.length) }, () => worker());
      await Promise.all(workers);

      if (firstError) {
        console.error(`Notes generation failed while processing chunks: ${firstError.message || firstError}`);
        refundCredit(job.userId, job.id, req);
        throw new Error("Notes generation failed while processing a lecture section. Credits were not deducted.");
      }

      if (chunks.length === 1 && chunkOutputs[0]) {
        step1Notes = chunkOutputs[0];
        console.log("NOTES_SINGLE_CHUNK_USED_DIRECTLY");
      } else {
        console.log("NOTES_MERGE_STARTED");
        job.statusText = 'Merging notes...';
        job.progress = 75;
        updateJobInDb(job);

        const mergePrompt = `${UNIVERSAL_MASTER_PROMPT}

You are a professional academic compiler. Your task is to merge the following chunked notes into a single master notes document according to the guidelines and structure specified above.

---
CHUNKED NOTES TO MERGE:
${chunkOutputs.map((out, idx) => `[CHUNK ${idx + 1}]:\n${out}\n`).join("\n\n")}
---

CRITICAL MERGE AND COMPILATION RULES:
1. Remove duplicate headings, repeated intro/outros, and redundant/repeated definitions.
2. Keep all important concepts, explanations, examples, formulas, and exam points in their entirety.
3. Follow the chronological lecture flow naturally.
4. Construct a unified, cohesive document matching the requested notes structure.
5. Translate the entire final consolidated output strictly to the target language: **${targetLanguage}**.`;

        try {
          const mergeResponse = await generateContentWithAllFallbacks({
            model: "gemini-3.5-flash-lite",
            contents: mergePrompt
          });
          step1Notes = mergeResponse.text || "";
          console.log("NOTES_MERGE_SUCCESS");
        } catch (mergeErr: any) {
          console.error("NOTES_MERGE_FAILED", mergeErr);
          refundCredit(job.userId, job.id, req);
          throw new Error("Notes generation failed while merging lecture sections. Credits were not deducted.");
        }
      }

    } else {
      job.status = 'Pass1';
      job.statusText = 'Consulting Gemini Core models for high-quality note curation...';
      job.progress = 45;
      updateJobInDb(job);

      const sourceLabel = job.studySource ? job.studySource.toUpperCase() : "STUDY MATERIAL";
      const prompt1 = isTopicPrompt
        ? `${UNIVERSAL_MASTER_PROMPT}

CRITICAL TOPIC COMPILATION INSTRUCTIONS:
1. You are an elite academic educator creating definitive, comprehensive, topper-level study notes on the topic: **${job.videoTitle || realTranscriptText}**.
2. Context or sub-points: "${realTranscriptText}".
3. Provide an in-depth chapterized study guide formatted in clean, rich Markdown covering all core principles, mathematical equations (LaTeX), key theorems, real-world examples, diagrams descriptions, and exam review takeaways.
4. Translate all output content strictly to the target language: **${targetLanguage}**.`
        : `${UNIVERSAL_MASTER_PROMPT}

CRITICAL REWRITING INSTRUCTIONS:
1. You MUST summarize ONLY the actual ${sourceLabel} content provided below. 
2. Do NOT use default, cached, sample, placeholder, demo, hardcoded, fallback, mock, or training content.
3. Every single note, heading, term, and study card must be based 100% on the content of this currently submitted material.
4. If the material does not talk about JIT compiler, parsing, compilation, or web engines (e.g. if it is about Commerce Careers instead), you MUST generate notes about Commerce Careers and NOT touch compiler theory!
5. Provide a highly detailed chapterized study revision template formatted in clean Markdown based solely on the provided topics.
6. Translate all output content (including summaries, definitions, tips, and headings) strictly to the target language: **${targetLanguage}**. If the input is in Hindi, Hinglish, or any other language, translate the output strictly into **${targetLanguage}** so that it matches the user's requested notes language!

---
ACTUAL SUBMITTED ${sourceLabel}:
${realTranscriptText}
---`;

      try {
        const response1 = await generateContentWithAllFallbacks({
          model: "gemini-3.5-flash-lite", 
          contents: prompt1
        });
        step1Notes = response1.text || "Failed to generate initial structured study notes.";
        console.log("PASS1_SUCCESS");
        if (job.notesMode === "FAST_HTML") {
          console.log("FAST_NOTES_PASS1_SUCCESS");
        }
      } catch (pass1Err: any) {
        console.log("PASS1_FAILED");
        console.error("PASS1_ALL_KEYS_FAILED", job.id);
        refundCredit(job.userId, job.id, req);
        throw new Error("AI servers are currently busy. Please try again later.");
      }
    }

    // Bounded 1-pass safe compression if step1Notes exceeds 4,000 words
    if (countWords(step1Notes) > 4000) {
      console.log(`[Pass 1 Note Generation] Output exceeds 4,000 words (${countWords(step1Notes)} words). Attempting bounded 1-pass safe compression...`);
      const compressionPrompt = `The following generated study note exceeds the maximum allowed length of 4,000 words. Please compress and streamline this study note to be strictly under 4,000 words, maintaining all essential concepts, mathematical formulas, key definitions, and exam points while removing redundant verbosity and unnecessary repetition. Do not delete important concepts. Translate strictly in target language: **${targetLanguage}**.

---
STUDY NOTE TO COMPRESS:
${step1Notes}
---`;

      try {
        const compResponse = await generateContentWithAllFallbacks({
          model: "gemini-3.5-flash-lite",
          contents: compressionPrompt
        });
        if (compResponse.text && compResponse.text.trim().length > 100) {
          step1Notes = compResponse.text.trim();
        }
      } catch (compErr: any) {
        console.error("[Pass 1 Note Generation] Safe compression pass failed:", compErr);
      }
    }

    const outputVal = validateGeneratedNotesOutput(step1Notes);
    if (!outputVal.isValid) {
      console.log(`[Output Validation Failed] ${outputVal.reason} for job: ${job.id}`);
      refundCredit(job.userId, job.id, req);
      throw new Error(outputVal.reason || "Generated notes failed validation. Credits were not deducted.");
    }

    // 3. PASS 2 STAGE - Blocked from automatic pipeline execution (manual trigger only)
    console.log("[HANDWRITTEN AUTO TRIGGER BLOCKED]");
    let step2HandwrittenHtml = "";

    // Reconstruct timed transcript line-by-line of the actual video captions
    let generatedTranscript = "";
    const words = realTranscriptText.split(" ");
    let lineWords: string[] = [];
    let minutes = 0;
    let seconds = 0;
    for (let i = 0; i < words.length; i++) {
      lineWords.push(words[i]);
      if (lineWords.length >= 15 || i === words.length - 1) {
        const timeStr = `[${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}]`;
        generatedTranscript += `${timeStr} ${lineWords.join(" ")}\n`;
        lineWords = [];
        seconds += 15;
        if (seconds >= 60) {
          seconds = 0;
          minutes++;
        }
      }
    }

    // Save final Note
    const isYoutube = !job.extractedText && job.youtubeUrl && job.youtubeUrl !== "text-source";
    const isWeb = job.studySource === 'web' || job.source_type === 'web' || job.studySource === 'web_link' || job.source_type === 'web_link';
    const isDocFile = Boolean(job.file_name) || job.studySource === 'pdf' || job.studySource === 'file' || job.studySource === 'document' || job.source_type === 'pdf' || job.source_type === 'file' || job.source_type === 'document' || job.studySource === 'audio_upload';

    // Authoritative Note Title Decision per Source:
    // 1. YouTube video: Real YouTube video title
    // 2. Web link: Real webpage title
    // 3. Uploaded document: Uploaded document clean name (without extension)
    // 4. Speech to note / Text to note: AI decides a 2-4 word title based on notes content
    let finalNoteTitle = "";

    if (isYoutube) {
      // 1. YouTube Video Title
      if (job.videoTitle && job.videoTitle !== 'YouTube Lecture' && job.videoTitle !== 'YouTube Video Lecture' && job.videoTitle !== 'Study Notes' && !isUrlOrLinkString(job.videoTitle)) {
        finalNoteTitle = job.videoTitle.trim();
      }
      if (!finalNoteTitle && job.youtubeUrl) {
        try {
          const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(urlToYoutubeWatch(job.youtubeUrl))}&format=json`);
          if (oembedRes.ok) {
            const oData: any = await oembedRes.json();
            if (oData?.title) {
              finalNoteTitle = oData.title.trim();
            }
          }
        } catch (e) {
          console.warn("[oEmbed YouTube title fetch fallback failed]", e);
        }
      }
      if (!finalNoteTitle) {
        finalNoteTitle = extractTitleFromContent(step1Notes) || "YouTube Video Lecture";
      }
    } else if (isWeb) {
      // 2. Web Link Title
      const rawWebCandidate = job.source_name || job.videoTitle;
      if (rawWebCandidate && !isUrlOrLinkString(rawWebCandidate) && rawWebCandidate !== 'Study Notes' && rawWebCandidate !== 'Web Article') {
        finalNoteTitle = rawWebCandidate.trim();
      }
      if (!finalNoteTitle) {
        finalNoteTitle = extractTitleFromContent(step1Notes) || "Web Article";
      }
    } else if (isDocFile) {
      // 3. Uploaded Document: clean filename without extension
      const rawDocName = job.file_name || job.source_name || job.videoTitle || 'Uploaded Document';
      finalNoteTitle = cleanTitleFromFilename(rawDocName);
    } else {
      // 4. Speech to note / Text to note: AI decides a 2-4 word title
      const wordsCount = (job.videoTitle || '').trim().split(/\s+/).filter(Boolean).length;
      if (
        job.videoTitle && 
        wordsCount >= 2 && 
        wordsCount <= 4 && 
        job.videoTitle.length <= 40 &&
        !job.videoTitle.includes('...') &&
        job.videoTitle !== 'Study Notes' &&
        job.videoTitle !== 'Recorded Study Audio Lecture' &&
        job.videoTitle !== 'Pasted Study Text' &&
        job.videoTitle !== 'Interactive Study Track'
      ) {
        finalNoteTitle = job.videoTitle.trim();
      } else {
        // Fast title extraction directly from generated notes markdown in 0ms
        const fromMarkdown = extractTitleFromContent(step1Notes);
        if (fromMarkdown) {
          const words = fromMarkdown.replace(/[*_#"'`]/g, '').trim().split(/\s+/).filter(Boolean);
          if (words.length >= 2) {
            finalNoteTitle = words.slice(0, 4).join(' ');
          }
        }

        if (!finalNoteTitle) {
          // Fallback to videoTitle or clean filename
          finalNoteTitle = cleanTitleFromFilename(job.videoTitle) || "Study Notes";
        }
      }
    }

    if (!finalNoteTitle || finalNoteTitle.trim().length === 0) {
      finalNoteTitle = "Study Notes";
    }

    // Keep job metadata synchronized with resolved title
    job.videoTitle = finalNoteTitle;
    job.source_name = finalNoteTitle;

    const finalNoteId = crypto.randomUUID();
    const finalNote: Note = {
      id: finalNoteId,
      userId: job.userId,
      title: finalNoteTitle,
      youtubeUrl: isYoutube ? urlToYoutubeWatch(job.youtubeUrl) : "",
      videoId: job.videoId,
      thumbnail: isYoutube 
        ? `https://img.youtube.com/vi/${job.videoId}/mqdefault.jpg` 
        : `https://images.unsplash.com/photo-1516321318423-f06f85e504b3?w=500&q=80`,
      date: new Date().toISOString(),
      language: job.language,
      customLanguageText: job.customLanguageText,
      notesType: job.notesType,
      notesText: step1Notes,
      handwrittenText: step2HandwrittenHtml,
      transcriptText: generatedTranscript || job.extractedText,
      source: job.studySource || (job.extractedText ? 'text' : 'youtube'),
      isDeleted: false,
      generationId: job.id,
      notesMode: job.notesMode === "FAST_HTML" ? "FAST_HTML" : "PREMIUM_AI",
      usedPass1: true,
      usedPass2: job.notesMode !== "FAST_HTML",
      usedHtmlRenderer: job.notesMode === "FAST_HTML",
      isTestRender: false,
      source_type: job.source_type || (job.studySource || (job.extractedText ? 'plain_text' : 'youtube')),
      source_name: finalNoteTitle,
      file_name: job.file_name,
      mime_type: job.mime_type,
      audio_duration: job.audio_duration,
      created_at: new Date().toISOString()
    };

    const savedNote = upsertNote(finalNote);
    if (job.notesMode === "FAST_HTML") {
      console.log("FAST_NOTES_NOTE_SAVED");
    }

    // Execute atomic note save and credit deduction in single PostgreSQL transaction block
    const atomicResult = await saveNoteAndDeductCreditAtomic(
      job.userId,
      savedNote,
      job.requiredCredits || 1,
      req,
      job
    );

    // 5. Done
    job.status = 'Completed';
    job.statusText = '✓ Complete! Saved to cabinet.';
    job.progress = 100;
    job.noteId = atomicResult.noteId || savedNote.id;
    console.log(`[NOTE PHASE 1 COMPLETE]\nnoteId=${job.noteId}`);
    updateJobInDb(job);

    if (videoDurationMinutes > 60) {
      console.log("NOTES_LONG_VIDEO_SUCCESS");
    }

    if (job.notesMode === "FAST_HTML") {
      console.log("FAST_NOTES_GENERATION_COMPLETED");
    }

    let finalCreditsRemaining = 0;
    if (job.userId.startsWith("guest-session-")) {
      finalCreditsRemaining = getGuestCredits(computeDeviceKey(req));
    } else if (USE_SUPABASE) {
      finalCreditsRemaining = await getUserCredits(job.userId, req);
    } else {
      const user = serverDb.getUsers().find(u => u.id === job.userId);
      if (user) {
        const enriched = await enrichUser(user);
        finalCreditsRemaining = enriched.creditsRemaining ?? 0;
      }
    }

    const finalResult = { success: true, note: savedNote, creditsRemaining: finalCreditsRemaining };
    if ((job as any).idempotencyKey) {
      completedJobCache.set((job as any).idempotencyKey, { result: finalResult, timestamp: Date.now() });
    }
    return finalResult;

  } catch (error: any) {
    console.error(`[Pipeline Error] Run pipeline failed for job: ${job.id}`, error);
    await refundCredit(job.userId, job.id, req, job.requiredCredits || 1);
    
    const classified = classifyError(error);
    job.status = 'Failed';
    job.error = classified.error;
    job.errorCode = classified.errorCode;
    updateJobInDb(job);

    throw error;
  } finally {
    try {
      const resolvedNotesMode = (job.notesMode === "FAST_HTML") ? "FAST_HTML" : "PREMIUM_AI";
      const lockKey = `${job.userId}_${job.videoId}_${job.notesType}_${resolvedNotesMode}`;
      activePromises.delete(lockKey);
      if ((job as any).idempotencyKey) {
        activePromises.delete(`idemp_${job.userId}_${(job as any).idempotencyKey}`);
      }
    } catch (e) {
      console.error("Error releasing processing lock in finally block:", e);
    }
  }
}

async function handleCreateOrGenerateNote(req: Request, res: Response) {
  const userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Session token expired." });
  }

  // Idempotency check: check if request supplied an idempotency key
  const idempotencyKey = (
    req.headers["x-idempotency-key"] || 
    req.headers["idempotency-key"] || 
    req.body?.idempotencyKey || 
    ""
  ).toString().trim();

  pruneCompletedJobCache();
  if (idempotencyKey && completedJobCache.has(idempotencyKey)) {
    console.log("[IDEMPOTENCY_HIT] Returning previously completed note generation result for key:", idempotencyKey);
    return res.json(completedJobCache.get(idempotencyKey)!.result);
  }

  let user = serverDb.getUsers().find(u => u.id === userId);
  if (!user && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbUser } = await client.from("users").select("*").eq("id", userId).maybeSingle();
      if (dbUser) {
        user = {
          id: dbUser.id,
          name: dbUser.name || "",
          email: dbUser.email,
          role: isAdmin(dbUser.email) ? "admin" : "user",
          plan: (dbUser.tier || "Free") as any,
          createdAt: dbUser.created_at || new Date().toISOString(),
          creditsRemaining: dbUser.credits_remaining ?? 3,
          signupBonusGranted: true
        };
        const users = serverDb.getUsers();
        users.push(user);
        serverDb.setUsers(users);
      }
    } catch (err) {}
  }

  if (!user) {
    return res.status(401).json({ error: "User profile not found. Please log in." });
  }

  // Institute Mode policy enforcement: if this user is an institute student whose institute disables B2C generation or who is suspended
  const instRestriction = instituteStore.isUserRestrictedInstituteStudent(userId);
  if (instRestriction.restricted) {
    return res.status(403).json({
      error: "INSTITUTE_STUDENT_GENERATION_RESTRICTED",
      message: `Your institute account (${instRestriction.instituteName || "Institute"}) only permits accessing assigned study materials in the Institute Portal.`
    });
  }

  const { 
    youtubeUrl, 
    videoTitle, 
    language, 
    notesType: reqNotesType, 
    customLanguageText, 
    notesMode, 
    extractedText, 
    studySource,
    source_type,
    source_name,
    file_name,
    mime_type,
    audio_duration
  } = req.body;

  const notesType = reqNotesType || "Study Notes";

  let videoDurationMinutes = 15;
  const isFileSource = studySource === 'pdf' || studySource === 'file' || source_type === 'pdf' || source_type === 'file' || studySource === 'document' || source_type === 'document';
  let finalVideoTitle = isFileSource ? cleanTitleFromFilename(videoTitle || file_name) : (videoTitle || "Study Notes");

  let finalExtractedText = extractedText;
  const hasValidYoutubeUrl = Boolean(youtubeUrl && youtubeUrl !== 'text-source' && String(youtubeUrl).trim());
  const isExplicitTopicOrText = (studySource === 'topic' || source_type === 'topic' || !hasValidYoutubeUrl) && !isFileSource && studySource !== 'youtube' && source_type !== 'youtube' && studySource !== 'web' && source_type !== 'web' && studySource !== 'web_link' && source_type !== 'web_link';
  if (!finalExtractedText && isExplicitTopicOrText && videoTitle && !isUrlOrLinkString(videoTitle)) {
    finalExtractedText = videoTitle;
  }

  // Authoritative pre-validation check separated by input type:
  // Validate before checking credits, acquiring locks, or creating jobs
  const inputVal = validateStudyMaterial({
    sourceType: isFileSource ? (studySource || source_type || 'file') : (studySource || source_type || (hasValidYoutubeUrl ? 'youtube' : (isExplicitTopicOrText ? 'topic' : 'youtube'))),
    extractedText: finalExtractedText,
    topicOrText: (videoTitle && !isUrlOrLinkString(videoTitle)) ? videoTitle : (isExplicitTopicOrText ? finalExtractedText : null),
    filename: file_name || videoTitle,
    youtubeUrl: hasValidYoutubeUrl ? String(youtubeUrl).trim() : undefined
  });

  if (!inputVal.isValid) {
    console.log(`[/api/notes/create] Pre-validation rejected input: "${finalVideoTitle}". Reason: ${inputVal.reason}`);
    return res.status(400).json({ 
      error: inputVal.reason,
      message: inputVal.reason
    });
  }

  // If finalExtractedText is a raw URL string, reject it unless extracted text is provided
  if (finalExtractedText && isUrlOrLinkString(finalExtractedText) && !extractVideoId(finalExtractedText)) {
    console.log(`[/api/notes/create] finalExtractedText is a raw URL string: ${finalExtractedText}. Rejecting as unextracted web URL.`);
    return res.status(400).json({ error: "We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly." });
  }

  if (finalExtractedText && isDiagnosticErrorText(finalExtractedText) && studySource !== 'topic' && source_type !== 'topic') {
    return res.status(400).json({ error: "We couldn't extract enough readable article text from this URL. Please paste the article text or transcript directly." });
  }

  let videoId = "";
  if (finalExtractedText) {
    // Deterministic hash of source text prevents duplicate generation jobs for identical text
    const textHash = crypto.createHash('sha256').update((finalExtractedText || finalVideoTitle || "").trim()).digest('hex').substring(0, 16);
    videoId = "text-source-" + textHash;
  } else {
    if (!youtubeUrl || youtubeUrl === "text-source") {
      return res.status(400).json({ error: "Please provide a topic, text, document, or valid YouTube URL." });
    }
    const extractedVid = extractVideoId(youtubeUrl);
    if (!extractedVid) {
      return res.status(400).json({ error: "Invalid YouTube URL." });
    }
    videoId = extractedVid;

    try {
      const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(urlToYoutubeWatch(youtubeUrl))}&format=json`;
      const oembedResponse = await fetch(oembedUrl);
      if (oembedResponse.ok) {
        const oembedData: any = await oembedResponse.json();
        if (oembedData.title) {
          finalVideoTitle = oembedData.title;
        }
      }
    } catch (err) {
      console.warn("Could not fetch YouTube video title via oembed in /api/notes/create:", err);
    }

    try {
      const durationSec = await fetchYoutubeVideoDurationSec(videoId);
      if (durationSec > 0) {
        videoDurationMinutes = Math.max(1, Math.ceil(durationSec / 60));
      }
    } catch (err) {
      console.warn("Could not fetch YouTube video duration:", err);
    }
  }

  if (videoDurationMinutes > 390) {
    console.log("VIDEO_TOO_LONG_BLOCKED");
    return res.status(400).json({
      error: "This lecture is too long. Maximum supported length is 6 hours 30 minutes.",
      message: "This lecture is too long. Maximum supported length is 6 hours 30 minutes."
    });
  }

  let requiredCredits = 1;
  const durMins = (audio_duration && Number(audio_duration) > 0) ? Number(audio_duration) / 60 : videoDurationMinutes;
  if (source_type === "audio" || studySource === "audio") {
    requiredCredits = calculateRequiredCredits("audio", { durationMinutes: durMins, sourceType: "audio" });
  } else if (source_type === "recording" || studySource === "recording") {
    requiredCredits = calculateRequiredCredits("recording", { durationMinutes: durMins, sourceType: "recording" });
  } else {
    requiredCredits = calculateRequiredCredits("notes", { videoDurationMinutes, sourceType: "youtube" });
  }

  if (userId.startsWith("guest-session-")) {
    return res.status(401).json({ 
      error: "AUTH_REQUIRED", 
      message: "Please sign in or register to generate study materials." 
    });
  }

  const remainingCredits = await getUserCredits(userId, req);

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  const resolvedNotesMode = (notesMode === "FAST_HTML") ? "FAST_HTML" : "PREMIUM_AI";
  // Primary lock: idempotencyKey if supplied, otherwise composite key of user + source + notesType + mode
  const lockKey = idempotencyKey 
    ? `idemp_${userId}_${idempotencyKey}` 
    : `${userId}_${videoId}_${notesType}_${resolvedNotesMode}`;

  if (activePromises.has(lockKey)) {
    console.log("PROCESSING_LOCK_REUSED", lockKey);
    console.log("DUPLICATE_GENERATION_BLOCKED");
    try {
      const result = await activePromises.get(lockKey);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Active process halted." });
    }
  }

  // Processing lock check (activeJobs)
  const jobs = serverDb.getActiveJobs();
  const existingJob = jobs.find(j => 
    j.status !== 'Failed' && (
      (idempotencyKey && (j as any).idempotencyKey === idempotencyKey) ||
      (
        j.userId === userId && 
        j.videoId === videoId && 
        j.notesType === notesType && 
        (j.notesMode || "PREMIUM_AI") === resolvedNotesMode &&
        j.status !== 'Completed'
      )
    )
  );

  if (existingJob) {
    console.log("PROCESSING_LOCK_REUSED", existingJob.id);
    console.log("SAME_JOB_REUSED");
    console.log("DUPLICATE_GENERATION_BLOCKED");

    if (existingJob.noteId) {
      const existingNote = serverDb.getNotes().find(n => n.id === existingJob.noteId || (n as any).generationId === existingJob.id);
      if (existingNote) {
        return res.json({ success: true, note: existingNote });
      }
    }

    if (activePromises.has(lockKey)) {
      try {
        const result = await activePromises.get(lockKey);
        return res.json(result);
      } catch (err: any) {
        return res.status(500).json({ error: err.message || "Active process halted." });
      }
    }

    // Wait safely for existing running pipeline to finish
    let pollCount = 0;
    while (pollCount < 30) {
      await new Promise(r => setTimeout(r, 1000));
      pollCount++;
      const currentJobs = serverDb.getActiveJobs();
      const current = currentJobs.find(j => j.id === existingJob.id);
      if (current?.status === 'Completed' && current.noteId) {
        const finishedNote = serverDb.getNotes().find(n => n.id === current.noteId || (n as any).generationId === current.id);
        if (finishedNote) {
          return res.json({ success: true, note: finishedNote });
        }
      }
      if (current?.status === 'Failed') {
        return res.status(500).json({ error: current.error || "Generation failed." });
      }
    }

    return res.json({
      success: true,
      jobId: existingJob.id,
      status: existingJob.status,
      message: "Generation is currently in progress."
    });
  }

  // Brand-new unique generationId & activeJob
  console.log("PROCESSING_LOCK_CREATED", lockKey);

  const isYoutubeSource = Boolean(!finalExtractedText && youtubeUrl && youtubeUrl !== 'text-source');
  const resolvedInitialTitle = isYoutubeSource && finalVideoTitle && finalVideoTitle !== 'YouTube Lecture' && finalVideoTitle !== 'YouTube Video Lecture' && finalVideoTitle !== 'Study Notes'
    ? finalVideoTitle
    : (isFileSource ? cleanTitleFromFilename(file_name || videoTitle) : (source_name && !isUrlOrLinkString(source_name) && source_name !== 'YouTube Lecture' ? source_name : finalVideoTitle || 'Study Notes'));

  const newJob: ActiveJob = {
    id: "gen-" + generateId(),
    userId,
    videoId,
    notesType,
    youtubeUrl: youtubeUrl || "text-source",
    videoTitle: resolvedInitialTitle,
    language,
    customLanguageText,
    status: 'Pending',
    statusText: 'Initializing generator thread...',
    progress: 5,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    notesMode: resolvedNotesMode,
    videoDurationMinutes,
    requiredCredits,
    extractedText: finalExtractedText,
    studySource,
    source_type,
    source_name: resolvedInitialTitle,
    file_name,
    mime_type,
    audio_duration
  };
  (newJob as any).idempotencyKey = idempotencyKey || undefined;

  addJobToDb(newJob);

  let resolvePromise: any;
  let rejectPromise: any;
  const placeholderPromise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });
  activePromises.set(lockKey, placeholderPromise);

  const runPromise = runGenerationPipelineForJob(newJob, req);
  runPromise.then(resolvePromise, rejectPromise).finally(() => {
    activePromises.delete(lockKey);
  });

  try {
    // Wait up to 45s synchronously for instant UX; if queued under heavy load,
    // return HTTP 202 + jobId so proxies never 504-timeout and clients can poll seamlessly.
    const SOFT_HTTP_WAIT_MS = 45_000;
    let softTimer: NodeJS.Timeout | undefined;
    const softWaitResult = await Promise.race([
      placeholderPromise.then((result) => ({ kind: 'done' as const, result })),
      new Promise<{ kind: 'pending' }>((resolve) => {
        softTimer = setTimeout(() => resolve({ kind: 'pending' }), SOFT_HTTP_WAIT_MS);
      })
    ]);
    if (softTimer) clearTimeout(softTimer);

    if (softWaitResult.kind === 'pending') {
      const latestJob = serverDb.getActiveJobs().find(j => j.id === newJob.id) || newJob;
      return res.status(202).json({
        success: true,
        queued: true,
        jobId: newJob.id,
        status: latestJob.status,
        progress: latestJob.progress,
        statusText: latestJob.statusText || "Queued for AI generation..."
      });
    }

    return res.json(softWaitResult.result);
  } catch (err: any) {
    const classified = classifyError(err);
    return res.status(classified.statusCode).json({ 
      error: classified.error,
      errorCode: classified.errorCode,
      message: classified.error
    });
  }
}

app.post(["/api/notes/create", "/api/notes/generate"], handleCreateOrGenerateNote);

app.get("/api/notes/jobs/:jobId", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const jobId = String(req.params.jobId || "").trim();
  const job = serverDb.getActiveJobs().find(j => j.id === jobId);
  if (!job) {
    return res.status(404).json({ error: "Generation job not found" });
  }
  if (job.userId !== userId) {
    return res.status(403).json({ error: "Forbidden" });
  }

  if (job.status === "Completed" && job.noteId) {
    let finishedNote: any = serverDb.getNotes().find(n => n.id === job.noteId || (n as any).generationId === job.id);
    if (!finishedNote && USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const noteUuid = toUuid(job.noteId);
        const { data: dbNote } = await client.from("notes").select("*").or(`id.eq.${job.noteId},id.eq.${noteUuid}`).maybeSingle();
        if (dbNote) finishedNote = mapSupabaseNoteToLocal(dbNote);
      } catch {}
    }
    if (finishedNote) {
      return res.json({
        success: true,
        jobId: job.id,
        status: job.status,
        progress: 100,
        statusText: job.statusText || "Completed",
        note: finishedNote
      });
    }
  }

  if (job.status === "Failed") {
    return res.status(500).json({
      success: false,
      jobId: job.id,
      status: "Failed",
      error: job.error || "Generation failed."
    });
  }

  return res.json({
    success: true,
    queued: true,
    jobId: job.id,
    status: job.status,
    progress: job.progress ?? 15,
    statusText: job.statusText || "Generating notes..."
  });
});

app.get("/api/ai/queue-stats", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  const caller = serverDb.getUsers().find(u => u.id === userId);
  if (!caller || (caller.role !== 'admin' && (caller as any).role !== 'super_admin' && (caller as any).roleType !== 'super_admin')) {
    return res.status(403).json({ error: "Admin access required" });
  }
  return res.json({ success: true, ...getAiRuntimeStats() });
});

app.get("/api/notes/list", async (req, res) => {
  const userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    console.log("SUPABASE_NOTE_FETCH_STARTED");
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const [nRes, fRes, fiRes] = await Promise.all([
        client
          .from("notes")
          .select("*")
          .or(`user_id.eq.${userId},user_id.eq.${userUuid}`)
          .eq("is_deleted", false)
          .order("created_at", { ascending: false }),
        client.from("folders").select("id, name").or(`user_id.eq.${userId},user_id.eq.${userUuid}`),
        client.from("folder_items").select("folder_id, content_id").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("content_type", "note")
      ]);

      if (nRes.error) {
        console.error("SUPABASE_NOTE_FETCH_FAILED", nRes.error);
        return res.status(500).json({ error: "Database error fetching notes" });
      }

      const folderNameMap = new Map<string, string>();
      if (fRes.data) {
        fRes.data.forEach((f: any) => folderNameMap.set(f.id, f.name));
      }

      const noteFolderMap = new Map<string, { folderId: string; folderName: string }>();
      if (fiRes.data) {
        fiRes.data.forEach((fi: any) => {
          const fName = folderNameMap.get(fi.folder_id) || "Folder";
          noteFolderMap.set(fi.content_id, { folderId: fi.folder_id, folderName: fName });
        });
      }

      console.log("SUPABASE_NOTE_FETCH_SUCCESS");
      const includeInstitute = req.query.includeInstitute === "true";
      const mappedNotes = (nRes.data || [])
        .map((dbNote: any) => {
          const local = mapSupabaseNoteToLocal(dbNote);
          const folderAssignment = noteFolderMap.get(local.id) || noteFolderMap.get(dbNote.id);
          if (folderAssignment) {
            (local as any).folderId = folderAssignment.folderId;
            (local as any).folderName = folderAssignment.folderName;
          }
          return local;
        })
        .filter((n: any) => includeInstitute || (!n.isInstituteNote && !String(n.id || "").startsWith("inst-note-")));
      const totalGenerations = mappedNotes.length;
      return res.json({ notes: mappedNotes, totalGenerations });
    } catch (err) {
      console.error("SUPABASE_NOTE_FETCH_FAILED", err);
      return res.status(500).json({ error: "Exception fetching notes from database" });
    }
  } else {
    const folderNameMap = new Map<string, string>();
    serverDb.getFolders().filter(f => f.userId === userId).forEach(f => folderNameMap.set(f.id, f.name));
    
    const noteFolderMap = new Map<string, { folderId: string; folderName: string }>();
    serverDb.getFolderItems().filter(i => i.userId === userId && i.contentType === 'note').forEach(i => {
      const fName = folderNameMap.get(i.folderId) || "Folder";
      noteFolderMap.set(i.contentId, { folderId: i.folderId, folderName: fName });
    });

    const includeInstitute = req.query.includeInstitute === "true";
    const userNotes = serverDb.getNotes().filter(n =>
      n.userId === userId &&
      !n.isDeleted &&
      !n.isTestRender &&
      (includeInstitute || (!n.isInstituteNote && !String(n.id || "").startsWith("inst-note-")))
    ).map(n => {
      const folderAssignment = noteFolderMap.get(n.id);
      return {
        ...n,
        folderId: folderAssignment?.folderId,
        folderName: folderAssignment?.folderName
      };
    });
    const totalGenerations = userNotes.length;
    res.json({ notes: userNotes, totalGenerations });
  }
});

app.post("/api/notes/update", async (req, res) => {
  const userId = await getAuthUserId(req);

  const { id, title, notesText } = req.body;

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const noteUuid = toUuid(id);
      const { error } = await client
        .from("notes")
        .update({ title, pass1_content: notesText })
        .or(`id.eq.${id},id.eq.${noteUuid}`)
        .or(`user_id.eq.${userId},user_id.eq.${userUuid}`);

      if (error) {
        console.error("Supabase note update failed:", error);
        return res.status(500).json({ error: "Failed to update note in database" });
      }
    } catch (err) {
      console.error("Exception in Supabase note update:", err);
      return res.status(500).json({ error: "Database error during note update" });
    }
  }

  // Local fallback / sync
  const notes = serverDb.getNotes();
  const index = notes.findIndex(n => n.id === id && n.userId === userId);
  
  if (index !== -1) {
    notes[index].title = title;
    notes[index].notesText = notesText;
    serverDb.setNotes(notes);
  } else if (!USE_SUPABASE || userId.startsWith("guest-session-")) {
    return res.status(404).json({ error: "Note not found or access denied" });
  }

  res.json({ success: true, id, title, notesText });
});

app.delete("/api/notes/delete", async (req, res) => {
  const token = req.headers.authorization?.split(" ")[1] || "";
  let userId = await resolveUserIdFromToken(token);

  const { id } = req.body;

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from("notes")
        .update({ is_deleted: true })
        .eq("id", id)
        .eq("user_id", userId);

      if (error) {
        console.error("Supabase note delete failed:", error);
      }
    } catch (err) {
      console.error("Exception in Supabase note delete:", err);
    }
  }

  // Local fallback
  const notes = serverDb.getNotes();
  const index = notes.findIndex(n => n.id === id && n.userId === userId);
  
  if (index !== -1) {
    notes[index].isDeleted = true;
    notes[index].deletedAt = new Date().toISOString();
    serverDb.setNotes(notes);
  } else if (!USE_SUPABASE || userId.startsWith("guest-session-")) {
    return res.status(404).json({ error: "Note not found or access denied" });
  }

  console.log("NOTE_DELETED_NO_CREDIT_CHANGE");
  console.log("USAGE_COUNTER_PRESERVED");
  console.log("DELETE_ARCHIVE_SUCCESS");
  res.json({ success: true });
});

// Explicit trigger endpoint: Generates handwritten notes on-demand ONLY when user clicks "Generate Now"
app.post("/api/notes/generate-handwritten", async (req, res) => {
  try {
    const userId = await getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { noteId } = req.body;
    if (!noteId) {
      return res.status(400).json({ error: "noteId is required" });
    }

    console.log(`[HANDWRITTEN PHASE 2 START]\nnoteId=${noteId}`);

    let note: Note | undefined = undefined;
    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        const { data: dbNote } = await client
          .from("notes")
          .select("*")
          .eq("id", noteId)
          .maybeSingle();
        if (dbNote) {
          note = mapSupabaseNoteToLocal(dbNote);
        }
      } catch (err) {
        console.error("Supabase note lookup error for handwritten generation:", err);
      }
    }

    if (!note) {
      const notes = serverDb.getNotes();
      note = notes.find(n => n.id === noteId);
      if (!note && process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
        try {
          const dbPath = path.join(process.cwd(), 'data', 'db.json');
          if (fs.existsSync(dbPath)) {
            const raw = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
            if (raw && raw.notes) {
              const fileNote = raw.notes.find((n: any) => n.id === noteId);
              if (fileNote) {
                note = fileNote;
                notes.push(fileNote);
                serverDb.setNotes(notes);
              }
            }
          }
        } catch (e) {}
      }
    }

    if (!note) {
      return res.status(404).json({ error: "Note not found" });
    }

    const isOwner = note.userId === userId || note.userId === toUuid(userId);
    if (!isOwner && !(await isUserSuperAdmin(userId))) {
      return res.status(403).json({ error: "Forbidden" });
    }

    if (!note.notesText) {
      return res.status(400).json({ error: "Note has no text content to generate handwritten notes from." });
    }

    let handwrittenHtml = "";
    let outputSource = "FAST_HTML_FALLBACK";

    // 1. Primary: Generate authentic realistic handwritten study notes using AI
    try {
      console.log(`[HANDWRITTEN] AI generation started for note: "${note.title}"...`);
      const pass2Prompt = `You are an expert AI notes visualizer. Convert the study notes below into ultra-realistic handwritten topper notebook pages.

Visual & Styling Rules:
1. Typography: Use authentic handwriting Google Fonts. Link:
   <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Patrick+Hand&family=Kalam:wght@400;700&display=swap" rel="stylesheet">
   Use font-family: 'Caveat', cursive, sans-serif or 'Kalam', cursive for text.
2. Notebook styling:
   - Paper background: warm cream / lined notebook texture (#fbfbfa) with horizontal ruled lines and a distinct vertical red double margin line on the left.
   - Body ink: Deep royal blue gel pen color (#1e3a8a or #1d4ed8).
   - Headings & Topic titles: Bold dark red marker style (#b91c1c or #991b1b).
   - Highlighting: Fluorescent yellow soft highlighter effects (background: rgba(254, 240, 138, 0.7); padding: 1px 4px; border-radius: 3px; display: inline;) for core formulas, dates, laws, and definitions.
   - Important emphasis: Hand-drawn style borders, rough underlines, or dashed boxes around exam formulas.
3. Content & Structure:
   - Write in clear, structured bullet points and bite-sized notes like a top student's handwritten notebook.
   - Callouts: Include 2-3 callout boxes with dashed borders for "💡 Exam Tip", "⚠️ Common Mistake", or "🧠 Memory Trick".
   - Include neat hand-drawn style HTML/SVG diagrams, flowcharts, or conceptual memory maps where relevant to the topic.
   - Header & Footer: Add "EliteLearnX Toppers Notebook" at the top and page numbers with EliteLearnX branding at the bottom.
4. Accuracy:
   - 100% faithful to the source content. Do NOT invent facts or skip core concepts.

SOURCE CONTENT:
${note.notesText}

CRITICAL FORMATTING INSTRUCTION:
Return ONLY the raw HTML string (starts with <!DOCTYPE html> or <html> or <div> and ends with </html> or </div>). Do NOT wrap in \`\`\`html or markdown fences. Do NOT add any preamble or conversational text.`;

      const aiResponse = await generateContentWithAllFallbacks({
        model: "gemini-3.5-flash-lite",
        contents: pass2Prompt
      });

      let cleaned = (aiResponse.text || "").trim();
      if (cleaned.startsWith("```")) {
        cleaned = cleaned.replace(/^```[a-zA-Z]*\n?/, "").replace(/```$/, "").trim();
      }

      if (cleaned && cleaned.length > 200 && (cleaned.toLowerCase().includes("<html") || cleaned.toLowerCase().includes("<div") || cleaned.toLowerCase().includes("<body") || cleaned.toLowerCase().includes("<section"))) {
        handwrittenHtml = cleaned;
        outputSource = "AI";
        console.log(`[HANDWRITTEN] AI generation succeeded for noteId: ${noteId}. Output source: AI`);
      } else {
        throw new Error("AI response was empty, too short, or missing valid HTML tags.");
      }
    } catch (aiErr: any) {
      console.warn(`[HANDWRITTEN] AI generation failed or unavailable (${aiErr?.message || aiErr}). Falling back to fast HTML generator...`);
      handwrittenHtml = generatePremiumHandwrittenBackupHTML(note.title, note.notesText);
      outputSource = "FAST_HTML_FALLBACK";
    }

    // Ensure all mathematical formulas ($...$, $$...$$) are rendered with beautiful KaTeX typography
    handwrittenHtml = renderMathInHtml(handwrittenHtml);
    note.handwrittenText = handwrittenHtml;

    // Persist to Supabase if configured
    if (USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        const { error: sbErr } = await client
          .from("notes")
          .update({ pass2_content: handwrittenHtml })
          .eq("id", noteId);
        if (sbErr) {
          console.warn("Supabase update error on pass2_content, attempting fallback update:", sbErr.message);
          await client
            .from("notes")
            .update({ handwritten_text: handwrittenHtml })
            .eq("id", noteId);
        }
      } catch (err) {
        console.error("Failed to persist handwritten note to Supabase:", err);
      }
    }

    // Persist to local serverDb
    try {
      const notes = serverDb.getNotes();
      const idx = notes.findIndex(n => n.id === noteId);
      if (idx >= 0) {
        notes[idx].handwrittenText = handwrittenHtml;
        serverDb.setNotes(notes);
      } else {
        notes.push({ ...note, handwrittenText: handwrittenHtml });
        serverDb.setNotes(notes);
      }
    } catch (err) {
      console.error("Failed to persist handwritten note to serverDb:", err);
    }

    console.log(`[HANDWRITTEN_GENERATED] Successfully generated and persisted handwritten notes for noteId: ${noteId}`);
    console.log(`[HANDWRITTEN PHASE 2 COMPLETE]\nnoteId=${noteId}`);

    return res.json({
      success: true,
      noteId,
      handwrittenText: handwrittenHtml,
      outputSource
    });
  } catch (error: any) {
    console.log(`[HANDWRITTEN PHASE 2 FAILED]`);
    console.error("Error in /api/notes/generate-handwritten:", error);
    return res.status(500).json({ error: error.message || "Failed to generate handwritten note" });
  }
});

// Serve premium PDF/scanned topper download pages with customized layouts and print utilities
app.get("/api/notes/download/:id/:type", async (req, res) => {
  const { id, type } = req.params;
  let note: Note | undefined = undefined;

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbNote, error } = await client
        .from("notes")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (dbNote && !error) {
        note = mapSupabaseNoteToLocal(dbNote);
      }
    } catch (err) {
      console.error("Exception fetching note for download from Supabase:", err);
    }
  }

  if (!note) {
    const notes = serverDb.getNotes();
    note = notes.find(n => n.id === id);
    if (!note && process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
      try {
        const dbPath = path.join(process.cwd(), 'data', 'db.json');
        if (fs.existsSync(dbPath)) {
          const raw = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
          if (raw && raw.notes) {
            const fileNote = raw.notes.find((n: any) => n.id === id);
            if (fileNote) {
              note = fileNote;
              notes.push(fileNote);
              serverDb.setNotes(notes);
            }
          }
        }
      } catch (e) {}
    }
  }

  if (!note) {
    return res.status(404).send("<h1>Error is loading: Notes compilation not found.</h1>");
  }

  if (!note.isPublic || note.isDeleted) {
    const userId = await getAuthUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    const isOwner = note.userId === userId || note.userId === toUuid(userId);
    if (!isOwner && !(await isUserSuperAdmin(userId))) {
      return res.status(403).json({ error: "Forbidden" });
    }
  }

  // Setup downloadable page template
  let finalHtml = "";

  if (type === "handwritten") {
    // 1. If note does not have handwrittenText in its object, check serverDb and data/db.json
    if (!note.handwrittenText) {
      const localNote = serverDb.getNotes().find(n => n.id === id);
      if (localNote && localNote.handwrittenText) {
        note.handwrittenText = localNote.handwrittenText;
      } else if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
        try {
          const dbPath = path.join(process.cwd(), 'data', 'db.json');
          if (fs.existsSync(dbPath)) {
            const raw = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
            if (raw && raw.notes) {
              const fileNote = raw.notes.find((n: any) => n.id === id);
              if (fileNote && fileNote.handwrittenText) {
                note.handwrittenText = fileNote.handwrittenText;
              }
            }
          }
        } catch (e) {}
      }
    }

    // 2. If still not present, but note.notesText is present, dynamically synthesize it so the student never gets an error screen
    if (!note.handwrittenText && note.notesText) {
      console.log(`[HANDWRITTEN AUTO-HEAL] Generating handwritten notes on demand for noteId: ${id}`);
      let handwrittenHtml = generatePremiumHandwrittenBackupHTML(note.title, note.notesText);
      handwrittenHtml = renderMathInHtml(handwrittenHtml);
      note.handwrittenText = handwrittenHtml;

      if (USE_SUPABASE) {
        try {
          const client = supabaseAdmin || supabase;
          await client.from("notes").update({ pass2_content: handwrittenHtml }).eq("id", id);
        } catch (e) {}
      }

      try {
        const notes = serverDb.getNotes();
        const idx = notes.findIndex(n => n.id === id);
        if (idx >= 0) {
          notes[idx].handwrittenText = handwrittenHtml;
          serverDb.setNotes(notes);
        } else {
          notes.push(note);
          serverDb.setNotes(notes);
        }
        if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
          const dbPath = path.join(process.cwd(), 'data', 'db.json');
          if (fs.existsSync(dbPath)) {
            const raw = JSON.parse(fs.readFileSync(dbPath, 'utf-8'));
            if (raw && Array.isArray(raw.notes)) {
              const fIdx = raw.notes.findIndex((n: any) => n.id === id);
              if (fIdx >= 0) {
                raw.notes[fIdx].handwrittenText = handwrittenHtml;
              } else {
                raw.notes.push(note);
              }
              fs.writeFileSync(dbPath, JSON.stringify(raw, null, 2));
            }
          }
        }
      } catch (e) {}
    }

    if (!note.handwrittenText) {
      return res.status(404).send(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <title>Handwritten Notes Not Found</title>
          <style>
            body { background: #0e111a; color: #cbd5e1; font-family: system-ui, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; text-align: center; }
            .card { background: #141724; border: 1px solid #1f2538; padding: 32px; border-radius: 16px; max-width: 440px; }
            h2 { color: #f8fafc; font-size: 18px; margin-bottom: 8px; }
            p { color: #94a3b8; font-size: 13px; line-height: 1.5; }
          </style>
        </head>
        <body>
          <div class="card">
            <h2>Handwritten Notes Not Generated Yet</h2>
            <p>Handwritten notes for this study topic have not been generated yet. Open the note in your workspace and click "Generate Now" to create topper replica notes.</p>
          </div>
        </body>
        </html>
      `);
    }

    // If the handwrittenText is already a full HTML document (e.g. from our premium generator), return it directly to avoid double-wrapping!
    if (note.handwrittenText && (note.handwrittenText.trim().startsWith("<!DOCTYPE") || note.handwrittenText.trim().startsWith("<html") || note.handwrittenText.includes("app-shell") || note.handwrittenText.includes("class=\"book\""))) {
      return res.send(renderMathInHtml(note.handwrittenText));
    }

    finalHtml = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Topper Handwritten Notebook - ${note.title}</title>
        <link href="https://fonts.googleapis.com/css2?family=Caveat:wght@400;700&family=Architects+Daughter&family=Gochi+Hand&display=swap" rel="stylesheet">
        <style>
          body {
            background: #111827;
            font-family: 'Inter', system-ui, sans-serif;
            color: #f3f4f6;
            margin: 0;
            padding: 20px;
            display: flex;
            flex-direction: column;
            align-items: center;
          }
          .download-header {
            max-width: 800px;
            width: 100%;
            margin-bottom: 20px;
            background: rgba(31, 41, 55, 0.8);
            padding: 15px;
            border-radius: 8px;
            border: 1px solid #4b5563;
            display: flex;
            justify-content: space-between;
            align-items: center;
            box-sizing: border-box;
          }
          .btn-print {
            background-color: #8b5cf6;
            color: white;
            border: none;
            padding: 10px 18px;
            border-radius: 6px;
            font-weight: 600;
            cursor: pointer;
            box-shadow: 0 4px 6px rgba(139, 92, 246, 0.2);
          }
          .btn-print:hover {
            background-color: #7c3aed;
          }
          .notebook-holder {
            max-width: 800px;
            width: 100%;
            background-color: #fefadb; /* premium vintage offline paper shade */
            border-radius: 12px;
            color: #111827;
            padding: 40px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.4);
            border-left: 20px solid #8b5cf6; /* premium binder ring border */
            position: relative;
            box-sizing: border-box;
          }
          .handwritten-page {
            font-family: 'Caveat', cursive, sans-serif;
            font-size: 20px;
            line-height: 28px;
            background-image: linear-gradient(#e5e7eb 1px, transparent 1px);
            background-size: 100% 28px;
            position: relative;
            padding-left: 50px;
          }
          .handwritten-page::before {
            content: '';
            position: absolute;
            left: 40px;
            top: 0;
            bottom: 0;
            width: 2px;
            background-color: #f87171; /* solid red left margin coordinate */
          }
          .heading-red {
            font-family: 'Architects Daughter', cursive;
            color: #dc2626;
            font-size: 24px;
            font-weight: bold;
            margin-top: 15px;
            margin-bottom: 10px;
          }
          .body-blue, .bullet-list {
            color: #0b4cbc;
            margin-bottom: 12px;
          }
          .highlight {
            background-color: #fef08a;
            padding: 2px 4px;
            border-radius: 2px;
          }
          .tip-box {
            background-color: rgba(139, 92, 246, 0.15);
            border: 2px dashed #8b5cf6;
            padding: 12px;
            border-radius: 6px;
            margin: 15px 0;
          }
          .elite-branding {
            margin-top: 30px;
            border-top: 1px dashed #d1d5db;
            padding-top: 15px;
            color: #6b7280;
            font-size: 14px;
            font-family: sans-serif;
            display: flex;
            justify-content: space-between;
          }
          @media (max-width: 640px) {
            body {
              padding: 10px;
            }
            .download-header {
              padding: 10px;
              flex-direction: column;
              gap: 10px;
              align-items: stretch;
              text-align: center;
            }
            .notebook-holder {
              padding: 20px;
              border-left-width: 10px;
            }
            .handwritten-page {
              padding-left: 30px;
              font-size: 16px;
              line-height: 24px;
              background-size: 100% 24px;
            }
            .handwritten-page::before {
              left: 20px;
            }
            .heading-red {
              font-size: 20px;
            }
          }
          @media print {
            body {
              background: white;
              color: black;
              padding: 0;
            }
            .download-header { display: none; }
            .notebook-holder {
              box-shadow: none;
              border-radius: 0;
            }
          }
        </style>
      </head>
      <body>
        <div class="download-header">
          <div>
            <h3 style="margin: 0; color: white;">EliteLearnX AI Handwritten Pack</h3>
            <span style="font-size: 12px; color: #9ca3af;">Scanned interactive replica - Topper Study Material</span>
          </div>
          <button onclick="window.print()" class="btn-print">Save / Print PDF</button>
        </div>
        <div class="notebook-holder">
          ${note.handwrittenText || `<h3>Handwritten Conversion compiling... Check back in seconds.</h3>`}
          <div class="elite-branding">
            <span>EliteLearnX Study Hub ID: ${note.id}</span>
            <span>https://elitelearnx-notes.ai</span>
          </div>
        </div>
      </body>
      </html>
    `;
  } else {
    // Normal markdown structure in beautiful study folder layout
    const formatAcademicMarkdown = (md: string): string => {
      if (!md) return "<p>Notes content loading...</p>";
      const lines = md.split("\n");
      const out: string[] = [];
      let inList = false;
      const inlineFormat = (s: string) =>
        s
          .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
          .replace(/`([^`]+)`/g, "<code>$1</code>")
          .replace(/\*(.+?)\*/g, "<em>$1</em>");

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
          if (inList) {
            out.push("</ul>");
            inList = false;
          }
          continue;
        }
        if (/^#{1,4}\s+/.test(line)) {
          if (inList) {
            out.push("</ul>");
            inList = false;
          }
          const level = Math.min(4, (line.match(/^#+/) || ["#"])[0].length);
          const text = inlineFormat(line.replace(/^#+\s+/, ""));
          out.push(`<h${level}>${text}</h${level}>`);
        } else if (/^[-*•]\s+/.test(line)) {
          if (!inList) {
            out.push("<ul>");
            inList = true;
          }
          out.push(`<li>${inlineFormat(line.replace(/^[-*•]\s+/, ""))}</li>`);
        } else if (/^>\s*/.test(line)) {
          if (inList) {
            out.push("</ul>");
            inList = false;
          }
          out.push(`<blockquote style="border-left:3px solid #8b5cf6;padding-left:12px;margin:12px 0;color:#cbd5e1;">${inlineFormat(line.replace(/^>\s*/, ""))}</blockquote>`);
        } else {
          if (inList) {
            out.push("</ul>");
            inList = false;
          }
          out.push(`<p>${inlineFormat(line)}</p>`);
        }
      }
      if (inList) out.push("</ul>");
      return renderMathInHtml(out.join("\n"));
    };

    const resourceLine = note.youtubeUrl
      ? `<p><strong>Resource URL:</strong> ${note.youtubeUrl}</p>`
      : "";

    finalHtml = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Syllabus Study Notes - ${note.title}</title>
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css" crossorigin="anonymous">
        <style>
          body {
            background: #111827;
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            color: #e5e7eb;
            margin: 0;
            padding: 20px;
            display: flex;
            flex-direction: column;
            align-items: center;
          }
          .download-header {
            max-width: 800px;
            width: 100%;
            margin-bottom: 20px;
            background: rgba(31, 41, 55, 0.8);
            padding: 15px;
            border-radius: 8px;
            border: 1px solid #4b5563;
            display: flex;
            justify-content: space-between;
            align-items: center;
            box-sizing: border-box;
          }
          .btn-print {
            background-color: #8b5cf6;
            color: white;
            border: none;
            padding: 10px 18px;
            border-radius: 6px;
            font-weight: 600;
            cursor: pointer;
          }
          .notes-container {
            max-width: 800px;
            width: 100%;
            background: #1f2937;
            border-radius: 12px;
            padding: 40px;
            box-shadow: 0 10px 25px rgba(0,0,0,0.3);
            border: 1px solid #374151;
            box-sizing: border-box;
          }
          h1, h2, h3, h4 { color: #f3f4f6; margin-top: 20px; margin-bottom: 8px; }
          p, li { line-height: 1.7; color: #d1d5db; }
          ul { padding-left: 22px; margin: 8px 0 14px; }
          pre, code {
            background: #111827;
            padding: 3px 8px;
            border-radius: 6px;
            color: #38bdf8;
          }
          @media print {
            body {
              background: white;
              color: black;
              padding: 0;
            }
            .download-header { display: none; }
            .notes-container {
              background: white;
              color: black;
              box-shadow: none;
              border: none;
            }
            h1, h2, h3, h4 { color: black; }
            p, li, strong, blockquote { color: #1f2937 !important; }
          }
        </style>
      </head>
      <body>
        <div class="download-header">
          <div>
            <h3 style="margin: 0; color: white;">EliteLearnX Academic Study Pack</h3>
            <span style="font-size: 12px; color: #9ca3af;">Primary study notes ready for examination prep</span>
          </div>
          <button onclick="window.print()" class="btn-print">Save / Print PDF</button>
        </div>
        <div class="notes-container">
          <h2>${note.title}</h2>
          ${resourceLine}
          <hr style="border-color: #374151;">
          <div style="font-size: 16px;">
            ${formatAcademicMarkdown(note.notesText || "")}
          </div>
          <div style="margin-top: 40px; border-top: 1px solid #374151; padding-top: 20px; text-align: center; color: #9ca3af; font-size: 12px;">
            EliteLearnX AI Notes SaaS • All Rights Reserved.
          </div>
        </div>
      </body>
      </html>
    `;
  }

  res.send(finalHtml);
});

function recoverUnfinishedJobs() {
  try {
    const jobs = serverDb.getActiveJobs();
    const unfinished = jobs.filter(j => j.status !== 'Completed' && j.status !== 'Failed');
    
    for (const job of unfinished) {
      console.log("JOB_RECOVERED_AFTER_RESTART", job.id);
      
      const createdAtTime = new Date(job.createdAt).getTime();
      // If it has been over 2 hours, clean it up as stale
      if (Date.now() - createdAtTime > 2 * 60 * 60 * 1000) {
        job.status = 'Failed';
        job.error = "Stale processing job cleared";
        console.log("STALE_JOB_CLEANED", job.id);
        updateJobInDb(job);
        continue;
      }

      // Re-run the job pipeline in the background so it completes resumed
      const mockReq = {
        headers: {
          'x-forwarded-for': '127.0.0.1',
          'user-agent': 'EliteLearnX_Server_WarmRecovery',
          'x-guest-fingerprint': 'recovery'
        },
        ip: '127.0.0.1'
      };
      
      const lockKey = `${job.userId}_${job.videoId}_${job.notesType}`;
      const runPromise = runGenerationPipelineForJob(job, mockReq);
      activePromises.set(lockKey, runPromise);
      runPromise.catch((err: any) => {
        console.error(`[Start-up Recovery Run Fail] Job failed: ${job.id}`, err);
      });
    }
  } catch (err) {
    console.warn("[Start-up Recovery Warning] Failed to run recoverUnfinishedJobs:", err);
  }
}

  return {
    handleCreateOrGenerateNote,
    recoverUnfinishedJobs
  };
}
