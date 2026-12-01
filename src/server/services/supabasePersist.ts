import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import { extractVideoId } from "./youtubeService";
import type { ActiveJob, Coupon, FlashcardSet, MindMap, Note, Plan, Quiz, SummaryAudit } from "../../types";

export interface SupabasePersistDeps {
  useSupabase: boolean;
  generateId: () => string;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
}

export function createSupabasePersist(deps: SupabasePersistDeps) {
  const { useSupabase: USE_SUPABASE, generateId, ensureUserInSupabase } = deps;

function addJobToDb(job: ActiveJob) {
  const jobs = serverDb.getActiveJobs();
  jobs.push(job);
  serverDb.setActiveJobs(jobs);
}

function updateJobInDb(job: ActiveJob) {
  const jobs = serverDb.getActiveJobs();
  const idx = jobs.findIndex(j => j.id === job.id);
  if (idx !== -1) {
    jobs[idx] = { ...job, updatedAt: new Date().toISOString() };
    serverDb.setActiveJobs(jobs);
  }
}

function mapSupabaseNoteToLocal(dbNote: any): Note {
  let videoId = "";
  if (dbNote.youtube_url) {
    videoId = extractVideoId(dbNote.youtube_url);
  }

  return {
    id: dbNote.id,
    userId: dbNote.user_id,
    title: dbNote.title || "YouTube Video Notes",
    youtubeUrl: dbNote.youtube_url || "",
    videoId: videoId,
    thumbnail: videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : "",
    date: dbNote.created_at || new Date().toISOString(),
    language: dbNote.language || "English",
    notesType: "Detailed Notes",
    notesText: dbNote.pass1_content || dbNote.notes_text || dbNote.notesText || "",
    handwrittenText: dbNote.pass2_content || dbNote.handwritten_text || dbNote.handwrittenText || "",
    transcriptText: dbNote.transcript || dbNote.transcript_text || dbNote.transcriptText || "",
    isDeleted: dbNote.is_deleted || false,
    isPublic: dbNote.is_public || false,
    shareSlug: dbNote.share_id || "",
    notesMode: "PREMIUM_AI",
    usedPass1: true,
    usedPass2: !!(dbNote.pass2_content || dbNote.handwritten_text || dbNote.handwrittenText),
    isTestRender: false
  };
}

async function saveNoteToSupabase(noteData: Note): Promise<string | null> {
  if (!USE_SUPABASE) return null;
  if (noteData.userId.startsWith("guest-session-")) {
    console.log("Supabase note save skipped for guest user session:", noteData.userId);
    return null;
  }

  console.log("SUPABASE_NOTE_SAVE_STARTED");
  const client = supabaseAdmin || supabase;
  
  const payload = {
    user_id: noteData.userId,
    youtube_url: noteData.youtubeUrl,
    title: noteData.title,
    transcript: noteData.transcriptText,
    pass1_content: noteData.notesText,
    pass2_content: noteData.handwrittenText,
    language: noteData.language,
    created_at: noteData.date || new Date().toISOString(),
    is_deleted: !!noteData.isDeleted,
    is_public: !!noteData.isPublic,
    share_id: noteData.shareSlug || null
  };

  console.log("SUPABASE_NOTE_SAVE_PAYLOAD", payload);

  try {
    const { data, error } = await client
      .from("notes")
      .insert(payload)
      .select("id")
      .single();

    if (error) {
      console.error("SUPABASE_NOTE_SAVE_FAILED", error);
      return null;
    }

    console.log("SUPABASE_NOTE_SAVE_SUCCESS");
    return data?.id || null;
  } catch (err) {
    console.error("SUPABASE_NOTE_SAVE_FAILED", err);
    return null;
  }
}

function mapSupabaseSummaryAuditToLocal(dbAudit: any): SummaryAudit {
  const isAiUnavailable = dbAudit.ai_available === false || dbAudit.ai_provider_used === 'Logic Engine' || dbAudit.ai_available === 'false';
  
  // Map mastered concepts or strong topics
  let masteredList = [];
  if (dbAudit.mastered_concepts) {
    masteredList = typeof dbAudit.mastered_concepts === 'string' ? JSON.parse(dbAudit.mastered_concepts) : dbAudit.mastered_concepts;
  } else if (dbAudit.strong_topics) {
    const strongArr = typeof dbAudit.strong_topics === 'string' ? JSON.parse(dbAudit.strong_topics) : dbAudit.strong_topics;
    if (Array.isArray(strongArr)) {
      masteredList = strongArr.map((topic: string) => ({
        concept: topic,
        explanation: "Mastered topic",
        confidence: 85
      }));
    }
  }

  // Map missing concepts
  let missingList = [];
  if (dbAudit.missing_topics) {
    missingList = typeof dbAudit.missing_topics === 'string' ? JSON.parse(dbAudit.missing_topics) : dbAudit.missing_topics;
  } else if (dbAudit.missing_concepts) {
    const missingArr = typeof dbAudit.missing_concepts === 'string' ? JSON.parse(dbAudit.missing_concepts) : dbAudit.missing_concepts;
    if (Array.isArray(missingArr)) {
      missingList = missingArr;
    }
  }

  // Map misconceptions or weak topics
  let misconceptionsList = [];
  if (dbAudit.wrong_topics) {
    misconceptionsList = typeof dbAudit.wrong_topics === 'string' ? JSON.parse(dbAudit.wrong_topics) : dbAudit.wrong_topics;
  } else if (dbAudit.weak_topics) {
    const weakArr = typeof dbAudit.weak_topics === 'string' ? JSON.parse(dbAudit.weak_topics) : dbAudit.weak_topics;
    if (Array.isArray(weakArr)) {
      misconceptionsList = weakArr.map((topic: string) => ({
        incorrectExplanation: topic,
        whyIncorrect: "Weak topic detected during study summary audit",
        correctExplanation: "Please review original note details"
      }));
    }
  }

  return {
    id: dbAudit.id,
    userId: dbAudit.user_id,
    noteId: dbAudit.note_id,
    summaryText: dbAudit.summary_text,
    inputMethod: dbAudit.input_method as 'text' | 'voice',
    overallScore: dbAudit.overall_score,
    conceptAccuracy: dbAudit.concept_accuracy !== undefined ? dbAudit.concept_accuracy : dbAudit.accuracy_score,
    coverage: dbAudit.coverage !== undefined ? dbAudit.coverage : dbAudit.coverage_score,
    memoryRecall: dbAudit.memory_recall !== undefined ? dbAudit.memory_recall : dbAudit.recall_score,
    explanationQuality: dbAudit.explanation_quality !== undefined ? dbAudit.explanation_quality : dbAudit.explanation_score,
    terminologyUsage: dbAudit.terminology_usage !== undefined ? dbAudit.terminology_usage : dbAudit.terminology_score,
    masteredConcepts: masteredList,
    missingConcepts: missingList,
    misconceptions: misconceptionsList,
    strengths: typeof dbAudit.strengths === 'string' ? JSON.parse(dbAudit.strengths) : (dbAudit.strengths || []),
    weaknesses: typeof dbAudit.weaknesses === 'string' ? JSON.parse(dbAudit.weaknesses) : (dbAudit.weaknesses || []),
    opportunities: typeof dbAudit.opportunities === 'string' ? JSON.parse(dbAudit.opportunities) : (dbAudit.opportunities || []),
    threats: typeof dbAudit.threats === 'string' ? JSON.parse(dbAudit.threats) : (dbAudit.threats || []),
    remediationExplanations: typeof dbAudit.remediation_explanations === 'string' ? JSON.parse(dbAudit.remediation_explanations) : (dbAudit.remediation_explanations || []),
    examReadiness: (dbAudit.exam_readiness || 'Average') as 'Excellent' | 'Good' | 'Average' | 'Needs Revision',
    revisionPlan: typeof dbAudit.revision_plan === 'string' ? JSON.parse(dbAudit.revision_plan) : (dbAudit.revision_plan || {}),
    memoryRetention: (dbAudit.memory_retention || 'Good') as 'Excellent' | 'Good' | 'Weak',
    recommendedPractice: typeof dbAudit.recommended_practice === 'string' ? JSON.parse(dbAudit.recommended_practice) : (dbAudit.recommended_practice || []),
    createdAt: dbAudit.created_at || new Date().toISOString(),
    aiUnavailable: isAiUnavailable,
    noteTitle: dbAudit.note_title,
    analysisResult: dbAudit.analysis_result,
    coverageScore: dbAudit.coverage_score,
    accuracyScore: dbAudit.accuracy_score,
    recall_score: dbAudit.recall_score,
    explanation_score: dbAudit.explanation_score,
    terminology_score: dbAudit.terminology_score,
    strong_topics: typeof dbAudit.strong_topics === 'string' ? JSON.parse(dbAudit.strong_topics) : dbAudit.strong_topics,
    weak_topics: typeof dbAudit.weak_topics === 'string' ? JSON.parse(dbAudit.weak_topics) : dbAudit.weak_topics,
    missing_concepts: typeof dbAudit.missing_concepts === 'string' ? JSON.parse(dbAudit.missing_concepts) : dbAudit.missing_concepts,
    ai_provider_used: dbAudit.ai_provider_used,
    ai_available: dbAudit.ai_available
  };
}

async function saveSummaryAuditToSupabase(audit: SummaryAudit): Promise<string | null> {
  if (!USE_SUPABASE) return null;

  console.log("SUPABASE_SUMMARY_AUDIT_SAVE_STARTED");
  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, audit.userId);
  const noteUuid = audit.noteId ? toUuid(audit.noteId) : null;

  const initialPayload: any = {
    user_id: userUuid,
    note_id: noteUuid,
    note_title: audit.noteTitle || "Study Material",
    summary_text: audit.summaryText,
    input_method: audit.inputMethod,
    analysis_result: audit.analysisResult || audit || {},
    
    // Original columns
    concept_accuracy: audit.conceptAccuracy,
    coverage: audit.coverage,
    memory_recall: audit.memoryRecall,
    explanation_quality: audit.explanationQuality,
    terminology_usage: audit.terminologyUsage,
    mastered_concepts: audit.masteredConcepts,
    missing_topics: audit.missingConcepts,
    wrong_topics: audit.misconceptions,
    remediation_explanations: audit.remediationExplanations,
    memory_retention: audit.memoryRetention,
    recommended_practice: audit.recommendedPractice,

    // New columns
    overall_score: audit.overallScore,
    coverage_score: audit.coverage,
    accuracy_score: audit.conceptAccuracy,
    recall_score: audit.memoryRecall,
    explanation_score: audit.explanationQuality,
    terminology_score: audit.terminologyUsage,
    strengths: audit.strengths,
    weaknesses: audit.weaknesses,
    opportunities: audit.opportunities,
    threats: audit.threats,
    strong_topics: audit.strong_topics || (audit.masteredConcepts ? audit.masteredConcepts.map(c => c.concept) : []),
    weak_topics: audit.weak_topics || (audit.misconceptions ? audit.misconceptions.map(c => c.incorrectExplanation) : []),
    missing_concepts: audit.missing_concepts || audit.missingConcepts || [],
    revision_plan: audit.revisionPlan,
    exam_readiness: audit.examReadiness,
    ai_provider_used: audit.ai_provider_used || (audit.aiUnavailable ? 'Logic Engine' : 'NVIDIA'),
    ai_available: audit.ai_available !== undefined ? audit.ai_available : (audit.aiUnavailable ? false : true),
    created_at: audit.createdAt || new Date().toISOString()
  };

  let currentPayload = { ...initialPayload };

  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      const { data, error } = await client
        .from("summary_audits")
        .insert(currentPayload)
        .select("id")
        .maybeSingle();

      if (!error) {
        console.log("SUPABASE_SUMMARY_AUDIT_SAVE_SUCCESS");
        return data?.id || null;
      }

      console.warn(`SUPABASE_SUMMARY_AUDIT_SAVE_WARN (Attempt ${attempt + 1}):`, error.message);
      if (error.code === 'PGRST204' || (error.message && error.message.includes("Could not find the"))) {
        const match = error.message.match(/Could not find the '([^']+)' column/);
        if (match && match[1]) {
          const missingCol = match[1];
          console.warn(`[SummaryAudit] Removing missing column '${missingCol}' from payload and retrying...`);
          delete currentPayload[missingCol];
          continue;
        }
      }

      console.error("SUPABASE_SUMMARY_AUDIT_SAVE_FAILED", error);
      break;
    } catch (err: any) {
      console.error("SUPABASE_SUMMARY_AUDIT_SAVE_EXCEPTION", err);
      break;
    }
  }

  return null;
}

