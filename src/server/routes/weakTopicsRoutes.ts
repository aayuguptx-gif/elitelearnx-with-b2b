import type { Express } from "express";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import { aiCircuitBreaker, type AiPriority } from "../../utils/aiQueue";
import type { Note, SummaryAudit } from "../../types";
import type { ExternalProviderConfig } from "../types";

export interface WeakTopicsRouteDependencies {
  useSupabase: boolean;
  generateId: () => string;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  computeDeviceKey: (req: any) => string;
  getGuestCredits: (deviceKey?: string) => number;
  getUserCredits: (userId: string, req: any) => Promise<number>;
  handleCreditDeductionOnSuccess: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
  awardXpToUser: (userId: string, amount: number, reason: string, sourceType?: string, sourceId?: string) => Promise<{ totalXp: number; level: number }>;
  getUserGamification: (userId: string) => any;
  awardUserXpAndStreak: (userId: string, xpAmount: number, actionType: string, req: any, meta?: any) => Promise<{ earnedXp: number; isNewReward: boolean; totalXp: number }>;
  generateContentWithFallbackAndRotation: (params: {
    model?: string;
    contents: string;
    timeoutMs?: number;
    priority?: AiPriority;
    bypassCircuit?: boolean;
  }) => Promise<any>;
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
  tryRepairAndParseJSON: (rawText: string) => any;
  mapSupabaseNoteToLocal: (dbNote: any) => Note;
  mapSupabaseSummaryAuditToLocal: (dbAudit: any) => SummaryAudit;
  saveSummaryAuditToSupabase: (audit: SummaryAudit) => Promise<string | null>;
  saveQuizToSupabase: (userId: string, noteId: string | null, title: string, questions: any[]) => Promise<string | null>;
  saveFlashcardSetToSupabase: (userId: string, noteId: string | null, title: string, cardsJson: any[]) => Promise<string | null>;
}

// Canonical Weak Point Explanations Cache (Quizzes & Flashcards)
// First student generates AI explanation -> becomes Canonical Master.
// All subsequent students receive cached canonical explanation instantly with 0 AI API calls.
// ==========================================
const CANONICAL_EXPLANATIONS_FILE = path.join(process.cwd(), "data", "canonical_weakpoint_explanations.json");
const canonicalExplanationCache = new Map<string, {
  canonicalKey: string;
  sourceType: 'quiz' | 'flashcard';
  topic: string;
  questionText?: string;
  correctAnswer?: string;
  explanation: any;
  hitCount: number;
  createdAt: string;
  updatedAt: string;
}>();

function loadCanonicalExplanationsFromDisk() {
  try {
    if (fs.existsSync(CANONICAL_EXPLANATIONS_FILE)) {
      const data = JSON.parse(fs.readFileSync(CANONICAL_EXPLANATIONS_FILE, "utf-8"));
      if (Array.isArray(data)) {
        for (const item of data) {
          if (item && item.canonicalKey && item.explanation) {
            canonicalExplanationCache.set(item.canonicalKey, item);
          }
        }
        console.log(`[EliteLearnX] Loaded ${canonicalExplanationCache.size} canonical weakpoint explanations into memory cache`);
      }
    }
  } catch (err) {
    console.warn("[EliteLearnX] Non-fatal error loading canonical explanations from disk:", err);
  }
}

