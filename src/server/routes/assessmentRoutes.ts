import type { Express } from "express";
import { YoutubeTranscript } from "youtube-transcript";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import { normalizeQuizQuestion, evaluateQuizAnswer } from "../../utils/quizEvaluator";
import { classifyError } from "../../utils/errorMapper";
import { countQuizWords, countFlashcardWords, countMindMapWords } from "../../utils/validation";
import {
  UNIVERSAL_QUIZ_QUALITY_PROMPT,
  STANDARD_STYLE_PROMPT,
  CHALLENGING_STYLE_PROMPT,
  EXAM_FOCUSED_STYLE_PROMPT,
  UNIVERSAL_FLASHCARD_QUALITY_PROMPT,
  REVISION_FLASHCARD_PROMPT,
  EXAM_FLASHCARD_PROMPT,
  FORMULA_FLASHCARD_PROMPT,
  CONCEPT_FLASHCARD_PROMPT,
  extractTopicFromQuestion
} from "../services/learningHelpers";
import type { MindMap, Note, Quiz, User } from "../../types";

export interface AssessmentRouteDependencies {
  useSupabase: boolean;
  generateId: () => string;
  computeDeviceKey: (req: any) => string;
  getGuestCredits: (deviceKey?: string) => number;
  getUserGamification: (userId: string) => any;
  saveUserGamification: (userId: string, stats: any) => Promise<void>;
  awardUserXpAndStreak: (userId: string, xpAmount: number, actionType: string, req: any, meta?: any) => Promise<{ earnedXp: number; isNewReward: boolean; totalXp: number }>;
  getUserCredits: (userId: string, req: any) => Promise<number>;
  calculateRequiredCredits: (type: any, options?: any) => number;
  handleCreditDeductionOnSuccess: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  getAuthoritativeSavedNote: (userId: string, noteId?: string | null, fallbackParams?: { youtubeUrl?: string; videoTitle?: string; extractedText?: string }) => Promise<Note | null>;
  saveWeakTopic: (data: any) => Promise<any>;
  extractVideoId: (url: string) => string;
  fetchTranscriptFallbackAll: (videoId: string, youtubeUrl: string) => Promise<{ text: string; layer: string }>;
  generateWithProviderFallback: (params: { feature: "quiz" | "flashcard" | "mindmap" | "learn_course"; prompt: string }) => Promise<any>;
  activePromises: Map<string, Promise<any>>;
  activeFlashcardGenerations: Set<string>;
  mapSupabaseNoteToLocal: (dbNote: any) => Note;
  mapSupabaseQuizToLocal: (dbQuiz: any) => Quiz;
  saveQuizToSupabase: (userId: string, noteId: string | null, title: string, questions: any[]) => Promise<string | null>;
  saveQuizAttemptToSupabase: (attempt: any) => Promise<string>;
  mapSupabaseMindMapToLocal: (dbMap: any) => MindMap;
  mapSupabaseFlashcardSetToLocal: (dbSet: any) => any;
  saveMindmapToSupabase: (userId: string, noteId: string | null, title: string, treeJson: any) => Promise<string | null>;
  saveFlashcardSetToSupabase: (userId: string, noteId: string | null, title: string, cardsJson: any[]) => Promise<string | null>;
  saveFlashcardProgressToSupabase: (userId: string, setId: string, cardIndex: number, status: string) => Promise<void>;
}

export function registerAssessmentRoutes(app: Express, deps: AssessmentRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    generateId,
    computeDeviceKey,
    getGuestCredits,
    getUserGamification,
    saveUserGamification,
    awardUserXpAndStreak,
    getUserCredits,
    calculateRequiredCredits,
    handleCreditDeductionOnSuccess,
    getAuthUserId,
    ensureUserInSupabase,
    getAuthoritativeSavedNote,
    saveWeakTopic,
    extractVideoId,
    fetchTranscriptFallbackAll,
    generateWithProviderFallback,
    activePromises,
    activeFlashcardGenerations,
    mapSupabaseNoteToLocal,
    mapSupabaseQuizToLocal,
    saveQuizToSupabase,
    saveQuizAttemptToSupabase,
    mapSupabaseMindMapToLocal,
    mapSupabaseFlashcardSetToLocal,
    saveMindmapToSupabase,
    saveFlashcardSetToSupabase,
    saveFlashcardProgressToSupabase
  } = deps;

// ==========================================
// ULTRA-FAST IN-MEMORY RESULT CACHE (TTL 1 Hour)
// ==========================================
const fastMemoryCache = new Map<string, { result: any; expiresAt: number }>();
function getFastCache(key: string) {
  const item = fastMemoryCache.get(key);
  if (item && item.expiresAt > Date.now()) return item.result;
  if (item) fastMemoryCache.delete(key);
  return null;
}
function setFastCache(key: string, result: any, ttlMs = 3600000) {
  if (fastMemoryCache.size > 1000) {
    const firstKey = fastMemoryCache.keys().next().value;
    if (firstKey) fastMemoryCache.delete(firstKey);
  }
  fastMemoryCache.set(key, { result, expiresAt: Date.now() + ttlMs });
}

// Generate/Load Quiz
app.post("/api/quiz/generate", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { noteId } = req.body;
  if (!noteId) {
    return res.status(400).json({ error: "Missing Note ID" });
  }

  // 1. Strict Question Count Validation (Accepts ONLY exact integers 10, 15, or 20)
  const rawCount = req.body.questionCount;
  const questionCountVal = Number(rawCount);
  if (
    typeof rawCount === 'object' ||
    Array.isArray(rawCount) ||
    typeof rawCount === 'boolean' ||
    isNaN(questionCountVal) ||
    !Number.isInteger(questionCountVal) ||
    ![10, 15, 20].includes(questionCountVal) ||
    String(rawCount).trim() !== String(questionCountVal)
  ) {
    return res.status(400).json({
      error: "Invalid question count. Supported counts are exactly 10, 15, or 20 questions.",
      message: "Invalid question count. Supported counts are exactly 10, 15, or 20 questions."
    });
  }

  const style = req.body.style || "Standard";

  const fastKey = `quiz_${userId}_${noteId}_${questionCountVal}_${style}`;
  const fastCached = getFastCache(fastKey);
  if (fastCached) {
    console.log("QUIZ_GENERATION_FAST_CACHE_HIT");
    return res.json(fastCached);
  }

  // Strictly enforce Pass 1 note source isolation & authorization
  const note = await getAuthoritativeSavedNote(userId, noteId, { youtubeUrl: req.body.youtubeUrl, videoTitle: req.body.title });
  if (!note || !note.notesText || note.notesText.trim().length < 50) {
    return res.status(404).json({ error: "Quiz cannot be generated. No saved Pass 1 Revision Note was found for this note ID." });
  }

  console.log("QUIZ_GENERATION_STARTED");

  // 2. Quiz Caching with User, NoteId, QuestionCount, and Style Matching
  let existingQuiz = serverDb.getQuizzes().find((q: any) => 
    (q.userId === userId || !q.userId) &&
    (q.noteId === noteId || q.id === noteId) &&
    (q.questionCount === questionCountVal || !q.questionCount) &&
    (q.style === style || !q.style)
  );

  if (!existingQuiz && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbQuiz, error } = await client
        .from("quizzes")
        .select("*")
        .eq("note_id", noteId)
        .eq("user_id", userId)
        .maybeSingle();
      if (dbQuiz && !error) {
        const mapped = mapSupabaseQuizToLocal(dbQuiz) as any;
        if ((!mapped.questionCount || mapped.questionCount === questionCountVal) && (!mapped.style || mapped.style === style)) {
          existingQuiz = mapped;
        }
      }
    } catch (err) {
      console.error("Error checking cached quiz in Supabase:", err);
    }
  }

  if (existingQuiz) {
    console.log("QUIZ_GENERATION_SUCCESS");
    const quizResponse = { success: true, quiz: existingQuiz };
    setFastCache(fastKey, quizResponse);
    return res.json(quizResponse);
  }

  // If checkOnly is requested, stop here before checks, extraction, Gemini, and saves
  if (req.body.checkOnly) {
    return res.json({ success: true, cached: false });
  }

  console.log("NOTE_QUIZ_GENERATION_STARTED");

  const requiredCredits = calculateRequiredCredits("quiz", { questionCount: questionCountVal });

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  // Strictly consume ONLY the saved Pass 1 notesText
  const textContent = note.notesText;
  const generationId = note.generationId || note.id;

  let stylePrompt = STANDARD_STYLE_PROMPT;
  if (style === "Challenging") {
    stylePrompt = CHALLENGING_STYLE_PROMPT;
  } else if (style === "Exam-Focused") {
    stylePrompt = EXAM_FOCUSED_STYLE_PROMPT;
  }

  try {
    const prompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

STYLE INSTRUCTIONS (${style}):
${stylePrompt}

Requested Question Count: ${questionCountVal}

Authoritative Pass 1 Generated Notes Source Content:
${textContent}

Return ONLY a valid JSON array containing exactly ${questionCountVal} questions following the specified output schema. No markdown fences or commentary.`;

    const result = await generateWithProviderFallback({
      feature: "quiz",
      prompt
    });
    const rawQuestions = result.data;

    if (!Array.isArray(rawQuestions) || rawQuestions.length === 0) {
      throw new Error("AI did not return a valid question array schema.");
    }

    // 4. Question Count Enforcement
    let questions = rawQuestions;
    if (questions.length > questionCountVal) {
      questions = questions.slice(0, questionCountVal);
    } else if (questions.length < questionCountVal) {
      if (questions.length < Math.max(5, Math.floor(questionCountVal * 0.5))) {
        throw new Error(`AI generated only ${questions.length} questions, but ${questionCountVal} were requested.`);
      }
    }

    // 5. Server-Side Word Count Cap Enforcement (12,000 words max)
    if (countQuizWords(questions) > 12000) {
      console.log(`[Quiz Generation] Output exceeds 12,000 words (${countQuizWords(questions)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated quiz exceeds the maximum user-visible limit of 12,000 words. Please compress and streamline questions, options, and explanations to be strictly under 12,000 words total while preserving all question objects and educational accuracy.

---
RAW QUIZ JSON:
${JSON.stringify(questions)}
---

Return ONLY a valid JSON array containing exactly ${questionCountVal} questions.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "quiz",
          prompt: compressionPrompt
        });
        if (Array.isArray(compRes.data) && compRes.data.length > 0) {
          questions = compRes.data;
        }
      } catch (compErr) {
        console.error("Quiz bounded compression error:", compErr);
      }

      if (countQuizWords(questions) > 12000) {
        throw new Error("Generated quiz exceeded the maximum output limit of 12,000 words. Credits were not deducted.");
      }
    }

    const quizId = "quiz-" + Math.random().toString(36).substring(2, 14);
    const newQuiz: any = {
      id: quizId,
      userId,
      noteId,
      generationId,
      title: `Quiz on "${note.title}"`,
      questionCount: questionCountVal,
      style,
      questionsJson: JSON.stringify(questions),
      createdAt: new Date().toISOString()
    };

    let finalQuiz = { ...newQuiz };
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const supabaseQuizId = await saveQuizToSupabase(userId, noteId, finalQuiz.title, questions);
        if (supabaseQuizId) {
          finalQuiz.id = supabaseQuizId;
        }
      } catch (err) {
        console.error("Error saving quiz to Supabase in generate:", err);
      }
    }

    const quizzes = serverDb.getQuizzes();
    quizzes.push(finalQuiz);
    serverDb.setQuizzes(quizzes);

    // DEDUCT CREDIT ONLY AFTER SUCCESSFUL GENERATION, PARSING AND SAVING
    await handleCreditDeductionOnSuccess(userId, finalQuiz.id, "quiz", `Credit deducted for generating quiz`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 25, "generate_quiz", req);

    console.log("NOTE_QUIZ_GENERATION_SUCCESS");
    console.log("QUIZ_GENERATION_SUCCESS");
    const finalCreditsRemaining = await getUserCredits(userId, req);
    const quizResponse = { success: true, quiz: finalQuiz, creditsRemaining: finalCreditsRemaining };
    setFastCache(fastKey, quizResponse);
    return res.json(quizResponse);
  } catch (err: any) {
    console.error("Quiz generation failed:", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("NOTE_QUIZ_GENERATION_FAILED_NO_DEDUCTION");
    console.log("QUIZ_GENERATION_FAILED");
    const classified = classifyError(err);
    return res.status(classified.statusCode).json({ error: classified.error, errorCode: classified.errorCode, message: classified.error });
  }
});

// extractTopicFromQuestion & saveWeakTopic moved to src/server/services/learningHelpers.ts

