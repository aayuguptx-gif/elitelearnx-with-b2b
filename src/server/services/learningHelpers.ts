import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import type { Note } from "../../types";

export const UNIVERSAL_QUIZ_QUALITY_PROMPT = `You are the assessment-generation engine for EliteLearnX, an AI-powered student learning platform. Generate high-quality, educationally valuable quizzes using ONLY the supplied Pass 1 generated notes as the authoritative source.

1. SOURCE GROUNDING:
- Use only the provided Pass 1 notes as the factual source.
- Do not fetch, reconstruct, or mix content from the original YouTube transcript, other notes, previous quizzes, memory, or unrelated sources.
- Do not invent facts, statistics, quotations, examples presented as source facts, or unsupported details.
- If the notes contain insufficient information for the requested number of reliable questions, return fewer valid questions and report the limitation instead of padding with fabricated questions.

2. EDUCATIONAL QUALITY:
- Test meaningful learning outcomes, not superficial word matching.
- Cover distinct concepts, definitions, principles, relationships, processes, examples and applications present in the notes.
- Avoid repetitive questions, paraphrased duplicates and questions that test the same fact without adding a new learning objective.
- Use clear, student-friendly, academically appropriate language.
- Match the selected style's difficulty and the student's requested language.
- Make questions self-contained. Include all information necessary to answer a question without requiring access to another question.

3. HIGH-QUALITY ANSWER OPTIONS:
- For single-answer MCQs, provide exactly four distinct options: A, B, C and D.
- Ensure exactly one option is fully correct under the conditions stated in the question.
- Make incorrect options plausible, conceptually related distractors based on common misunderstandings.
- Keep options similar in grammatical structure, specificity and length.
- Never use absurd distractors, duplicate answers, overlapping options or multiple defensible correct answers.

4. INDEPENDENT ANSWER VALIDATION:
Before returning each question:
1. Solve the exact question independently using the supplied notes.
2. Verify every answer option against the question's exact wording.
3. Check that the answer key matches the independently verified solution.
4. Verify calculations, units, formulas, terminology and logical conclusions wherever applicable.

5. EDUCATIONAL FEEDBACK:
- Provide a clear, concise 1-2 sentence explanation of why the correct answer is correct.
- Base every explanation directly on the supplied notes.

6. OUTPUT CONTRACT:
- Return machine-readable JSON only. No Markdown fences, introductory text or commentary.
- Return a JSON array of question objects matching the application schema.
- Each question object MUST have:
{
  "question": "Question text here?",
  "optionA": "Detailed option A",
  "optionB": "Detailed option B",
  "optionC": "Detailed option C",
  "optionD": "Detailed option D",
  "correctOption": "A", // EXACTLY "A", "B", "C", or "D"
  "explanation": "Clear educational explanation why this was correct.",
  "timestamp": null
}`;

export const STANDARD_STYLE_PROMPT = `Generate a balanced learning and practice quiz based on the supplied Pass 1 notes.
OBJECTIVE: Help students understand, recall and retain the material while identifying gaps in their knowledge.
QUESTION DESIGN: Prioritize conceptual understanding, definitions, principles, key facts, processes and relationships. Progress naturally from basic understanding to moderate difficulty. Use direct, clear wording appropriate to the learner's level.`;

export const CHALLENGING_STYLE_PROMPT = `Generate a rigorous, reasoning-oriented quiz using only the supplied Pass 1 notes.
OBJECTIVE: Determine whether students can apply, analyse, compare and reason about the concepts they have learned rather than simply recall definitions.
QUESTION DESIGN: Prioritize application, cause-and-effect relationships, comparisons, interpretation, multi-step reasoning and problem-solving when supported by the notes. Use realistic hypothetical scenarios requiring students to apply the concepts correctly.`;

export const EXAM_FOCUSED_STYLE_PROMPT = `Generate a formal, exam-oriented assessment using only the supplied Pass 1 notes.
OBJECTIVE: Help students prepare for academic examinations through precise, syllabus-grounded and appropriately demanding questions.
QUESTION DESIGN: Use the tone, clarity, structure and precision of a professionally prepared academic examination. Prioritize examinable definitions, conceptual distinctions, principles, processes, applications, cause-and-effect relationships, and calculations when present in the notes.`;