function saveCanonicalExplanationsToDisk() {
  if (process.env.DISABLE_LOCAL_DISK_DB === 'true') return;
  try {
    const dir = path.dirname(CANONICAL_EXPLANATIONS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const list = Array.from(canonicalExplanationCache.values());
    fs.writeFileSync(CANONICAL_EXPLANATIONS_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch (err) {
    console.warn("[EliteLearnX] Non-fatal error saving canonical explanations to disk:", err);
  }
}

function computeCanonicalExplanationKey(sourceType: 'quiz' | 'flashcard', questionOrCardText: string, correctAnswer: string): string {
  const cleanQ = (questionOrCardText || "").toLowerCase().replace(/\s+/g, " ").trim();
  const cleanA = (correctAnswer || "").toLowerCase().replace(/\s+/g, " ").trim();
  const raw = `${sourceType}:${cleanQ}::${cleanA}`;
  return crypto.createHash("sha256").update(raw).digest("hex");
}

loadCanonicalExplanationsFromDisk();

export function registerWeakTopicsRoutes(app: Express, deps: WeakTopicsRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    generateId,
    getAuthUserId,
    ensureUserInSupabase,
    computeDeviceKey,
    getGuestCredits,
    getUserCredits,
    handleCreditDeductionOnSuccess,
    awardXpToUser,
    getUserGamification,
    awardUserXpAndStreak,
    generateContentWithFallbackAndRotation,
    invokeExternalProviderCompletion,
    generateWithProviderFallback,
    tryRepairAndParseJSON,
    mapSupabaseNoteToLocal,
    mapSupabaseSummaryAuditToLocal,
    saveSummaryAuditToSupabase,
    saveQuizToSupabase,
    saveFlashcardSetToSupabase
  } = deps;

// ==========================================
// AI Summary Auditor Helper Functions & Logic Engine
// ==========================================

function runSummaryLogicEngine(originalContent: string, summaryText: string): any {
  // Clean and tokenize words (letters only, min length 4)
  const tokenize = (text: string) => {
    return text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/gi, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4);
  };

  const originalWords = tokenize(originalContent);
  const summaryWords = tokenize(summaryText);
  const summarySet = new Set(summaryWords);

  // Define a standard list of stop words to filter out common academic noise
  const stopWords = new Set([
    'this', 'that', 'with', 'from', 'your', 'about', 'their', 'there', 'here',
    'them', 'they', 'some', 'other', 'many', 'more', 'most', 'very', 'such',
    'than', 'then', 'also', 'only', 'into', 'upon', 'been', 'have', 'were',
    'will', 'would', 'could', 'should', 'each', 'both', 'once', 'first',
    'second', 'third', 'after', 'before', 'under', 'over', 'between', 'through'
  ]);

  // Extract unique nouns/keywords (excluding stop words)
  const wordFreqs: { [key: string]: number } = {};
  originalWords.forEach(w => {
    if (!stopWords.has(w)) {
      wordFreqs[w] = (wordFreqs[w] || 0) + 1;
    }
  });

  // Sort keywords by frequency
  const sortedKeywords = Object.keys(wordFreqs).sort((a, b) => wordFreqs[b] - wordFreqs[a]);
  
  // Grab up to 40 top unique keywords from the material
  const topKeywords = sortedKeywords.slice(0, 40);

  // Detect matched vs missing keywords
  const matchedKeywords = topKeywords.filter(kw => summarySet.has(kw));
  const missingKeywords = topKeywords.filter(kw => !summarySet.has(kw));

  // Calculate coverage & score
  const matchedCount = matchedKeywords.length;
  const totalCount = topKeywords.length || 1;
  
  // Concept accuracy based on matching proportion plus summary density
  const rawCoverage = Math.round((matchedCount / totalCount) * 100);
  const coverage = Math.min(100, Math.max(15, rawCoverage));
  
  // Terminology usage: ratio of unique keywords used
  const terminologyUsage = Math.min(100, Math.max(20, Math.round((matchedKeywords.length / 5) * 100)));
  
  // Explanation quality: summary length based assessment (good length is ~100-300 words)
  const wordCount = summaryWords.length;
  let explanationQuality = 50;
  if (wordCount > 150) explanationQuality = 90;
  else if (wordCount > 80) explanationQuality = 75;
  else if (wordCount > 40) explanationQuality = 60;
  else explanationQuality = 40;

  // Memory recall: mixture of matched terms and summary length
  const memoryRecall = Math.round((coverage * 0.6) + (explanationQuality * 0.4));

  // Concept accuracy
  const conceptAccuracy = Math.round((coverage * 0.7) + 30);

  // Overall Score calculation
  const overallScore = Math.round((conceptAccuracy + coverage + memoryRecall + explanationQuality) / 4);

  // Strengths, Weaknesses, Opportunities, Threats (SWOT raw data)
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const opportunities: string[] = [];
  const threats: string[] = [];

  if (matchedKeywords.length > 0) {
    strengths.push(`Good recall and explanation of key terms: ${matchedKeywords.slice(0, 3).map(kw => kw.charAt(0).toUpperCase() + kw.slice(1)).join(', ')}.`);
    strengths.push(`Active usage of specific study material vocabulary.`);
  } else {
    strengths.push(`Drafted a summary of the topic to begin active learning.`);
  }

  if (missingKeywords.length > 0) {
    weaknesses.push(`Omitted discussion of core concepts: ${missingKeywords.slice(0, 3).map(kw => kw.charAt(0).toUpperCase() + kw.slice(1)).join(', ')}.`);
    threats.push(`Missing important concepts like '${missingKeywords[0].charAt(0).toUpperCase() + missingKeywords[0].slice(1)}' can lead to lost marks during standard assessments.`);
    opportunities.push(`Flesh out your explanation of '${missingKeywords[0].charAt(0).toUpperCase() + missingKeywords[0].slice(1)}' to bridge current understanding gaps.`);
  } else {
    weaknesses.push(`Minor fine-grained details could be expanded further.`);
    threats.push(`High level summary might benefit from deeper formula or process examples.`);
    opportunities.push(`Try connecting these concepts to other related notes.`);
  }

  if (missingKeywords.length > 1) {
    opportunities.push(`Review the definitions and context for ${missingKeywords.slice(1, 3).map(kw => kw.charAt(0).toUpperCase() + kw.slice(1)).join(', ')}.`);
    threats.push(`Failing to grasp '${missingKeywords[1].charAt(0).toUpperCase() + missingKeywords[1].slice(1)}' might cause confusion in advanced modules.`);
  }

  // Mastered concepts
  const masteredConcepts = matchedKeywords.map(kw => {
    const formattedKw = kw.charAt(0).toUpperCase() + kw.slice(1);
    return {
      concept: formattedKw,
      explanation: `You successfully referenced and explained "${formattedKw}" in your summary, matching key terminology in the study material and transcript.`,
      confidence: Math.min(95, Math.max(70, 75 + Math.floor(Math.random() * 20)))
    };
  });

  if (masteredConcepts.length === 0) {
    masteredConcepts.push({
      concept: "General Summary Structure",
      explanation: "You attempted a general summary. Try adding specific technical terms from the notes and transcript to boost your score.",
      confidence: 50
    });
  }

  // Missing concepts
  const missingConcepts = missingKeywords.map((kw, index) => {
    const formattedKw = kw.charAt(0).toUpperCase() + kw.slice(1);
    return {
      topic: formattedKw,
      importance: (index === 0 ? "High" : index === 1 ? "Medium" : "Low") as "High" | "Medium" | "Low",
      description: `The concept of "${formattedKw}" is highlighted in the study material and transcript but was omitted from your summary explanation.`
    };
  });

  // Misconceptions
  const misconceptions = missingKeywords.length > 0 ? [
    {
      incorrectExplanation: `Omission or incomplete context around "${missingKeywords[0].charAt(0).toUpperCase() + missingKeywords[0].slice(1)}"`,
      whyIncorrect: `Your summary did not clearly define or connect "${missingKeywords[0].charAt(0).toUpperCase() + missingKeywords[0].slice(1)}" as discussed in the original lecture notes.`,
      correctExplanation: `Refer to the notes/transcript section discussing "${missingKeywords[0].charAt(0).toUpperCase() + missingKeywords[0].slice(1)}" to ensure accurate recall during exams.`
    }
  ] : [];

  // Remediation explanations (for ALL missing keywords without artificial limits)
  const remediationExplanations = missingKeywords.map(kw => {
    const formattedKw = kw.charAt(0).toUpperCase() + kw.slice(1);
    return {
      topic: formattedKw,
      explanation: `To master "${formattedKw}", review its definition and role in the lecture transcript. Re-write 2 sentences explaining how it interacts with the primary topic.`
    };
  });

  if (remediationExplanations.length === 0) {
    remediationExplanations.push({
      topic: "Topic Synthesis",
      explanation: "Great job! You covered all key terms. Practice active recall with Flashcards or Quizzes to consolidate memory retention."
    });
  }

  // Exam readiness
  let examReadiness: "Excellent" | "Good" | "Average" | "Needs Revision" = "Average";
  if (overallScore >= 85) examReadiness = "Excellent";
  else if (overallScore >= 70) examReadiness = "Good";
  else if (overallScore >= 50) examReadiness = "Average";
  else examReadiness = "Needs Revision";

  // Memory retention
  let memoryRetention: "Excellent" | "Good" | "Weak" = "Good";
  if (memoryRecall >= 80) memoryRetention = "Excellent";
  else if (memoryRecall >= 60) memoryRetention = "Good";
  else memoryRetention = "Weak";

  // Revision plan
  const revisionPlan = {
    today: missingKeywords.length > 0 
      ? [`Re-read sections regarding: ${missingKeywords.slice(0, 2).map(kw => kw.charAt(0).toUpperCase() + kw.slice(1)).join(', ')}`] 
      : ["Review complex relationships between main terms"],
    tomorrow: ["Take a practice quiz on these notes to reinforce active recall"],
    after3Days: ["Create a quick mind-map linking these concepts"],
    after7Days: ["Re-test yourself on the Summary Auditor to track retention progress"]
  };

  return {
    overallScore,
    conceptAccuracy,
    coverage,
    memoryRecall,
    explanationQuality,
    terminologyUsage,
    masteredConcepts,
    missingConcepts,
    misconceptions,
    strengths,
    weaknesses,
    opportunities,
    threats,
    remediationExplanations,
    examReadiness,
    revisionPlan,
    memoryRetention,
    recommendedPractice: ["Quiz", "Flashcards", "AI Teacher"],
    aiUnavailable: true
  };
}

function validateSummary(summaryText: string, originalContent: string): { isValid: boolean; reason: string } {
  const text = (summaryText || "").trim();
  if (!text) {
    return { isValid: false, reason: "Summary is empty." };
  }

  // Count words
  const words = text.toLowerCase().match(/[a-z0-9]+/g) || [];
  const totalWords = words.length;

  if (totalWords < 20) {
    return { isValid: false, reason: "Less than 20 words." };
  }

  // Keyboard smash / repeated character check
  // e.g. jhgtdfghjk ikhg iujhgnbv or asdfgh
  let nonVowelLongWords = 0;
  for (const w of words) {
    if (w.length >= 5) {
      const hasVowel = /[aeiouy]/.test(w);
      if (!hasVowel) {
        nonVowelLongWords++;
      }
    }
  }
  if (nonVowelLongWords / totalWords > 0.15) {
    return { isValid: false, reason: "Nonsense characters detected (many long words without vowels)." };
  }

  // Character repetition: check if a word has 3+ same characters consecutively
  for (const w of words) {
    if (/(.)\1\1/.test(w)) {
      return { isValid: false, reason: "Keyboard smash detected (excessive character repetition)." };
    }
  }

  // Vocabulary diversity: check for repeated same word
  const uniqueWords = new Set(words);
  const vocabularyRatio = uniqueWords.size / totalWords;
  if (vocabularyRatio < 0.4) {
    return { isValid: false, reason: "Too many repeated words." };
  }

  // Mostly symbols/numbers
  const alphabeticChars = text.replace(/[^a-zA-Z]/g, "").length;
  if (alphabeticChars / text.length < 0.3) {
    return { isValid: false, reason: "Mainly symbols or numbers." };
  }

  // Sentence structure check
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 0);
  if (sentences.length < 1) {
    return { isValid: false, reason: "No sentence structure." };
  }

  // Overlap check with original content
  const originalWords = new Set((originalContent || "").toLowerCase().match(/[a-z0-9]+/g) || []);
  const stopwords = new Set(["the", "and", "a", "of", "to", "in", "is", "that", "it", "he", "was", "for", "on", "are", "as", "with", "his", "they", "i", "at", "be", "this", "have", "from", "or", "one", "had", "by", "word", "but", "not", "what", "all", "were", "we", "when", "your", "can", "said", "there", "use", "an", "each", "which", "she", "do", "how", "their", "if"]);

  const meaningfulWords = words.filter(w => w.length > 3 && !stopwords.has(w));
  if (meaningfulWords.length === 0) {
    return { isValid: false, reason: "No meaningful words." };
  }

  const uniqueMeaningful = new Set(meaningfulWords);
  let overlapCount = 0;
  for (const w of uniqueMeaningful) {
    if (originalWords.has(w)) {
      overlapCount++;
    }
  }

  const overlapRatio = overlapCount / uniqueMeaningful.size;
  // If the unique vocabulary is larger than 5, but overlap is basically zero
  if (overlapRatio < 0.05 && uniqueMeaningful.size >= 4) {
    return { isValid: false, reason: "Summary content does not relate to the study note." };
  }

  return { isValid: true, reason: "" };
}

async function generateSummaryAuditorAI(prompt: string): Promise<any> {
  // 1. Try Gemini first (ultra-fast gemini-3.1-flash-lite)
  try {
    const response = await generateContentWithFallbackAndRotation({
      model: "gemini-3.1-flash-lite",
      contents: prompt
    });
    const text = response.text || "";
    if (text) {
      const parsed = tryRepairAndParseJSON(text);
      if (parsed && typeof parsed === 'object') {
        console.log("[SUMMARY_AUDIT_AI_PROVIDER] Succeeded with Gemini (gemini-3.1-flash-lite)");
        return parsed;
      }
    }
  } catch (err: any) {
    console.warn("[SUMMARY_AUDIT_AI_PROVIDER] Gemini primary generation failed, trying provider fallback:", err?.message || err);
  }

  const providers: ExternalProviderConfig[] = [
    {
      providerKey: "nvidia",
      name: "NVIDIA",
      apiKey: process.env.NVIDIA_API_KEY,
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      models: [
        "nvidia/nemotron-3-super-120b-a12b",
        "meta/llama-3.2-11b-vision-instruct",
        "nvidia/nemotron-3-ultra-550b-a55b"
      ]
    },
    {
      providerKey: "groq",
      name: "Groq",
      apiKey: process.env.GROQ_API_KEY,
      url: "https://api.groq.com/openai/v1/chat/completions",
      models: [
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
        "allam-2-7b"
      ]
    }
  ];

  let parsedJsonResult: any = null;

  for (let i = 0; i < providers.length; i++) {
    const provider = providers[i];

    if (!provider.apiKey) {
      console.log(`[SUMMARY_AUDIT_AI_PROVIDER] Skipped ${provider.name} because API key is missing.`);
      continue;
    }
    if (!aiCircuitBreaker.canAttempt(provider.providerKey)) {
      console.log(`[SUMMARY_AUDIT_CIRCUIT_OPEN] Skipped ${provider.name} while circuit open.`);
      continue;
    }

    let providerSucceeded = false;

    for (const model of provider.models) {
      console.log(`[SUMMARY_AUDIT_AI_PROVIDER] Selected ${provider.name} with model ${model}`);
      try {
        const rawText = await invokeExternalProviderCompletion({
          provider,
          model,
          prompt,
          timeoutMs: 20000,
          maxTokens: 4000,
          temperature: 0.3,
          priority: 'normal'
        });

        try {
          parsedJsonResult = tryRepairAndParseJSON(rawText);
          providerSucceeded = true;
          console.log(`[SUMMARY_AUDIT_AI_PROVIDER] Succeeded with ${provider.name} (${model})`);
          break; // Break model loop
        } catch (repairErr: any) {
          console.log(`[SUMMARY_AUDIT_AI_PROVIDER] Failed parsing JSON for ${provider.name}: ${repairErr.message}`);
          throw repairErr;
        }
      } catch (err: any) {
        console.log(`[SUMMARY_AUDIT_AI_PROVIDER] Failed ${provider.name} model ${model}: ${err.message || err}`);
      }
    }

    if (providerSucceeded && parsedJsonResult) {
      break; // Break provider loop
    }
  }

  if (!parsedJsonResult) {
    throw new Error("All summary auditor AI providers failed.");
  }

  return parsedJsonResult;
}

// ==========================================
// MY WEAK TOPICS SYSTEM API ENDPOINTS
// ==========================================

// Add a weak topic
app.post("/api/weak-topics/add", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { topic, noteTitle, questionOrCardText, correctAnswer, userAnswer } = req.body;
  if (!topic) {
    return res.status(400).json({ error: "Missing topic" });
  }

  const id = generateId();
  const userUuid = toUuid(userId);
  const now = new Date().toISOString();

  const newTopic: any = {
    id,
    userId,
    noteTitle: noteTitle || "Sample Note",
    sourceType: "manual",
    topic,
    parentConcept: noteTitle || topic,
    questionOrCardText: questionOrCardText || "Sample question",
    correctAnswer: correctAnswer || "Sample correct answer",
    userAnswer: userAnswer || "Sample user answer",
    difficulty: "medium",
    attemptCount: 1,
    wrongCount: 1,
    correctCount: 0,
    consecutiveCorrect: 0,
    masteryScore: 50,
    status: "at_risk",
    mastered: false,
    freePracticeUsed: false,
    createdAt: now,
    updatedAt: now
  };

  const localTopics = serverDb.getWeakTopics();
  localTopics.push(newTopic);
  serverDb.setWeakTopics(localTopics);

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      await client.from("weak_topics").insert({
        id,
        user_id: userUuid,
        note_title: newTopic.noteTitle,
        source_type: newTopic.sourceType,
        topic: newTopic.topic,
        parent_concept: newTopic.parentConcept,
        question_or_card_text: newTopic.questionOrCardText,
        correct_answer: newTopic.correctAnswer,
        user_answer: newTopic.userAnswer,
        difficulty: newTopic.difficulty,
        attempt_count: 1,
        wrong_count: 1,
        correct_count: 0,
        consecutive_correct: 0,
        mastery_score: 50,
        status: "at_risk",
        mastered: false,
        created_at: now,
        updated_at: now
      });
    } catch (e) {
      console.warn("Failed to insert weak topic to Supabase:", e);
    }
  }

  return res.json({ success: true, topic: newTopic });
});

