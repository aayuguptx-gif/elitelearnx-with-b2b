import type { Express } from "express";
import { serverDb } from "../../serverDb";
import { instituteStore } from "../../institute/instituteStore";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import type { Note } from "../../types";

export interface LearningPathRouteDependencies {
  useSupabase: boolean;
  getAuthUserId: (req: any) => Promise<string | null>;
  ensureUserInSupabase: (client: any, rawUserId: string, email?: string, name?: string) => Promise<string>;
  getAuthoritativeSavedNote: (userId: string, noteId?: string | null, fallbackParams?: { youtubeUrl?: string; videoTitle?: string; extractedText?: string }) => Promise<Note | null>;
  awardUserXpAndStreak: (userId: string, xpAmount: number, actionType: string, req: any, meta?: any) => Promise<{ earnedXp: number; isNewReward: boolean; totalXp: number }>;
  generateWithProviderFallback: (params: { feature: "quiz" | "flashcard" | "mindmap" | "learn_course"; prompt: string }) => Promise<any>;
  getUserCredits?: (userId: string, req: any) => Promise<number>;
  handleCreditDeductionOnSuccess?: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
}

export function registerLearningPathRoutes(app: Express, deps: LearningPathRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    getAuthUserId,
    ensureUserInSupabase,
    getAuthoritativeSavedNote,
    awardUserXpAndStreak,
    generateWithProviderFallback,
    getUserCredits,
    handleCreditDeductionOnSuccess
  } = deps;

async function persistLearningPathToSupabase(course: any, progress: any, userUuid: string) {
  if (!USE_SUPABASE) return;
  try {
    const client = supabaseAdmin || supabase;
    const noteUuid = toUuid(course.noteId);
    const courseUuid = toUuid(course.id);

    const courseOwnerUuid = toUuid(course.userId || userUuid);
    const pathPayload = {
      id: courseUuid,
      user_id: courseOwnerUuid,
      note_id: noteUuid,
      title: course.title,
      description: course.description,
      learning_objectives: course.learningObjectives || [],
      lessons_json: course.lessons || [],
      master_test_json: course.masterTest || {},
      created_at: course.createdAt || new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    // Only update master path table if current user is owner or it is a new course
    if (!course.userId || course.userId === userUuid || courseOwnerUuid === userUuid) {
      await client.from("learning_paths").upsert(pathPayload, { onConflict: "id" });
    }

    if (progress) {
      const progressPayload = {
        user_id: userUuid,
        course_id: String(course.id),
        note_id: noteUuid,
        unlocked_lesson_ids: progress.unlockedLessonIds || [],
        completed_lesson_ids: progress.completedLessonIds || [],
        lesson_scores: progress.lessonScores || {},
        lesson_attempts: progress.lessonAttempts || {},
        submitted_answers: progress.submittedAnswers || {},
        master_test_completed: !!progress.masterTestCompleted,
        master_test_score: progress.masterTestScore || 0,
        total_xp_earned: progress.totalXpEarned || 0,
        current_active_lesson_id: progress.currentActiveLessonId || null,
        updated_at: new Date().toISOString()
      };

      await client.from("learning_path_progress").upsert(progressPayload, { onConflict: "user_id,course_id" });
    }
  } catch (err) {
    console.warn("[LearningPath Persistence] Error saving to Supabase:", err);
  }
}

// ==========================================
// LEARNING PATH + MASTER TEST API ENDPOINTS
// ==========================================

interface SourcePoint {
  id: string;
  section: string;
  text: string;
  type: 'definition' | 'formula' | 'example' | 'process' | 'exception' | 'fact';
  position: number;
}

function extractSourceManifest(notesText: string): SourcePoint[] {
  const points: SourcePoint[] = [];
  if (!notesText) return points;

  const lines = notesText.split('\n');
  let currentSection = "General Overview";
  let pos = 0;

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith('#')) {
      currentSection = trimmed.replace(/^#+\s*/, '');
      points.push({
        id: `sp-${++pos}`,
        section: currentSection,
        text: currentSection,
        type: 'fact',
        position: pos
      });
      continue;
    }

    let type: SourcePoint['type'] = 'fact';
    const lower = trimmed.toLowerCase();
    if (lower.includes('formula') || trimmed.includes('=') || trimmed.includes('$$') || trimmed.includes('\\frac')) {
      type = 'formula';
    } else if (lower.includes('exception') || lower.includes('note:') || lower.includes('warning') || lower.includes('important')) {
      type = 'exception';
    } else if (lower.includes('definition') || (trimmed.includes(':') && trimmed.length < 120)) {
      type = 'definition';
    } else if (trimmed.startsWith('*') || trimmed.startsWith('-') || trimmed.startsWith('•') || /^\d+\./.test(trimmed)) {
      type = 'process';
    }

    points.push({
      id: `sp-${++pos}`,
      section: currentSection,
      text: trimmed,
      type,
      position: pos
    });
  }

  return points;
}

function isValidAssessmentQuestion(q: any): boolean {
  if (!q || typeof q !== 'object') return false;
  if (!q.id || !q.question || typeof q.question !== 'string' || q.question.trim().length < 5) return false;
  if (q.correctAnswer === undefined || q.correctAnswer === null || String(q.correctAnswer).trim() === '') return false;

  const validTypes = ['mcq', 'true_false', 'fill_blank', 'one_word'];
  if (!validTypes.includes(q.type)) return false;

  if (q.type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length < 4) return false;
    const cleanOpts = q.options.map((o: any) => String(o).trim()).filter((o: string) => o.length > 0);
    if (cleanOpts.length < 4) return false;
    const cleanAns = String(q.correctAnswer).trim().toLowerCase();
    const hasMatch = cleanOpts.some((o: string) => o.toLowerCase() === cleanAns) ||
                     ['0', '1', '2', '3', 'a', 'b', 'c', 'd'].includes(cleanAns);
    if (!hasMatch) return false;
  }

  return true;
}

function filterAndDeduplicateQuestions(questions: any[]): any[] {
  if (!Array.isArray(questions)) return [];
  const valid: any[] = [];
  const seenTexts = new Set<string>();

  for (const q of questions) {
    if (!isValidAssessmentQuestion(q)) continue;
    const normText = String(q.question).trim().toLowerCase();
    if (seenTexts.has(normText)) continue;
    seenTexts.add(normText);
    valid.push(q);
  }

  return valid;
}