function mapSupabaseQuizToLocal(dbQuiz: any): Quiz {
  let questionsStr = "";
  if (dbQuiz.questions_json) {
    if (typeof dbQuiz.questions_json === "string") {
      questionsStr = dbQuiz.questions_json;
    } else {
      questionsStr = JSON.stringify(dbQuiz.questions_json);
    }
  }

  return {
    id: dbQuiz.id,
    userId: dbQuiz.user_id,
    noteId: dbQuiz.note_id || "standalone",
    title: dbQuiz.title || "Practice Test",
    questionsJson: questionsStr,
    createdAt: dbQuiz.created_at || new Date().toISOString()
  };
}

async function saveQuizToSupabase(userId: string, noteId: string | null, title: string, questions: any[]): Promise<string | null> {
  if (!USE_SUPABASE) return null;

  console.log("SUPABASE_QUIZ_SAVE_STARTED");
  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, userId);
  const formattedNoteId = noteId ? toUuid(noteId) : null;

  const payload = {
    user_id: userUuid,
    note_id: formattedNoteId,
    title: title,
    questions_json: typeof questions === 'string' ? questions : JSON.stringify(questions)
  };

  console.log("SUPABASE_QUIZ_SAVE_PAYLOAD", payload);

  try {
    const { data, error } = await client
      .from("quizzes")
      .insert(payload)
      .select("id")
      .maybeSingle();

    if (error) {
      console.error("SUPABASE_QUIZ_SAVE_FAILED", error);
      return null;
    }

    console.log("SUPABASE_QUIZ_SAVE_SUCCESS");
    return data?.id || null;
  } catch (err) {
    console.error("SUPABASE_QUIZ_SAVE_FAILED", err);
    return null;
  }
}