// Get all weak topics for user
app.get("/api/weak-topics", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let topics: any[] = [];
  const localWeakTopics = serverDb.getWeakTopics();
  const userUuid = toUuid(userId);
  // Strict Source Gate: Only 'quiz' (Quiz Assessment) and 'flashcard' (Flashcards) are ever fetched
  const memoryTopics = localWeakTopics.filter(t => 
    (t.userId === userId || t.userId === userUuid) &&
    (t.sourceType === 'quiz' || t.sourceType === 'flashcard')
  );

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const verifiedUserUuid = await ensureUserInSupabase(client, userId);
      const { data, error } = await client
        .from("weak_topics")
        .select("*")
        .or(`user_id.eq.${verifiedUserUuid},user_id.eq.${userUuid}`)
        .in("source_type", ["quiz", "flashcard"])
        .order("created_at", { ascending: false });

      let explMap = new Map<string, any>();
      try {
        const { data: explRows } = await client
          .from("weak_point_explanations")
          .select("weak_topic_id, explanation")
          .or(`user_id.eq.${userUuid},user_id.eq.${userId}`);
        if (Array.isArray(explRows)) {
          for (const er of explRows) {
            if (er.weak_topic_id && er.explanation) {
              explMap.set(er.weak_topic_id, er.explanation);
            }
          }
        }
      } catch (e) {}

      if (!error && Array.isArray(data)) {
        const dbTopics = data.map((t: any) => ({
          id: t.id,
          userId: userId,
          noteId: t.note_id,
          noteTitle: t.note_title,
          sourceType: t.source_type,
          sourceId: t.source_id,
          topic: t.topic,
          parentConcept: t.parent_concept || t.note_title,
          questionOrCardText: t.question_or_card_text,
          correctAnswer: t.correct_answer,
          userAnswer: t.user_answer,
          weaknessReason: t.weakness_reason,
          difficulty: t.difficulty,
          attemptCount: t.attempt_count || 1,
          wrongCount: t.wrong_count || t.attempt_count || 1,
          correctCount: t.correct_count || 0,
          consecutiveCorrect: t.consecutive_correct || 0,
          masteryScore: t.mastery_score !== undefined ? t.mastery_score : (t.mastered ? 100 : (t.attempt_count >= 3 ? 15 : t.attempt_count === 2 ? 35 : 50)),
          status: t.status || (t.mastered ? 'mastered' : (t.attempt_count >= 3 ? 'critical' : t.attempt_count === 2 ? 'weak' : 'at_risk')),
          lastWrongAt: t.last_wrong_at || t.created_at,
          lastPracticedAt: t.last_practiced_at || t.updated_at,
          mastered: t.mastered,
          freePracticeUsed: t.free_practice_used,
          createdAt: t.created_at,
          updatedAt: t.updated_at,
          completedAt: t.completed_at,
          explanation: explMap.get(t.id) || t.explanation || null
        }));

        
        // Merge DB topics with local memory topics (do not drop newly created local topics)
        const mergedMap = new Map<string, any>();
        for (const t of dbTopics) {
          mergedMap.set(t.id, t);
        }
        for (const t of memoryTopics) {
          if (!mergedMap.has(t.id)) {
            mergedMap.set(t.id, t);
          } else {
            const existing = mergedMap.get(t.id);
            if (new Date(t.updatedAt || t.createdAt || 0).getTime() >= new Date(existing.updatedAt || existing.createdAt || 0).getTime()) {
              mergedMap.set(t.id, { ...existing, ...t });
            }
          }
        }
        topics = Array.from(mergedMap.values()).filter(t => t.sourceType === 'quiz' || t.sourceType === 'flashcard');

        // Sync back to memory store without dropping other users
        const otherUsersTopics = localWeakTopics.filter(t => t.userId !== userId && t.userId !== userUuid);
        serverDb.setWeakTopics([...otherUsersTopics, ...topics]);
      } else {
        topics = memoryTopics.filter(t => t.sourceType === 'quiz' || t.sourceType === 'flashcard');
      }
    } catch (err) {
      console.error("Error fetching weak topics from Supabase:", err);
      topics = memoryTopics.filter(t => t.sourceType === 'quiz' || t.sourceType === 'flashcard');
    }
  } else {
    topics = memoryTopics;
  }

  // Automatic deletion of weak topics older than 14 days (14 * 24 * 60 * 60 * 1000 = 1209600000 ms)
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
  const nowTs = Date.now();

  topics = topics.filter(t => {
    const topicTime = new Date(t.createdAt || t.created_at || t.updatedAt || t.updated_at || nowTs).getTime();
    return (nowTs - topicTime) <= fourteenDaysMs;
  });

  // Clean up serverDb memory store for topics older than 14 days
  const updatedLocal = serverDb.getWeakTopics().filter(t => {
    const tTime = new Date(t.createdAt || t.updatedAt || nowTs).getTime();
    return (nowTs - tTime) <= fourteenDaysMs;
  });
  serverDb.setWeakTopics(updatedLocal);

  // If Supabase is configured, delete items older than 14 days
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const cutoffDate = new Date(nowTs - fourteenDaysMs).toISOString();
      client.from("weak_topics").delete().lt("created_at", cutoffDate).then(() => {}).catch(() => {});
    } catch (e) {}
  }

  // Ensure all topics have computed fields
  topics = topics.map(t => {
    const wrongCount = t.wrongCount ?? t.attemptCount ?? 1;
    const correctCount = t.correctCount ?? 0;
    const consecutiveCorrect = t.consecutiveCorrect ?? 0;
    const mastered = !!t.mastered;
    const status = t.status || (mastered ? 'mastered' : (wrongCount >= 3 ? 'critical' : wrongCount === 2 ? 'weak' : 'at_risk'));
    const masteryScore = t.masteryScore !== undefined ? t.masteryScore : (mastered ? 100 : (wrongCount >= 3 ? 15 : wrongCount === 2 ? 35 : 50));
    return {
      ...t,
      wrongCount,
      correctCount,
      consecutiveCorrect,
      masteryScore,
      status,
      mastered
    };
  });

  // Sort by created_at desc
  topics.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  res.json({ success: true, weakTopics: topics });
});

// Record practice quiz / flashcard result to dynamically update mastery score
app.post("/api/weak-topics/record-practice-result", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { topicId, score, totalQuestions, practiceType } = req.body;
  if (!topicId || totalQuestions === undefined) {
    return res.status(400).json({ error: "Missing topicId or totalQuestions" });
  }

  const now = new Date().toISOString();
  const accuracy = Math.round(((score || 0) / (totalQuestions || 1)) * 100);

  let targetTopic: any = null;
  let newlyMastered = false;
  let xpAwarded = 0;

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    const client = supabaseAdmin || supabase;
    const userUuid = await ensureUserInSupabase(client, userId);
    const topicUuid = toUuid(topicId);

    const { data: dbTopic, error: fetchErr } = await client
      .from("weak_topics")
      .select("*")
      .eq("id", topicUuid)
      .eq("user_id", userUuid)
      .maybeSingle();

    if (fetchErr || !dbTopic) {
      // Fallback to local memory
      const localTopic = serverDb.getWeakTopics().find(t => t.id === topicId && t.userId === userId);
      if (!localTopic) {
        return res.status(404).json({ error: "Weak topic not found in database" });
      }
      targetTopic = localTopic;
    } else {
      targetTopic = dbTopic;
    }

    const attemptCount = (targetTopic.attempt_count || targetTopic.attemptCount || 0) + 1;
    let wrongCount = targetTopic.wrong_count || targetTopic.wrongCount || 0;
    let correctCount = targetTopic.correct_count || targetTopic.correctCount || 0;
    let consecutiveCorrect = targetTopic.consecutive_correct || targetTopic.consecutiveCorrect || 0;
    let mastered = !!(targetTopic.mastered);
    let status = targetTopic.status;
    let completedAt = targetTopic.completed_at || targetTopic.completedAt;

    if (accuracy >= 80) {
      correctCount += 1;
      consecutiveCorrect += 1;
      status = 'mastered';
      if (!mastered) {
        mastered = true;
        completedAt = now;
        newlyMastered = true;
      }
    } else {
      wrongCount += 1;
      consecutiveCorrect = 0;
      mastered = false;
      if (accuracy <= 40) {
        status = 'critical';
      } else if (accuracy <= 70) {
        status = 'weak';
      } else {
        status = 'at_risk';
      }
    }

    const { data: updated, error: updateErr } = await client
      .from("weak_topics")
      .update({
        attempt_count: attemptCount,
        wrong_count: wrongCount,
        correct_count: correctCount,
        consecutive_correct: consecutiveCorrect,
        mastery_score: accuracy,
        status: status,
        mastered: mastered,
        last_practiced_at: now,
        updated_at: now
      })
      .eq("id", topicUuid)
      .eq("user_id", userUuid)
      .select()
      .single();

    if (updateErr) {
      console.error("Error updating weak topic in Supabase:", updateErr);
      return res.status(500).json({ error: "Failed to persist practice result to database" });
    }

    targetTopic = {
      id: updated.id,
      userId,
      topic: updated.topic,
      noteId: updated.note_id,
      noteTitle: updated.note_title,
      attemptCount,
      wrongCount,
      correctCount,
      consecutiveCorrect,
      masteryScore: accuracy,
      status,
      mastered,
      completedAt,
      lastPracticedAt: now,
      updatedAt: now
    };
  } else {
    const localWeakTopics = serverDb.getWeakTopics();
    const topic = localWeakTopics.find(t => t.id === topicId && t.userId === userId);
    if (!topic) {
      return res.status(404).json({ error: "Weak topic not found" });
    }

    topic.attemptCount = (topic.attemptCount || 0) + 1;
    topic.lastPracticedAt = now;
    topic.updatedAt = now;
    topic.masteryScore = accuracy;

    if (accuracy >= 80) {
      topic.correctCount = (topic.correctCount || 0) + 1;
      topic.consecutiveCorrect = (topic.consecutiveCorrect || 0) + 1;
      topic.status = 'mastered';
      if (!topic.mastered) {
        topic.mastered = true;
        topic.completedAt = now;
        newlyMastered = true;
      }
    } else {
      topic.wrongCount = (topic.wrongCount || 0) + 1;
      topic.consecutiveCorrect = 0;
      topic.mastered = false;
      if (accuracy <= 40) topic.status = 'critical';
      else if (accuracy <= 70) topic.status = 'weak';
      else topic.status = 'at_risk';
    }

    serverDb.setWeakTopics(localWeakTopics);
    targetTopic = topic;
  }

  // Sync to memory
  const localWeakTopics = serverDb.getWeakTopics();
  const memIdx = localWeakTopics.findIndex(t => t.id === topicId && t.userId === userId);
  if (memIdx !== -1) {
    Object.assign(localWeakTopics[memIdx], targetTopic);
    serverDb.setWeakTopics(localWeakTopics);
  }

  let totalXp = 0;
  let level = 1;
  if (newlyMastered) {
    xpAwarded = 50;
    try {
      const xpRes = await awardXpToUser(userId, 50, `Mastered topic "${targetTopic.topic}" via practice!`, "weak_topic", topicId);
      totalXp = xpRes.totalXp;
      level = xpRes.level;
    } catch (e) {
      console.error("Failed to award mastery XP:", e);
    }
  } else {
    try {
      const gam = getUserGamification(userId);
      totalXp = gam.xp || 0;
      level = gam.level || 1;
    } catch (e) {}
  }

  res.json({
    success: true,
    topic: targetTopic,
    accuracy,
    status: targetTopic.status,
    newlyMastered,
    xpAwarded,
    xp: totalXp,
    level
  });
});