export const UNIVERSAL_FLASHCARD_QUALITY_PROMPT = `You are the flashcard-generation engine for EliteLearnX, an AI-powered student learning platform. Generate high-quality, educationally valuable active-recall flashcards using ONLY the supplied Pass 1 generated notes as the authoritative source.

1. SOURCE GROUNDING:
- Use only the provided Pass 1 notes as the factual source.
- Do not fetch, reconstruct, or mix content from the original YouTube transcript, other notes, previous flashcards, memory, or unrelated sources.
- Do not invent facts, statistics, quotations, or unsupported details.
- If the notes contain insufficient information for the requested number of reliable flashcards, return fewer valid flashcards and report the limitation instead of padding with fabricated cards.

2. EDUCATIONAL QUALITY:
- Create effective active-recall flashcards with concise, targeted prompts on the front and clear, accurate, complete explanations/answers on the back.
- Cover distinct concepts, definitions, principles, relationships, processes, examples and applications present in the notes.
- Avoid repetitive cards, paraphrased duplicates and cards that test the same fact without adding a new learning objective.
- Use clear, student-friendly, academically appropriate language.
- Match the selected focus mode and the student's requested language.

3. STRUCTURE & CLARITY:
- Front should be a concise active-recall question, prompt, or core term.
- Back should provide a clear, accurate 1-2 sentence answer or key fact.

4. OUTPUT CONTRACT:
- Return machine-readable JSON only. No Markdown fences, introductory text or commentary.
- Return a JSON array of flashcard objects matching the application schema.
- Each flashcard object MUST have:
{
  "front": "Question, prompt, or term here",
  "back": "Accurate, clear answer or explanation here",
  "topic": "Specific subchapter or topic",
  "difficulty": "Easy",
  "importance": "High",
  "timestamp": ""
}`;

export const REVISION_FLASHCARD_PROMPT = `Generate active-recall revision flashcards based on the supplied Pass 1 notes.
OBJECTIVE: Support rapid retention, active recall, and spaced repetition of core facts and definitions.
CARD DESIGN: Prioritize high-frequency terms, core definitions, direct recall questions, and foundational principles.`;

export const EXAM_FLASHCARD_PROMPT = `Generate exam-ready flashcards based on the supplied Pass 1 notes.
OBJECTIVE: Prepare students for rigorous examinations by testing examinable concepts, key distinctions, and common exam questions.
CARD DESIGN: Focus on high-yield exam points, conceptual distinctions, processes, and typical examiner questions.`;

export const FORMULA_FLASHCARD_PROMPT = `Generate formula and quantitative flashcards based on the supplied Pass 1 notes.
OBJECTIVE: Master equations, variables, constants, units, and practical applications.
CARD DESIGN: Front: Equation name or variable description. Back: Exact formula, variable definitions, units, conditions, and use cases.`;

export const CONCEPT_FLASHCARD_PROMPT = `Generate concept-deep-dive flashcards based on the supplied Pass 1 notes.
OBJECTIVE: Build deep conceptual understanding, 'why' explanations, and comparisons.
CARD DESIGN: Front: Conceptual "why" or "how" question or comparison prompt. Back: Clear mechanistic explanation, cause-and-effect relationship, or comparison breakdown.`;

/**
 * Authoritative Pass 1 Revision Note Lookup & Authorization Helper.
 * Strictly enforces downstream source isolation for Quiz, Flashcards, and Mind Map.
 * Verifies that the requesting user owns the note or has valid access through Institute permissions.
 * Does NOT construct fake note objects or fallback to original PDF/transcript/raw text.
 */

export function extractTopicFromQuestion(question: string): string {
  if (!question) return "General Concept";
  // Remove trailing question mark and leading common prefixes
  let topic = question.trim();
  if (topic.endsWith('?')) {
    topic = topic.substring(0, topic.length - 1);
  }
  const prefixes = [
    /^(what\s+is\s+a\s+|what\s+is\s+|what\s+are\s+a\s+|what\s+are\s+)/i,
    /^(define\s+a\s+|define\s+|definition\s+of\s+)/i,
    /^(explain\s+a\s+|explain\s+)/i,
    /^(how\s+does\s+a\s+|how\s+does\s+|how\s+do\s+)/i,
    /^(which\s+of\s+the\s+following\s+is\s+|which\s+is\s+|which\s+of\s+the\s+following\s+)/i
  ];
  for (const regex of prefixes) {
    if (regex.test(topic)) {
      topic = topic.replace(regex, "");
      break;
    }
  }
  topic = topic.trim();
  if (topic.length > 60) {
    topic = topic.substring(0, 57) + "...";
  }
  return topic.charAt(0).toUpperCase() + topic.slice(1);
}