async function saveQuizAttemptToSupabase(attempt: {
  id: string;
  userId: string;
  quizId: string;
  noteId?: string | null;
  score: number;
  totalQuestions: number;
  answers: any;
  completedAt?: string;
  quizTitle?: string;
  questionsJson?: any;
}): Promise<string> {
  if (!USE_SUPABASE) throw new Error("Supabase is disabled");

  console.log("[Supabase] Saving quiz attempt & score for quiz:", attempt.quizId);
  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, attempt.userId);
  const quizUuid = toUuid(attempt.quizId);
  const attUuid = toUuid(attempt.id);
  const completedAt = attempt.completedAt || new Date().toISOString();
  const accuracy = Math.round((attempt.score / (attempt.totalQuestions || 1)) * 100);

  // 1. Verify noteUuid if provided to avoid FK violation
  let validNoteId: string | null = null;
  if (attempt.noteId) {
    const rawNoteUuid = toUuid(attempt.noteId);
    try {
      const { data: dbNote } = await client.from("notes").select("id").eq("id", rawNoteUuid).maybeSingle();
      if (dbNote) {
        validNoteId = dbNote.id;
      }
    } catch (e) {
      console.warn("[saveQuizAttemptToSupabase] Error checking note existence:", e);
    }
  }

  // 2. Ensure quiz row exists in quizzes table so foreign key constraint quiz_attempts_quiz_id_fkey is satisfied
  try {
    const { data: existingQuiz } = await client
      .from("quizzes")
      .select("id")
      .eq("id", quizUuid)
      .maybeSingle();

    if (!existingQuiz) {
      const localQ = serverDb.getQuizzes().find(q => q.id === attempt.quizId || toUuid(q.id) === quizUuid);
      const qJson = attempt.questionsJson || localQ?.questionsJson || "[]";
      const qTitle = attempt.quizTitle || localQ?.title || "Study Quiz";

      const { error: quizInsertErr } = await client
        .from("quizzes")
        .insert({
          id: quizUuid,
          user_id: userUuid,
          note_id: validNoteId,
          title: qTitle,
          questions_json: typeof qJson === "string" ? qJson : JSON.stringify(qJson),
          score: attempt.score,
          accuracy: accuracy,
          last_attempted_at: completedAt,
          created_at: completedAt,
          updated_at: completedAt
        });

      if (quizInsertErr) {
        console.warn("[saveQuizAttemptToSupabase] Error ensuring quiz in quizzes table:", quizInsertErr);
      }
    } else {
      await client
        .from("quizzes")
        .update({
          score: attempt.score,
          accuracy: accuracy,
          last_attempted_at: completedAt,
          updated_at: completedAt
        })
        .eq("id", quizUuid);
    }
  } catch (err) {
    console.warn("[saveQuizAttemptToSupabase] Exception checking/ensuring quiz:", err);
  }

  // 3. Insert quiz attempt into quiz_attempts
  const answersJsonStr = typeof attempt.answers === 'string' ? attempt.answers : JSON.stringify(attempt.answers);
  const attemptPayload = {
    id: attUuid,
    user_id: userUuid,
    quiz_id: quizUuid,
    note_id: validNoteId,
    score: attempt.score,
    total_questions: attempt.totalQuestions,
    accuracy: accuracy,
    answers_json: answersJsonStr,
    completed_at: completedAt,
    created_at: completedAt
  };

  const { error: attInsertErr } = await client
    .from("quiz_attempts")
    .upsert(attemptPayload, { onConflict: "id" });

  if (attInsertErr) {
    console.error("[saveQuizAttemptToSupabase] Fatal error inserting quiz attempt:", attInsertErr);
    throw new Error(`Failed to insert quiz attempt: ${attInsertErr.message}`);
  }

  console.log("[saveQuizAttemptToSupabase] Quiz attempt saved successfully with ID:", attUuid);
  return attUuid;
}