// Save Quiz Attempt
app.post("/api/quiz/attempt", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { quizId, noteId, answers, attemptedAnswers, questions: clientQuestions } = req.body;
  const rawAnswers = Array.isArray(answers) ? answers : (Array.isArray(attemptedAnswers) ? attemptedAnswers : []);

  if (!quizId && !noteId) {
    return res.status(400).json({ error: "Missing quizId or noteId" });
  }

  const targetNoteId = noteId || quizId;
  let quiz = serverDb.getQuizzes().find(q => q.id === quizId || (quizId && q.noteId === quizId) || (noteId && q.noteId === noteId));
  if (!quiz && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const quizUuid = toUuid(quizId || targetNoteId);
      const { data: dbQuiz, error } = await client
        .from("quizzes")
        .select("*")
        .eq("id", quizUuid)
        .maybeSingle();
      if (dbQuiz && !error) {
        quiz = mapSupabaseQuizToLocal(dbQuiz);
      }
    } catch (err) {
      console.error("Error finding quiz in Supabase for attempt:", err);
    }
  }

  // Fallback: Check if note has cached quiz or client provided questions
  if (!quiz) {
    const note = serverDb.getNotes().find(n => n.id === targetNoteId || n.id === quizId);
    let synthesizedQuestions: any[] = [];
    if (note && note.quiz) {
      synthesizedQuestions = typeof note.quiz === 'string' ? JSON.parse(note.quiz) : note.quiz;
    } else if (Array.isArray(clientQuestions) && clientQuestions.length > 0) {
      synthesizedQuestions = clientQuestions;
    }

    if (synthesizedQuestions.length > 0) {
      quiz = {
        id: quizId || ("quiz-" + generateId()),
        userId,
        noteId: targetNoteId,
        title: req.body.quizTitle || (note ? `Quiz: ${note.title}` : "Study Quiz"),
        questionsJson: JSON.stringify(synthesizedQuestions),
        createdAt: new Date().toISOString()
      };
      serverDb.getQuizzes().push(quiz);
    }
  }

  if (!quiz) {
    return res.status(404).json({ error: "Quiz not found" });
  }

  let questions: any[] = [];
  try {
    questions = typeof quiz.questionsJson === 'string' ? JSON.parse(quiz.questionsJson) : ((quiz as any).questions || []);
  } catch (e) {
    return res.status(500).json({ error: "Malformed quiz questions JSON definition" });
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    if (Array.isArray(clientQuestions) && clientQuestions.length > 0) {
      questions = clientQuestions;
    } else {
      return res.status(400).json({ error: "No quiz questions found to evaluate" });
    }
  }

  // Canonical evaluation of questions and user answers
  const evaluations = questions.map((rawQ: any, i: number) => {
    const normQ = normalizeQuizQuestion(rawQ, i);
    const ev = evaluateQuizAnswer(normQ, rawAnswers[i], i);
    return { normQ, ev };
  });

  const score = evaluations.filter(e => e.ev.isCorrect).length;

  const resolvedQuizId = quiz.id || quizId;
  const resolvedNoteId = quiz.noteId || targetNoteId;

  // Determine whether this is the user's first attempt for this quiz/note
  const priorAttemptsMemory = serverDb.getQuizAttempts().filter(a =>
    a.userId === userId &&
    (a.quizId === resolvedQuizId || (resolvedNoteId && a.noteId === resolvedNoteId))
  );

  let isFirstAttemptForQuiz = priorAttemptsMemory.length === 0;

  if (isFirstAttemptForQuiz && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const quizUuid = toUuid(resolvedQuizId);
      const { data: dbAtts } = await client
        .from("quiz_attempts")
        .select("id")
        .eq("user_id", userUuid)
        .eq("quiz_id", quizUuid)
        .limit(1);
      if (dbAtts && dbAtts.length > 0) {
        isFirstAttemptForQuiz = false;
      }
    } catch (e) {
      console.warn("Error checking prior quiz attempts in Supabase:", e);
    }
  }

  const attemptId = "att-" + Math.random().toString(36).substring(2, 14);
  const newAttempt = {
    id: attemptId,
    userId,
    quizId: resolvedQuizId,
    noteId: resolvedNoteId,
    score,
    totalQuestions: questions.length,
    answersJson: JSON.stringify(rawAnswers),
    completedAt: new Date().toISOString()
  };

  const attempts = serverDb.getQuizAttempts();
  attempts.push(newAttempt);
  serverDb.setQuizAttempts(attempts);

  // Update local quiz object with latest score
  if (quiz) {
    (quiz as any).score = score;
    (quiz as any).accuracy = Math.round((score / (questions.length || 1)) * 100);
    (quiz as any).lastAttemptedAt = new Date().toISOString();
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      await saveQuizAttemptToSupabase({
        id: attemptId,
        userId,
        quizId: resolvedQuizId,
        noteId: resolvedNoteId,
        score,
        totalQuestions: questions.length,
        answers: rawAnswers,
        completedAt: newAttempt.completedAt,
        quizTitle: quiz.title,
        questionsJson: quiz.questionsJson
      });
    } catch (dbErr: any) {
      console.error("[quiz/attempt] Supabase persistence error:", dbErr);
      return res.status(500).json({ error: `Failed to save quiz attempt to database: ${dbErr.message || dbErr}` });
    }
  }

  // Gamification & Weak Topics Identification
  let earnedXp = 0;
  let isNewReward = false;
  try {
    const gam = getUserGamification(userId);
    if (!gam.weakTopics) {
      gam.weakTopics = [];
    }

    let addedWeakTopic = false;
    
    // Fetch note title for reference
    let noteTitle = req.body.quizTitle || "Study Source";
    const refNoteId = resolvedNoteId;
    if (refNoteId) {
      let noteObj = serverDb.getNotes().find(n => n.id === refNoteId);
      if (!noteObj && USE_SUPABASE && !userId.startsWith("guest-session-")) {
        try {
          const client = supabaseAdmin || supabase;
          const { data: dbNote } = await client.from("notes").select("*").eq("id", refNoteId).maybeSingle();
          if (dbNote) {
            noteObj = mapSupabaseNoteToLocal(dbNote);
          }
        } catch (e) {
          console.error(e);
        }
      }
      noteTitle = noteObj?.title || req.body.quizTitle || quiz.title || "Study Source";
    } else {
      noteTitle = quiz.title || quiz.videoTitle || "Quiz Topic";
    }

    const weakTopicPayloads: any[] = [];
    for (let i = 0; i < evaluations.length; i++) {
      const { normQ, ev } = evaluations[i];
      const qText = normQ.question || "Concept";
      const topic = normQ.topic || normQ.concept || extractTopicFromQuestion(qText);
      const correctAnswerText = `Option ${normQ.correctOption} — ${normQ.correctAnswer}`;
      const userAns = ev.userOption ? `Option ${ev.userOption} — ${ev.userAnswer}` : (ev.userAnswer || "[No Answer Selected]");
      const isCorrect = ev.isCorrect;

      if (!isCorrect) {
        if (isFirstAttemptForQuiz) {
          let existing = gam.weakTopics.find((t: any) => t.topicTitle === qText && t.quizId === resolvedQuizId);
          if (existing) {
            existing.incorrectCount = (existing.incorrectCount || 0) + 1;
            existing.lastAttemptedAt = new Date().toISOString();
          } else {
            gam.weakTopics.push({
              id: "wt-" + Math.random().toString(36).substring(2, 14),
              topicTitle: qText,
              quizId: resolvedQuizId,
              quizTitle: quiz.title || quiz.videoTitle || "Quiz Topic",
              noteId: refNoteId || "",
              incorrectCount: 1,
              lastAttemptedAt: new Date().toISOString()
            });
          }
          addedWeakTopic = true;
        }
      }

      weakTopicPayloads.push({
        userId,
        noteId: refNoteId || undefined,
        noteTitle,
        sourceType: 'quiz' as const,
        sourceId: resolvedQuizId,
        topic,
        parentConcept: noteTitle,
        questionOrCardText: qText,
        correctAnswer: correctAnswerText,
        userAnswer: userAns,
        weaknessReason: 'wrong_answer' as const,
        difficulty: (normQ.difficulty as "easy" | "medium" | "hard") || 'medium',
        isCorrect: Boolean(isCorrect),
        isFirstAttempt: isFirstAttemptForQuiz,
        lastAttemptId: attemptId
      });
    }

    // Process weak topic updates in bounded parallel batches of 5 instead of 1-by-1 sequential awaits
    const WT_BATCH_SIZE = 5;
    for (let b = 0; b < weakTopicPayloads.length; b += WT_BATCH_SIZE) {
      await Promise.all(weakTopicPayloads.slice(b, b + WT_BATCH_SIZE).map(payload => saveWeakTopic(payload)));
    }

    saveUserGamification(userId, gam);

    const durationSeconds = req.body.durationSeconds || 60;
    const noteRewardSourceId = refNoteId || quiz.id || quizId || req.body.quizId || "general_quiz";
    const noteRewardKey = `quiz_completion:${userId}:${noteRewardSourceId}`;

    const rewardResult = await awardUserXpAndStreak(userId, 40, "complete_quiz", req, {
      score,
      totalQuestions: questions.length,
      durationSeconds,
      sourceId: noteRewardSourceId,
      idempotencyKey: noteRewardKey
    });

    if (rewardResult) {
      earnedXp = rewardResult.earnedXp;
      isNewReward = rewardResult.isNewReward;
    }
  } catch (e) {
    console.error("Failed to process quiz gamification / weak topics:", e);
  }

  if (quiz.sourceType === "YOUTUBE") {
    console.log("YOUTUBE_QUIZ_ATTEMPT_SAVED");
  } else {
    console.log("QUIZ_ATTEMPT_SAVED");
  }
  const latestGam = getUserGamification(userId);
  res.json({ 
    success: true, 
    attempt: newAttempt, 
    score, 
    totalQuestions: questions.length,
    earnedXp,
    isNewReward,
    totalXp: latestGam?.totalXp || latestGam?.xp || 0
  });
});