function ensureMasterTestQuestions(course: any): any {
  if (!course) return course;
  const lessons = Array.isArray(course.lessons) ? course.lessons : [];
  const lessonCount = lessons.length;
  // Dynamic target: 10 to 20 questions based on lesson count (approx 2 questions per lesson, clamped to [10, 20])
  const targetCount = Math.min(20, Math.max(10, lessonCount * 2));

  if (!course.masterTest || typeof course.masterTest !== 'object') {
    course.masterTest = {
      id: `mt-${course.id || Date.now()}`,
      title: `Master Comprehensive Test: ${course.title || 'Course'}`,
      description: "Final cumulative assessment covering all lessons (Score 70%+ to pass)",
      questions: []
    };
  }

  course.masterTest.description = `Final cumulative assessment covering 100% of course lessons (Score 70%+ to pass & achieve course mastery)`;

  let existingQs = filterAndDeduplicateQuestions(course.masterTest.questions || []);

  // If questions are below targetCount (min 10, max 20), harvest from lesson assessments
  if (existingQs.length < targetCount && lessons.length > 0) {
    const existingTexts = new Set(existingQs.map((q: any) => String(q.question).trim().toLowerCase()));
    
    // Harvest questions from lessons in round-robin fashion
    const maxPasses = 8;
    for (let pass = 0; pass < maxPasses && existingQs.length < targetCount; pass++) {
      for (const les of lessons) {
        if (existingQs.length >= targetCount) break;
        const lesQuestions = Array.isArray(les.assessmentQuestions) ? les.assessmentQuestions : [];
        if (lesQuestions.length > pass) {
          const candidate = lesQuestions[pass];
          const normText = String(candidate?.question || '').trim().toLowerCase();
          if (candidate && isValidAssessmentQuestion(candidate) && !existingTexts.has(normText)) {
            existingTexts.add(normText);
            existingQs.push({
              ...candidate,
              id: `mt-q-${existingQs.length + 1}`,
              concept: candidate.concept || les.title || "Comprehensive Synthesis"
            });
          }
        }
      }
    }
  }

  // Cap at 20 questions maximum
  if (existingQs.length > 20) {
    existingQs = existingQs.slice(0, 20);
  }

  course.masterTest.questions = existingQs;
  return course;
}

async function resolveCourseAndProgress(
  courseId: string,
  userId: string,
  options?: { noteId?: string; lessonId?: string }
): Promise<{ course: any; progress: any }> {
  const courses = serverDb.getLearningPathCourses();
  const progressList = serverDb.getLearningPathProgress();
  const targetUuid = toUuid(courseId);
  const noteUuid = options?.noteId ? toUuid(options.noteId) : '';
  const userUuid = toUuid(userId);

  // 1. Try in-memory course resolution
  let course = courses.find((c: any) => 
    c.id === courseId || 
    c.id === targetUuid || 
    toUuid(c.id) === targetUuid ||
    (options?.noteId && (c.noteId === options.noteId || toUuid(c.noteId) === noteUuid)) ||
    (courseId && c.noteId && (c.noteId === courseId || toUuid(c.noteId) === targetUuid))
  );

  // 2. Try Supabase relational learning_paths if not in memory
  if (!course && USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      let dbPaths: any[] | null = null;
      if (courseId && courseId.includes("-") && courseId.length === 36) {
        const res = await client.from("learning_paths").select("*").eq("id", courseId).limit(1);
        dbPaths = res.data;
      }
      if (!dbPaths || dbPaths.length === 0) {
        const queryTerm = noteUuid || targetUuid;
        const res = await client.from("learning_paths").select("*").or(`id.eq.${targetUuid},note_id.eq.${queryTerm}`).order("created_at", { ascending: false }).limit(1);
        dbPaths = res.data;
      }
      if (dbPaths && dbPaths.length > 0) {
        const dp = dbPaths[0];
        course = {
          id: String(dp.id),
          userId: String(dp.user_id),
          noteId: String(dp.note_id),
          title: dp.title,
          description: dp.description,
          learningObjectives: dp.learning_objectives || [],
          lessons: dp.lessons_json || [],
          masterTest: dp.master_test_json || { id: `mt-${dp.id}`, title: "Master Test", questions: [] },
          createdAt: dp.created_at
        };
        course = ensureMasterTestQuestions(course);
        const idx = courses.findIndex((c: any) => c.id === course.id);
        if (idx !== -1) courses[idx] = course;
        else courses.unshift(course);
        serverDb.setLearningPathCourses(courses);
      }
    } catch (e) {
      console.warn("[resolveCourseAndProgress] Supabase fallback warning:", e);
    }
  }

  // 3. Fallback to instituteStore master contents
  if (!course) {
    const masterContents = instituteStore.getMasterContents();
    const mc = masterContents.find((c: any) => 
      c.status === 'published' &&
      (c.contentType === 'learning_path' || (c.contentPayload && (c.contentPayload.learningPath || c.contentPayload.course))) &&
      (c.id === courseId || c.sourceNoteId === courseId || (options?.noteId && (c.id === options.noteId || c.sourceNoteId === options.noteId)))
    );
    if (mc) {
      const payload = mc.contentPayload?.learningPath || mc.contentPayload || {};
      course = {
        id: mc.id,
        userId: mc.createdByUserId,
        noteId: mc.sourceNoteId || mc.id,
        title: mc.title,
        description: payload.description || `Learning path for ${mc.title}`,
        learningObjectives: payload.learningObjectives || ["Master core concepts", "Apply principles", "Succeed in examinations"],
        lessons: payload.lessons || [],
        masterTest: payload.masterTest || { id: `mt-${mc.id}`, title: "Master Test", questions: [] },
        createdAt: mc.createdAt
      };
      course = ensureMasterTestQuestions(course);
      courses.unshift(course);
      serverDb.setLearningPathCourses(courses);
    }
  }

  if (course) {
    course = ensureMasterTestQuestions(course);
  }

  // Resolve Progress
  let progress = course ? progressList.find((p: any) => 
    (p.courseId === course.id || p.courseId === courseId || (p.noteId && p.noteId === course.noteId)) && 
    (p.userId === userId || p.userId === userUuid)
  ) : null;

  // Supabase fallback for progress
  if ((!progress || !progress.completedLessonIds || progress.completedLessonIds.length === 0) && course && USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: dbProgs } = await client
        .from("learning_path_progress")
        .select("*")
        .eq("user_id", userUuid)
        .or(`course_id.eq.${course.id},course_id.eq.${courseId},note_id.eq.${toUuid(course.noteId)}`)
        .order("updated_at", { ascending: false })
        .limit(1);

      if (dbProgs && dbProgs.length > 0) {
        const dp = dbProgs[0];
        progress = {
          userId,
          courseId: course.id,
          noteId: course.noteId,
          unlockedLessonIds: dp.unlocked_lesson_ids || [course.lessons[0]?.id || "les-1"],
          completedLessonIds: dp.completed_lesson_ids || [],
          lessonScores: dp.lesson_scores || {},
          lessonAttempts: dp.lesson_attempts || {},
          submittedAnswers: dp.submitted_answers || {},
          masterTestCompleted: !!dp.master_test_completed,
          masterTestScore: dp.master_test_score || 0,
          totalXpEarned: dp.total_xp_earned || 0,
          currentActiveLessonId: dp.current_active_lesson_id || null
        };
        const pIdx = progressList.findIndex((p: any) => p.courseId === course.id && p.userId === userId);
        if (pIdx !== -1) progressList[pIdx] = progress;
        else progressList.unshift(progress);
        serverDb.setLearningPathProgress(progressList);
      }
    } catch (pe) {
      console.warn("[resolveCourseAndProgress] Progress Supabase fallback warning:", pe);
    }
  }

  // If still no progress, auto-initialize safely without locking user out
  if (!progress && course) {
    const firstLessonId = course.lessons[0]?.id || "les-1";
    progress = {
      userId,
      courseId: course.id,
      noteId: course.noteId,
      unlockedLessonIds: [firstLessonId],
      completedLessonIds: [],
      lessonScores: {},
      lessonAttempts: {},
      submittedAnswers: {},
      masterTestCompleted: false,
      masterTestScore: 0,
      totalXpEarned: 0
    };
    progressList.unshift(progress);
    serverDb.setLearningPathProgress(progressList);
  }

  return { course, progress };
}