function mapSupabaseMindMapToLocal(dbMap: any): MindMap {
  let mindMapJsonStr = "";
  let style = "Expandable Tree Map";
  if (dbMap.mindmap_json) {
    if (typeof dbMap.mindmap_json === "string") {
      mindMapJsonStr = dbMap.mindmap_json;
      try {
        const parsed = JSON.parse(dbMap.mindmap_json);
        if (parsed.style) style = parsed.style;
      } catch (e) {}
    } else {
      mindMapJsonStr = JSON.stringify(dbMap.mindmap_json);
      if (dbMap.mindmap_json.style) style = dbMap.mindmap_json.style;
    }
  }

  return {
    id: dbMap.id,
    userId: dbMap.user_id,
    noteId: dbMap.note_id || "standalone",
    title: dbMap.title || "Mind Map",
    mindMapJson: mindMapJsonStr,
    mindMapStyle: style,
    createdAt: dbMap.created_at || new Date().toISOString()
  };
}

function mapSupabaseFlashcardSetToLocal(dbSet: any): FlashcardSet {
  let cardsStr = "";
  if (dbSet.cards_json) {
    if (typeof dbSet.cards_json === "string") {
      cardsStr = dbSet.cards_json;
    } else {
      cardsStr = JSON.stringify(dbSet.cards_json);
    }
  }

  const cardsArr = dbSet.cards_json ? (typeof dbSet.cards_json === "string" ? JSON.parse(dbSet.cards_json) : dbSet.cards_json) : [];

  return {
    id: dbSet.id,
    userId: dbSet.user_id,
    noteId: dbSet.note_id || null,
    generationId: dbSet.note_id || null,
    sourceType: dbSet.note_id ? "NOTE" : "YOUTUBE",
    title: dbSet.title || "Flashcards",
    language: "English",
    mode: "Revision Mode",
    cardCount: Array.isArray(cardsArr) ? cardsArr.length : 0,
    flashcardsJson: cardsStr,
    createdAt: dbSet.created_at || new Date().toISOString(),
    updatedAt: dbSet.created_at || new Date().toISOString()
  };
}