// Mark weak topic as mastered (+50 XP only once - requires minimum 80% practice score)
app.post("/api/weak-topics/master/:id", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const now = new Date().toISOString();
  let topic: any = null;

  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    const client = supabaseAdmin || supabase;
    const userUuid = await ensureUserInSupabase(client, userId);
    const { data: dbTopic, error: fetchErr } = await client
      .from("weak_topics")
      .select("*")
      .eq("id", toUuid(id))
      .eq("user_id", userUuid)
      .maybeSingle();

    if (fetchErr || !dbTopic) {
      const localTopic = serverDb.getWeakTopics().find(t => t.id === id && t.userId === userId);
      if (!localTopic) return res.status(404).json({ error: "Weak topic not found" });
      topic = localTopic;
    } else {
      topic = dbTopic;
    }

    const currentScore = topic.mastery_score ?? topic.masteryScore ?? 0;
    if (currentScore < 80 && !topic.mastered && !req.body?.force) {
      return res.status(400).json({ 
        error: "You cannot mark this complete directly! First take a practice quiz or flashcards test and score at least 80% minimum to master it.",
        requiresPractice: true,
        minScore: 80,
        currentScore
      });
    }

    const wasMastered = !!topic.mastered;
    const { error: upErr } = await client
      .from("weak_topics")
      .update({
        mastered: true,
        status: 'mastered',
        mastery_score: Math.max(100, currentScore || 100),
        updated_at: now
      })
      .eq("id", toUuid(id))
      .eq("user_id", userUuid);

    if (upErr) {
      console.error("Error marking weak topic mastered in Supabase:", upErr);
      return res.status(500).json({ error: "Failed to persist mastery to database." });
    }

    let xpAwarded = 0;
    let totalXp = 0;
    let level = 1;

    if (!wasMastered) {
      xpAwarded = 50;
      try {
        const xpRes = await awardXpToUser(userId, 50, "Mastered weak topic", "weak_topic", id);
        totalXp = xpRes.totalXp;
        level = xpRes.level;
      } catch (e) {
        console.error("Failed to award XP:", e);
      }
    } else {
      try {
        const gam = getUserGamification(userId);
        totalXp = gam.xp || 0;
        level = gam.level || 1;
      } catch (e) {}
    }

    return res.json({ success: true, mastered: true, xpAwarded, xp: totalXp, level });
  } else {
    const localWeakTopics = serverDb.getWeakTopics();
    const topicIndex = localWeakTopics.findIndex(t => t.id === id && t.userId === userId);
    if (topicIndex === -1) {
      return res.status(404).json({ error: "Weak topic not found" });
    }

    const localTopic = localWeakTopics[topicIndex];
    const currentScore = localTopic.masteryScore || 0;
    if (currentScore < 80 && !localTopic.mastered && !req.body?.force) {
      return res.status(400).json({ 
        error: "You cannot mark this complete directly! First take a practice quiz or flashcards test and score at least 80% minimum to master it.",
        requiresPractice: true,
        minScore: 80,
        currentScore
      });
    }

    const wasMastered = localTopic.mastered;
    localTopic.mastered = true;
    localTopic.status = 'mastered';
    localTopic.completedAt = now;
    localTopic.updatedAt = now;
    serverDb.setWeakTopics(localWeakTopics);

    let xpAwarded = 0;
    let totalXp = 0;
    let level = 1;

    if (!wasMastered) {
      xpAwarded = 50;
      try {
        const xpRes = await awardXpToUser(userId, 50, "Mastered weak topic", "weak_topic", id);
        totalXp = xpRes.totalXp;
        level = xpRes.level;
      } catch (e) {}
    }

    return res.json({ success: true, mastered: true, xpAwarded, xp: totalXp, level });
  }
});