export interface LearningHelpersDeps {
  useSupabase: boolean;
  generateId: () => string;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  mapSupabaseNoteToLocal: (dbNote: any) => Note;
}

export function createLearningHelpers(deps: LearningHelpersDeps) {
  const {
    useSupabase: USE_SUPABASE,
    generateId,
    ensureUserInSupabase,
    mapSupabaseNoteToLocal
  } = deps;

async function getAuthoritativeSavedNote(
  userId: string,
  noteId?: string | null,
  fallbackParams?: { youtubeUrl?: string; videoTitle?: string; extractedText?: string }
): Promise<Note | null> {
  if (!userId) return null;

  const userUuid = toUuid(userId);
  const callerInstIds = new Set(
    instituteStore
      .getMembers()
      .filter(m => (m.userId === userId || m.userId === userUuid) && m.status === 'active')
      .map(m => m.instituteId)
  );
  instituteStore
    .getInstitutes()
    .filter(i => i.ownerUserId === userId || i.ownerUserId === userUuid)
    .forEach(i => callerInstIds.add(i.id));

  const hasCallerNoteAccess = (noteInstId?: string | null, noteIdsCandidate?: string[]) => {
    if (noteInstId && callerInstIds.has(noteInstId)) return true;
    if (callerInstIds.size === 0 || !noteIdsCandidate || noteIdsCandidate.length === 0) return false;
    return instituteStore
      .getMasterContents()
      .some(mc => callerInstIds.has(mc.instituteId) && (noteIdsCandidate.includes(mc.id) || (mc.sourceNoteId && noteIdsCandidate.includes(mc.sourceNoteId))));
  };

  // 1. Look up by noteId
  if (noteId) {
    const targetUuid = toUuid(noteId);
    let note = serverDb.getNotes().find(n =>
      (n.id === noteId || n.id === targetUuid || (n as any).generationId === noteId) &&
      !n.isDeleted &&
      (
        n.userId === userId ||
        n.userId === userUuid ||
        hasCallerNoteAccess((n as any).instituteId, [n.id])
      )
    );

    if (!note && USE_SUPABASE) {
      try {
        const client = supabaseAdmin || supabase;
        let query = client.from("notes").select("*").eq("is_deleted", false);
        query = query.or(`id.eq.${targetUuid},id.eq.${noteId}`);

        const { data: dbNotes, error } = await query;
        if (dbNotes && dbNotes.length > 0 && !error) {
          const authorized = dbNotes.find((dn: any) =>
            dn.user_id === userId ||
            dn.user_id === userUuid ||
            hasCallerNoteAccess(dn.institute_id, [dn.id])
          );

          if (authorized) {
            note = mapSupabaseNoteToLocal(authorized);
          }
        }
      } catch (err) {
        console.error("Error looking up authoritative note in Supabase:", err);
      }
    }

    if (note && note.notesText && note.notesText.trim().length >= 50) {
      return note;
    }
  }

  // 2. If no noteId or note not found by ID, look up user's saved note matching youtubeUrl or videoTitle
  if (fallbackParams && (fallbackParams.youtubeUrl || fallbackParams.videoTitle)) {
    let note = serverDb.getNotes().find(n =>
      !n.isDeleted &&
      (n.userId === userId || n.userId === userUuid) &&
      n.notesText && n.notesText.trim().length >= 50 &&
      (
        (fallbackParams.youtubeUrl && n.youtubeUrl === fallbackParams.youtubeUrl) ||
        (fallbackParams.videoTitle && n.title === fallbackParams.videoTitle)
      )
    );

    if (!note && USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        let query = client.from("notes").select("*").eq("is_deleted", false).eq("user_id", userId);
        if (fallbackParams.youtubeUrl) {
          query = query.eq("youtube_url", fallbackParams.youtubeUrl);
        } else if (fallbackParams.videoTitle) {
          query = query.eq("title", fallbackParams.videoTitle);
        }
        const { data: dbNotes } = await query.limit(1);
        if (dbNotes && dbNotes.length > 0) {
          note = mapSupabaseNoteToLocal(dbNotes[0]);
        }
      } catch (e) {}
    }

    if (note && note.notesText && note.notesText.trim().length >= 50) {
      return note;
    }
  }

  return null;
}