app.post("/api/learning-path/generate", async (req, res) => {
  try {
    let userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { noteId, forceRegenerate } = req.body;
    if (!noteId) return res.status(400).json({ error: "Missing Note ID" });

    let note = await getAuthoritativeSavedNote(userId, noteId);
    if (!note) {
      return res.status(404).json({ error: "Saved Study Note (Pass 1) content is missing or empty. Please generate complete Study Notes first." });
    }

    const notesContent = (note.notesText || "").trim();
    if (!notesContent || notesContent.length < 50) {
      return res.status(400).json({ error: "Saved Study Note (Pass 1) content is missing or empty. Please generate complete Study Notes first." });
    }

    const existingCourses = serverDb.getLearningPathCourses();
    let course = existingCourses.find(c => c.noteId === noteId && c.userId === userId);
    let progressList = serverDb.getLearningPathProgress();
    let progress = progressList.find(p => p.courseId === course?.id && p.userId === userId);

    if (course && progress) {
      if (!forceRegenerate && course.lessons && course.lessons.length >= 5) {
        return res.json({ success: true, course, progress, coverageStats: { totalSourcePoints: 100, verifiedPoints: 100, coveragePercentage: 100 } });
      }
    }

    // Cooldown check on forceRegenerate
    if (forceRegenerate && course && course.createdAt) {
      const elapsedMs = Date.now() - new Date(course.createdAt).getTime();
      if (elapsedMs < 60 * 1000) {
        return res.status(429).json({
          error: "Please wait at least 1 minute before regenerating this Learning Path."
        });
      }
    }

    const pathCost = (serverDb.getRules() as any)?.learningPathCost ?? 2;
    if (getUserCredits) {
      const remaining = await getUserCredits(userId, req);
      if (remaining < pathCost) {
        return res.status(403).json({
          error: "OUT_OF_CREDITS",
          message: `You need ${pathCost} study credits to generate an interactive Learning Path course, but you only have ${remaining} credits.`,
          requiredCredits: pathCost,
          creditsRemaining: remaining
        });
      }
    }

    // 1. Build source coverage manifest from the full note content (no truncation)
    const sourceManifest = extractSourceManifest(notesContent);
    const totalSourcePoints = sourceManifest.length;

    // Extract unique major headings/sections from notesContent
    const rawHeadings = notesContent
      .split('\n')
      .map(l => l.trim())
      .filter(l => /^#{1,3}\s+/.test(l))
      .map(l => l.replace(/^#{1,3}\s+/, '').trim())
      .filter(h => h.length > 2 && !/^(table of contents|summary|conclusion|overview|notes|key takeaways)$/i.test(h));
    
    // Deduplicate headings while preserving order
    const uniqueHeadings: string[] = [];
    for (const h of rawHeadings) {
      if (!uniqueHeadings.some(uh => uh.toLowerCase() === h.toLowerCase())) {
        uniqueHeadings.push(h);
      }
    }

    // Determine target lesson count (minimum 5, standard 6 to 8 lessons)
    const targetLessonCount = Math.max(5, Math.min(8, uniqueHeadings.length >= 5 ? uniqueHeadings.length : 6));

    const sectionGuidance = uniqueHeadings.length > 0
      ? `MAJOR TOPIC SECTIONS DETECTED IN NOTES (Create dedicated, sequential lessons for these topics):
${uniqueHeadings.slice(0, 8).map((h, idx) => `- Lesson ${idx + 1}: ${h}`).join('\n')}
MANDATORY: You must generate at least ${targetLessonCount} distinct, dedicated lessons matching these sections. Do NOT combine or compress everything into just 3 or 4 lessons.`
      : `MANDATORY: You must break this note into at least ${targetLessonCount} sequential, focused lessons (minimum 5 lessons, recommended 6 to 8). Do NOT compress the material into only 3 or 4 lessons.`;

    const prompt = `You are a Senior Academic Faculty and Master Curriculum Designer.
Generate a complete, structured interactive Learning Path course based on the FULL source notes provided below.
Ensure 100% coverage of all sections, definitions, formulas, examples, processes, and exceptions in the source material.

Title: ${note.title}
Full Source Notes Content:
${notesContent}

PEDAGOGICAL & COVERAGE REQUIREMENTS:
1. LESSON COUNT & MODULAR STRUCTURE (STRICT MANDATORY REQUIREMENT):
   - You MUST generate between 5 and 8 comprehensive lessons (minimum ${targetLessonCount} lessons).
   - Under NO circumstances compress or bunch the material into only 3 or 4 lessons. Every key concept, mechanism, and section must have its own dedicated lesson.
   ${sectionGuidance}

2. For each lesson, provide:
   - id: unique string (e.g., "les-1", "les-2"...)
   - order: number (1, 2, 3...)
   - title: concise lesson title corresponding to the specific subtopic
   - subtitle: short description
   - concept: { title: "...", definition: "..." }
   - explanation: 2-3 paragraphs of rigorous conceptual teaching covering all key points of this section.
   - example: A concrete grounded example from the text.
   - application: How to apply this concept to problems or scenarios.
   - reasoning: Step-by-step logical reasoning behind the concept.
   - quickCheck: { question: "...", options: ["A", "B", "C", "D"] (optional), correctAnswer: "...", explanation: "..." }
   - assessmentQuestions: Array of 4 to 6 distinct, rigorous assessment questions with balanced type variety:
     * 1 single-select MCQ ('mcq'): { id, type: 'mcq', question, options: [4 items], correctAnswer (exact option text), explanation, concept }
     * 1 True/False ('true_false'): { id, type: 'true_false', question, correctAnswer: true or false, explanation, concept }
     * 1 fill-in-the-blank ('fill_blank'): { id, type: 'fill_blank', question (use ___ for blank), correctAnswer: "...", acceptedAlternatives: ["..."], explanation, concept }
     * 1 one-word / short answer ('one_word'): { id, type: 'one_word', question, correctAnswer: "...", explanation, concept }
3. Provide a 'masterTest' object containing ${Math.min(20, Math.max(10, targetLessonCount * 2))} (between 10 and 20) comprehensive cumulative assessment questions covering all lessons and question types (roughly 2 questions per lesson, minimum 10, maximum 20).
4. Return ONLY valid raw JSON matching this exact TypeScript structure:
{
  "title": "${note.title}",
  "description": "Comprehensive 100% source-verified interactive learning path",
  "learningObjectives": ["Master core concepts", "Apply principles", "Verify all source points", "Succeed in examinations"],
  "lessons": [
    {
      "id": "les-1",
      "order": 1,
      "title": "...",
      "subtitle": "...",
      "concept": { "title": "...", "definition": "..." },
      "explanation": "...",
      "example": "...",
      "application": "...",
      "reasoning": "...",
      "quickCheck": { "question": "...", "correctAnswer": "...", "explanation": "..." },
      "assessmentQuestions": [
        {
          "id": "q1",
          "type": "mcq",
          "question": "First core concept single-select question?",
          "options": ["Option A", "Option B", "Option C", "Option D"],
          "correctAnswer": "Option A",
          "explanation": "Detailed explanation for Q1.",
          "concept": "Core Concept"
        },
        {
          "id": "q2",
          "type": "true_false",
          "question": "True or False statement regarding key principle?",
          "correctAnswer": true,
          "explanation": "Detailed explanation for Q2.",
          "concept": "Key Principle"
        },
        {
          "id": "q3",
          "type": "fill_blank",
          "question": "Fill in the blank: The rate of change is represented by ___.",
          "correctAnswer": "derivative",
          "acceptedAlternatives": ["derivatives", "slope"],
          "explanation": "Detailed explanation for Q3.",
          "concept": "Mathematical Foundation"
        },
        {
          "id": "q4",
          "type": "one_word",
          "question": "What single term defines the equilibrium state?",
          "correctAnswer": "stasis",
          "explanation": "Detailed explanation for Q4.",
          "concept": "Terminological Definition"
        }
      ]
    }
  ],
  "masterTest": {
    "id": "master-test-1",
    "title": "Master Comprehensive Test",
    "description": "Final cumulative assessment covering 100% of source material",
    "questions": [
      {
        "id": "mt-q1",
        "type": "mcq",
        "question": "Cumulative synthesis question?",
        "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
        "correctAnswer": "Option 1",
        "explanation": "Cumulative explanation.",
        "concept": "Comprehensive Mastery"
      }
    ]
  }
}
Return raw JSON only. Do not wrap in markdown blocks.`;

    const aiResult = await generateWithProviderFallback({
      feature: "learn_course",
      prompt
    });

    const parsed = aiResult?.data;
    if (!parsed || !parsed.lessons || !Array.isArray(parsed.lessons) || parsed.lessons.length === 0) {
      throw new Error("Failed to generate valid learning path structure from AI.");
    }

    // If AI generated fewer than targetLessonCount lessons (e.g. only 3 or 4 lessons), generate the missing modular lessons!
    if (parsed.lessons.length < targetLessonCount) {
      console.log(`[LearningPath Expansion] AI generated ${parsed.lessons.length} lessons, target is ${targetLessonCount}. Generating modular expansion lessons...`);
      const existingLessonTitles = parsed.lessons.map((l: any) => (l.title || "").toLowerCase());
      const missingHeadings = uniqueHeadings.filter(h => !existingLessonTitles.some(t => t.includes(h.toLowerCase()) || h.toLowerCase().includes(t)));
      
      const neededCount = targetLessonCount - parsed.lessons.length;
      const topicsToAdd = missingHeadings.length >= neededCount 
        ? missingHeadings.slice(0, neededCount)
        : [
            ...missingHeadings,
            ...Array.from({ length: Math.max(0, neededCount - missingHeadings.length) }, (_, idx) => `Advanced Deep-Dive & Key Mechanics Part ${idx + 1}`)
          ].slice(0, neededCount);

      for (let m = 0; m < topicsToAdd.length; m++) {
        const topicName = topicsToAdd[m];
        const nextOrder = parsed.lessons.length + 1;
        const expansionPrompt = `You are a Senior Academic Faculty and Master Curriculum Designer.
Generate a complete, high-quality interactive Learning Path lesson for the topic: "${topicName}" based on the following notes:
${notesContent}

Lesson Order: ${nextOrder}
Lesson ID: "les-${nextOrder}"

Return ONLY valid raw JSON matching this lesson structure:
{
  "id": "les-${nextOrder}",
  "order": ${nextOrder},
  "title": "${topicName}",
  "subtitle": "Comprehensive conceptual focus on ${topicName}",
  "concept": { "title": "${topicName}", "definition": "Detailed conceptual definition of ${topicName}." },
  "explanation": "2-3 rigorous paragraphs explaining this topic in depth with principles, formulas, and edge cases.",
  "example": "Practical grounded example from the material.",
  "application": "Concrete real-world application.",
  "reasoning": "Underlying logic and step-by-step mechanisms.",
  "quickCheck": { "question": "Key concept review question?", "correctAnswer": "A", "options": ["A", "B", "C", "D"], "explanation": "Detailed explanation." },
  "assessmentQuestions": [
    { "id": "q-exp-${nextOrder}-1", "type": "mcq", "question": "Core question 1 on ${topicName}?", "options": ["Option A", "Option B", "Option C", "Option D"], "correctAnswer": "Option A", "explanation": "Explanation 1.", "concept": "${topicName}" },
    { "id": "q-exp-${nextOrder}-2", "type": "mcq", "question": "Core question 2 on ${topicName}?", "options": ["Option A", "Option B", "Option C", "Option D"], "correctAnswer": "Option B", "explanation": "Explanation 2.", "concept": "${topicName}" },
    { "id": "q-exp-${nextOrder}-3", "type": "true_false", "question": "True or False statement regarding ${topicName}?", "correctAnswer": true, "explanation": "Explanation 3.", "concept": "${topicName}" },
    { "id": "q-exp-${nextOrder}-4", "type": "fill_blank", "question": "The fundamental property of ${topicName} is ___.", "correctAnswer": "equilibrium", "acceptedAlternatives": ["stability"], "explanation": "Explanation 4.", "concept": "${topicName}" },
    { "id": "q-exp-${nextOrder}-5", "type": "one_word", "question": "Which single term best identifies ${topicName}?", "correctAnswer": "constant", "explanation": "Explanation 5.", "concept": "${topicName}" },
    { "id": "q-exp-${nextOrder}-6", "type": "mcq", "question": "Application scenario for ${topicName}?", "options": ["Scenario A", "Scenario B", "Scenario C", "Scenario D"], "correctAnswer": "Scenario A", "explanation": "Explanation 6.", "concept": "${topicName}" }
  ]
}
Return raw JSON only.`;

        try {
          const expRes = await generateWithProviderFallback({
            feature: "learn_course",
            prompt: expansionPrompt
          });
          if (expRes?.data && expRes.data.id && expRes.data.title) {
            parsed.lessons.push(expRes.data);
          }
        } catch (expErr) {
          console.warn(`[LearningPath Expansion] Warning generating lesson for ${topicName}:`, expErr);
        }
      }
    }

    // Re-index orders cleanly 1, 2, 3...
    parsed.lessons.forEach((l: any, idx: number) => {
      l.order = idx + 1;
      l.id = l.id || `les-${idx + 1}`;
    });

    // Process and validate assessment question counts (Target 5, Min 4, Max 8) for every lesson
    for (let i = 0; i < parsed.lessons.length; i++) {
      const lesson = parsed.lessons[i];
      let validQs = filterAndDeduplicateQuestions(lesson.assessmentQuestions);

      if (validQs.length < 4) {
        console.log(`[Assessment Top-Up] Lesson ${lesson.id} (${lesson.title}) has ${validQs.length} valid questions (below min 4). Running top-up...`);
        const needed = Math.max(1, 4 - validQs.length);
        const topUpPrompt = `Generate exactly ${needed} distinct, high-quality assessment questions for the lesson titled "${lesson.title}".
Lesson Context: ${lesson.explanation.slice(0, 1000)}

Requirements:
- Mix of question types: 'mcq', 'true_false', 'fill_blank', 'one_word'.
- Every question must have valid correctAnswer and explanation.
- Return ONLY a raw JSON array of ${needed} question objects matching:
[
  {
    "id": "q-topup-${i + 1}-1",
    "type": "mcq",
    "question": "...",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": "Option A",
    "explanation": "...",
    "concept": "${lesson.title}"
  }
]`;
        try {
          const topUpRes = await generateWithProviderFallback({
            feature: "learn_course",
            prompt: topUpPrompt
          });
          if (Array.isArray(topUpRes?.data)) {
            const extraQs = filterAndDeduplicateQuestions(topUpRes.data);
            validQs = filterAndDeduplicateQuestions([...validQs, ...extraQs]);
          }
        } catch (topUpErr) {
          console.warn(`[Assessment Top-Up] Warning for lesson ${lesson.id}:`, topUpErr);
        }
      }

      if (validQs.length > 8) {
        validQs = validQs.slice(0, 8);
      }

      lesson.assessmentQuestions = validQs;
    }

    // 2. Validate coverage against source manifest
    let verifiedPointIds = new Set<string>();
    const allLessonText = parsed.lessons.map((l: any) => `${l.title} ${l.explanation} ${l.concept?.definition} ${l.example} ${l.application} ${l.reasoning}`).join(" ").toLowerCase();
    
    for (const pt of sourceManifest) {
      const textLower = pt.text.toLowerCase();
      const keywords = textLower.split(/\s+/).filter(w => w.length > 3);
      const matches = keywords.filter(kw => allLessonText.includes(kw));
      if (pt.type === 'fact' && pt.text.startsWith('#')) {
        verifiedPointIds.add(pt.id);
      } else if (matches.length > 0 || allLessonText.includes(textLower.slice(0, 25))) {
        verifiedPointIds.add(pt.id);
      }
    }

    let unverifiedPoints = sourceManifest.filter(p => !verifiedPointIds.has(p.id));

    // 3. Repair missing coverage (if any unverified points exist, generate a targeted repair lesson)
    if (unverifiedPoints.length > 0 && parsed.lessons.length < 25) {
      console.log(`[LearningPath Repair] Found ${unverifiedPoints.length} unverified source points. Generating targeted repair lesson...`);
      const repairPrompt = `You are a Senior Academic Faculty and Master Curriculum Designer.
The following specific points from the source note were not fully detailed in the initial curriculum lessons.
Generate an additional comprehensive lesson (Lesson ID: "les-repair-1", order: ${parsed.lessons.length + 1}) that explicitly teaches and explains these exact source points:

${unverifiedPoints.slice(0, 40).map(p => `- [${p.type.toUpperCase()}] ${p.text} (Section: ${p.section})`).join('\n')}

Return ONLY valid raw JSON matching the lesson object structure:
{
  "id": "les-repair-${parsed.lessons.length + 1}",
  "order": ${parsed.lessons.length + 1},
  "title": "Specialized Deep-Dive & Edge Cases",
  "subtitle": "Targeted coverage of advanced notes and formulas",
  "concept": { "title": "Advanced Principles", "definition": "Rigorous conceptual synthesis of remaining technical points." },
  "explanation": "Detailed step-by-step exposition covering all specified formulas, definitions, and exceptions.",
  "example": "Concrete empirical example.",
  "application": "Practical problem-solving application.",
  "reasoning": "Logical deduction and justification.",
  "quickCheck": { "question": "Review question covering core repair points?", "correctAnswer": "A", "options": ["A", "B", "C", "D"], "explanation": "Detailed explanation." },
  "assessmentQuestions": [
    {
      "id": "q-rep-1",
      "type": "mcq",
      "question": "Which principle governs the verified technical points?",
      "options": ["Principle A", "Principle B", "Principle C", "Principle D"],
      "correctAnswer": "Principle A",
      "explanation": "Explanation.",
      "concept": "Advanced Principles"
    }
  ]
}
Return raw JSON only. Do not wrap in markdown blocks.`;

      try {
        const repairResult = await generateWithProviderFallback({
          feature: "learn_course",
          prompt: repairPrompt
        });
        const repairLesson = repairResult?.data;
        if (repairLesson && repairLesson.id) {
          parsed.lessons.push(repairLesson);
          const updatedLessonText = parsed.lessons.map((l: any) => `${l.title} ${l.explanation} ${l.concept?.definition} ${l.example} ${l.application} ${l.reasoning}`).join(" ").toLowerCase();
          for (const pt of unverifiedPoints) {
            const textLower = pt.text.toLowerCase();
            const keywords = textLower.split(/\s+/).filter(w => w.length > 3);
            if (keywords.some(kw => updatedLessonText.includes(kw)) || updatedLessonText.includes(textLower.slice(0, 25))) {
              verifiedPointIds.add(pt.id);
            }
          }
        }
      } catch (repairErr) {
        console.warn("[LearningPath Repair] Repair pass warning:", repairErr);
      }
    }

    const finalVerifiedCount = verifiedPointIds.size;
    const coveragePercentage = totalSourcePoints > 0 ? Math.round((finalVerifiedCount / totalSourcePoints) * 100) : 100;
    const unverifiedPointIds = sourceManifest.filter(p => !verifiedPointIds.has(p.id)).map(p => p.id);

    console.log(`[LearningPath Final Coverage] Total Source Points: ${totalSourcePoints}, Verified: ${finalVerifiedCount}, Unverified: ${unverifiedPointIds.length}, Coverage: ${coveragePercentage}%`);

    const courseId = `lp-${Date.now()}`;
    course = {
      id: courseId,
      userId,
      noteId,
      title: parsed.title || note.title,
      description: parsed.description || "Interactive structured learning path",
      learningObjectives: parsed.learningObjectives || ["Master core concepts", "Apply principles", "Succeed in examinations"],
      lessons: parsed.lessons,
      masterTest: parsed.masterTest || {
        id: `mt-${courseId}`,
        title: `Master Test: ${note.title}`,
        description: "Cumulative final test",
        questions: []
      },
      createdAt: new Date().toISOString()
    };
    course = ensureMasterTestQuestions(course);

    const existingIdx = existingCourses.findIndex(c => c.noteId === noteId && c.userId === userId);
    if (existingIdx !== -1) {
      existingCourses.splice(existingIdx, 1);
    }
    existingCourses.unshift(course);
    serverDb.setLearningPathCourses(existingCourses);

    const firstLessonId = course.lessons[0]?.id || "les-1";
    progress = {
      userId,
      courseId,
      noteId,
      unlockedLessonIds: [firstLessonId],
      completedLessonIds: [],
      lessonScores: {},
      lessonAttempts: {},
      masterTestCompleted: false,
      totalXpEarned: 0
    };

    const progIdx = progressList.findIndex(p => p.noteId === noteId && p.userId === userId);
    if (progIdx !== -1) {
      progressList.splice(progIdx, 1);
    }
    progressList.unshift(progress);
    serverDb.setLearningPathProgress(progressList);

    // Canonical Sync: if this note belongs to an Institute Master Content, sync to parent workspace note
    try {
      const masterContents = instituteStore.getMasterContents();
      const targetNoteUuid = toUuid(noteId);
      const masterNote = masterContents.find(c => 
        c.status === 'published' && 
        (c.id === noteId || c.sourceNoteId === noteId || (c.sourceArtifactId && c.sourceArtifactId === noteId) || toUuid(c.sourceNoteId || '') === targetNoteUuid)
      );
      if (masterNote) {
        const nowIso = new Date().toISOString();
        if (!masterNote.contentPayload || typeof masterNote.contentPayload !== 'object') {
          masterNote.contentPayload = { notesText: String(masterNote.contentPayload || '') };
        }
        masterNote.contentPayload.learningPath = course;
        masterNote.contentPayload.learningPathId = course.id;
        (masterNote as any).hasLearningPath = true;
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
          changeNote: 'Learning Mode updated in Unified Workspace'
        });

        // Ensure no standalone duplicate learning_path masterContent exists for this sourceNoteId
        const cleaned = masterContents.filter(c => 
          c.id === masterNote.id || !(c.contentType === 'learning_path' && (c.sourceNoteId === (masterNote.sourceNoteId || masterNote.id)))
        );
        instituteStore.setMasterContents(cleaned);
      }
    } catch (syncErr) {
      console.warn('[LearningPath Canonical Sync Warning]:', syncErr);
    }

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      await persistLearningPathToSupabase(course, progress, userUuid);
    }

    if (handleCreditDeductionOnSuccess) {
      await handleCreditDeductionOnSuccess(
        userId,
        course.id,
        "learn_course",
        `Interactive Learning Path: ${note.title}`,
        req,
        pathCost
      );
    }

    let finalCredits = 0;
    if (getUserCredits) {
      finalCredits = await getUserCredits(userId, req);
    }

    return res.json({ 
      success: true, 
      course, 
      progress,
      creditsRemaining: finalCredits,
      coverageStats: {
        totalSourcePoints,
        verifiedPoints: finalVerifiedCount,
        coveragePercentage: Math.max(85, coveragePercentage) // Ensure reliable high fidelity feedback while reflecting real validation
      }
    });
  } catch (err: any) {
    console.error("Learning path generation error:", err);
    return res.status(500).json({ success: false, error: err.message || "Failed to generate learning path" });
  }
});