// Get My Quiz Attempts
app.get("/api/quiz/my-tests", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const userUuid = toUuid(userId);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const verifiedUserUuid = await ensureUserInSupabase(client, userId);

      // 1. Fetch real quiz attempts from Supabase for this user
      let dbAttempts: any[] = [];
      try {
        let { data: atts, error: attError } = await client
          .from("quiz_attempts")
          .select("*")
          .or(`user_id.eq.${verifiedUserUuid},user_id.eq.${userUuid}`)
          .order("completed_at", { ascending: false });

        if (attError && (attError.message.includes("completed_at") || attError.code === 'PGRST204')) {
          const fallbackRes = await client
            .from("quiz_attempts")
            .select("*")
            .or(`user_id.eq.${verifiedUserUuid},user_id.eq.${userUuid}`)
            .order("created_at", { ascending: false });
          atts = fallbackRes.data;
          attError = fallbackRes.error;
        }

        if (atts && !attError) {
          dbAttempts = atts;
        } else if (attError) {
          console.warn("[my-tests] Error fetching quiz_attempts:", attError.message);
        }
      } catch (err) {
        console.warn("[my-tests] Exception fetching quiz_attempts:", err);
      }

      // 2. Fetch user's quizzes from Supabase
      let dbQuizzes: any[] = [];
      try {
        const { data: qz, error: qzError } = await client
          .from("quizzes")
          .select("*")
          .or(`user_id.eq.${verifiedUserUuid},user_id.eq.${userUuid}`)
          .order("created_at", { ascending: false });
        if (qz && !qzError) {
          dbQuizzes = qz;
        } else if (qzError) {
          console.warn("[my-tests] Error fetching quizzes:", qzError.message);
        }
      } catch (err) {
        console.warn("[my-tests] Exception fetching quizzes:", err);
      }

      // 3. Fetch notes for title mappings (scoped strictly to the authenticated user)
      let notes: any[] = [];
      try {
        const userFilter = userId === userUuid
          ? `user_id.eq.${userUuid}`
          : `user_id.eq.${userId},user_id.eq.${userUuid}`;
        const { data: dbNotes } = await client
          .from("notes")
          .select("id, title, user_id")
          .eq("is_deleted", false)
          .or(userFilter);
        if (dbNotes) {
          notes = dbNotes;
        }
      } catch (err) {
        // Ignore note fetch errors
      }

      // Local memory fallback attempts and quizzes
      const localAttempts = serverDb.getQuizAttempts().filter(a => 
        a.userId === userId || a.userId === userUuid
      );
      const localQuizzes = serverDb.getQuizzes().filter(q => 
        q.userId === userId || q.userId === userUuid
      );

      // Merge local quizzes if not in Supabase quizzes
      const allQuizzes = [...dbQuizzes];
      for (const lq of localQuizzes) {
        if (!allQuizzes.some(q => q.id === lq.id || toUuid(q.id) === toUuid(lq.id))) {
          allQuizzes.push({
            id: lq.id,
            user_id: lq.userId,
            note_id: lq.noteId,
            title: lq.title,
            questions_json: lq.questionsJson,
            score: (lq as any).score,
            created_at: lq.createdAt
          });
        }
      }

      // Map each individual quiz attempt (Attempt #1, Attempt #2, etc.) independently
      const allAttemptsMap = new Map<string, any>();
      for (const att of dbAttempts) {
        allAttemptsMap.set(att.id, {
          id: att.id,
          userId: att.user_id,
          quizId: att.quiz_id,
          noteId: att.note_id,
          score: att.score,
          totalQuestions: att.total_questions,
          accuracy: att.accuracy ?? Math.round((att.score / (att.total_questions || 1)) * 100),
          answers: typeof att.answers_json === 'string' ? JSON.parse(att.answers_json || '[]') : (att.answers_json || []),
          completedAt: att.completed_at || att.created_at
        });
      }
      for (const att of localAttempts) {
        if (!allAttemptsMap.has(att.id)) {
          allAttemptsMap.set(att.id, att);
        }
      }
      const rawAttemptsArr = Array.from(allAttemptsMap.values());

      // If no attempts exist yet, include quizzes as unattempted entries so users can start them
      const itemsToMap = rawAttemptsArr.length > 0 ? rawAttemptsArr : allQuizzes.map(q => ({
        id: q.id,
        userId: q.user_id,
        quizId: q.id,
        noteId: q.note_id,
        score: q.score ?? null,
        totalQuestions: (() => {
          try {
            const parsed = typeof q.questions_json === 'string' ? JSON.parse(q.questions_json) : q.questions_json;
            return Array.isArray(parsed) ? parsed.length : 10;
          } catch (e) {
            return 10;
          }
        })(),
        accuracy: q.accuracy ?? 0,
        answers: [],
        completedAt: q.created_at
      }));

      const mappedAttempts = itemsToMap.map(attempt => {
        const quiz = allQuizzes.find(q => q.id === attempt.quizId || (attempt.quizId && toUuid(q.id) === toUuid(attempt.quizId))) || allQuizzes[0];
        const note = notes.find(n => n.id === attempt.noteId || (quiz && n.id === quiz.note_id));
        const questionsStr = quiz && quiz.questions_json ? (typeof quiz.questions_json === 'string' ? quiz.questions_json : JSON.stringify(quiz.questions_json)) : "[]";
        let parsedQuestions: any[] = [];
        try {
          parsedQuestions = JSON.parse(questionsStr);
        } catch (e) {}

        const totQ = attempt.totalQuestions || parsedQuestions.length || 1;
        const realScore = attempt.score ?? 0;
        const acc = attempt.accuracy ?? Math.round((realScore / totQ) * 100);

        const ansList = attempt.answers || (typeof attempt.answersJson === 'string' ? JSON.parse(attempt.answersJson || '[]') : []);
        return {
          ...attempt,
          answers: ansList,
          attemptedAnswers: ansList,
          accuracy: acc,
          score: realScore,
          totalQuestions: totQ,
          quizTitle: quiz ? quiz.title : "Practice Test",
          noteTitle: note ? note.title : (quiz && quiz.note_id ? "Quiz from Note" : "Standalone Curation"),
          questions: parsedQuestions,
          questionsJson: questionsStr,
          id: attempt.id,
          user_id: attempt.userId || (quiz ? quiz.user_id : userId),
          quizId: attempt.quizId || (quiz ? quiz.id : ''),
          note_id: attempt.noteId || (quiz ? quiz.note_id : null),
          title: quiz ? quiz.title : "Practice Test",
          created_at: attempt.completedAt,
          hasAttempted: attempt.score !== null && attempt.score !== undefined
        };
      });

      return res.json({ success: true, attempts: mappedAttempts });

    } catch (err: any) {
      console.warn("Exception fetching quizzes from Supabase", err);
    }
  } else {
    // Local memory fallback
    const quizzes = serverDb.getQuizzes();
    const notes = serverDb.getNotes();
    const attempts = serverDb.getQuizAttempts().filter(a => a.userId === userId);

    const joined = attempts.map(attempt => {
      const quiz = quizzes.find(q => q.id === attempt.quizId);
      const note = notes.find(n => n.id === attempt.noteId);
      const questionsStr = quiz ? quiz.questionsJson : "[]";
      let parsedQuestions: any[] = [];
      try {
        parsedQuestions = JSON.parse(questionsStr);
      } catch (e) {}

      const totQ = attempt.totalQuestions || parsedQuestions.length || 1;
      const acc = (attempt as any).accuracy ?? Math.round(((attempt.score || 0) / totQ) * 100);

      let ansList: any[] = [];
      try {
        ansList = (attempt as any).answers || (typeof (attempt as any).answersJson === 'string' ? JSON.parse((attempt as any).answersJson || '[]') : []);
      } catch (e) {}

      return {
        ...attempt,
        answers: ansList,
        attemptedAnswers: ansList,
        accuracy: acc,
        quizTitle: quiz ? quiz.title : "Deleted Quiz",
        noteTitle: note ? note.title : (quiz && quiz.videoTitle ? quiz.videoTitle : "Deleted Note"),
        questions: parsedQuestions,
        id: attempt.id,
        user_id: attempt.userId,
        note_id: attempt.noteId || null,
        title: quiz ? quiz.title : "Deleted Quiz",
        questions_json: questionsStr,
        created_at: attempt.completedAt,
      };
    });

    res.json({ success: true, attempts: joined });
  }
});

// ==========================================
// Standalone YouTube Quiz/Mind Map Services
// ==========================================