async function saveWeakTopic(data: {
  userId: string;
  noteId?: string;
  noteTitle?: string;
  sourceType: 'quiz' | 'flashcard' | 'note' | 'summary_audit';
  sourceId?: string;
  topic: string;
  parentConcept?: string;
  questionOrCardText?: string;
  correctAnswer?: string;
  userAnswer?: string;
  weaknessReason: 'wrong_answer' | 'flashcard_hard' | 'flashcard_skipped' | 'concept_gap' | 'misconception' | 'summary_audit';
  difficulty?: 'easy' | 'medium' | 'hard';
  isCorrect?: boolean;
  isFirstAttempt?: boolean;
  lastAttemptId?: string;
}) {
  // STRICT GATEKEEPER: Zero irrelevant sources.
  // ONLY Quiz Assessment and Flashcards can ever create or track weak topics.
  // Learning Mode, Master Quiz, Test Maker, and Summary Audits are strictly rejected.
  if (data.sourceType !== 'quiz' && data.sourceType !== 'flashcard') {
    return null;
  }

  const now = new Date().toISOString();
  const normalizedTopic = data.topic.trim();

  let targetWeakTopic: any = null;

  if (USE_SUPABASE && !data.userId.startsWith("guest-session-")) {
    const client = supabaseAdmin || supabase;
    const userUuid = await ensureUserInSupabase(client, data.userId);
    let validNoteId: string | null = null;
    if (data.noteId) {
      const candidateUuid = toUuid(data.noteId);
      try {
        const { data: noteRow } = await client.from("notes").select("id").eq("id", candidateUuid).maybeSingle();
        if (noteRow) {
          validNoteId = noteRow.id;
        }
      } catch (e) {
        console.warn("[saveWeakTopic] Error checking note existence:", e);
      }
    }
    const noteUuid = validNoteId;

    // Check Supabase for existing weak topic record strictly within the same note_id or source_id
    let existingDb: any = null;
    try {
      if (noteUuid) {
        // Strict note scope: search ONLY within this note_id
        if (data.questionOrCardText) {
          const { data: qExistingList } = await client
            .from("weak_topics")
            .select("*")
            .eq("user_id", userUuid)
            .eq("note_id", noteUuid)
            .eq("question_or_card_text", data.questionOrCardText.trim());
          if (qExistingList && qExistingList.length > 0) {
            existingDb = qExistingList[0];
          }
        }

        if (!existingDb) {
          const { data: dbExistingList } = await client
            .from("weak_topics")
            .select("*")
            .eq("user_id", userUuid)
            .eq("note_id", noteUuid)
            .ilike("topic", normalizedTopic);
          if (dbExistingList && dbExistingList.length > 0) {
            existingDb = dbExistingList[0];
          }
        }
      } else {
        // Standalone source scope (no note_id): match where note_id IS NULL and matching source_id
        if (data.questionOrCardText) {
          let qQuery = client
            .from("weak_topics")
            .select("*")
            .eq("user_id", userUuid)
            .is("note_id", null)
            .eq("question_or_card_text", data.questionOrCardText.trim());
          if (data.sourceId) {
            qQuery = qQuery.eq("source_id", toUuid(data.sourceId));
          }
          const { data: qExistingList } = await qQuery;
          if (qExistingList && qExistingList.length > 0) {
            existingDb = qExistingList[0];
          }
        }

        if (!existingDb) {
          let topicQuery = client
            .from("weak_topics")
            .select("*")
            .eq("user_id", userUuid)
            .is("note_id", null)
            .ilike("topic", normalizedTopic);
          if (data.sourceId) {
            topicQuery = topicQuery.eq("source_id", toUuid(data.sourceId));
          }
          const { data: dbExistingList } = await topicQuery;
          if (dbExistingList && dbExistingList.length > 0) {
            existingDb = dbExistingList[0];
          }
        }
      }
    } catch (findErr) {
      console.warn("[saveWeakTopic] Error searching existing weak topic in Supabase:", findErr);
    }

    if (existingDb) {
      const attemptCount = (existingDb.attempt_count || 0) + 1;
      let wrongCount = existingDb.wrong_count || existingDb.attempt_count || 0;
      let correctCount = existingDb.correct_count || 0;
      let consecutiveCorrect = existingDb.consecutive_correct || 0;
      let masteryScore = existingDb.mastery_score ?? 50;
      let status = existingDb.status || 'at_risk';
      let mastered = !!existingDb.mastered;
      let lastWrongAt = existingDb.last_wrong_at || now;

      if (data.isCorrect === true) {
        correctCount += 1;
        consecutiveCorrect += 1;
        masteryScore = Math.min(100, Math.max(masteryScore + 35, consecutiveCorrect * 40));
        if (consecutiveCorrect >= 2 || masteryScore >= 80) {
          mastered = true;
          status = 'mastered';
        } else if (wrongCount >= 3) {
          status = 'weak';
        } else {
          status = 'at_risk';
        }
      } else {
        wrongCount += 1;
        consecutiveCorrect = 0;
        lastWrongAt = now;
        mastered = false;
        masteryScore = Math.max(0, masteryScore - 25);
        if (wrongCount >= 3) {
          status = 'critical';
        } else if (wrongCount === 2) {
          status = 'weak';
        } else {
          status = 'at_risk';
        }
      }

      const updatePayload: any = {
        attempt_count: attemptCount,
        wrong_count: wrongCount,
        correct_count: correctCount,
        consecutive_correct: consecutiveCorrect,
        mastery_score: masteryScore,
        status: status,
        mastered: mastered,
        last_wrong_at: lastWrongAt,
        last_practiced_at: now,
        weakness_reason: data.weaknessReason,
        question_or_card_text: data.questionOrCardText || existingDb.question_or_card_text,
        correct_answer: data.correctAnswer || existingDb.correct_answer,
        user_answer: data.userAnswer || existingDb.user_answer,
        parent_concept: data.parentConcept || existingDb.parent_concept,
        updated_at: now
      };

      const { data: updated, error: updateErr } = await client
        .from("weak_topics")
        .update(updatePayload)
        .eq("id", existingDb.id)
        .eq("user_id", userUuid)
        .select()
        .single();

      if (updateErr) {
        console.error("[saveWeakTopic] Supabase update weak topic failed:", updateErr);
        throw new Error(`Failed to update weak topic in database: ${updateErr.message}`);
      }
      targetWeakTopic = updated;
    } else {
      // Do NOT create a new weak topic if the answer was correct, OR if this is a retry (not a first attempt)
      if (data.isCorrect === true || data.isFirstAttempt === false) {
        return null;
      }

      const newId = crypto.randomUUID();
      const insertPayload: any = {
        id: newId,
        user_id: userUuid,
        note_id: validNoteId,
        note_title: data.noteTitle || null,
        parent_concept: data.parentConcept || data.noteTitle || null,
        source_type: data.sourceType,
        source_id: data.sourceId ? toUuid(data.sourceId) : null,
        topic: normalizedTopic,
        question_or_card_text: data.questionOrCardText || null,
        correct_answer: data.correctAnswer || null,
        user_answer: data.userAnswer || null,
        weakness_reason: data.weaknessReason,
        difficulty: data.difficulty || 'medium',
        attempt_count: 1,
        wrong_count: 1,
        correct_count: 0,
        consecutive_correct: 0,
        mastery_score: 20,
        status: 'at_risk',
        last_wrong_at: now,
        last_practiced_at: now,
        mastered: false,
        free_practice_used: false,
        created_at: now,
        updated_at: now
      };

      const { data: inserted, error: insertErr } = await client
        .from("weak_topics")
        .insert(insertPayload)
        .select()
        .single();

      if (insertErr) {
        console.error("[saveWeakTopic] Supabase insert weak topic failed:", insertErr);
        throw new Error(`Failed to persist weak topic to database: ${insertErr.message}`);
      }
      targetWeakTopic = inserted;
    }
  }

  // Synchronize in-memory cache with strict note identity
  const localWeakTopics = serverDb.getWeakTopics();
  let localExisting = localWeakTopics.find(t => {
    if (t.userId !== data.userId) return false;

    if (data.noteId) {
      if (t.noteId !== data.noteId) return false;
    } else {
      if (t.noteId) return false;
      if (data.sourceId && t.sourceId && t.sourceId !== data.sourceId) return false;
    }

    const matchQuestion = !!(data.questionOrCardText && t.questionOrCardText && t.questionOrCardText.trim().toLowerCase() === data.questionOrCardText.trim().toLowerCase());
    const matchTopic = t.topic.toLowerCase() === normalizedTopic.toLowerCase();

    return matchQuestion || matchTopic;
  });

  if (targetWeakTopic) {
    if (localExisting) {
      Object.assign(localExisting, {
        attemptCount: targetWeakTopic.attempt_count,
        wrongCount: targetWeakTopic.wrong_count,
        correctCount: targetWeakTopic.correct_count,
        consecutiveCorrect: targetWeakTopic.consecutive_correct,
        masteryScore: targetWeakTopic.mastery_score,
        status: targetWeakTopic.status,
        mastered: targetWeakTopic.mastered,
        lastWrongAt: targetWeakTopic.last_wrong_at,
        lastPracticedAt: targetWeakTopic.last_practiced_at,
        updatedAt: targetWeakTopic.updated_at
      });
    } else {
      localWeakTopics.push({
        id: targetWeakTopic.id,
        userId: data.userId,
        noteId: targetWeakTopic.note_id,
        noteTitle: targetWeakTopic.note_title,
        sourceType: targetWeakTopic.source_type,
        sourceId: targetWeakTopic.source_id,
        topic: targetWeakTopic.topic,
        parentConcept: targetWeakTopic.parent_concept,
        questionOrCardText: targetWeakTopic.question_or_card_text,
        correctAnswer: targetWeakTopic.correct_answer,
        userAnswer: targetWeakTopic.user_answer,
        weaknessReason: targetWeakTopic.weakness_reason,
        difficulty: targetWeakTopic.difficulty,
        attemptCount: targetWeakTopic.attempt_count,
        wrongCount: targetWeakTopic.wrong_count,
        correctCount: targetWeakTopic.correct_count,
        consecutiveCorrect: targetWeakTopic.consecutive_correct,
        masteryScore: targetWeakTopic.mastery_score,
        status: targetWeakTopic.status,
        lastWrongAt: targetWeakTopic.last_wrong_at,
        lastPracticedAt: targetWeakTopic.last_practiced_at,
        mastered: targetWeakTopic.mastered,
        freePracticeUsed: targetWeakTopic.free_practice_used,
        createdAt: targetWeakTopic.created_at,
        updatedAt: targetWeakTopic.updated_at
      });
    }
    serverDb.setWeakTopics(localWeakTopics);
    return targetWeakTopic;
  }

  // Guest fallback: Do not create a new weak topic if correct OR if retry
  if (data.isCorrect === true || data.isFirstAttempt === false) return null;
  const guestItem = {
    id: "wt-" + generateId(),
    userId: data.userId,
    noteId: data.noteId,
    noteTitle: data.noteTitle,
    sourceType: data.sourceType,
    sourceId: data.sourceId,
    topic: normalizedTopic,
    parentConcept: data.parentConcept || data.noteTitle || undefined,
    questionOrCardText: data.questionOrCardText,
    correctAnswer: data.correctAnswer,
    userAnswer: data.userAnswer,
    weaknessReason: data.weaknessReason,
    difficulty: data.difficulty || 'medium',
    attemptCount: 1,
    wrongCount: 1,
    correctCount: 0,
    consecutiveCorrect: 0,
    masteryScore: 20,
    status: 'at_risk',
    lastWrongAt: now,
    lastPracticedAt: now,
    lastAttemptId: data.lastAttemptId || undefined,
    mastered: false,
    freePracticeUsed: false,
    createdAt: now,
    updatedAt: now
  };
  localWeakTopics.push(guestItem);
  serverDb.setWeakTopics(localWeakTopics);
  return guestItem;
}