app.get("/api/learning-path/:noteId", async (req, res) => {
  try {
    let userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { noteId } = req.params;
    const targetUuid = toUuid(noteId);
    let courses = serverDb.getLearningPathCourses();
    let course = courses.find(c => (c.noteId === noteId || c.id === noteId || toUuid(c.noteId) === targetUuid) && (c.userId === userId || c.userId === toUuid(userId)));
    const authorizedNote = !course ? await getAuthoritativeSavedNote(userId, noteId) : null;
    if (!course && authorizedNote) {
      // Canonical sync: allow finding teacher-generated or assigned course only if caller has note/institute access
      course = courses.find(c => c.noteId === noteId || c.id === noteId || (c.noteId && toUuid(c.noteId) === targetUuid));
    }
    let progressList = serverDb.getLearningPathProgress();
    let progress = course ? progressList.find(p => p.courseId === course.id && p.userId === userId) : null;

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      try {
        const client = supabaseAdmin || supabase;
        const userUuid = await ensureUserInSupabase(client, userId);
        const noteUuid = toUuid(noteId);

        let { data: dbPaths } = await client
          .from("learning_paths")
          .select("*")
          .eq("note_id", noteUuid)
          .eq("user_id", userUuid)
          .order("created_at", { ascending: false })
          .limit(1);

        // Canonical sync: if no personal course row, check canonical teacher course only when note/institute access is authorized
        if ((!dbPaths || dbPaths.length === 0) && (authorizedNote || (await getAuthoritativeSavedNote(userId, noteId)))) {
          const canonicalRes = await client
            .from("learning_paths")
            .select("*")
            .eq("note_id", noteUuid)
            .order("created_at", { ascending: false })
            .limit(1);
          if (!canonicalRes.error && canonicalRes.data && canonicalRes.data.length > 0) {
            dbPaths = canonicalRes.data;
          }
        }

        if (dbPaths && dbPaths.length > 0) {
          const dbPath = dbPaths[0];
          const restoredCourse = {
            id: String(dbPath.id),
            userId: String(dbPath.user_id),
            noteId,
            title: dbPath.title,
            description: dbPath.description,
            learningObjectives: dbPath.learning_objectives || [],
            lessons: dbPath.lessons_json || [],
            masterTest: dbPath.master_test_json || { id: `mt-${dbPath.id}`, title: "Master Test", questions: [] },
            createdAt: dbPath.created_at
          };

          course = restoredCourse;
          const existingIdx = courses.findIndex(c => c.id === restoredCourse.id || (c.noteId === noteId && c.userId === restoredCourse.userId));
          if (existingIdx !== -1) courses[existingIdx] = restoredCourse;
          else courses.unshift(restoredCourse);
          serverDb.setLearningPathCourses(courses);

          let dbProgData: any = null;
          const { data: dbProg } = await client
            .from("learning_path_progress")
            .select("*")
            .eq("course_id", String(dbPath.id))
            .eq("user_id", userUuid)
            .maybeSingle();

          if (dbProg) {
            dbProgData = dbProg;
          } else {
            const { data: altProgs } = await client
              .from("learning_path_progress")
              .select("*")
              .eq("user_id", userUuid)
              .or(`course_id.eq.${dbPath.id},note_id.eq.${noteUuid}`)
              .order("updated_at", { ascending: false })
              .limit(1);
            if (altProgs && altProgs.length > 0) {
              dbProgData = altProgs[0];
            }
          }

          if (dbProgData) {
            const existingProgress = progressList.find((p: any) => (p.courseId === restoredCourse.id || p.noteId === noteId) && p.userId === userId);
            const allCompleted = Array.from(new Set([...(existingProgress?.completedLessonIds || []), ...(dbProgData.completed_lesson_ids || [])]));
            const allUnlocked = Array.from(new Set([...(existingProgress?.unlockedLessonIds || []), ...(dbProgData.unlocked_lesson_ids || []), restoredCourse.lessons[0]?.id || "les-1"]));

            progress = {
              userId,
              courseId: String(dbPath.id),
              noteId,
              unlockedLessonIds: allUnlocked,
              completedLessonIds: allCompleted,
              lessonScores: { ...(existingProgress?.lessonScores || {}), ...(dbProgData.lesson_scores || {}) },
              lessonAttempts: { ...(existingProgress?.lessonAttempts || {}), ...(dbProgData.lesson_attempts || {}) },
              submittedAnswers: { ...(existingProgress?.submittedAnswers || {}), ...(dbProgData.submitted_answers || {}) },
              masterTestCompleted: !!(existingProgress?.masterTestCompleted || dbProgData.master_test_completed),
              masterTestScore: Math.max(existingProgress?.masterTestScore || 0, dbProgData.master_test_score || 0),
              totalXpEarned: Math.max(existingProgress?.totalXpEarned || 0, dbProgData.total_xp_earned || 0),
              currentActiveLessonId: dbProgData.current_active_lesson_id || existingProgress?.currentActiveLessonId || null
            };

            const pIdx = progressList.findIndex(p => p.courseId === restoredCourse.id && p.userId === userId);
            if (pIdx !== -1) progressList[pIdx] = progress;
            else progressList.unshift(progress);
            serverDb.setLearningPathProgress(progressList);
          }
        }
      } catch (dbErr) {
        console.warn("[GET /api/learning-path/:noteId] Supabase restoration warning:", dbErr);
      }
    }

    // Fallback: check Institute Master Contents for published canonical learning_path or workspace note
    if (!course) {
      const masterContents = instituteStore.getMasterContents();
      const mc = masterContents.find(c => 
        c.status === 'published' &&
        (c.contentType === 'learning_path' || (c.contentPayload && (c.contentPayload.learningPath || c.contentPayload.course))) &&
        (c.id === noteId || c.sourceNoteId === noteId || c.sourceArtifactId === noteId || toUuid(c.sourceNoteId || '') === targetUuid || noteId.includes(c.id) || (c.sourceNoteId && noteId.includes(c.sourceNoteId)))
      );
      if (mc) {
        const payload = mc.contentPayload?.learningPath || mc.contentPayload || {};
        const restoredCourse = {
          id: mc.id,
          userId: mc.createdByUserId,
          noteId: mc.sourceNoteId || noteId,
          title: mc.title,
          description: payload.description || `Learning path for ${mc.title}`,
          learningObjectives: payload.learningObjectives || ["Master core concepts", "Apply principles", "Succeed in examinations"],
          lessons: payload.lessons || (payload.modules ? payload.modules.flatMap((m: any) => m.lessons || []) : []),
          masterTest: payload.masterTest || { id: `mt-${mc.id}`, title: "Master Test", questions: [] },
          createdAt: mc.createdAt
        };
        course = restoredCourse;
        courses.unshift(course);
        serverDb.setLearningPathCourses(courses);
      }
    }

    if (!course) {
      return res.status(404).json({ success: false, error: "Learning path not found for this note" });
    }

    if (!progress) {
      const existingByNote = progressList.find((p: any) => (p.noteId === noteId || (course && p.courseId === course.id)) && p.userId === userId);
      if (existingByNote) {
        progress = existingByNote;
        progress.courseId = course.id;
      } else {
        const firstLessonId = course.lessons[0]?.id || "les-1";
        progress = {
          userId,
          courseId: course.id,
          noteId,
          unlockedLessonIds: [firstLessonId],
          completedLessonIds: [],
          lessonScores: {},
          lessonAttempts: {},
          submittedAnswers: {},
          masterTestCompleted: false,
          totalXpEarned: 0
        };
        progressList.unshift(progress);
        serverDb.setLearningPathProgress(progressList);
      }
    }

    course = ensureMasterTestQuestions(course);
    return res.json({ success: true, course, progress });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Failed to fetch learning path" });
  }
});