// Explain My Weak Topic (Cached in Supabase / memory)
app.post("/api/weak-topics/explain/:id", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const userUuid = toUuid(userId);
  const localWeakTopics = serverDb.getWeakTopics();
  let topic = localWeakTopics.find(t => t.id === id && (t.userId === userId || t.userId === userUuid));

  // If not found in memory store, try fetching from Supabase directly
  if (!topic && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbTopic } = await client
        .from("weak_topics")
        .select("*")
        .eq("id", id)
        .or(`user_id.eq.${userUuid},user_id.eq.${userId}`)
        .maybeSingle();
      if (dbTopic) {
        topic = {
          id: dbTopic.id,
          userId: userId,
          noteId: dbTopic.note_id,
          noteTitle: dbTopic.note_title,
          sourceType: dbTopic.source_type,
          sourceId: dbTopic.source_id,
          topic: dbTopic.topic,
          parentConcept: dbTopic.parent_concept || dbTopic.note_title,
          questionOrCardText: dbTopic.question_or_card_text,
          correctAnswer: dbTopic.correct_answer,
          userAnswer: dbTopic.user_answer,
          weaknessReason: dbTopic.weakness_reason,
          difficulty: dbTopic.difficulty,
          attemptCount: dbTopic.attempt_count || 1,
          mastered: dbTopic.mastered,
          freePracticeUsed: dbTopic.free_practice_used,
          createdAt: dbTopic.created_at,
          updatedAt: dbTopic.updated_at || dbTopic.created_at,
          explanation: dbTopic.explanation || null
        };
      }
    } catch (err) {
      console.warn("Failed to fetch weak topic from Supabase:", err);
    }
  }

  if (!topic) {
    return res.status(404).json({ error: "Weak topic not found" });
  }

  // 1. Return cached explanation from memory if available
  if (topic.explanation && typeof topic.explanation === "object" && topic.explanation.easySummary) {
    return res.json({
      success: true,
      explanation: topic.explanation,
      cached: true
    });
  }

  // 1.5. Canonical Shared Explanations Cache (Strictly for Quiz Assessments & Flashcards)
  // If 500 students fail the same quiz question or flashcard, the 1st student generates the Canonical Explanation,
  // and all subsequent 499 students receive this cached canonical explanation with 0 AI API calls.
  const canonicalSourceType = topic.sourceType === 'quiz' ? 'quiz' : (topic.sourceType === 'flashcard' ? 'flashcard' : null);
  const canonicalKey = canonicalSourceType
    ? computeCanonicalExplanationKey(
        canonicalSourceType,
        topic.questionOrCardText || topic.topic,
        topic.correctAnswer || ""
      )
    : null;

  // Step A: Check Tier-1 In-Memory Canonical Cache (Fastest: <5ms)
  if (canonicalKey && canonicalExplanationCache.has(canonicalKey)) {
    const canonicalEntry = canonicalExplanationCache.get(canonicalKey)!;
    canonicalEntry.hitCount = (canonicalEntry.hitCount || 1) + 1;
    canonicalEntry.updatedAt = new Date().toISOString();
    saveCanonicalExplanationsToDisk();

    topic.explanation = canonicalEntry.explanation;
    const topicIdx = localWeakTopics.findIndex(t => t.id === id);
    if (topicIdx !== -1) {
      localWeakTopics[topicIdx] = topic;
      serverDb.setWeakTopics(localWeakTopics);
    }

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      client.from("weak_point_explanations").upsert({
        weak_topic_id: id,
        user_id: userUuid,
        explanation: canonicalEntry.explanation,
        updated_at: new Date().toISOString()
      }, { onConflict: "weak_topic_id" }).then(() => {}).catch(() => {});

      client.from("canonical_weakpoint_explanations").update({
        hit_count: canonicalEntry.hitCount,
        updated_at: new Date().toISOString()
      }).eq("canonical_key", canonicalKey).then(() => {}).catch(() => {});
    }

    console.log(`[CANONICAL_EXPLANATION_HIT:MEMORY] Delivered canonical explanation for ${topic.sourceType} [${canonicalKey.slice(0, 8)}] (hit #${canonicalEntry.hitCount}) with 0 AI calls!`);

    return res.json({
      success: true,
      explanation: canonicalEntry.explanation,
      cached: true,
      canonical: true,
      hitCount: canonicalEntry.hitCount
    });
  }

  // Step B: Check Tier-2 Supabase Canonical Explanations Table
  if (canonicalKey && USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: canonicalRow } = await client
        .from("canonical_weakpoint_explanations")
        .select("explanation, hit_count")
        .eq("canonical_key", canonicalKey)
        .maybeSingle();

      if (canonicalRow && canonicalRow.explanation && typeof canonicalRow.explanation === "object" && canonicalRow.explanation.easySummary) {
        const newHitCount = (canonicalRow.hit_count || 1) + 1;
        canonicalExplanationCache.set(canonicalKey, {
          canonicalKey,
          sourceType: topic.sourceType as any,
          topic: topic.topic,
          questionText: topic.questionOrCardText,
          correctAnswer: topic.correctAnswer,
          explanation: canonicalRow.explanation,
          hitCount: newHitCount,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        });
        saveCanonicalExplanationsToDisk();

        client.from("canonical_weakpoint_explanations").update({
          hit_count: newHitCount,
          updated_at: new Date().toISOString()
        }).eq("canonical_key", canonicalKey).then(() => {}).catch(() => {});

        topic.explanation = canonicalRow.explanation;
        const topicIdx = localWeakTopics.findIndex(t => t.id === id);
        if (topicIdx !== -1) {
          localWeakTopics[topicIdx] = topic;
          serverDb.setWeakTopics(localWeakTopics);
        }

        if (!userId.startsWith("guest-session-")) {
          client.from("weak_point_explanations").upsert({
            weak_topic_id: id,
            user_id: userUuid,
            explanation: canonicalRow.explanation,
            updated_at: new Date().toISOString()
          }, { onConflict: "weak_topic_id" }).then(() => {}).catch(() => {});
        }

        console.log(`[CANONICAL_EXPLANATION_HIT:SUPABASE] Delivered canonical explanation for ${topic.sourceType} [${canonicalKey.slice(0, 8)}] (hit #${newHitCount}) with 0 AI calls!`);

        return res.json({
          success: true,
          explanation: canonicalRow.explanation,
          cached: true,
          canonical: true,
          hitCount: newHitCount
        });
      }
    } catch (err: any) {
      console.warn("[Canonical] Non-fatal check error in Supabase:", err?.message || err);
    }
  }

  // 2. Double check Supabase DB directly (weak_point_explanations table) to prevent duplicate API calls across restarts/sessions
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: explRow } = await client
        .from("weak_point_explanations")
        .select("explanation")
        .eq("weak_topic_id", id)
        .or(`user_id.eq.${userUuid},user_id.eq.${userId}`)
        .maybeSingle();

      if (explRow && explRow.explanation && typeof explRow.explanation === "object" && explRow.explanation.easySummary) {
        topic.explanation = explRow.explanation;
        const topicIdx = localWeakTopics.findIndex(t => t.id === id);
        if (topicIdx !== -1) {
          localWeakTopics[topicIdx] = topic;
          serverDb.setWeakTopics(localWeakTopics);
        }
        return res.json({
          success: true,
          explanation: explRow.explanation,
          cached: true
        });
      }

      // Fallback check on weak_topics table in case legacy explanation exists
      const { data: dbTopic } = await client
        .from("weak_topics")
        .select("explanation")
        .eq("id", id)
        .or(`user_id.eq.${userUuid},user_id.eq.${userId}`)
        .maybeSingle();

      if (dbTopic && dbTopic.explanation && typeof dbTopic.explanation === "object" && dbTopic.explanation.easySummary) {
        topic.explanation = dbTopic.explanation;
        const topicIdx = localWeakTopics.findIndex(t => t.id === id);
        if (topicIdx !== -1) {
          localWeakTopics[topicIdx] = topic;
          serverDb.setWeakTopics(localWeakTopics);
        }
        try {
          await client.from("weak_point_explanations").upsert({
            weak_topic_id: id,
            user_id: userUuid,
            explanation: dbTopic.explanation,
            updated_at: new Date().toISOString()
          }, { onConflict: "weak_topic_id" });
        } catch (e) {}

        return res.json({
          success: true,
          explanation: dbTopic.explanation,
          cached: true
        });
      }
    } catch (e) {
      console.warn("Error checking explanation in Supabase:", e);
    }
  }

  // 3. Generate new explanation using AI provider
  const prompt = `You are an elite tutor explaining a topic a student got wrong.
Topic to explain: "${topic.topic}"
Source details:
- Source note title: "${topic.noteTitle || 'N/A'}"
- Source type: ${topic.sourceType}
- Wrong answer / context: ${topic.questionOrCardText || 'N/A'}
- Correct answer was: ${topic.correctAnswer || 'N/A'}
- User answer was: ${topic.userAnswer || 'N/A'}

Please return ONLY a valid JSON object matching this exact structure:
{
  "easySummary": "Easy summary explanation here in 2-3 sentences.",
  "importance": "Why this topic is important for exams or understanding.",
  "simpleExample": "A simple, highly intuitive real-world example explaining the concept.",
  "commonMistake": "The most common mistake students make on this topic and how to avoid it.",
  "quickMemoryTrick": "A quick mnemonic, memory hook, or analogy to remember this easily."
}

Do not wrap in backticks or markdown formatting. Output only raw JSON.`;

  let explanation = null;
  try {
    const result = await generateWithProviderFallback({
      feature: "quiz",
      prompt
    });
    if (result && result.data && typeof result.data === 'object') {
      const data = result.data;
      if (data.easySummary && data.importance && data.simpleExample && data.commonMistake && data.quickMemoryTrick) {
        explanation = data;
      }
    }
  } catch (err) {
    console.error("AI explanation failed, using logic-based fallback:", err);
  }

  if (!explanation) {
    explanation = {
      easySummary: `The concept of "${topic.topic}" represents a core study area from the lesson "${topic.noteTitle || 'Revision Notes'}". In general, it describes the core definition, mechanisms, or principles associated with this topic.`,
      importance: `This concept is a common topic in exams and comprehension tests because it formulates a foundational building block for advanced applications.`,
      simpleExample: topic.questionOrCardText ? `Consider the following question you encountered: "${topic.questionOrCardText}". The correct perspective or answer is: "${topic.correctAnswer}".` : `For instance, when applied to a practical problem, it establishes the correct mapping between inputs and outputs.`,
      commonMistake: `A frequent pitfall is confusing this with adjacent concepts, or overlooking the precise parameters that define it. Ensure you read the full definition and correct answer details.`,
      quickMemoryTrick: `Key association: associate "${topic.topic}" with the key correct detail: "${topic.correctAnswer || 'the core definitions'}" to solidify your memory.`
    };
  }

  // 4. Save generated explanation to Supabase weak_point_explanations & memory
  let saveSuccess = false;
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { error: upsertError } = await client
        .from("weak_point_explanations")
        .upsert({
          weak_topic_id: id,
          user_id: userUuid,
          explanation: explanation,
          updated_at: new Date().toISOString()
        }, { onConflict: "weak_topic_id" });

      if (!upsertError) {
        saveSuccess = true;
      } else {
        console.error("Failed to save explanation to weak_point_explanations:", upsertError);
      }
    } catch (e) {
      console.error("Error persisting explanation to Supabase weak_point_explanations:", e);
    }
  } else {
    saveSuccess = true;
  }

  // 4.5. If eligible for Canonical (Quiz or Flashcard), persist as Canonical Master
  if (canonicalKey) {
    const canonicalEntry = {
      canonicalKey,
      sourceType: topic.sourceType as 'quiz' | 'flashcard',
      topic: topic.topic,
      questionText: topic.questionOrCardText,
      correctAnswer: topic.correctAnswer,
      explanation,
      hitCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    canonicalExplanationCache.set(canonicalKey, canonicalEntry);
    saveCanonicalExplanationsToDisk();

    if (USE_SUPABASE) {
      const client = supabaseAdmin || supabase;
      client.from("canonical_weakpoint_explanations").upsert({
        canonical_key: canonicalKey,
        source_type: topic.sourceType,
        topic: topic.topic,
        question_text: topic.questionOrCardText || null,
        correct_answer: topic.correctAnswer || null,
        explanation: explanation,
        hit_count: 1,
        updated_at: new Date().toISOString()
      }, { onConflict: "canonical_key" }).then(() => {}).catch((err: any) => {
        console.warn("[Canonical] Error saving to canonical_weakpoint_explanations:", err?.message || err);
      });
    }

    console.log(`[CANONICAL_EXPLANATION_CREATED] New Master Canonical Explanation saved for ${topic.sourceType} [${canonicalKey.slice(0, 8)}]. Future students with this weak point will use this with 0 API calls.`);
  }

  // Update memory
  topic.explanation = explanation;
  const topicIdx = localWeakTopics.findIndex(t => t.id === id);
  if (topicIdx !== -1) {
    localWeakTopics[topicIdx] = topic;
    serverDb.setWeakTopics(localWeakTopics);
  }

  return res.json({
    success: true,
    explanation,
    cached: false,
    canonical: Boolean(canonicalKey),
    hitCount: 1,
    saved: saveSuccess
  });
});