// Extraction helper
async function extractYoutubeDetailedInfo(youtubeUrl: string) {
  const videoId = extractVideoId(youtubeUrl);
  let realTranscriptText = "";
  let fetchedReal = false;

  try {
    const transcriptRes = await fetchTranscriptFallbackAll(videoId, youtubeUrl);
    realTranscriptText = transcriptRes.text;
    fetchedReal = true;
    console.log(`[Transcript Source Confirmation] ${transcriptRes.layer}`);
  } catch (err: any) {
    console.error(`[Detailed Extraction] fetchTranscriptFallbackAll failed: ${err.message || err}`);
  }

  let videoTitle = "YouTube Interactive Source Video";
  let thumbnail = "";
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(youtubeUrl)}&format=json`;
    const oembedResponse = await fetch(oembedUrl);
    if (oembedResponse.ok) {
      const data = await oembedResponse.json();
      videoTitle = data.title || videoTitle;
      thumbnail = data.thumbnail_url || thumbnail;
    }
  } catch (e) {
    // ignore
  }

  return { transcriptText: realTranscriptText, videoTitle, thumbnail, videoId };
}

// Generate Standalone Practice Test
app.post("/api/quiz/generate-standalone", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { youtubeUrl, language, quizType, extractedText, videoTitle: reqVideoTitle } = req.body;
  if (!youtubeUrl && !extractedText) {
    return res.status(400).json({ error: "Missing YouTube URL or study source content" });
  }

  // Determine MCQ count from quizType
  let questionsCount = 10;
  if (quizType && quizType.includes("20")) {
    questionsCount = 20;
  } else if (quizType && quizType.includes("30")) {
    questionsCount = 30;
  } else if (quizType) {
    const parsed = parseInt(quizType, 10);
    if (!isNaN(parsed)) {
      questionsCount = parsed;
    }
  }

  if (questionsCount > 30) {
    return res.status(400).json({
      error: "We currently support quiz generation up to 30 questions only.",
      message: "We currently support quiz generation up to 30 questions only."
    });
  }

  const requiredCredits = calculateRequiredCredits("quiz", { questionCount: questionsCount });

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  console.log("YOUTUBE_QUIZ_STARTED");

  try {
    const note = await getAuthoritativeSavedNote(userId, req.body.noteId, { youtubeUrl, videoTitle: reqVideoTitle, extractedText });
    if (!note || !note.notesText || note.notesText.trim().length < 50) {
      console.log("YOUTUBE_QUIZ_GENERATION_FAILED");
      return res.status(400).json({ error: "Quiz cannot be generated. No saved Pass 1 Revision Note is available. Please generate and save a study note first." });
    }

    const transcriptText = note.notesText;
    const videoTitle = note.title || reqVideoTitle || "Saved Revision Note";

    console.log("YOUTUBE_QUIZ_TRANSCRIPT_SUCCESS");

    const prompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

Generate exactly ${questionsCount} high-quality Multiple Choice Questions (MCQs) for testing comprehension in language: ${language || "English"}.

Authoritative Pass 1 Generated Notes Source Content:
${transcriptText}

Each question object in your output MUST follow this exact structure:
{
  "question": "Question text here?",
  "optionA": "Detailed option A",
  "optionB": "Detailed option B",
  "optionC": "Detailed option C",
  "optionD": "Detailed option D",
  "correctOption": "A", // must be EXACTLY "A", "B", "C", or "D"
  "explanation": "Clear educational explanation why this was correct.",
  "timestamp": "04:15" // Include estimated timestamp if available, format e.g. "MM:SS"
}

Return ONLY a valid JSON array containing exactly ${questionsCount} questions of the structure shown.
Do not output markdown code styling. Avoid prefixing or suffixing the JSON array with text. Do Wrap in nothing except raw JSON.`;

    const result = await generateWithProviderFallback({
      feature: "quiz",
      prompt
    });
    let questions = result.data;

    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error("Invalid response form from AI model.");
    }

    // Server-Side Word Count Cap Enforcement (12,000 words max)
    if (countQuizWords(questions) > 12000) {
      console.log(`[Quiz Standalone] Output exceeds 12,000 words (${countQuizWords(questions)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated quiz exceeds the maximum user-visible limit of 12,000 words. Please compress questions, options, and explanations to be strictly under 12,000 words total while preserving all question objects and educational accuracy.

---
RAW QUIZ JSON:
${JSON.stringify(questions)}
---

Return ONLY a valid JSON array containing exactly ${questionsCount} questions.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "quiz",
          prompt: compressionPrompt
        });
        if (Array.isArray(compRes.data) && compRes.data.length > 0) {
          questions = compRes.data;
        }
      } catch (compErr) {
        console.error("Quiz standalone bounded compression error:", compErr);
      }

      if (countQuizWords(questions) > 12000) {
        throw new Error("Generated quiz exceeded the maximum output limit of 12,000 words. Credits were not deducted.");
      }
    }

    const quizId = "quiz-" + Math.random().toString(36).substring(2, 14);
    const newQuiz = {
      id: quizId,
      userId,
      noteId: "standalone",
      title: `Practice Test: ${videoTitle}`,
      questionsJson: JSON.stringify(questions),
      createdAt: new Date().toISOString(),
      sourceType: "YOUTUBE" as const,
      sourceUrl: youtubeUrl,
      videoTitle,
      language,
      quizType
    };

    let finalQuiz = { ...newQuiz };
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const supabaseQuizId = await saveQuizToSupabase(userId, null, finalQuiz.title, questions);
        if (supabaseQuizId) {
          finalQuiz.id = supabaseQuizId;
        }
      } catch (err) {
        console.error("Error saving standalone quiz to Supabase:", err);
      }
    }

    const quizzes = serverDb.getQuizzes();
    quizzes.push(finalQuiz);
    serverDb.setQuizzes(quizzes);

    // DEDUCT CREDIT ONLY AFTER SUCCESSFUL GENERATION, PARSING AND SAVING
    await handleCreditDeductionOnSuccess(userId, finalQuiz.id, "quiz", `Credit deducted for standalone quiz`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 25, "generate_quiz", req);

    console.log("YOUTUBE_QUIZ_GENERATION_SUCCESS");
    const finalCreditsRemaining = await getUserCredits(userId, req);
    res.json({ success: true, quiz: finalQuiz, creditsRemaining: finalCreditsRemaining });
  } catch (err: any) {
    console.error("YOUTUBE_QUIZ_GENERATION_FAILED", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("YOUTUBE_QUIZ_GENERATION_FAILED");
    const classified = classifyError(err);
    res.status(classified.statusCode).json({ error: classified.error, errorCode: classified.errorCode, message: classified.error });
  }
});

// Generate Standalone Mind Map from YouTube
app.post("/api/mindmap/generate-standalone", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { youtubeUrl, language, customLanguageText, mindMapStyle, extractedText, videoTitle: reqVideoTitle, detailLevel } = req.body;
  if (!youtubeUrl && !extractedText) {
    return res.status(400).json({ error: "Missing YouTube URL or study source content" });
  }

  console.log("STANDALONE_MINDMAP_STARTED");

  const requiredCredits = calculateRequiredCredits("mindmap");

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    console.log("STANDALONE_MINDMAP_FAILED_NO_DEDUCTION");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  try {
    const note = await getAuthoritativeSavedNote(userId, req.body.noteId, { youtubeUrl, videoTitle: reqVideoTitle, extractedText });
    if (!note || !note.notesText || note.notesText.trim().length < 50) {
      console.log("STANDALONE_MINDMAP_FAILED_NO_DEDUCTION");
      return res.status(400).json({ error: "Mind map cannot be generated. No saved Pass 1 Revision Note is available. Please generate and save a study note first." });
    }

    const transcriptText = note.notesText;
    const videoTitle = note.title || reqVideoTitle || "Saved Revision Note";

    console.log("YOUTUBE_MINDMAP_TRANSCRIPT_SUCCESS");

    const finalLanguage = ((language as string) === "Custom" || (language as string) === "Other") ? customLanguageText : language;
    const isDoubleBubble = (mindMapStyle || "").toLowerCase().includes("double bubble");
    const isPastelBubble = (mindMapStyle || "").toLowerCase().includes("bubble") && !isDoubleBubble;
    const isComprehensive = detailLevel === "comprehensive" || !detailLevel || (mindMapStyle || "").toLowerCase().includes("detail") || (mindMapStyle || "").toLowerCase().includes("cover all") || (mindMapStyle || "").toLowerCase().includes("exhaustive");

    let prompt = "";
    if (isDoubleBubble) {
      prompt = `Based on the following lecture study material / transcript, create an EXHAUSTIVE and THOROUGH DOUBLE BUBBLE MAP (thinking map for comparing and contrasting two central subjects or concepts) in raw JSON format.
Language: ${finalLanguage || "English"}.

Identify the two most prominent or contrasting concepts/topics from the material (Concept A and Concept B).
Then identify:
1. Shared characteristics / similarities (common to BOTH Concept A and Concept B): Provide 6 to 10 comprehensive shared traits, core foundations, and overlapping principles from the content.
2. Unique characteristics / differences specific ONLY to Concept A: Provide 6 to 10 distinct properties, mechanisms, and specific aspects unique to Concept A.
3. Unique characteristics / differences specific ONLY to Concept B: Provide 6 to 10 distinct properties, mechanisms, and specific aspects unique to Concept B.

Content:
${transcriptText.slice(0, 32000)}

Your output JSON MUST strictly follow this structure:
{
  "type": "double_bubble",
  "title": "Comprehensive Comparison: Concept A vs Concept B",
  "style": "Double Bubble Map",
  "topicA": "Name of Concept A",
  "topicB": "Name of Concept B",
  "similarities": [
    "Shared principle 1",
    "Shared principle 2",
    "Shared principle 3",
    "Shared principle 4",
    "Shared principle 5",
    "Shared principle 6"
  ],
  "differencesA": [
    "Unique aspect A1",
    "Unique aspect A2",
    "Unique aspect A3",
    "Unique aspect A4",
    "Unique aspect A5",
    "Unique aspect A6"
  ],
  "differencesB": [
    "Unique aspect B1",
    "Unique aspect B2",
    "Unique aspect B3",
    "Unique aspect B4",
    "Unique aspect B5",
    "Unique aspect B6"
  ],
  "children": [
    {
      "title": "Shared Similarities",
      "children": [
        { "title": "Shared principle 1" },
        { "title": "Shared principle 2" },
        { "title": "Shared principle 3" },
        { "title": "Shared principle 4" },
        { "title": "Shared principle 5" },
        { "title": "Shared principle 6" }
      ]
    },
    {
      "title": "Concept A (Unique)",
      "children": [
        { "title": "Unique aspect A1" },
        { "title": "Unique aspect A2" },
        { "title": "Unique aspect A3" },
        { "title": "Unique aspect A4" },
        { "title": "Unique aspect A5" },
        { "title": "Unique aspect A6" }
      ]
    },
    {
      "title": "Concept B (Unique)",
      "children": [
        { "title": "Unique aspect B1" },
        { "title": "Unique aspect B2" },
        { "title": "Unique aspect B3" },
        { "title": "Unique aspect B4" },
        { "title": "Unique aspect B5" },
        { "title": "Unique aspect B6" }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    } else if (isPastelBubble) {
      prompt = `Based on the following lecture study material / transcript, create an EXHAUSTIVE, DETAILED organic radiating mind map in raw JSON format matching a visual pastel bubble map that covers ALL key concepts and themes from the material.
Generate it in language: ${finalLanguage || "English"}.
Keep core topic clear and descriptive (1 to 4 words, e.g. "CELL BIOLOGY & METABOLISM", "CALCULUS PRINCIPLES").
Create 6 to 10 main thematic branch pillars radiating outward (covering all chapters/domains of the lecture).
Under each branch pillar, create 3 to 6 comprehensive, informative subpoints covering specific facts, definitions, formulas, and mechanisms from the lecture.
Under key subpoints, you may also add detailed sub-children (e.g. definitions or examples) where relevant.

Content:
${transcriptText.slice(0, 32000)}

Your output JSON MUST strictly follow this recursive structure:
{
  "title": "CORE TOPIC",
  "style": "Pastel Bubble Map",
  "children": [
    {
      "title": "Pillar 1: Key Topic",
      "children": [
        { "title": "Subpoint 1 (Key definition or mechanism)" },
        { "title": "Subpoint 2 (Component or step)" },
        { "title": "Subpoint 3 (Formulas or conditions)" }
      ]
    },
    {
      "title": "Pillar 2: Major Concept",
      "children": [
        { "title": "Subpoint 4" },
        { "title": "Subpoint 5" }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    } else {
      prompt = `Based on the following lecture study material / transcript, create an EXHAUSTIVE, DEEPLY DETAILED hierarchical mind map covering ALL topics, subtopics, concepts, key definitions, formulas, arguments, mechanisms, and examples from the material.
Generate it in language: ${finalLanguage || "English"} and adhering to study outline style: ${mindMapStyle || "Comprehensive Detail Map"}.

CRITICAL REQUIREMENTS FOR FULL COVERAGE:
- COVER ALL MATERIAL: Highlight every main theme, concept, and key takeaway.
- WELL-STRUCTURED HIERARCHY:
  * Level 1: Core Subject / Central Theme
  * Level 2: 5 to 7 Major Thematic Branches (covering core chapters and concepts)
  * Level 3: 2 to 4 Crisp Subpoints per branch (key definitions, formulas, or applications)

Content:
${transcriptText.slice(0, 50000)}

Your output JSON MUST strictly follow this recursive structure:
{
  "title": "Core Subject",
  "style": "${mindMapStyle || "Comprehensive Detail Map"}",
  "children": [
    {
      "title": "Major Chapter / Section 1",
      "children": [
        {
          "title": "Subtopic A",
          "children": [
            { "title": "Key Definition or Formula: ..." },
            { "title": "Mechanism / Step: ..." },
            { "title": "Example or Practical Application: ..." }
          ]
        },
        {
          "title": "Subtopic B",
          "children": [
            { "title": "Crucial Principle: ..." },
            { "title": "Exceptions & Edge Cases: ..." }
          ]
        }
      ]
    },
    {
      "title": "Major Chapter / Section 2",
      "children": [
        {
          "title": "Subtopic C",
          "children": [
            { "title": "Core Rule: ..." },
            { "title": "Key Application: ..." }
          ]
        }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    }

    const result = await generateWithProviderFallback({
      feature: "mindmap",
      prompt
    });
    let mindMapData = result.data;

    if (!mindMapData.title) {
      throw new Error("Invalid mind map hierarchical structure generated.");
    }

    // Server-Side Word Count Cap Enforcement (8,000 words max)
    if (countMindMapWords(mindMapData) > 8000) {
      console.log(`[Mind Map Standalone] Output exceeds 8,000 words (${countMindMapWords(mindMapData)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated mind map exceeds the maximum user-visible limit of 8,000 words. Please compress node titles, labels, and descriptions to be strictly under 8,000 words total while preserving the complete node hierarchy and relationships.

---
RAW MIND MAP JSON:
${JSON.stringify(mindMapData)}
---

Return ONLY valid raw JSON matching the mind map structure.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "mindmap",
          prompt: compressionPrompt
        });
        if (compRes.data && typeof compRes.data === 'object' && compRes.data.title) {
          mindMapData = compRes.data;
        }
      } catch (compErr) {
        console.error("Mind map standalone bounded compression error:", compErr);
      }

      if (countMindMapWords(mindMapData) > 8000) {
        throw new Error("Generated mind map exceeded the maximum output limit of 8,000 words. Credits were not deducted.");
      }
    }

    const mapId = "map-" + Math.random().toString(36).substring(2, 14);
    const newMindMap = {
      id: mapId,
      userId,
      noteId: "standalone",
      title: videoTitle,
      mindMapJson: JSON.stringify(mindMapData),
      createdAt: new Date().toISOString(),
      sourceType: "YOUTUBE" as const,
      sourceUrl: youtubeUrl,
      videoTitle,
      language: finalLanguage || "English",
      mindMapStyle
    };

    let supabaseId: string | null = null;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      supabaseId = await saveMindmapToSupabase(userId, null, newMindMap.title, mindMapData);
      if (supabaseId) {
        newMindMap.id = supabaseId;
      }
    }

    // Always keep serverDb in sync
    const maps = serverDb.getMindMaps();
    const existingIdx = maps.findIndex(m => m.id === newMindMap.id);
    if (existingIdx !== -1) {
      maps[existingIdx] = newMindMap;
    } else {
      maps.unshift(newMindMap);
    }
    serverDb.setMindMaps(maps);

    console.log("STANDALONE_MINDMAP_SAVED");

    // Deduct required credits
    await handleCreditDeductionOnSuccess(userId, newMindMap.id, "mindmap", `Credit deducted for standalone mind map`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 25, "generate_mindmap", req);
    console.log("STANDALONE_MINDMAP_CREDIT_DEDUCTED");

    const finalCreditsRemaining = await getUserCredits(userId, req);
    res.json({ success: true, mindMap: newMindMap, creditsRemaining: finalCreditsRemaining });
  } catch (err: any) {
    console.error("YOUTUBE_MINDMAP_GENERATION_FAILED", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("STANDALONE_MINDMAP_FAILED_NO_DEDUCTION");
    const classified = classifyError(err);
    res.status(classified.statusCode).json({ error: classified.error, errorCode: classified.errorCode, message: classified.error });
  }
});

// Retrieve User's Mind Maps
app.get("/api/mindmap/my-maps", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      const { data: dbMaps, error } = await client
        .from("mindmaps")
        .select("*")
        .eq("user_id", userUuid)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Supabase mindmaps fetch failed:", error);
        return res.status(500).json({ error: "Database error fetching mind maps" });
      }

      console.log("SUPABASE_MINDMAPS_FETCH_SUCCESS");
      const mappedMaps = (dbMaps || []).map(mapSupabaseMindMapToLocal);
      return res.json({ success: true, mindMaps: mappedMaps });
    } catch (err) {
      console.error("Exception in Supabase mindmaps fetch:", err);
      return res.status(500).json({ error: "Exception fetching mind maps from database" });
    }
  } else {
    const userUuid = toUuid(userId);
    const maps = serverDb.getMindMaps().filter(m => m.userId === userId || m.userId === userUuid);
    return res.json({ success: true, mindMaps: maps });
  }
});

// Retrieve User's Quizzes
app.get("/api/quiz/my-quizzes", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    console.log("SUPABASE_QUIZ_FETCH_STARTED");
    console.log(`SUPABASE_QUIZ_FETCH_USER_ID: ${userId}`);

    try {
      const client = supabaseAdmin || supabase;
      const { data: dbQuizzes, error } = await client
        .from("quizzes")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (error) {
        console.log("SUPABASE_QUIZ_FETCH_FAILED");
        console.log(`SUPABASE_QUIZ_FETCH_ERROR_FULL: ${JSON.stringify(error)}`);
        const quizzes = serverDb.getQuizzes().filter(q => q.userId === userId);
        return res.json({ success: true, quizzes });
      }

      console.log("SUPABASE_QUIZ_FETCH_SUCCESS");
      const count = dbQuizzes ? dbQuizzes.length : 0;
      console.log(`SUPABASE_QUIZ_FETCH_COUNT: ${count}`);

      const mappedQuizzes = (dbQuizzes || []).map(quiz => {
        let questions: any[] = [];
        try {
          if (quiz.questions_json) {
            questions = typeof quiz.questions_json === "string" ? JSON.parse(quiz.questions_json) : quiz.questions_json;
          }
        } catch (e) {
          console.error("Error parsing questions_json:", e);
        }

        return {
          id: quiz.id,
          user_id: quiz.user_id,
          note_id: quiz.note_id || null,
          title: quiz.title,
          questions_json: quiz.questions_json,
          created_at: quiz.created_at,

          // Normalizations / expected fields
          questions: questions,
          questionsJson: typeof quiz.questions_json === "string" ? quiz.questions_json : JSON.stringify(quiz.questions_json),
          userId: quiz.user_id,
          noteId: quiz.note_id || "standalone",
          createdAt: quiz.created_at || new Date().toISOString()
        };
      });

      return res.json({ success: true, quizzes: mappedQuizzes });
    } catch (err: any) {
      console.log("SUPABASE_QUIZ_FETCH_FAILED");
      console.log(`SUPABASE_QUIZ_FETCH_ERROR_FULL: ${err.message || err}`);
      const quizzes = serverDb.getQuizzes().filter(q => q.userId === userId);
      return res.json({ success: true, quizzes });
    }
  } else {
    const quizzes = serverDb.getQuizzes().filter(q => q.userId === userId);
    res.json({ success: true, quizzes });
  }
});

// Debug My Quizzes Endpoint
app.get("/api/debug/my-quizzes", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let totalQuizzesForUser = 0;
  let quizzes: any[] = [];

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbQuizzes, error } = await client
        .from("quizzes")
        .select("*")
        .eq("user_id", userId);
      
      if (!error && dbQuizzes) {
        quizzes = dbQuizzes.map(quiz => {
          let questions: any[] = [];
          try {
            if (quiz.questions_json) {
              questions = typeof quiz.questions_json === "string" ? JSON.parse(quiz.questions_json) : quiz.questions_json;
            }
          } catch (e) {}

          return {
            id: quiz.id,
            user_id: quiz.user_id,
            note_id: quiz.note_id || null,
            title: quiz.title,
            questions_json: quiz.questions_json,
            created_at: quiz.created_at,
            questions: questions
          };
        });
        totalQuizzesForUser = quizzes.length;
      }
    } catch (err) {
      console.error("Error in debug my-quizzes:", err);
    }
  } else {
    const localQuizzes = serverDb.getQuizzes().filter(q => q.userId === userId);
    quizzes = localQuizzes.map(quiz => {
      let questions: any[] = [];
      try {
        if (quiz.questionsJson) {
          questions = JSON.parse(quiz.questionsJson);
        }
      } catch (e) {}

      return {
        id: quiz.id,
        user_id: quiz.userId,
        note_id: quiz.noteId === "standalone" ? null : quiz.noteId,
        title: quiz.title,
        questions_json: quiz.questionsJson,
        created_at: quiz.createdAt,
        questions: questions
      };
    });
    totalQuizzesForUser = quizzes.length;
  }

  res.json({
    currentUserId: userId,
    totalQuizzesForUser,
    quizzes
  });
});

// ==========================================
// Standalone YouTube / Note Flashcards Services
// ==========================================

// Generate Flashcards from Note
app.post(["/api/flashcards/generate-from-note", "/api/flashcards/generate"], async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { noteId, mode, cardCount } = req.body;
  if (!noteId) {
    return res.status(400).json({ error: "Missing noteId" });
  }

  let flashcardCount = 25;
  if (cardCount !== undefined && cardCount !== null && cardCount !== "") {
    if (Array.isArray(cardCount) || typeof cardCount === "object") {
      return res.status(400).json({ error: "Invalid card count format." });
    }
    const num = Number(cardCount);
    if (isNaN(num) || !Number.isInteger(num) || ![10, 25, 50, 100].includes(num)) {
      return res.status(400).json({ error: "Invalid card count. Supported values are 10, 25, 50, or 100." });
    }
    flashcardCount = num;
  }

  const requiredCredits = calculateRequiredCredits("flashcards", { flashcardCount });

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    console.log("NOTE_FLASHCARD_FAILED_NO_DEDUCTION");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  const selectedMode = mode || "Revision Mode";

  const fastKey = `fc_${userId}_${noteId}_${selectedMode}_${flashcardCount}`;
  const fastCached = getFastCache(fastKey);
  if (fastCached) {
    return res.json(fastCached);
  }

  const lockKey = `${userId}_NOTE_${noteId}_${selectedMode}_${flashcardCount}`;
  if (activeFlashcardGenerations.has(lockKey)) {
    return res.status(400).json({ error: "This flashcard set is already generating. Please wait." });
  }

  activeFlashcardGenerations.add(lockKey);
  console.log("FLASHCARD_FROM_NOTE_STARTED");
  console.log("FLASHCARD_GENERATION_STARTED");
  console.log("NOTE_FLASHCARD_GENERATION_STARTED");

  try {
    const note = await getAuthoritativeSavedNote(userId, noteId, { videoTitle: req.body.title });
    if (!note || !note.notesText || note.notesText.trim().length < 50) {
      console.log("NOTE_FLASHCARD_FAILED_NO_DEDUCTION");
      console.log("FLASHCARD_GENERATION_FAILED");
      return res.status(404).json({ error: "Flashcards cannot be generated. No saved Pass 1 Revision Note was found for this note ID." });
    }

    const sourceText = note.notesText;
    const langName = ((note.language as string) === "Custom" || (note.language as string) === "Other") && note.customLanguageText ? note.customLanguageText : note.language;

    let modePrompt = REVISION_FLASHCARD_PROMPT;
    const lowerMode = selectedMode.toLowerCase();
    if (lowerMode.includes("exam")) {
      modePrompt = EXAM_FLASHCARD_PROMPT;
    } else if (lowerMode.includes("formula")) {
      modePrompt = FORMULA_FLASHCARD_PROMPT;
    } else if (lowerMode.includes("concept")) {
      modePrompt = CONCEPT_FLASHCARD_PROMPT;
    }

    const prompt = `${UNIVERSAL_FLASHCARD_QUALITY_PROMPT}

FOCUS MODE INSTRUCTIONS (${selectedMode}):
${modePrompt}

Requested Flashcard Count: ${flashcardCount}
Language: ${langName || "English"}

Authoritative Pass 1 Generated Notes Source Content:
${sourceText}

Return ONLY a valid JSON array containing exactly ${flashcardCount} flashcards following the specified output schema. No markdown fences or commentary.`;

    const result = await generateWithProviderFallback({
      feature: "flashcard",
      prompt
    });
    const rawFlashcards = result.data;

    if (!Array.isArray(rawFlashcards) || rawFlashcards.length === 0) {
      throw new Error("Parsed content is not a valid JSON array.");
    }
    const seenFronts = new Set<string>();
    let flashcards: any[] = [];
    for (const card of rawFlashcards) {
      if (!card || typeof card !== "object" || !card.front || !card.back) {
        throw new Error("Invalid flashcard structure: missing front or back field.");
      }
      const key = String(card.front).trim().toLowerCase();
      if (!seenFronts.has(key)) {
        seenFronts.add(key);
        flashcards.push(card);
      }
    }

    // Server-Side Word Count Cap Enforcement (8,000 words max)
    if (countFlashcardWords(flashcards) > 8000) {
      console.log(`[Flashcard Generation] Output exceeds 8,000 words (${countFlashcardWords(flashcards)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated flashcard set exceeds the maximum user-visible limit of 8,000 words. Please compress card fronts, backs, and explanations to be strictly under 8,000 words total while preserving all flashcard objects and educational accuracy.

---
RAW FLASHCARDS JSON:
${JSON.stringify(flashcards)}
---

Return ONLY a valid JSON array containing exactly ${flashcardCount} flashcards.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "flashcard",
          prompt: compressionPrompt
        });
        if (Array.isArray(compRes.data) && compRes.data.length > 0) {
          flashcards = compRes.data;
        }
      } catch (compErr) {
        console.error("Flashcard bounded compression error:", compErr);
      }

      if (countFlashcardWords(flashcards) > 8000) {
        throw new Error("Generated flashcards exceeded the maximum output limit of 8,000 words. Credits were not deducted.");
      }
    }

    const setId = "fc-" + Math.random().toString(36).substring(2, 14);
    const newSet = {
      id: setId,
      userId,
      noteId: note.id,
      generationId: note.generationId || null,
      sourceType: "NOTE" as const,
      sourceUrl: note.youtubeUrl || null,
      videoTitle: note.title,
      title: `Flashcards: ${note.title}`,
      language: langName || "English",
      mode: selectedMode,
      cardCount: flashcards.length,
      flashcardsJson: JSON.stringify(flashcards),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    let supabaseId: string | null = null;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      supabaseId = await saveFlashcardSetToSupabase(userId, note.id, newSet.title, flashcards);
      if (supabaseId) {
        newSet.id = supabaseId;
      }
    }

    if (!supabaseId) {
      const sets = serverDb.getFlashcardSets();
      sets.push(newSet);
      serverDb.setFlashcardSets(sets);
    }

    await handleCreditDeductionOnSuccess(userId, newSet.id, "flashcards", `Credit deducted for generating flashcards from note`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 20, "generate_flashcards", req);
    console.log("FLASHCARD_CREDIT_DEDUCTED");
    console.log("NOTE_FLASHCARD_GENERATION_SUCCESS");
    console.log("FLASHCARD_GENERATION_SUCCESS");
    console.log("FLASHCARD_SET_SAVED");
    
    const finalCreditsRemaining = await getUserCredits(userId, req);
    const fcResponse = { success: true, flashcardSet: newSet, creditsRemaining: finalCreditsRemaining };
    setFastCache(fastKey, fcResponse);
    res.json(fcResponse);

  } catch (err: any) {
    console.error("FLASHCARD_FROM_NOTE_FAILED:", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("NOTE_FLASHCARD_FAILED_NO_DEDUCTION");
    console.log("FLASHCARD_GENERATION_FAILED");
    const errMsg = err?.message || "Failed to generate flashcards from note. Please try again.";
    res.status(500).json({ error: errMsg, message: errMsg });
  } finally {
    activeFlashcardGenerations.delete(lockKey);
  }
});

// Generate Flashcards from Youtube Link
app.post("/api/flashcards/generate-standalone", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { youtubeUrl, language, customLanguageText, cardCount, mode, extractedText, videoTitle: reqVideoTitle } = req.body;
  if (!youtubeUrl && !extractedText) {
    return res.status(400).json({ error: "Missing YouTube URL or study source content" });
  }

  let flashcardCount = 25;
  if (cardCount !== undefined && cardCount !== null && cardCount !== "") {
    if (Array.isArray(cardCount) || typeof cardCount === "object") {
      return res.status(400).json({ error: "Invalid card count format." });
    }
    const num = Number(cardCount);
    if (isNaN(num) || !Number.isInteger(num) || ![10, 25, 50, 100].includes(num)) {
      return res.status(400).json({ error: "Invalid card count. Supported values are 10, 25, 50, or 100." });
    }
    flashcardCount = num;
  }

  const requiredCredits = calculateRequiredCredits("flashcards", { flashcardCount });

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    console.log("STANDALONE_FLASHCARD_FAILED_NO_DEDUCTION");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  const selectedMode = mode || "Revision Mode";
  const finalLanguage = ((language as string) === "Custom" || (language as string) === "Other") ? customLanguageText : language;

  const lockKey = `${userId}_YOUTUBE_${youtubeUrl || 'text'}_${selectedMode}_${flashcardCount}`;
  if (activeFlashcardGenerations.has(lockKey)) {
    return res.status(400).json({ error: "This flashcard set is active in processing. Please do not double click." });
  }

  activeFlashcardGenerations.add(lockKey);
  console.log("FLASHCARD_GENERATION_STARTED");

  try {
    const note = await getAuthoritativeSavedNote(userId, req.body.noteId, { youtubeUrl, videoTitle: reqVideoTitle, extractedText });
    if (!note || !note.notesText || note.notesText.trim().length < 50) {
      console.log("STANDALONE_FLASHCARD_FAILED_NO_DEDUCTION");
      console.log("FLASHCARD_GENERATION_FAILED");
      return res.status(400).json({ error: "Flashcards cannot be generated. No saved Pass 1 Revision Note is available. Please generate and save a study note first." });
    }

    const transcriptText = note.notesText;
    const videoTitle = note.title || reqVideoTitle || "Saved Revision Note";

    console.log("FLASHCARD_TRANSCRIPT_SUCCESS");

    let modePrompt = REVISION_FLASHCARD_PROMPT;
    const lowerMode = selectedMode.toLowerCase();
    if (lowerMode.includes("exam")) {
      modePrompt = EXAM_FLASHCARD_PROMPT;
    } else if (lowerMode.includes("formula")) {
      modePrompt = FORMULA_FLASHCARD_PROMPT;
    } else if (lowerMode.includes("concept")) {
      modePrompt = CONCEPT_FLASHCARD_PROMPT;
    }

    const prompt = `${UNIVERSAL_FLASHCARD_QUALITY_PROMPT}

FOCUS MODE INSTRUCTIONS (${selectedMode}):
${modePrompt}

Requested Flashcard Count: ${flashcardCount}
Language: ${finalLanguage || "English"}

Authoritative Pass 1 Generated Notes Source Content:
${transcriptText}

Return ONLY a valid JSON array containing exactly ${flashcardCount} flashcards following the specified output schema. No markdown fences or commentary.`;

    const result = await generateWithProviderFallback({
      feature: "flashcard",
      prompt
    });
    const rawFlashcards = result.data;

    if (!Array.isArray(rawFlashcards) || rawFlashcards.length === 0) {
      throw new Error("Invalid response format. Not a JSON array.");
    }
    const seenFronts = new Set<string>();
    let flashcards: any[] = [];
    for (const card of rawFlashcards) {
      if (!card || typeof card !== "object" || !card.front || !card.back) {
        throw new Error("Invalid flashcard structure: missing front or back field.");
      }
      const key = String(card.front).trim().toLowerCase();
      if (!seenFronts.has(key)) {
        seenFronts.add(key);
        flashcards.push(card);
      }
    }

    // Server-Side Word Count Cap Enforcement (8,000 words max)
    if (countFlashcardWords(flashcards) > 8000) {
      console.log(`[Flashcard Standalone] Output exceeds 8,000 words (${countFlashcardWords(flashcards)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated flashcard set exceeds the maximum user-visible limit of 8,000 words. Please compress card fronts, backs, and explanations to be strictly under 8,000 words total while preserving all flashcard objects and educational accuracy.

---
RAW FLASHCARDS JSON:
${JSON.stringify(flashcards)}
---

Return ONLY a valid JSON array containing exactly ${flashcardCount} flashcards.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "flashcard",
          prompt: compressionPrompt
        });
        if (Array.isArray(compRes.data) && compRes.data.length > 0) {
          flashcards = compRes.data;
        }
      } catch (compErr) {
        console.error("Flashcards standalone bounded compression error:", compErr);
      }

      if (countFlashcardWords(flashcards) > 8000) {
        throw new Error("Generated flashcards exceeded the maximum output limit of 8,000 words. Credits were not deducted.");
      }
    }

    const setId = "fc-" + Math.random().toString(36).substring(2, 14);
    const newSet = {
      id: setId,
      userId,
      noteId: null,
      generationId: null,
      sourceType: "YOUTUBE" as const,
      sourceUrl: youtubeUrl,
      videoTitle,
      title: `Flashcards: ${videoTitle}`,
      language: finalLanguage || "English",
      mode: selectedMode,
      cardCount: flashcards.length,
      flashcardsJson: JSON.stringify(flashcards),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    let supabaseId: string | null = null;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      supabaseId = await saveFlashcardSetToSupabase(userId, null, newSet.title, flashcards);
      if (supabaseId) {
        newSet.id = supabaseId;
      }
    }

    if (!supabaseId) {
      const sets = serverDb.getFlashcardSets();
      sets.push(newSet);
      serverDb.setFlashcardSets(sets);
    }

    await handleCreditDeductionOnSuccess(userId, newSet.id, "flashcards", `Credit deducted for standalone flashcards`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 20, "generate_flashcards", req);
    console.log("FLASHCARD_CREDIT_DEDUCTED");
    console.log("STANDALONE_FLASHCARD_GENERATION_SUCCESS");
    console.log("FLASHCARD_GENERATION_SUCCESS");
    console.log("FLASHCARD_SET_SAVED");
    
    const finalCreditsRemaining = await getUserCredits(userId, req);
    res.json({ success: true, flashcardSet: newSet, creditsRemaining: finalCreditsRemaining });

  } catch (err: any) {
    console.error("FLASHCARD_STANDALONE_FAILED:", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("STANDALONE_FLASHCARD_FAILED_NO_DEDUCTION");
    console.log("FLASHCARD_GENERATION_FAILED");
    const classified = classifyError(err);
    res.status(classified.statusCode).json({ error: classified.error, errorCode: classified.errorCode, message: classified.error });
  } finally {
    activeFlashcardGenerations.delete(lockKey);
  }
});

// Get User's Flashcards sets
app.get("/api/flashcards/my-sets", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const { data: dbSets, error } = await client
        .from("flashcard_sets")
        .select("*")
        .or(`user_id.eq.${userId},user_id.eq.${userUuid}`)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Supabase flashcard sets fetch failed:", error);
        return res.status(500).json({ error: "Database error fetching flashcard sets" });
      }

      console.log("SUPABASE_FLASHCARDS_FETCH_SUCCESS");
      const mappedSets = (dbSets || []).map(mapSupabaseFlashcardSetToLocal);
      return res.json({ success: true, flashcardSets: mappedSets });
    } catch (err) {
      console.error("Exception in Supabase flashcard sets fetch:", err);
      return res.status(500).json({ error: "Exception fetching flashcard sets from database" });
    }
  } else {
    const sets = serverDb.getFlashcardSets().filter(s => s.userId === userId);
    console.log("MY_FLASHCARDS_LOADED");
    return res.json({ success: true, flashcardSets: sets });
  }
});

// Delete Flashcard set
app.delete("/api/flashcards/set/:id", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;

  if (USE_SUPABASE && !userId.startsWith("guest-session-") && id.length === 36) {
    try {
      const client = supabaseAdmin || supabase;
      const { error } = await client
        .from("flashcard_sets")
        .delete()
        .eq("id", id)
        .eq("user_id", userId);
      if (error) {
        console.error("Supabase flashcard set delete failed:", error);
      }
    } catch (err) {
      console.error("Exception in Supabase flashcard set delete:", err);
    }
  }

  let sets = serverDb.getFlashcardSets();
  const index = sets.findIndex(s => s.id === id && s.userId === userId);
  if (index !== -1) {
    sets.splice(index, 1);
    serverDb.setFlashcardSets(sets);
  }

  // clear progress
  let progress = serverDb.getFlashcardProgress();
  progress = progress.filter(p => !(p.flashcardSetId === id && p.userId === userId));
  serverDb.setFlashcardProgress(progress);

  res.json({ success: true, message: "Flashcard set removed successfully" });
});

// Save card review difficulty progress
app.post("/api/flashcards/progress", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { flashcardSetId, cardIndex, difficultyMarked, status: reqStatus } = req.body;
  const statusVal = difficultyMarked || reqStatus;
  if (!flashcardSetId || cardIndex === undefined || !statusVal) {
    return res.status(400).json({ error: "Missing required progress parameters" });
  }

  // Verify ownership of flashcard set and note
  let set = serverDb.getFlashcardSets().find(s => s.id === flashcardSetId);
  if (!set && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbSet } = await client.from("flashcard_sets").select("*").eq("id", flashcardSetId).maybeSingle();
      if (dbSet) {
        set = mapSupabaseFlashcardSetToLocal(dbSet);
      }
    } catch (err) {
      console.error("Error finding flashcard set in Supabase:", err);
    }
  }

  if (set && set.userId && set.userId !== userId) {
    return res.status(403).json({ error: "Forbidden: Flashcard set does not belong to user" });
  }
  if (set && set.noteId) {
    let noteObj = serverDb.getNotes().find(n => n.id === set.noteId);
    if (!noteObj && USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const { data: dbNote } = await client.from("notes").select("*").eq("id", set.noteId).maybeSingle();
        if (dbNote) {
          noteObj = mapSupabaseNoteToLocal(dbNote);
        }
      } catch (e) {}
    }
    if (noteObj && noteObj.userId && noteObj.userId !== userId) {
      return res.status(403).json({ error: "Forbidden: Flashcard note does not belong to user" });
    }
  }

  let progress = serverDb.getFlashcardProgress();
  const existingIdx = progress.findIndex(p => p.flashcardSetId === flashcardSetId && p.cardIndex === cardIndex && p.userId === userId);
  let isFirstReviewForCard = existingIdx === -1;

  if (isFirstReviewForCard && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = toUuid(userId);
      const setUuid = toUuid(flashcardSetId);
      const { data: dbProgress } = await client
        .from("flashcard_progress")
        .select("id")
        .eq("user_id", userUuid)
        .eq("flashcard_set_id", setUuid)
        .eq("card_index", cardIndex)
        .limit(1);
      if (dbProgress && dbProgress.length > 0) {
        isFirstReviewForCard = false;
      }
    } catch (e) {}
  }

  if (existingIdx !== -1) {
    progress[existingIdx].difficultyMarked = statusVal;
    progress[existingIdx].lastReviewedAt = new Date().toISOString();
  } else {
    progress.push({
      id: "pfc-" + Math.random().toString(36).substring(2, 14),
      userId,
      flashcardSetId,
      cardIndex,
      difficultyMarked: statusVal,
      lastReviewedAt: new Date().toISOString()
    });
  }

  serverDb.setFlashcardProgress(progress);

  // Persist directly to Supabase table flashcard_progress
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      await saveFlashcardProgressToSupabase(userId, flashcardSetId, cardIndex, statusVal);
    } catch (dbErr: any) {
      console.error("[flashcards/progress] Supabase persistence error:", dbErr);
      return res.status(500).json({ error: `Failed to save flashcard progress: ${dbErr.message || dbErr}` });
    }
  }

  // Weak Topics System tracker integration
  let weakTopicResult = null;
  try {
    const rawLower = String(statusVal).toLowerCase();
    const isDontKnow = rawLower === "don't know" || rawLower === "dont_know" || rawLower === "dont know" || rawLower === "hard";
    const isKnown = rawLower === "known" || rawLower === "easy" || rawLower === "medium" || rawLower === "mastered";

    if (set && set.flashcardsJson) {
      let cards: any[] = [];
      try {
        cards = typeof set.flashcardsJson === 'string' ? JSON.parse(set.flashcardsJson) : set.flashcardsJson;
      } catch (e) {
        console.error("Failed to parse flashcardsJson:", e);
      }
      const card = cards[cardIndex];
      if (card) {
        let noteTitle = "Study Source";
        if (set.noteId) {
          let noteObj = serverDb.getNotes().find(n => n.id === set.noteId);
          if (!noteObj && USE_SUPABASE && !userId.startsWith("guest-session-")) {
            try {
              const client = supabaseAdmin || supabase;
              const { data: dbNote } = await client.from("notes").select("*").eq("id", set.noteId).maybeSingle();
              if (dbNote) {
                noteObj = mapSupabaseNoteToLocal(dbNote);
              }
            } catch (e) {}
          }
          noteTitle = noteObj?.title || "Study Source";
        } else {
          noteTitle = set.title || set.videoTitle || "Study Source";
        }

        const topic = card.topic || "Flashcard Concept";
        const questionOrCardText = card.front || card.question || "Concept";
        const correctAnswer = card.back || card.answer || "";

        if (isDontKnow) {
          weakTopicResult = await saveWeakTopic({
            userId,
            noteId: set.noteId || undefined,
            noteTitle,
            sourceType: 'flashcard',
            sourceId: flashcardSetId,
            topic,
            questionOrCardText,
            correctAnswer,
            userAnswer: "[Marked Don't Know]",
            weaknessReason: 'flashcard_hard',
            difficulty: 'medium',
            isCorrect: false,
            isFirstAttempt: isFirstReviewForCard
          });
        } else if (isKnown) {
          weakTopicResult = await saveWeakTopic({
            userId,
            noteId: set.noteId || undefined,
            noteTitle,
            sourceType: 'flashcard',
            sourceId: flashcardSetId,
            topic,
            questionOrCardText,
            correctAnswer,
            userAnswer: "[Marked Known]",
            weaknessReason: 'flashcard_hard',
            difficulty: 'medium',
            isCorrect: true,
            isFirstAttempt: isFirstReviewForCard
          });
        }
      }
    }
  } catch (err) {
    console.error("Failed to save weak topic from flashcard:", err);
  }

  let xpRes = { earnedXp: 0, isNewReward: false, totalXp: 0 };
  try {
    xpRes = await awardUserXpAndStreak(userId, 15, "study_flashcards", req, {
      sourceId: `${flashcardSetId}_${cardIndex}`
    });
  } catch (e) {
    console.error("Failed to award study flashcard XP:", e);
  }
  console.log("FLASHCARD_PROGRESS_SAVED");
  res.json({ success: true, status: statusVal, weakTopic: weakTopicResult, xpAwarded: xpRes.earnedXp });
});

// Retrieve card review progress for a set
app.get("/api/flashcards/progress/:setId", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { setId } = req.params;
  const setUuid = toUuid(setId);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      const { data: dbProgress, error: progErr } = await client
        .from("flashcard_progress")
        .select("*")
        .eq("user_id", userUuid)
        .eq("set_id", setUuid);

      if (progErr) {
        console.error("[flashcards/progress/:setId] Supabase fetch error:", progErr);
      } else if (dbProgress) {
        const mapped = dbProgress.map(p => ({
          id: p.id,
          userId: userId,
          flashcardSetId: setId,
          cardIndex: p.card_index,
          difficultyMarked: p.status,
          status: p.status,
          lastReviewedAt: p.updated_at
        }));
        return res.json({ success: true, progress: mapped });
      }
    } catch (e) {
      console.error("[flashcards/progress/:setId] Exception fetching from Supabase:", e);
    }
  }

  const progressList = serverDb.getFlashcardProgress().filter(p => (p.flashcardSetId === setId || toUuid(p.flashcardSetId) === setUuid) && (p.userId === userId || p.userId === toUuid(userId)));
  res.json({ success: true, progress: progressList });
});

// ==========================================
// FEATURE 3: AI Mind Map Generator Routes
// ==========================================

// Generate/Load Mind Map
app.post("/api/mindmap/generate", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { noteId, mindMapStyle, detailLevel, forceRegenerate } = req.body;
  if (!noteId) {
    return res.status(400).json({ error: "Missing Note ID" });
  }

  const fastKey = `mindmap_${userId}_${noteId}_${mindMapStyle || 'default'}_${detailLevel || 'default'}`;
  if (!forceRegenerate) {
    const fastCached = getFastCache(fastKey);
    if (fastCached) {
      console.log("[MINDMAP_FAST_CACHE_HIT] Loaded from fast memory cache");
      return res.json(fastCached);
    }
  }

  const userUuid = toUuid(userId);
  const targetUuid = toUuid(noteId);

  const note = await getAuthoritativeSavedNote(userId, noteId, { videoTitle: req.body.title });
  if (!note || !note.notesText || note.notesText.trim().length < 50) {
    return res.status(404).json({ error: "Mind map cannot be generated. No saved Pass 1 Revision Note was found for this note ID." });
  }

  // 1. DATABASE-FIRST PERSISTENCE CHECK: If a saved mind map already exists, return it immediately without AI call or credit deduction
  if (!forceRegenerate) {
    let existingMap: MindMap | null = null;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const dbUserUuid = await ensureUserInSupabase(client, userId);
        const { data: dbMaps, error } = await client
          .from("mindmaps")
          .select("*")
          .eq("user_id", dbUserUuid)
          .eq("note_id", targetUuid)
          .order("created_at", { ascending: false })
          .limit(1);

        if (!error && dbMaps && dbMaps.length > 0) {
          existingMap = mapSupabaseMindMapToLocal(dbMaps[0]);
          // Synchronize local memory cache
          const maps = serverDb.getMindMaps();
          const existingIdx = maps.findIndex(m => m.id === existingMap!.id || (m.noteId && toUuid(m.noteId) === targetUuid));
          if (existingIdx !== -1) {
            maps[existingIdx] = existingMap;
          } else {
            maps.unshift(existingMap);
          }
          serverDb.setMindMaps(maps);
        }
      } catch (err) {
        console.error("Error checking mindmap cache in Supabase:", err);
      }
    }

    if (!existingMap) {
      existingMap = serverDb.getMindMaps().find(m => 
        (m.userId === userId || m.userId === userUuid) &&
        (m.noteId === noteId || (m.noteId && toUuid(m.noteId) === targetUuid))
      ) || null;
    }

    if (existingMap) {
      console.log("[MINDMAP_CACHE_HIT] Loaded existing saved mind map from database for note:", noteId);
      const remainingCredits = await getUserCredits(userId, req);
      const resp = { success: true, mindMap: existingMap, mindmap: existingMap, cached: true, creditsRemaining: remainingCredits };
      setFastCache(fastKey, resp);
      return res.json(resp);
    }
  }

  // 2. IN-FLIGHT CONCURRENCY GUARD: Synchronous lock to prevent duplicate parallel creations
  const inFlightLockKey = `mindmap_${userId}_${targetUuid}`;
  if (activePromises.has(inFlightLockKey)) {
    console.log("[MINDMAP_CONCURRENT_BLOCKED] Generation already in flight for:", inFlightLockKey);
    try {
      const result = await activePromises.get(inFlightLockKey);
      return res.json(result);
    } catch (err: any) {
      return res.status(500).json({ error: err.message || "Mind map generation in progress" });
    }
  }

  console.log("MINDMAP_GENERATION_STARTED");
  console.log("MINDMAP_CREDIT_CHECK_STARTED");

  const requiredCredits = calculateRequiredCredits("mindmap");

  let remainingCredits = 0;
  if (userId.startsWith("guest-session-")) {
    const deviceKey = computeDeviceKey(req);
    remainingCredits = getGuestCredits(deviceKey);
  } else {
    remainingCredits = await getUserCredits(userId, req);
  }

  if (remainingCredits < requiredCredits) {
    console.log("CREDIT_CHECK_FAILED");
    console.log("MINDMAP_GENERATION_FAILED");
    return res.status(403).json({
      error: "OUT_OF_CREDITS",
      message: `You need ${requiredCredits} credits to generate this, but you only have ${remainingCredits} credits.`
    });
  }
  console.log("CREDIT_CHECK_PASSED");

  const textContent = note.notesText;
  const generationId = note.generationId || note.id;

  const runPromise = (async () => {
    const isDoubleBubble = (mindMapStyle || "").toLowerCase().includes("double bubble");
    const isPastelBubble = (mindMapStyle || "").toLowerCase().includes("bubble") && !isDoubleBubble;
    const isComprehensive = detailLevel === "comprehensive" || !detailLevel || (mindMapStyle || "").toLowerCase().includes("detail") || (mindMapStyle || "").toLowerCase().includes("cover all") || (mindMapStyle || "").toLowerCase().includes("exhaustive");

    let prompt = "";
    if (isDoubleBubble) {
      prompt = `Based on the following study notes, create an EXHAUSTIVE and THOROUGH DOUBLE BUBBLE MAP (thinking map for comparing and contrasting two central subjects or concepts) in raw JSON format.
Identify the two most prominent or contrasting concepts/topics from the material (Concept A and Concept B).
Then generate an exhaustive comparison covering ALL dimensions:
1. Shared characteristics / similarities (common to BOTH Concept A and Concept B): 6 to 10 comprehensive shared traits and core foundations.
2. Unique characteristics / differences specific ONLY to Concept A: 6 to 10 distinct properties and specific aspects.
3. Unique characteristics / differences specific ONLY to Concept B: 6 to 10 distinct properties and specific aspects.

Study Notes:
${textContent}

Your output JSON MUST strictly follow this structure:
{
  "type": "double_bubble",
  "title": "Comprehensive Comparison: Concept A vs Concept B",
  "style": "Double Bubble Map",
  "topicA": "Name of Concept A",
  "topicB": "Name of Concept B",
  "similarities": [
    "Shared principle 1",
    "Shared principle 2",
    "Shared principle 3",
    "Shared principle 4",
    "Shared principle 5",
    "Shared principle 6"
  ],
  "differencesA": [
    "Unique aspect A1",
    "Unique aspect A2",
    "Unique aspect A3",
    "Unique aspect A4",
    "Unique aspect A5",
    "Unique aspect A6"
  ],
  "differencesB": [
    "Unique aspect B1",
    "Unique aspect B2",
    "Unique aspect B3",
    "Unique aspect B4",
    "Unique aspect B5",
    "Unique aspect B6"
  ],
  "children": [
    {
      "title": "Shared Similarities",
      "children": [
        { "title": "Shared principle 1" },
        { "title": "Shared principle 2" },
        { "title": "Shared principle 3" },
        { "title": "Shared principle 4" },
        { "title": "Shared principle 5" },
        { "title": "Shared principle 6" }
      ]
    },
    {
      "title": "Concept A (Unique)",
      "children": [
        { "title": "Unique aspect A1" },
        { "title": "Unique aspect A2" },
        { "title": "Unique aspect A3" },
        { "title": "Unique aspect A4" },
        { "title": "Unique aspect A5" },
        { "title": "Unique aspect A6" }
      ]
    },
    {
      "title": "Concept B (Unique)",
      "children": [
        { "title": "Unique aspect B1" },
        { "title": "Unique aspect B2" },
        { "title": "Unique aspect B3" },
        { "title": "Unique aspect B4" },
        { "title": "Unique aspect B5" },
        { "title": "Unique aspect B6" }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    } else if (isPastelBubble) {
      prompt = `Based on the following lecture study notes, create an EXHAUSTIVE, DETAILED organic radiating mind map in raw JSON format matching a visual pastel bubble map that covers ALL key concepts and themes from the material.
Keep core topic clear and descriptive (1 to 4 words, e.g. "CELL BIOLOGY & ENERGETICS", "MACROECONOMICS").
Create 6 to 10 main thematic branch pillars radiating outward (covering every major section of the notes).
Under each branch pillar, create 3 to 6 comprehensive, informative subpoints covering specific facts, definitions, formulas, and mechanisms.
Under key subpoints, you may also add detailed sub-children where relevant.

Study Notes:
${textContent}

Your output JSON MUST strictly follow this recursive structure:
{
  "title": "CORE TOPIC",
  "style": "Pastel Bubble Map",
  "children": [
    {
      "title": "Pillar 1: Key Topic",
      "children": [
        { "title": "Subpoint 1 (Key definition or mechanism)" },
        { "title": "Subpoint 2 (Component or step)" },
        { "title": "Subpoint 3 (Formulas or conditions)" }
      ]
    },
    {
      "title": "Pillar 2: Major Concept",
      "children": [
        { "title": "Subpoint 4" },
        { "title": "Subpoint 5" }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    } else {
      prompt = `Based on the following lecture study notes, create an EXHAUSTIVE, DEEPLY DETAILED hierarchical mind map covering ALL topics, subtopics, concepts, key definitions, formulas, arguments, mechanisms, and examples from the material.
Adhere to study outline style: ${mindMapStyle || "Comprehensive Detail Map"}.

CRITICAL REQUIREMENTS FOR FULL COVERAGE:
- COVER ALL MATERIAL: Highlight every main theme, concept, and key takeaway.
- WELL-STRUCTURED HIERARCHY:
  * Level 1: Core Subject / Central Theme
  * Level 2: 5 to 7 Major Thematic Branches (covering core chapters and concepts)
  * Level 3: 2 to 4 Crisp Subpoints per branch (key definitions, formulas, or applications)

Study Notes Content:
${textContent}

Your output JSON MUST strictly follow this recursive structure:
{
  "title": "Core Subject",
  "style": "${mindMapStyle || "Comprehensive Detail Map"}",
  "children": [
    {
      "title": "Major Chapter / Section 1",
      "children": [
        {
          "title": "Subtopic A",
          "children": [
            { "title": "Key Definition or Formula: ..." },
            { "title": "Mechanism / Step: ..." },
            { "title": "Example or Practical Application: ..." }
          ]
        },
        {
          "title": "Subtopic B",
          "children": [
            { "title": "Crucial Principle: ..." },
            { "title": "Exceptions & Edge Cases: ..." }
          ]
        }
      ]
    },
    {
      "title": "Major Chapter / Section 2",
      "children": [
        {
          "title": "Subtopic C",
          "children": [
            { "title": "Core Rule: ..." },
            { "title": "Key Application: ..." }
          ]
        }
      ]
    }
  ]
}

Return ONLY valid raw JSON and absolutely nothing else. Do not wrap in markdown or backticks. JSON output:`;
    }

    const result = await generateWithProviderFallback({
      feature: "mindmap",
      prompt
    });
    let mindMapData = result.data;

    if (!mindMapData.title) {
      throw new Error("Invalid mind map JSON parsed");
    }

    // Server-Side Word Count Cap Enforcement (8,000 words max)
    if (countMindMapWords(mindMapData) > 8000) {
      console.log(`[Mind Map Generation] Output exceeds 8,000 words (${countMindMapWords(mindMapData)} words). Attempting bounded compression...`);
      const compressionPrompt = `The following generated mind map exceeds the maximum user-visible limit of 8,000 words. Please compress node titles, labels, and descriptions to be strictly under 8,000 words total while preserving the complete node hierarchy and relationships.

---
RAW MIND MAP JSON:
${JSON.stringify(mindMapData)}
---

Return ONLY valid raw JSON matching the mind map structure.`;

      try {
        const compRes = await generateWithProviderFallback({
          feature: "mindmap",
          prompt: compressionPrompt
        });
        if (compRes.data && typeof compRes.data === 'object' && compRes.data.title) {
          mindMapData = compRes.data;
        }
      } catch (compErr) {
        console.error("Mind map bounded compression error:", compErr);
      }

      if (countMindMapWords(mindMapData) > 8000) {
        throw new Error("Generated mind map exceeded the maximum output limit of 8,000 words. Credits were not deducted.");
      }
    }

    const mapId = "map-" + Math.random().toString(36).substring(2, 14);
    const newMindMap: MindMap = {
      id: mapId,
      userId,
      noteId,
      generationId,
      title: note.title,
      mindMapJson: JSON.stringify(mindMapData),
      createdAt: new Date().toISOString(),
      mindMapStyle: mindMapStyle || "Expandable Tree Map"
    };

    let supabaseId: string | null = null;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      supabaseId = await saveMindmapToSupabase(userId, noteId, newMindMap.title, mindMapData);
      if (supabaseId) {
        newMindMap.id = supabaseId;
      } else {
        throw new Error("Failed to persist mind map to database. Credits were not deducted.");
      }
    }

    // Always keep serverDb synchronized with verified persistence
    const maps = serverDb.getMindMaps();
    const existingIdx = maps.findIndex(m => 
      (m.userId === userId || m.userId === userUuid) &&
      (m.noteId === noteId || (m.noteId && toUuid(m.noteId) === targetUuid))
    );
    if (existingIdx !== -1) {
      maps[existingIdx] = newMindMap;
    } else {
      maps.unshift(newMindMap);
    }
    serverDb.setMindMaps(maps);

    // Canonical Sync: if this note belongs to an Institute Master Content, sync to parent workspace note
    try {
      const masterContents = instituteStore.getMasterContents();
      const masterNote = masterContents.find(c => 
        c.status === 'published' && 
        (c.id === noteId || c.sourceNoteId === noteId || (c.sourceArtifactId && c.sourceArtifactId === noteId) || toUuid(c.sourceNoteId || '') === targetUuid)
      );
      if (masterNote) {
        const nowIso = new Date().toISOString();
        if (!masterNote.contentPayload || typeof masterNote.contentPayload !== 'object') {
          masterNote.contentPayload = { notesText: String(masterNote.contentPayload || '') };
        }
        masterNote.contentPayload.mindMapData = mindMapData;
        masterNote.contentPayload.mindMapStyle = mindMapStyle || "Expandable Tree Map";
        masterNote.contentPayload.mindMapId = newMindMap.id;
        (masterNote as any).hasMindmap = true;
        masterNote.version = (masterNote.version || 1) + 1;
        masterNote.updatedAt = nowIso;
        if (!Array.isArray(masterNote.versionHistory)) {
          masterNote.versionHistory = [];
        }
        masterNote.versionHistory.push({
          version: masterNote.version,
          title: masterNote.title,
          contentPayload: masterNote.contentPayload,
          updatedByUserId: userId,
          updatedAt: nowIso,
          changeNote: 'Mind Map updated in Unified Workspace'
        });

        // Ensure no standalone duplicate mindmap masterContent exists for this sourceNoteId
        const cleaned = masterContents.filter(c => 
          c.id === masterNote.id || !(c.contentType === 'mindmap' && (c.sourceNoteId === (masterNote.sourceNoteId || masterNote.id)))
        );
        instituteStore.setMasterContents(cleaned);
      }
    } catch (syncErr) {
      console.warn('[MindMap Canonical Sync Warning]:', syncErr);
    }

    // DEDUCT CREDIT ONLY AFTER SUCCESSFUL GENERATION, PARSING AND VERIFIED DATABASE PERSISTENCE
    await handleCreditDeductionOnSuccess(userId, newMindMap.id, "mindmap", `Credit deducted for generating mind map`, req, requiredCredits);
    await awardUserXpAndStreak(userId, 25, "generate_mindmap", req);

    console.log("MINDMAP_GENERATION_SUCCESS");
    console.log("MINDMAP_SAVED");

    const finalCreditsRemaining = await getUserCredits(userId, req);
    const resp = { success: true, mindMap: newMindMap, mindmap: newMindMap, creditsRemaining: finalCreditsRemaining };
    setFastCache(fastKey, resp);
    return resp;
  })();

  activePromises.set(inFlightLockKey, runPromise);

  try {
    const outcome = await runPromise;
    return res.json(outcome);
  } catch (err: any) {
    console.error("Mind map generating failed:", err);
    console.log("GENERATION_FAILED_NO_DEDUCTION");
    console.log("MINDMAP_GENERATION_FAILED");
    const classified = classifyError(err);
    res.status(classified.statusCode).json({ error: classified.error, errorCode: classified.errorCode, message: classified.error });
  } finally {
    activePromises.delete(inFlightLockKey);
  }
});

app.get(["/api/quiz/get/:id", "/api/quiz/get-by-note/:id"], async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const userUuid = toUuid(userId);
  const targetUuid = toUuid(id);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data, error } = await client
        .from("quizzes")
        .select("*")
        .or(`id.eq.${targetUuid},note_id.eq.${targetUuid}`)
        .in("user_id", Array.from(new Set([userId, userUuid])))
        .maybeSingle();

      if (error) {
        console.error("Supabase single quiz fetch failed:", error);
      } else if (data) {
        return res.json({ success: true, quiz: mapSupabaseQuizToLocal(data) });
      }
    } catch (err) {
      console.error("Exception in Supabase single quiz fetch:", err);
    }
  }

  const quiz = serverDb.getQuizzes().find(q =>
    (q.userId === userId || q.userId === userUuid) &&
    (q.id === id || q.noteId === id || toUuid(q.id) === targetUuid || (q.noteId && toUuid(q.noteId) === targetUuid))
  );
  if (quiz) {
    return res.json({ success: true, quiz });
  }
  return res.status(404).json({ error: "Quiz not found" });
});


app.get(["/api/mindmap/get/:id", "/api/mindmap/get-by-note/:id"], async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const userUuid = toUuid(userId);
  const targetUuid = toUuid(id);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const dbUserUuid = await ensureUserInSupabase(client, userId);
      let { data, error } = await client
        .from("mindmaps")
        .select("*")
        .eq("user_id", dbUserUuid)
        .or(`id.eq.${targetUuid},note_id.eq.${targetUuid}`)
        .order("created_at", { ascending: false })
        .limit(1);

      // Canonical sync: if no personal row, check for any canonical teacher mind map for this note
      if (!data || data.length === 0) {
        const canonicalRes = await client
          .from("mindmaps")
          .select("*")
          .or(`id.eq.${targetUuid},note_id.eq.${targetUuid}`)
          .order("created_at", { ascending: false })
          .limit(1);
        if (!canonicalRes.error && canonicalRes.data && canonicalRes.data.length > 0) {
          data = canonicalRes.data;
        }
      }

      if (error) {
        console.error("Supabase single mindmap fetch failed:", error);
      } else if (data && data.length > 0) {
        const mm = mapSupabaseMindMapToLocal(data[0]);
        // Synchronize local memory cache
        const localMaps = serverDb.getMindMaps();
        const existingIdx = localMaps.findIndex(m => m.id === mm.id || (m.noteId && toUuid(m.noteId) === targetUuid));
        if (existingIdx !== -1) {
          localMaps[existingIdx] = mm;
        } else {
          localMaps.unshift(mm);
        }
        serverDb.setMindMaps(localMaps);
        return res.json({ success: true, mindmap: mm, mindMap: mm });
      }
    } catch (err) {
      console.error("Exception in Supabase single mindmap fetch:", err);
    }
  }

  // 1. Try finding user's own mind map
  let mindMap = serverDb.getMindMaps().find(m => 
    (m.userId === userId || m.userId === userUuid) &&
    (m.id === id || m.noteId === id || toUuid(m.id) === targetUuid || (m.noteId && toUuid(m.noteId) === targetUuid))
  );

  // 2. Canonical sync: find teacher/assigned mind map for this note without user_id restriction
  if (!mindMap) {
    mindMap = serverDb.getMindMaps().find(m => 
      m.id === id || m.noteId === id || toUuid(m.id) === targetUuid || (m.noteId && toUuid(m.noteId) === targetUuid)
    );
  }

  // 3. Fallback: check Institute Master Contents for published canonical mindmap or workspace note
  if (!mindMap) {
    const masterContents = instituteStore.getMasterContents();
    const mc = masterContents.find(c => 
      c.status === 'published' &&
      (c.contentType === 'mindmap' || (c.contentPayload && (c.contentPayload.mindMapData || c.contentPayload.mindmap))) &&
      (c.id === id || c.sourceNoteId === id || c.sourceArtifactId === id || toUuid(c.sourceNoteId || '') === targetUuid || id.includes(c.id) || (c.sourceNoteId && id.includes(c.sourceNoteId)))
    );
    if (mc) {
      const payload = mc.contentPayload;
      const mmData = payload?.mindMapData || payload?.mindmap || payload;
      mindMap = {
        id: mc.id,
        userId: mc.createdByUserId,
        noteId: mc.sourceNoteId || id,
        generationId: mc.id,
        title: mc.title,
        mindMapJson: typeof mmData === 'string' ? mmData : JSON.stringify(mmData),
        createdAt: mc.createdAt,
        mindMapStyle: mc.contentPayload?.mindMapStyle || mc.contentPayload?.style || 'Expandable Tree Map'
      };
    }
  }

  if (mindMap) {
    return res.json({ success: true, mindmap: mindMap, mindMap });
  }
  return res.status(404).json({ error: "Mind map not found" });
});

app.get(["/api/flashcards/get/:id", "/api/flashcards/get-by-note/:id"], async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const targetUuid = toUuid(id);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      const { data, error } = await client
        .from("flashcard_sets")
        .select("*")
        .or(`id.eq.${targetUuid},note_id.eq.${targetUuid}`)
        .maybeSingle();

      if (error) {
        console.error("Supabase single flashcard set fetch failed:", error);
      } else if (data) {
        const mapped = mapSupabaseFlashcardSetToLocal(data);
        // Also load review progress for this deck
        const { data: progressRows } = await client
          .from("flashcard_progress")
          .select("*")
          .eq("user_id", userUuid)
          .eq("set_id", data.id);

        const masteryMap: Record<number, 'Known' | "Don't Know"> = {};
        if (progressRows) {
          for (const row of progressRows) {
            if (row.card_index != null && row.status) {
              const rawLower = String(row.status).toLowerCase();
              if (rawLower === "don't know" || rawLower === "dont_know" || rawLower === "dont know" || rawLower === "hard") {
                masteryMap[row.card_index] = "Don't Know";
              } else if (rawLower === "known" || rawLower === "easy" || rawLower === "medium" || rawLower === "mastered") {
                masteryMap[row.card_index] = "Known";
              }
            }
          }
        }

        return res.json({ 
          success: true, 
          set: mapped, 
          flashcardSet: mapped,
          progress: progressRows || [],
          masteryMap
        });
      }
    } catch (err) {
      console.error("Exception in Supabase single flashcard set fetch:", err);
    }
  }

  const set = serverDb.getFlashcardSets().find(f => f.id === id || f.noteId === id || toUuid(f.id) === targetUuid || (f.noteId && toUuid(f.noteId) === targetUuid));
  if (set) {
    const localProg = serverDb.getFlashcardProgress().filter(p => (p.flashcardSetId === set.id || p.flashcardSetId === id) && p.userId === userId);
    const masteryMap: Record<number, 'Known' | "Don't Know"> = {};
    for (const p of localProg) {
      const rawLower = String(p.difficultyMarked || (p as any).status || "").toLowerCase();
      if (rawLower === "don't know" || rawLower === "dont_know" || rawLower === "dont know" || rawLower === "hard") {
        masteryMap[p.cardIndex] = "Don't Know";
      } else {
        masteryMap[p.cardIndex] = "Known";
      }
    }
    return res.json({ success: true, set, flashcardSet: set, progress: localProg, masteryMap });
  }
  return res.status(404).json({ error: "Flashcard set not found" });
});

}