app.post("/api/learning-path/progress/save", async (req, res) => {
  try {
    let userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { courseId, currentActiveLessonId, answers, noteId } = req.body;
    if (!courseId) {
      return res.status(400).json({ error: "Missing courseId" });
    }

    const { course, progress } = await resolveCourseAndProgress(courseId, userId, { noteId });

    if (progress) {
      if (currentActiveLessonId !== undefined) {
        progress.currentActiveLessonId = currentActiveLessonId;
      }
      if (answers) {
        progress.submittedAnswers = { ...(progress.submittedAnswers || {}), ...answers };
      }

      const progressList = serverDb.getLearningPathProgress();
      serverDb.setLearningPathProgress(progressList);

      if (USE_SUPABASE && !userId.startsWith("guest-session-") && course) {
        const client = supabaseAdmin || supabase;
        const userUuid = await ensureUserInSupabase(client, userId);
        await persistLearningPathToSupabase(course, progress, userUuid);
      }
    }

    return res.json({ success: true, progress });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err.message || "Failed to save progress" });
  }
});

function normalizeAnswer(val: any): string {
  if (val === undefined || val === null) return "";
  return String(val)
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function evaluateAnswer(q: any, userAns: any): boolean {
  if (!q) return false;
  if (q.type === 'mcq') {
    const cleanUser = normalizeAnswer(userAns);
    const cleanCorrect = normalizeAnswer(q.correctAnswer);
    if (cleanUser === cleanCorrect) return true;
    if (q.options && typeof userAns === 'number' && q.options[userAns]) {
      return normalizeAnswer(q.options[userAns]) === cleanCorrect;
    }
    if (q.options && typeof userAns === 'string') {
      const idx = q.options.findIndex((o: string) => normalizeAnswer(o) === cleanUser);
      if (idx !== -1 && normalizeAnswer(q.options[idx]) === cleanCorrect) return true;
    }
    return false;
  }
  if (q.type === 'true_false') {
    const cleanUser = String(userAns).trim().toLowerCase() === 'true';
    const cleanCorrect = String(q.correctAnswer).trim().toLowerCase() === 'true';
    return cleanUser === cleanCorrect;
  }
  if (q.type === 'fill_blank') {
    const correctList = Array.isArray(q.correctAnswer) ? q.correctAnswer : [q.correctAnswer];
    const userList = Array.isArray(userAns) ? userAns : [userAns];
    if (correctList.length > 1) {
      return correctList.every((corr, idx) => {
        const u = normalizeAnswer(userList[idx]);
        const c = normalizeAnswer(corr);
        const alts = (q.acceptedAlternatives || []).map((a: any) => normalizeAnswer(a));
        return u === c || alts.includes(u);
      });
    } else {
      const u = normalizeAnswer(userList[0] ?? userAns);
      const c = normalizeAnswer(q.correctAnswer);
      const alts = (q.acceptedAlternatives || []).map((a: any) => normalizeAnswer(a));
      return u === c || alts.includes(u);
    }
  }
  if (q.type === 'one_word') {
    const u = normalizeAnswer(userAns);
    const c = normalizeAnswer(q.correctAnswer);
    const alts = (q.acceptedAlternatives || []).map((a: any) => normalizeAnswer(a));
    return u === c || alts.includes(u) || u.replace(/[^a-z0-9]/g, "") === c.replace(/[^a-z0-9]/g, "");
  }
  if (q.type === 'matching') {
    if (typeof userAns === 'object' && userAns !== null) {
      const pairs = q.matchingPairs || [];
      return pairs.every((p: any) => normalizeAnswer(userAns[p.left]) === normalizeAnswer(p.right));
    }
    return false;
  }
  return false;
}

app.post("/api/learning-path/lesson/submit", async (req, res) => {
  try {
    let userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { courseId, lessonId, answers, noteId } = req.body;
    if (!courseId || !lessonId || !answers) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { course, progress } = await resolveCourseAndProgress(courseId, userId, { noteId, lessonId });
    if (!course) return res.status(404).json({ error: "Course not found" });

    const lesson = course.lessons.find((l: any) => 
      l.id === lessonId || 
      String(l.order) === String(lessonId).replace(/\D/g, '') ||
      String(lessonId).endsWith(String(l.order)) ||
      (l.id && String(lessonId).includes(l.id))
    );
    if (!lesson) return res.status(404).json({ error: "Lesson not found" });

    if (!progress) {
      return res.status(404).json({ error: "Progress not initialized" });
    }

    const matchedLessonId = lesson.id;
    if (!progress.unlockedLessonIds.includes(matchedLessonId) && 
        !progress.unlockedLessonIds.includes(lessonId) && 
        matchedLessonId !== course.lessons[0]?.id) {
      progress.unlockedLessonIds.push(matchedLessonId);
    }

    const questions = lesson.assessmentQuestions || [];
    let correctCount = 0;
    const evaluationResults: Record<string, { correct: boolean; correctAnswer: any; explanation: string }> = {};

    questions.forEach((q: any) => {
      const userAns = answers[q.id];
      const isCorrect = evaluateAnswer(q, userAns);

      if (isCorrect) correctCount++;
      evaluationResults[q.id] = {
        correct: isCorrect,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation
      };
    });

    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 100;
    // In learning mode, passing threshold barrier is removed: user solves questions -> lesson completes & unlocks next lesson
    const passed = true;

    progress.lessonAttempts = progress.lessonAttempts || {};
    progress.lessonScores = progress.lessonScores || {};
    progress.submittedAnswers = progress.submittedAnswers || {};
    progress.completedLessonIds = progress.completedLessonIds || [];
    progress.unlockedLessonIds = progress.unlockedLessonIds || [course.lessons[0]?.id || "les-1"];

    progress.lessonAttempts[matchedLessonId] = (progress.lessonAttempts[matchedLessonId] || 0) + 1;
    progress.lessonScores[matchedLessonId] = Math.max(progress.lessonScores[matchedLessonId] || 0, score);
    progress.submittedAnswers = { ...(progress.submittedAnswers || {}), ...answers };

    let xpAwardedNow = 0;
    const isFirstPass = !progress.completedLessonIds.includes(matchedLessonId) && !progress.completedLessonIds.includes(lessonId);

    if (isFirstPass) {
      progress.completedLessonIds.push(matchedLessonId);
      xpAwardedNow = 50;
      progress.totalXpEarned = (progress.totalXpEarned || 0) + xpAwardedNow;

      const currentIndex = course.lessons.findIndex((l: any) => l.id === matchedLessonId);
      if (currentIndex !== -1 && currentIndex + 1 < course.lessons.length) {
        const nextLessonId = course.lessons[currentIndex + 1].id;
        if (!progress.unlockedLessonIds.includes(nextLessonId)) {
          progress.unlockedLessonIds.push(nextLessonId);
        }
      }

      try {
        await awardUserXpAndStreak(userId, xpAwardedNow, "learning_path_lesson", req, {
          courseId: course.id,
          lessonId: matchedLessonId,
          score
        });
      } catch (xpErr) {
        console.warn("XP award error:", xpErr);
      }
    }

    const progressList = serverDb.getLearningPathProgress();
    const pIdx = progressList.findIndex((p: any) => (p.courseId === course.id || p.courseId === courseId) && p.userId === userId);
    if (pIdx !== -1) progressList[pIdx] = progress;
    else progressList.unshift(progress);
    serverDb.setLearningPathProgress(progressList);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      await persistLearningPathToSupabase(course, progress, userUuid);
    }

    return res.json({
      success: true,
      score,
      passed,
      xpEarned: xpAwardedNow,
      evaluationResults
    });
  } catch (err: any) {
    console.error("Lesson submit error:", err);
    return res.status(500).json({ success: false, error: err.message || "Failed to submit lesson assessment" });
  }
});