async function saveMindmapToSupabase(userId: string, noteId: string | null, title: string, mindmapJson: any): Promise<string | null> {
  if (!USE_SUPABASE) return null;
  if (userId.startsWith("guest-session-")) {
    return null;
  }

  console.log("SUPABASE_MINDMAP_SAVE_STARTED");
  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, userId);
  const formattedNoteId = noteId ? toUuid(noteId) : null;

  try {
    // If noteId is present, check if a mindmap already exists for this user and note to prevent duplicate records
    if (formattedNoteId) {
      const { data: existing, error: findErr } = await client
        .from("mindmaps")
        .select("id")
        .eq("user_id", userUuid)
        .eq("note_id", formattedNoteId)
        .order("created_at", { ascending: false })
        .limit(1);

      if (!findErr && existing && existing.length > 0) {
        const existingId = existing[0].id;
        const { error: updateErr } = await client
          .from("mindmaps")
          .update({
            title: title || "Concept Map",
            mindmap_json: mindmapJson
          })
          .eq("id", existingId);

        if (!updateErr) {
          console.log("SUPABASE_MINDMAP_UPDATE_SUCCESS", existingId);
          return existingId;
        } else {
          console.error("SUPABASE_MINDMAP_UPDATE_FAILED", updateErr);
        }
      }
    }

    const payload = {
      user_id: userUuid,
      note_id: formattedNoteId,
      title: title || "Concept Map",
      mindmap_json: mindmapJson
    };

    const { data, error } = await client
      .from("mindmaps")
      .insert(payload)
      .select("id")
      .single();

    if (error) {
      console.error("SUPABASE_MINDMAP_SAVE_FAILED", error);
      return null;
    }

    console.log("SUPABASE_MINDMAP_SAVE_SUCCESS", data?.id);
    return data?.id || null;
  } catch (err: any) {
    console.error("SUPABASE_MINDMAP_SAVE_FAILED", err);
    return null;
  }
}

async function saveFlashcardSetToSupabase(userId: string, noteId: string | null, title: string, cardsJson: any[]): Promise<string | null> {
  if (!USE_SUPABASE || userId.startsWith("guest-session-")) return null;

  console.log("SUPABASE_FLASHCARD_SAVE_STARTED");
  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, userId);

  let validNoteId: string | null = null;
  if (noteId) {
    const rawNoteUuid = toUuid(noteId);
    try {
      const { data: dbNote } = await client.from("notes").select("id").eq("id", rawNoteUuid).maybeSingle();
      if (dbNote) validNoteId = dbNote.id;
    } catch (e) {
      console.warn("Error validating note for flashcards:", e);
    }
  }

  const payload = {
    user_id: userUuid,
    note_id: validNoteId,
    title: title,
    cards_json: cardsJson
  };

  try {
    const { data, error } = await client
      .from("flashcard_sets")
      .insert(payload)
      .select("id")
      .single();

    if (error) {
      console.error("SUPABASE_FLASHCARD_SAVE_FAILED", error);
      return null;
    }

    console.log("SUPABASE_FLASHCARD_SAVE_SUCCESS", data?.id);
    return data?.id || null;
  } catch (err: any) {
    console.error("SUPABASE_FLASHCARD_SAVE_FAILED", err);
    return null;
  }
}