// Practice weak topic (10 Quiz or 25 Flashcards, 1 free practice then 1 credit)
app.post("/api/weak-topics/practice/:id", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { id } = req.params;
  const { practiceType } = req.body; // "quiz" or "flashcard"
  if (practiceType !== "quiz" && practiceType !== "flashcard") {
    return res.status(400).json({ error: "Invalid practice type" });
  }

  const localWeakTopics = serverDb.getWeakTopics();
  let topic = localWeakTopics.find(t => t.id === id && t.userId === userId);

  if (!topic && USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      const topicUuid = toUuid(id);
      const { data: dbTopic } = await client
        .from("weak_topics")
        .select("*")
        .eq("id", topicUuid)
        .eq("user_id", userUuid)
        .maybeSingle();

      if (dbTopic) {
        topic = {
          id: dbTopic.id,
          userId,
          topic: dbTopic.topic,
          noteId: dbTopic.note_id,
          noteTitle: dbTopic.note_title,
          sourceType: dbTopic.source_type || 'quiz',
          weaknessReason: dbTopic.weakness_reason || 'wrong_answer',
          questionOrCardText: dbTopic.question_or_card_text,
          correctAnswer: dbTopic.correct_answer,
          freePracticeUsed: !!dbTopic.free_practice_used,
          attemptCount: dbTopic.attempt_count || 0,
          wrongCount: dbTopic.wrong_count || 0,
          correctCount: dbTopic.correct_count || 0,
          consecutiveCorrect: dbTopic.consecutive_correct || 0,
          masteryScore: dbTopic.mastery_score || 0,
          status: dbTopic.status || 'weak',
          mastered: !!dbTopic.mastered,
          createdAt: dbTopic.created_at || new Date().toISOString(),
          updatedAt: dbTopic.updated_at || new Date().toISOString()
        };
        localWeakTopics.push(topic);
        serverDb.setWeakTopics(localWeakTopics);
      }
    } catch (err) {
      console.error("Error looking up weak topic in Supabase:", err);
    }
  }

  if (!topic) {
    return res.status(404).json({ error: "Weak topic not found" });
  }

  const isFree = !topic.freePracticeUsed;
  const requiredCredits = isFree ? 0 : 1;

  if (requiredCredits > 0) {
    let remainingCredits = 0;
    if (userId.startsWith("guest-session-")) {
      const deviceKey = computeDeviceKey(req);
      remainingCredits = getGuestCredits(deviceKey);
    } else {
      remainingCredits = await getUserCredits(userId, req);
    }

    if (remainingCredits < requiredCredits) {
      return res.status(403).json({
        error: "OUT_OF_CREDITS",
        message: `You need ${requiredCredits} credit to practice this topic, but you have ${remainingCredits} credits.`
      });
    }
  }

  let noteObj = null;
  if (topic.noteId) {
    noteObj = serverDb.getNotes().find(n => n.id === topic.noteId);
    if (!noteObj && USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const { data: dbNote } = await client.from("notes").select("*").eq("id", topic.noteId).maybeSingle();
        if (dbNote) {
          noteObj = mapSupabaseNoteToLocal(dbNote);
        }
      } catch (err) {
        console.error("Error finding original note for practice:", err);
      }
    }
  }

  const sourceText = noteObj ? ((noteObj.notesText || "") + "\n" + (noteObj.transcriptText || "")) : "";

  try {
    if (practiceType === "quiz") {
      const systemPrompt = `You are an elite tutor preparing a practice quiz to help a student master their weak topic: "${topic.topic}".
Create exactly 10 rigorous, high-quality MCQs to thoroughly test and teach this specific concept.
Include standard clear options A, B, C, D, with explanation and timestamps.`;

      const promptText = `Weak Topic to master: "${topic.topic}"
Context details:
- Wrong question encountered before: "${topic.questionOrCardText || ''}"
- Correct answer was: "${topic.correctAnswer || ''}"
${sourceText ? `Here is the broader context notes for reference:\n${sourceText.slice(0, 10000)}` : ''}

Each question object in your output MUST follow this exact structure:
{
  "question": "Question text here?",
  "optionA": "Detailed option A",
  "optionB": "Detailed option B",
  "optionC": "Detailed option C",
  "optionD": "Detailed option D",
  "correctOption": "A", // must be EXACTLY "A", "B", "C", or "D"
  "explanation": "Clear educational explanation why this was correct and how it reinforces the concept.",
  "timestamp": null
}

Return ONLY a valid JSON array containing exactly 10 questions. No markdown wrap, no backticks, just raw JSON array: [{...}, {...}]`;

      const result = await generateWithProviderFallback({
        feature: "quiz",
        prompt: systemPrompt + "\n\n" + promptText
      });
      const questions = result.data;
      if (!Array.isArray(questions) || questions.length === 0) {
        throw new Error("AI did not return a valid question array schema.");
      }

      const quizId = "quiz-practice-" + Math.random().toString(36).substring(2, 14);
      const newQuiz = {
        id: quizId,
        userId,
        noteId: topic.noteId || null,
        title: `Practice Quiz: Mastering "${topic.topic}"`,
        questionsJson: JSON.stringify(questions),
        createdAt: new Date().toISOString()
      };

      let finalQuiz = { ...newQuiz };
      if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
        try {
          const supabaseQuizId = await saveQuizToSupabase(userId, topic.noteId || null, finalQuiz.title, questions);
          if (supabaseQuizId) {
            finalQuiz.id = supabaseQuizId;
          }
        } catch (err) {
          console.error("Error saving practice quiz to Supabase:", err);
        }
      }

      const quizzes = serverDb.getQuizzes();
      quizzes.push(finalQuiz);
      serverDb.setQuizzes(quizzes);

      topic.freePracticeUsed = true;
      topic.updatedAt = new Date().toISOString();
      serverDb.setWeakTopics(localWeakTopics);

      if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
        try {
          const client = supabaseAdmin || supabase;
          await client.from("weak_topics")
            .update({
              free_practice_used: true,
              updated_at: new Date().toISOString()
            })
            .eq("id", id);
        } catch (err) {
          console.error(err);
        }
      }

      if (!isFree) {
        await handleCreditDeductionOnSuccess(userId, finalQuiz.id, "quiz", `Credit deducted for practicing weak topic ${topic.topic}`, req, requiredCredits);
      }

      const { totalXp, level } = await awardXpToUser(userId, 20, `Practice quiz for weak topic: ${topic.topic}`, "quiz", finalQuiz.id);
      const finalCreditsRemaining = await getUserCredits(userId, req);

      return res.json({
        success: true,
        quiz: finalQuiz,
        creditsRemaining: finalCreditsRemaining,
        xpAwarded: 20,
        xp: totalXp,
        level,
        message: "Quiz generated successfully!"
      });

    } else {
      // flashcard
      const systemPrompt = `You are an elite tutor preparing a practice flashcard set to help a student master their weak topic: "${topic.topic}".
Create exactly 25 rigorous, active-recall flashcards to thoroughly cover this concept.`;

      const promptText = `Weak Topic to master: "${topic.topic}"
Context details:
- Wrong context encountered before: "${topic.questionOrCardText || ''}"
${sourceText ? `Here is the broader context notes for reference:\n${sourceText.slice(0, 10000)}` : ''}

Each item MUST have this exact structure:
{
  "front": "Question/prompt here",
  "back": "Answer/explanation here",
  "topic": "${topic.topic}",
  "difficulty": "Medium",
  "importance": "High",
  "timestamp": ""
}

Return ONLY a valid JSON array containing exactly 25 flashcards. No markdown wrap, no backticks, just raw JSON array: [{...}, {...}]`;

      const result = await generateWithProviderFallback({
        feature: "flashcard",
        prompt: systemPrompt + "\n\n" + promptText
      });
      const flashcards = result.data;
      if (!Array.isArray(flashcards) || flashcards.length === 0) {
        throw new Error("AI did not return a valid flashcard array schema.");
      }

      const setId = "fc-practice-" + Math.random().toString(36).substring(2, 14);
      const newSet = {
        id: setId,
        userId,
        noteId: topic.noteId || null,
        generationId: noteObj?.generationId || null,
        sourceType: (noteObj?.youtubeUrl ? "YOUTUBE" : "NOTE") as any,
        sourceUrl: noteObj?.youtubeUrl || null,
        videoTitle: noteObj?.title || topic.noteTitle || "Study Source",
        title: `Practice Flashcards: Mastering "${topic.topic}"`,
        language: noteObj?.language || "English",
        mode: "Revision Practice Mode",
        cardCount: flashcards.length,
        flashcardsJson: JSON.stringify(flashcards),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      let finalSet = { ...newSet };
      if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
        try {
          const supabaseSetId = await saveFlashcardSetToSupabase(userId, topic.noteId || null, finalSet.title, flashcards);
          if (supabaseSetId) {
            finalSet.id = supabaseSetId;
          }
        } catch (err) {
          console.error("Error saving practice flashcard set to Supabase:", err);
        }
      }

      const sets = serverDb.getFlashcardSets();
      sets.push(finalSet);
      serverDb.setFlashcardSets(sets);

      topic.freePracticeUsed = true;
      topic.updatedAt = new Date().toISOString();
      serverDb.setWeakTopics(localWeakTopics);

      if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
        try {
          const client = supabaseAdmin || supabase;
          await client.from("weak_topics")
            .update({
              free_practice_used: true,
              updated_at: new Date().toISOString()
            })
            .eq("id", id);
        } catch (err) {
          console.error(err);
        }
      }

      if (!isFree) {
        await handleCreditDeductionOnSuccess(userId, finalSet.id, "flashcards", `Credit deducted for practicing weak topic ${topic.topic}`, req, requiredCredits);
      }

      const { totalXp, level } = await awardXpToUser(userId, 20, `Practice flashcards for weak topic: ${topic.topic}`, "flashcards", finalSet.id);
      const finalCreditsRemaining = await getUserCredits(userId, req);

      return res.json({
        success: true,
        flashcardSet: finalSet,
        creditsRemaining: finalCreditsRemaining,
        xpAwarded: 20,
        xp: totalXp,
        level,
        message: "Flashcard set generated successfully!"
      });
    }
  } catch (err: any) {
    console.error("Weak topic practice generation failed:", err);
    const errMsg = err?.message || "Failed to generate AI practice materials.";
    res.status(500).json({ error: errMsg, message: errMsg });
  }
});

// Group Practice for Weak Topics (from WeakTopicsModal or WeakTopicsView)
app.post("/api/weak-topics/practice-group", async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { topicIds, folderTitle, noteId, sourceId, noteTitle, folderKey } = req.body;

  let topicsToPractice: any[] = [];
  const client = (USE_SUPABASE && !userId.startsWith("guest-session-")) ? (supabaseAdmin || supabase) : null;
  const userUuid = client ? await ensureUserInSupabase(client, userId) : null;

  // 1. If topicIds provided
  if (Array.isArray(topicIds) && topicIds.length > 0) {
    const localTopics = serverDb.getWeakTopics().filter(t => t.userId === userId && topicIds.includes(t.id));
    topicsToPractice = [...localTopics];

    if (client && userUuid) {
      const uuids = topicIds.map(toUuid);
      try {
        const { data: dbTopics, error: fetchErr } = await client
          .from("weak_topics")
          .select("*")
          .eq("user_id", userUuid)
          .in("id", uuids);
        if (!fetchErr && dbTopics && dbTopics.length > 0) {
          for (const d of dbTopics) {
            if (!topicsToPractice.some(t => t.id === d.id)) {
              topicsToPractice.push({
                id: d.id,
                userId,
                topic: d.topic,
                noteId: d.note_id,
                noteTitle: d.note_title,
                questionOrCardText: d.question_or_card_text,
                correctAnswer: d.correct_answer,
                mastered: !!d.mastered,
                status: d.status
              });
            }
          }
        }
      } catch (e) {
        console.warn("[practice-group] Error fetching topics from Supabase:", e);
      }
    }
  } else {
    // Look up by noteId, noteTitle, or folderKey
    const targetNoteId = noteId || sourceId || folderKey;
    const localTopics = serverDb.getWeakTopics().filter(t => 
      t.userId === userId && 
      ((targetNoteId && t.noteId === targetNoteId) || (noteTitle && t.noteTitle === noteTitle))
    );
    topicsToPractice = [...localTopics];

    if (client && userUuid) {
      try {
        let q = client.from("weak_topics").select("*").eq("user_id", userUuid);
        if (targetNoteId) {
          const nUuid = toUuid(targetNoteId);
          q = q.eq("note_id", nUuid);
        } else if (noteTitle) {
          q = q.eq("note_title", noteTitle);
        }
        const { data: dbTopics, error: fetchErr } = await q;
        if (!fetchErr && dbTopics && dbTopics.length > 0) {
          for (const d of dbTopics) {
            if (!topicsToPractice.some(t => t.id === d.id)) {
              topicsToPractice.push({
                id: d.id,
                userId,
                topic: d.topic,
                noteId: d.note_id,
                noteTitle: d.note_title,
                questionOrCardText: d.question_or_card_text,
                correctAnswer: d.correct_answer,
                mastered: !!d.mastered,
                status: d.status
              });
            }
          }
        }
      } catch (e) {
        console.warn("[practice-group] Error querying topics by note in Supabase:", e);
      }
    }
  }

  if (topicsToPractice.length === 0) {
    return res.status(404).json({ error: "No weak topics found for this group" });
  }

  // Get note content for context if available
  const refNoteId = topicsToPractice[0]?.noteId || noteId || sourceId;
  let noteObj = null;
  if (refNoteId) {
    noteObj = serverDb.getNotes().find(n => n.id === refNoteId);
    if (!noteObj && client) {
      try {
        const { data: dbNote } = await client.from("notes").select("*").eq("id", refNoteId).maybeSingle();
        if (dbNote) noteObj = mapSupabaseNoteToLocal(dbNote);
      } catch (e) {}
    }
  }
  const sourceText = noteObj ? ((noteObj.notesText || "") + "\n" + (noteObj.transcriptText || "")) : "";

  const topicNames = Array.from(new Set(topicsToPractice.map(t => t.topic))).join(", ");
  const title = folderTitle || noteTitle || noteObj?.title || "Weak Points Group Practice";

  try {
    const questionCount = Math.min(Math.max(topicsToPractice.length * 2, 5), 10);
    const systemPrompt = `You are an elite tutor preparing a comprehensive diagnostic and practice quiz to help a student conquer their weak points in: ${topicNames}.
Create exactly ${questionCount} rigorous, high-quality MCQs covering these specific concepts.
Include standard clear options A, B, C, D, with explanation.`;

    const promptText = `Topics to master: ${topicNames}
Key areas previously missed:
${topicsToPractice.slice(0, 5).map((t, idx) => `${idx + 1}. Concept: "${t.topic}" (Previous question: "${t.questionOrCardText || ''}")`).join("\n")}
${sourceText ? `Context material:\n${sourceText.slice(0, 8000)}` : ''}

Each question object in your output MUST follow this exact structure:
{
  "question": "Question text here?",
  "optionA": "Detailed option A",
  "optionB": "Detailed option B",
  "optionC": "Detailed option C",
  "optionD": "Detailed option D",
  "correctOption": "A",
  "explanation": "Clear educational explanation."
}
Return ONLY a valid JSON array of ${questionCount} questions. No markdown, no backticks.`;

    const result = await generateWithProviderFallback({
      feature: "quiz",
      prompt: systemPrompt + "\n\n" + promptText
    });
    const questions = result.data;
    if (!Array.isArray(questions) || questions.length === 0) {
      throw new Error("AI did not return a valid question array schema.");
    }

    const quizId = "quiz-group-practice-" + Math.random().toString(36).substring(2, 14);
    const newQuiz = {
      id: quizId,
      userId,
      noteId: refNoteId || null,
      title: `Practice Quiz: Mastering ${title}`,
      questionsJson: JSON.stringify(questions),
      createdAt: new Date().toISOString()
    };

    let finalQuiz = { ...newQuiz };
    if (client) {
      try {
        const supabaseQuizId = await saveQuizToSupabase(userId, refNoteId || null, finalQuiz.title, questions);
        if (supabaseQuizId) finalQuiz.id = supabaseQuizId;
      } catch (err) {
        console.error("Error saving group practice quiz to Supabase:", err);
      }
    }

    const quizzes = serverDb.getQuizzes();
    quizzes.push(finalQuiz);
    serverDb.setQuizzes(quizzes);

    const { totalXp, level } = await awardXpToUser(userId, 20, `Group practice quiz for: ${title}`, "quiz", finalQuiz.id);

    return res.json({
      success: true,
      quiz: finalQuiz,
      xpAwarded: 20,
      xp: totalXp,
      level,
      message: "Group practice quiz generated successfully!"
    });
  } catch (err: any) {
    console.error("Group practice quiz generation failed:", err);
    res.status(500).json({ error: err.message || "Failed to generate group practice quiz" });
  }
});