async function scheduleSpacedRevision(params: {
  userId: string;
  noteId?: string;
  noteTitle?: string;
  topicId?: string;
  topicName?: string;
  sourceType?: string;
  currentStage?: number;
  score?: number;
  totalQuestions?: number;
  correctAnswers?: number;
  isTestReminder?: boolean;
}) {
  try {
    const { userId, noteId, noteTitle, sourceType, score, totalQuestions, correctAnswers } = params;
    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      const noteUuid = noteId ? toUuid(noteId) : null;
      const dueDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
      await client.from("revision_reminders").insert({
        id: crypto.randomUUID(),
        user_id: userUuid,
        note_id: noteUuid,
        note_title: noteTitle || "Study Material",
        due_date: dueDate,
        schedule_day: 15,
        revision_stage: 1,
        status: 'pending',
        retention_score: score ?? null,
        correct_answers: correctAnswers ?? null,
        total_questions: totalQuestions ?? null,
        source_type: sourceType || 'quiz',
        next_review_at: dueDate,
        created_at: new Date().toISOString()
      });
    }
  } catch (err) {
    console.warn("[scheduleSpacedRevision] Non-fatal notice:", err);
  }
  return null;
}

  return {
    getAuthoritativeSavedNote,
    saveWeakTopic,
    scheduleSpacedRevision
  };
}