async function saveFlashcardProgressToSupabase(
  userId: string,
  flashcardSetId: string,
  cardIndex: number,
  status: string
): Promise<void> {
  if (!USE_SUPABASE || userId.startsWith("guest-session-")) return;

  const client = supabaseAdmin || supabase;
  const userUuid = await ensureUserInSupabase(client, userId);
  const setUuid = toUuid(flashcardSetId);
  const now = new Date().toISOString();

  // 1. Ensure flashcard set exists in flashcard_sets table so FK constraint is satisfied
  try {
    const { data: dbSet } = await client
      .from("flashcard_sets")
      .select("id")
      .eq("id", setUuid)
      .maybeSingle();

    if (!dbSet) {
      const localSet = serverDb.getFlashcardSets().find(s => s.id === flashcardSetId || toUuid(s.id) === setUuid);
      const cardsArr = localSet?.flashcardsJson ? (typeof localSet.flashcardsJson === 'string' ? JSON.parse(localSet.flashcardsJson) : localSet.flashcardsJson) : [];
      let validNoteId: string | null = null;
      if (localSet?.noteId) {
        const noteUuid = toUuid(localSet.noteId);
        const { data: dbNote } = await client.from("notes").select("id").eq("id", noteUuid).maybeSingle();
        if (dbNote) validNoteId = dbNote.id;
      }

      await client.from("flashcard_sets").insert({
        id: setUuid,
        user_id: userUuid,
        note_id: validNoteId,
        title: localSet?.title || "Flashcards",
        cards_json: cardsArr
      });
    }
  } catch (err) {
    console.warn("[saveFlashcardProgressToSupabase] Error ensuring flashcard set in Supabase:", err);
  }

  // 2. Upsert into flashcard_progress (matching columns: id, user_id, set_id, card_index, status, updated_at)
  const { data: existingProgress, error: selectErr } = await client
    .from("flashcard_progress")
    .select("id")
    .eq("user_id", userUuid)
    .eq("set_id", setUuid)
    .eq("card_index", cardIndex)
    .maybeSingle();

  if (selectErr) {
    console.warn("[saveFlashcardProgressToSupabase] Error checking existing progress:", selectErr);
  }

  if (existingProgress) {
    const { error: upErr } = await client
      .from("flashcard_progress")
      .update({
        status: status,
        updated_at: now
      })
      .eq("id", existingProgress.id);

    if (upErr) {
      console.error("[saveFlashcardProgressToSupabase] Update failed:", upErr);
      throw new Error(`Failed to update flashcard progress: ${upErr.message}`);
    }
  } else {
    const { error: inErr } = await client
      .from("flashcard_progress")
      .insert({
        id: crypto.randomUUID(),
        user_id: userUuid,
        set_id: setUuid,
        card_index: cardIndex,
        status: status,
        updated_at: now
      });

    if (inErr) {
      console.error("[saveFlashcardProgressToSupabase] Insert failed:", inErr);
      throw new Error(`Failed to insert flashcard progress: ${inErr.message}`);
    }
  }
}

async function ensureSystemConfigsTable() {
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  try {
    const { error } = await client.from("system_configs").select("key").limit(1);
    if (error && error.code === "42P01") {
      console.log("[Supabase] Creating system_configs table DDL...");
      await client.rpc("exec_sql", {
        sql_query: `
          CREATE TABLE IF NOT EXISTS public.system_configs (
            key TEXT PRIMARY KEY,
            value JSONB NOT NULL,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
          );
          ALTER TABLE public.system_configs ENABLE ROW LEVEL SECURITY;
          DROP POLICY IF EXISTS "Allow public read access on system_configs" ON public.system_configs;
          DROP POLICY IF EXISTS "Allow service role full access on system_configs" ON public.system_configs;
          CREATE POLICY "Allow service role full access on system_configs" ON public.system_configs FOR ALL TO service_role USING (true) WITH CHECK (true);
        `
      });
    }
  } catch (err: any) {
    console.warn("[Supabase] ensureSystemConfigsTable status:", err?.message || err);
  }
}

async function syncRulesFromSupabase() {
  if (!USE_SUPABASE) return;
  try {
    const client = supabaseAdmin || supabase;
    const { data, error } = await client.from("system_configs").select("*").eq("key", "system_rules").maybeSingle();
    if (data && data.value) {
      const val = typeof data.value === "string" ? JSON.parse(data.value) : data.value;
      serverDb.setRules(val);
      console.log("[SUPABASE_SYNC] Loaded system_rules from Supabase:", val);
    }
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] System rules load notice (using local):", e?.message || e);
  }
}

async function saveRulesToSupabase(rules: any) {
  if (rules && rules.guestTrialCredits !== undefined) {
    const plans = serverDb.getPlans();
    const freePlan = plans.find(p => p.id === "free" || p.interval === "free" || p.name.toLowerCase().includes("free") || p.name.toLowerCase().includes("guest"));
    if (freePlan && Number(freePlan.noteLimit) !== Number(rules.guestTrialCredits)) {
      freePlan.noteLimit = Number(rules.guestTrialCredits);
      freePlan.credits = Number(rules.guestTrialCredits);
      serverDb.setPlans(plans);
      if (USE_SUPABASE) {
        try {
          const client = supabaseAdmin || supabase;
          await client.from("plans").upsert([{
            id: freePlan.id || "free",
            name: freePlan.name || "Free Study Plan",
            price: Number(freePlan.price || 0),
            currency: "USD",
            interval: "free",
            credits: Number(rules.guestTrialCredits),
            features: freePlan.features || [],
            active: true
          }], { onConflict: "id" });
        } catch (planErr) {
          console.warn("[SUPABASE_SYNC] Error upserting free plan from rules:", planErr);
        }
      }
    }
  }

  if (!USE_SUPABASE) return;
  try {
    const client = supabaseAdmin || supabase;
    await client.from("system_configs").upsert({
      key: "system_rules",
      value: rules,
      updated_at: new Date().toISOString()
    }, { onConflict: "key" });
    console.log("[SUPABASE_SYNC] Saved system_rules to Supabase system_configs");
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] System rules save notice (saved locally):", e?.message || e);
  }
}