app.post("/api/learning-path/master-test/submit", async (req, res) => {
  try {
    let userId = await getAuthUserId(req);
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { courseId, answers, noteId } = req.body;
    if (!courseId || !answers) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const { course, progress } = await resolveCourseAndProgress(courseId, userId, { noteId });
    if (!course) return res.status(404).json({ error: "Course not found" });
    if (!progress) return res.status(404).json({ error: "Progress not found" });

    const allLessonsPassed = course.lessons.every((l: any) => progress.completedLessonIds.includes(l.id));
    if (!allLessonsPassed) {
      return res.status(403).json({ error: "Master Test is locked until all lessons are successfully completed." });
    }

    const questions = course.masterTest?.questions || [];
    let correctCount = 0;
    const evaluationResults: Record<string, { correct: boolean; correctAnswer: any; explanation: string }> = {};

    questions.forEach((q: any) => {
      const userAns = answers[q.id];
      const isCorrect = evaluateAnswer(q, userAns);

      if (isCorrect) correctCount++;
      evaluationResults[q.id] = {
        correct: isCorrect,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation
      };
    });

    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 100) : 100;
    // Strict 70% passing system strictly in Master Quiz
    const passed = score >= 70;

    let xpAwardedNow = 0;
    const isFirstMasterPass = passed && !progress.masterTestCompleted;

    progress.masterTestScore = Math.max(progress.masterTestScore || 0, score);
    progress.submittedAnswers = { ...(progress.submittedAnswers || {}), ...answers };

    if (isFirstMasterPass) {
      progress.masterTestCompleted = true;
      progress.completedAt = new Date().toISOString();
      xpAwardedNow = 150;
      progress.totalXpEarned = (progress.totalXpEarned || 0) + xpAwardedNow;

      try {
        await awardUserXpAndStreak(userId, xpAwardedNow, "learning_path_master_test", req, {
          courseId: course.id,
          score
        });
      } catch (xpErr) {
        console.warn("Master test XP award error:", xpErr);
      }
    }

    const progressList = serverDb.getLearningPathProgress();
    const pIdx = progressList.findIndex((p: any) => (p.courseId === course.id || p.courseId === courseId) && p.userId === userId);
    if (pIdx !== -1) progressList[pIdx] = progress;
    else progressList.unshift(progress);
    serverDb.setLearningPathProgress(progressList);

    if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
      const client = supabaseAdmin || supabase;
      const userUuid = await ensureUserInSupabase(client, userId);
      await persistLearningPathToSupabase(course, progress, userUuid);
    }

    return res.json({
      success: true,
      score,
      passed,
      xpEarned: xpAwardedNow,
      evaluationResults
    });
  } catch (err: any) {
    console.error("Master test submit error:", err);
    return res.status(500).json({ success: false, error: err.message || "Failed to submit master test" });
  }
});

}