// Record Group Practice Result (handles both endpoint variations from WeakTopicsModal and WeakTopicsView)
app.post(["/api/weak-topics/record-group-practice-result", "/api/weak-topics/record-group-result"], async (req, res) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const { topicIds, noteId, sourceId, noteTitle, score = 0, totalQuestions = 1 } = req.body;
  const accuracy = Math.round(((score || 0) / (totalQuestions || 1)) * 100);
  const now = new Date().toISOString();

  const client = (USE_SUPABASE && !userId.startsWith("guest-session-")) ? (supabaseAdmin || supabase) : null;
  const userUuid = client ? await ensureUserInSupabase(client, userId) : null;

  let targetTopicIds: string[] = [];

  if (Array.isArray(topicIds) && topicIds.length > 0) {
    targetTopicIds = topicIds;
  } else {
    const targetNoteId = noteId || sourceId;
    if (client && userUuid) {
      try {
        let q = client.from("weak_topics").select("id").eq("user_id", userUuid);
        if (targetNoteId) {
          q = q.eq("note_id", toUuid(targetNoteId));
        } else if (noteTitle) {
          q = q.eq("note_title", noteTitle);
        }
        const { data: rows } = await q;
        if (rows && rows.length > 0) {
          targetTopicIds = rows.map((r: any) => r.id);
        }
      } catch (e) {
        console.warn("[record-group-result] Supabase find error:", e);
      }
    }
    if (targetTopicIds.length === 0) {
      const memTopics = serverDb.getWeakTopics().filter(t => 
        t.userId === userId && 
        ((targetNoteId && t.noteId === targetNoteId) || (noteTitle && t.noteTitle === noteTitle))
      );
      targetTopicIds = memTopics.map(t => t.id);
    }
  }

  if (targetTopicIds.length === 0) {
    return res.status(404).json({ error: "No weak topics found for this group result" });
  }

  let newlyMasteredCount = 0;
  const localWeakTopics = serverDb.getWeakTopics();

  for (const tid of targetTopicIds) {
    const topicUuid = toUuid(tid);
    let existingTopic: any = null;

    if (client && userUuid) {
      try {
        const { data: dbTopic } = await client.from("weak_topics").select("*").eq("id", topicUuid).eq("user_id", userUuid).maybeSingle();
        existingTopic = dbTopic;
      } catch (e) {}
    }
    if (!existingTopic) {
      existingTopic = localWeakTopics.find(t => t.id === tid && t.userId === userId);
    }

    const attemptCount = (existingTopic?.attempt_count || existingTopic?.attemptCount || 0) + 1;
    let wrongCount = existingTopic?.wrong_count || existingTopic?.wrongCount || 0;
    let correctCount = existingTopic?.correct_count || existingTopic?.correctCount || 0;
    let consecutiveCorrect = existingTopic?.consecutive_correct || existingTopic?.consecutiveCorrect || 0;
    let mastered = !!(existingTopic?.mastered);
    let status = existingTopic?.status || 'weak';
    let completedAt = existingTopic?.completed_at || existingTopic?.completedAt;

    if (accuracy >= 80) {
      correctCount += 1;
      consecutiveCorrect += 1;
      status = 'mastered';
      if (!mastered) {
        mastered = true;
        completedAt = now;
        newlyMasteredCount++;
      }
    } else {
      wrongCount += 1;
      consecutiveCorrect = 0;
      mastered = false;
      if (accuracy <= 40) status = 'critical';
      else if (accuracy <= 70) status = 'weak';
      else status = 'at_risk';
    }

    // Persist to Supabase
    if (client && userUuid) {
      try {
        const { error: upErr } = await client
          .from("weak_topics")
          .update({
            attempt_count: attemptCount,
            wrong_count: wrongCount,
            correct_count: correctCount,
            consecutive_correct: consecutiveCorrect,
            mastery_score: accuracy,
            status,
            mastered,
            last_practiced_at: now,
            updated_at: now
          })
          .eq("id", topicUuid)
          .eq("user_id", userUuid);
        if (upErr) {
          console.error("[record-group-result] Supabase update failed for topic:", topicUuid, upErr);
        }
      } catch (e) {
        console.error("[record-group-result] Exception updating topic in Supabase:", e);
      }
    }

    // Sync to memory
    const memIdx = localWeakTopics.findIndex(t => t.id === tid && t.userId === userId);
    if (memIdx !== -1) {
      localWeakTopics[memIdx].attemptCount = attemptCount;
      localWeakTopics[memIdx].wrongCount = wrongCount;
      localWeakTopics[memIdx].correctCount = correctCount;
      localWeakTopics[memIdx].consecutiveCorrect = consecutiveCorrect;
      localWeakTopics[memIdx].masteryScore = accuracy;
      localWeakTopics[memIdx].status = status;
      localWeakTopics[memIdx].mastered = mastered;
      localWeakTopics[memIdx].completedAt = completedAt;
      localWeakTopics[memIdx].lastPracticedAt = now;
      localWeakTopics[memIdx].updatedAt = now;
    }
  }
  serverDb.setWeakTopics(localWeakTopics);

  // Award XP
  let xpAwarded = 25;
  if (newlyMasteredCount > 0) {
    xpAwarded += newlyMasteredCount * 30;
  }
  let totalXp = 0;
  let level = 1;
  try {
    const xpRes = await awardXpToUser(userId, xpAwarded, `Group practice completed (${targetTopicIds.length} topics)!`, "weak_topic_group", targetTopicIds[0]);
    totalXp = xpRes.totalXp;
    level = xpRes.level;
  } catch (e) {
    console.error("Failed to award group practice XP:", e);
  }

  res.json({
    success: true,
    accuracy,
    newlyMasteredCount,
    updatedCount: targetTopicIds.length,
    xpAwarded,
    xp: totalXp,
    level,
    message: "Group practice result recorded successfully!"
  });
});

// AI Summary Auditor Endpoints
// ==========================================

const summaryAuditIdempotencyCache = new Map<string, SummaryAudit>();