function normalizePlan(row: any): Plan {
  let featuresList: string[] = [];
  if (Array.isArray(row.features)) {
    featuresList = row.features;
  } else if (typeof row.features === "string") {
    try {
      const parsed = JSON.parse(row.features);
      if (Array.isArray(parsed)) featuresList = parsed;
      else if (row.features.includes(",")) featuresList = row.features.split(",").map((s: string) => s.trim());
      else featuresList = [row.features.trim()];
    } catch (_) {
      if (row.features.includes(",")) featuresList = row.features.split(",").map((s: string) => s.trim());
      else if (row.features.trim()) featuresList = [row.features.trim()];
    }
  }

  const creditsNum = Number(row.credits ?? row.noteLimit ?? row.note_limit ?? 10);

  return {
    id: String(row.id || row.name?.toLowerCase().replace(/\s+/g, "_") || generateId()),
    name: String(row.name || "Plan"),
    price: Number(row.price || 0),
    noteLimit: creditsNum,
    pdfLimit: Number(row.pdfLimit ?? row.pdf_limit ?? creditsNum * 2),
    handwrittenLimit: Number(row.handwrittenLimit ?? row.handwritten_limit ?? Math.ceil(creditsNum / 2)),
    features: featuresList
  };
}

function normalizeCoupon(row: any): Coupon {
  const usageLimit = Number(row.max_uses ?? row.usageLimit ?? row.usage_limit ?? 100);
  const usageCount = Number(row.used_count ?? row.usageCount ?? row.usage_count ?? 0);
  const rawValid = row.valid_until || row.expiryDate || row.expiry_date || "2027-12-31";
  let expiryStr = "2027-12-31";
  if (typeof rawValid === "string" && rawValid.includes("T")) {
    expiryStr = rawValid.split("T")[0];
  } else if (rawValid) {
    expiryStr = String(rawValid);
  }

  const discType = row.discount_type === "percent" ? "percentage" : (row.discount_type || row.discountType || "percentage");

  return {
    id: String(row.id || row.code || generateId()),
    code: String(row.code || "").toUpperCase(),
    discountType: discType as "percentage" | "fixed",
    discountValue: Number(row.discount_value ?? row.discountValue ?? 0),
    expiryDate: expiryStr,
    usageLimit: usageLimit,
    usageCount: usageCount
  };
}

async function syncPlansFromSupabase() {
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  try {
    const { data: tableData, error: tableErr } = await client.from("plans").select("*");
    if (!tableErr && Array.isArray(tableData) && tableData.length > 0) {
      const normalized = tableData.map(normalizePlan);
      serverDb.setPlans(normalized);
      console.log(`[SUPABASE_SYNC] Synced ${normalized.length} plans directly from Supabase plans table`);
      return;
    }

    const defaultPlans = serverDb.getPlans();
    console.log("[SUPABASE_SYNC] Plans table empty in Supabase, seeding default plans...");
    await savePlansToSupabase(defaultPlans);
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] syncPlansFromSupabase warning:", e?.message || e);
  }
}

async function savePlansToSupabase(plans: any[]) {
  serverDb.setPlans(plans);

  // Sync free plan credits to guestTrialCredits in system_rules
  const freePlan = plans.find(p => p.id === "free" || p.interval === "free" || p.name?.toLowerCase().includes("free") || p.name?.toLowerCase().includes("guest"));
  if (freePlan) {
    const creditsNum = Number(freePlan.credits ?? freePlan.noteLimit ?? freePlan.note_limit ?? 2);
    const rules = serverDb.getRules();
    if (rules.guestTrialCredits !== creditsNum) {
      rules.guestTrialCredits = creditsNum;
      serverDb.setRules(rules);
      if (USE_SUPABASE) {
        try {
          const client = supabaseAdmin || supabase;
          await client.from("system_configs").upsert({
            key: "system_rules",
            value: rules,
            updated_at: new Date().toISOString()
          }, { onConflict: "key" });
        } catch (ruleErr) {
          console.warn("[SUPABASE_SYNC] Error upserting system_rules from plans:", ruleErr);
        }
      }
    }
  }

  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  try {
    const formattedPlans = plans.map(p => {
      let interval = p.interval || "monthly";
      const pName = (p.name || "").toLowerCase();
      const pId = (p.id || "").toLowerCase();
      if (pName.includes("yearly") || pId.includes("yearly") || pName.includes("annual")) {
        interval = "yearly";
      } else if (pName.includes("free") || pId.includes("free")) {
        interval = "free";
      } else if (pName.includes("lifetime") || pId.includes("lifetime")) {
        interval = "lifetime";
      }

      const credits = Number(p.credits ?? p.noteLimit ?? p.note_limit ?? 100);

      return {
        id: String(p.id || p.name?.toLowerCase().replace(/\s+/g, "_") || generateId()),
        name: String(p.name || "Plan"),
        price: Number(p.price || 0),
        currency: String(p.currency || "USD"),
        interval: interval,
        credits: credits,
        features: Array.isArray(p.features) ? p.features : [],
        popular: Boolean(p.popular ?? false),
        active: p.active !== undefined ? Boolean(p.active) : true
      };
    });

    const { error } = await client.from("plans").upsert(formattedPlans, { onConflict: "id" });
    if (error) {
      console.error("[SUPABASE_SYNC] Plans table upsert error:", error.message);
    } else {
      console.log(`[SUPABASE_SYNC] Saved ${formattedPlans.length} plans to Supabase plans table`);
    }
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] savePlansToSupabase error:", e?.message || e);
  }
}