app.post("/api/summary-audits/analyze", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  const { noteId, summaryText, inputMethod, idempotencyKey } = req.body;
  if (!noteId || !summaryText) {
    return res.status(400).json({ error: "Missing noteId or summaryText." });
  }

  const resolvedIdempotencyKey = idempotencyKey || (userId + ":" + noteId + ":" + crypto.createHash('sha256').update(summaryText.trim()).digest('hex'));

  console.log(`[SUMMARY_AUDIT] Starting analysis for user: ${userId}, note: ${noteId}`);

  // Load the original note
  let note: Note | undefined = undefined;
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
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
      console.error("Error loading note from Supabase for audit:", err);
    }
  }

  if (!note) {
    note = serverDb.getNotes().find(n => n.id === noteId);
  }

  if (!note) {
    return res.status(404).json({ error: "Original study material not found." });
  }

  // Combine detailed notes, handwritten/refined text, and full transcript
  const notesText = note.notesText || (note as any).pass1_content || "";
  const handwrittenText = note.handwrittenText || (note as any).pass2_content || "";
  const transcriptText = note.transcriptText || (note as any).transcript || "";

  let originalContent = "";
  if (notesText) originalContent += `=== DETAILED STUDY NOTES ===\n${notesText}\n\n`;
  if (handwrittenText) originalContent += `=== REFINED NOTES ===\n${handwrittenText}\n\n`;
  if (transcriptText) originalContent += `=== FULL LECTURE TRANSCRIPT ===\n${transcriptText}\n\n`;

  if (!originalContent.trim()) {
    originalContent = note.notesText || note.transcriptText || "";
  }

  if (!originalContent || originalContent.trim().length === 0) {
    return res.status(400).json({ error: "Original note has no text content to compare against." });
  }

  console.log("SUMMARY_VALIDATION_STARTED");
  const validation = validateSummary(summaryText, originalContent);
  if (!validation.isValid) {
    console.log("SUMMARY_VALIDATION_FAILED");
    console.log("SUMMARY_AI_SKIPPED_INVALID_INPUT");
    return res.status(400).json({
      error: "We couldn't detect a meaningful summary. Please explain the chapter in your own words so EliteLearnX can accurately evaluate your understanding."
    });
  }
  console.log("SUMMARY_VALIDATION_PASSED");
  console.log("SUMMARY_AI_CHAIN_STARTED");

  const wordCount = summaryText.trim().split(/\s+/).filter(Boolean).length;
  const charCount = summaryText.length;

  // Construct detailed comparison prompt comparing both notes & transcript
  const prompt = `You are an expert AI Learning Auditor and Academic Evaluator. Your task is to perform a rigorous comparative assessment of a student's summary/explanation against the official study material (which includes Detailed Notes and the Full Video/Lecture Transcript).

STUDENT INPUT STATS:
- Words written: ${wordCount} words
- Characters written: ${charCount} characters

ORIGINAL STUDY MATERIAL (DETAILED NOTES & TRANSCRIPT):
${originalContent.slice(0, 18000)}

STUDENT'S WRITTEN SUMMARY:
${summaryText.slice(0, 10000)}

EVALUATION INSTRUCTIONS:
1. Topic-by-Topic Comparison: Carefully check what topics the student discussed vs what was present in the notes and transcript.
2. Accuracy & Misconceptions: Point out what the student got right (masteredConcepts) and any points they stated incorrectly or confused (misconceptions).
3. Missing Topics (NO LIMIT): List ALL concepts and topics present in the original notes or transcript that the student omitted completely (missingConcepts). DO NOT artificially cap or truncate this list to 2 or 3 items. If 10 topics are missing, list all 10. If 20 topics are missing, list all 20.
4. Remediation (FOR ALL MISSING TOPICS): Provide a clear, supportive 2-3 sentence tutor explanation in remediationExplanations for EVERY missing or incorrect topic so the student can master all of them.
5. Quantified Metrics (0-100%):
   - overallScore: Overall conceptual mastery (0-100).
   - conceptAccuracy: % of covered concepts explained accurately without errors.
   - coverage: % of core topics/subtopics from the notes & transcript that were addressed.
   - memoryRecall: % active recall accuracy of key terms, facts, and definitions.
   - explanationQuality: Quality, clarity, and depth of explanations.
   - terminologyUsage: % of domain-specific academic/technical terminology used correctly.

Your response MUST be a single, valid JSON object following this EXACT schema (no markdown formatting or backticks):
{
  "overallScore": <integer 0-100>,
  "conceptAccuracy": <integer 0-100>,
  "coverage": <integer 0-100>,
  "memoryRecall": <integer 0-100>,
  "explanationQuality": <integer 0-100>,
  "terminologyUsage": <integer 0-100>,
  "masteredConcepts": [
    {
      "concept": "<topic name covered accurately>",
      "explanation": "<detailed feedback on how accurately the student explained this topic based on the transcript and notes>",
      "confidence": <integer 0-100>
    }
  ],
  "missingConcepts": [
    {
      "topic": "<concept/topic present in notes or transcript that the student omitted>",
      "importance": "High" | "Medium" | "Low",
      "description": "<why this topic from the notes/transcript is important and what was missing>"
    }
  ],
  "misconceptions": [
    {
      "incorrectExplanation": "<what the student wrote incorrectly or misunderstood>",
      "whyIncorrect": "<why this statement is wrong or misleading according to the notes and transcript>",
      "correctExplanation": "<the accurate concept directly from the notes/transcript>"
    }
  ],
  "strengths": [
    "<bullet point on what user explained well>"
  ],
  "weaknesses": [
    "<bullet point on what user missed or explained weakly>"
  ],
  "opportunities": [
    "<learning opportunity linking concepts>"
  ],
  "threats": [
    "<potential risk or gap for upcoming exams>"
  ],
  "remediationExplanations": [
    {
      "topic": "<topic name>",
      "explanation": "<a concise 2-3 sentence tutor explanation teaching the missing/wrong concept directly from the notes and transcript>"
    }
  ],
  "examReadiness": "Excellent" | "Good" | "Average" | "Needs Revision",
  "revisionPlan": {
    "today": ["<action item for today>"],
    "tomorrow": ["<action item for tomorrow>"],
    "after3Days": ["<action item for 3 days later>"],
    "after7Days": ["<action item for 7 days later>"]
  },
  "memoryRetention": "Excellent" | "Good" | "Weak",
  "recommendedPractice": ["Quiz", "Flashcards", "AI Teacher"]
}`;

  let auditData: any = null;
  let useFallbackEngine = false;

  try {
    // Attempt sequential provider fallback: NVIDIA -> Groq (DO NOT use Gemini)
    auditData = await generateSummaryAuditorAI(prompt);
    console.log("[SUMMARY_AUDIT] Premium AI Analysis generated successfully.");
  } catch (err: any) {
    console.warn(`[SUMMARY_AUDIT] Premium AI Analysis failed or timed out: ${err.message || err}. Falling back to Logic Engine (No AI)...`);
    useFallbackEngine = true;
  }

  // Fallback Logic Engine calculations if premium providers fail
  if (useFallbackEngine || !auditData) {
    auditData = runSummaryLogicEngine(originalContent, summaryText);
    console.log("[SUMMARY_AUDIT] Deterministic Logic Engine report compiled successfully.");
  }

  try {
    const audit: SummaryAudit = {
      id: "audit-" + Math.random().toString(36).substring(2, 14),
      userId,
      noteId,
      noteTitle: note.title,
      summaryText,
      inputMethod: inputMethod || "text",
      overallScore: Number(auditData.overallScore || 0),
      conceptAccuracy: Number(auditData.conceptAccuracy || 0),
      coverage: Number(auditData.coverage || 0),
      memoryRecall: Number(auditData.memoryRecall || 0),
      explanationQuality: Number(auditData.explanationQuality || 0),
      terminologyUsage: Number(auditData.terminologyUsage || 0),
      masteredConcepts: auditData.masteredConcepts || [],
      missingConcepts: auditData.missingConcepts || [],
      misconceptions: auditData.misconceptions || [],
      strengths: auditData.strengths || [],
      weaknesses: auditData.weaknesses || [],
      opportunities: auditData.opportunities || [],
      threats: auditData.threats || [],
      remediationExplanations: auditData.remediationExplanations || [],
      examReadiness: auditData.examReadiness || "Average",
      revisionPlan: auditData.revisionPlan || { today: [], tomorrow: [], after3Days: [], after7Days: [] },
      memoryRetention: auditData.memoryRetention || "Good",
      recommendedPractice: auditData.recommendedPractice || [],
      createdAt: new Date().toISOString(),
      aiUnavailable: auditData.aiUnavailable || false
    };

    // Save local fallback
    const audits = serverDb.getSummaryAudits();
    audits.push(audit);
    serverDb.setSummaryAudits(audits);

    // Award XP and streak update (exactly once)
    await awardUserXpAndStreak(userId, 40, "summary_audit", req, { noteId, score: audit.overallScore, idempotencyKey: resolvedIdempotencyKey });

    // Required debug logs
    console.log(`[SUMMARY AUDIT ANALYZE]\nnoteId=${noteId}\nsource=note`);
    console.log(`[SUMMARY AUDIT RESULT]\nscore=${audit.overallScore}\nmastered=${(audit.masteredConcepts || []).length}\nmissing=${(audit.missingConcepts || []).length}\nmisconceptions=${(audit.misconceptions || []).length}`);

    // Strict Isolation Policy: Weak points originate exclusively from Quiz Assessment and Flashcards.
    // Summary Audits, Notes, Master Quiz, and Test Maker are strictly excluded from generating weak points.

    // Save to Supabase if active
    if (USE_SUPABASE) {
      try {
        const supabaseId = await saveSummaryAuditToSupabase(audit);
        if (supabaseId) {
          audit.id = supabaseId;
          const localAudits = serverDb.getSummaryAudits();
          const idx = localAudits.findIndex(a => a.id.startsWith("audit-") && a.userId === userId && a.noteId === noteId);
          if (idx !== -1) {
            localAudits[idx].id = supabaseId;
            serverDb.setSummaryAudits(localAudits);
          }
        } else {
          audit.saveFailed = true;
        }
      } catch (err) {
        console.error("Failed to save summary audit to Supabase:", err);
        audit.saveFailed = true;
      }
    }

    summaryAuditIdempotencyCache.set(resolvedIdempotencyKey, audit);

    res.json({ success: true, audit });
  } catch (error: any) {
    console.error("Error finalizing summary audit object:", error);
    res.status(500).json({ error: error.message || "An unexpected error occurred during summary analysis." });
  }
});

app.get("/api/summary-audits/list", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  const { noteId } = req.query;
  const userUuid = toUuid(userId);

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      let query = client
        .from("summary_audits")
        .select("*")
        .eq("user_id", userUuid);

      if (noteId) {
        query = query.eq("note_id", toUuid(noteId as string));
      }

      const { data: dbAudits, error } = await query.order("created_at", { ascending: false });
      if (!error && dbAudits && dbAudits.length > 0) {
        const mapped = dbAudits.map(mapSupabaseSummaryAuditToLocal);
        return res.json({ success: true, audits: mapped });
      }
    } catch (err) {
      console.error("Error fetching summary audits from Supabase:", err);
    }
  }

  // Local fallback
  let userAudits = serverDb.getSummaryAudits().filter(a => a.userId === userId);
  if (noteId) {
    userAudits = userAudits.filter(a => a.noteId === noteId as string);
  }
  userAudits.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ success: true, audits: userAudits });
});

app.get("/api/summary-audits/analytics", async (req, res) => {
  let userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized session" });
  }

  let userAudits: SummaryAudit[] = [];
  const userUuid = toUuid(userId);

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbAudits, error } = await client
        .from("summary_audits")
        .select("*")
        .eq("user_id", userUuid);
      
      if (!error && dbAudits) {
        userAudits = dbAudits.map(mapSupabaseSummaryAuditToLocal);
      }
    } catch (err) {
      console.error("Error fetching analytics audits from Supabase:", err);
    }
  }

  if (userAudits.length === 0) {
    userAudits = serverDb.getSummaryAudits().filter(a => a.userId === userId);
  }

  if (userAudits.length === 0) {
    return res.json({
      success: true,
      totalAudits: 0,
      averageScore: 0,
      bestScore: 0,
      trend: []
    });
  }

  // Sort chronologically
  userAudits.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

  const totalAudits = userAudits.length;
  const scores = userAudits.map(a => a.overallScore);
  const averageScore = Math.round(scores.reduce((sum, score) => sum + score, 0) / totalAudits);
  const bestScore = Math.max(...scores);

  const trend = userAudits.map(a => ({
    date: new Date(a.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    score: a.overallScore,
    conceptAccuracy: a.conceptAccuracy,
    coverage: a.coverage
  }));

  res.json({
    success: true,
    totalAudits,
    averageScore,
    bestScore,
    trend
  });
});
}