async function syncCouponsFromSupabase() {
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  try {
    const { data: tableData, error: tableErr } = await client.from("coupons").select("*");
    if (!tableErr && Array.isArray(tableData) && tableData.length > 0) {
      const normalized = tableData.map(normalizeCoupon);
      serverDb.setCoupons(normalized);
      console.log(`[SUPABASE_SYNC] Synced ${normalized.length} coupons directly from Supabase coupons table`);
      return;
    }

    const defaultCoupons = serverDb.getCoupons();
    console.log("[SUPABASE_SYNC] Coupons table empty in Supabase, seeding default coupons...");
    await saveCouponsToSupabase(defaultCoupons);
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] syncCouponsFromSupabase warning:", e?.message || e);
  }
}

async function saveCouponsToSupabase(coupons: any[]) {
  serverDb.setCoupons(coupons);
  if (!USE_SUPABASE) return;
  const client = supabaseAdmin || supabase;
  try {
    const formattedCoupons = coupons.map(c => {
      let validUntil: string | null = null;
      const rawExpiry = c.expiryDate || c.expiry_date || c.valid_until || "2027-12-31";
      try {
        const d = new Date(rawExpiry);
        if (!isNaN(d.getTime())) {
          validUntil = d.toISOString();
        } else {
          validUntil = rawExpiry;
        }
      } catch (_) {
        validUntil = rawExpiry;
      }

      const upperCode = String(c.code || "").toUpperCase();

      return {
        id: String(c.id || upperCode || generateId()),
        code: upperCode,
        discount_type: c.discountType === "percentage" ? "percent" : (c.discountType || c.discount_type || "percent"),
        discount_value: Number(c.discountValue ?? c.discount_value ?? 0),
        max_uses: Number(c.usageLimit ?? c.max_uses ?? c.usage_limit ?? 100),
        used_count: Number(c.usageCount ?? c.used_count ?? c.usage_count ?? 0),
        valid_until: validUntil,
        active: c.active !== undefined ? Boolean(c.active) : true
      };
    });

    const { error } = await client.from("coupons").upsert(formattedCoupons, { onConflict: "id" });
    if (error) {
      console.warn("[SUPABASE_SYNC] Coupons onConflict id error, attempting onConflict code:", error.message);
      const { error: codeErr } = await client.from("coupons").upsert(formattedCoupons, { onConflict: "code" });
      if (codeErr) {
        console.error("[SUPABASE_SYNC] Coupons table upsert error:", codeErr.message);
      } else {
        console.log(`[SUPABASE_SYNC] Saved ${formattedCoupons.length} coupons to Supabase coupons table (by code)`);
      }
    } else {
      console.log(`[SUPABASE_SYNC] Saved ${formattedCoupons.length} coupons to Supabase coupons table`);
    }
  } catch (e: any) {
    console.warn("[SUPABASE_SYNC] saveCouponsToSupabase error:", e?.message || e);
  }
}

  return {
    addJobToDb,
    updateJobInDb,
    mapSupabaseNoteToLocal,
    saveNoteToSupabase,
    mapSupabaseSummaryAuditToLocal,
    saveSummaryAuditToSupabase,
    mapSupabaseQuizToLocal,
    saveQuizToSupabase,
    saveQuizAttemptToSupabase,
    mapSupabaseMindMapToLocal,
    mapSupabaseFlashcardSetToLocal,
    saveMindmapToSupabase,
    saveFlashcardSetToSupabase,
    saveFlashcardProgressToSupabase,
    ensureSystemConfigsTable,
    syncRulesFromSupabase,
    saveRulesToSupabase,
    normalizePlan,
    normalizeCoupon,
    syncPlansFromSupabase,
    savePlansToSupabase,
    syncCouponsFromSupabase,
    saveCouponsToSupabase
  };
}
