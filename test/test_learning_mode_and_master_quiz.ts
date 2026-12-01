import assert from 'assert';
import http from 'http';
import express from 'express';
import { serverDb } from '../src/serverDb';
import { registerLearningPathRoutes } from '../src/server/routes/learningPathRoutes';

console.log('🧪 Starting End-to-End Test for Learning Mode (No Pass Barrier) & Master Quiz (70% Pass & 10-20 Qs)...');

async function run() {
  const app = express();
  app.use(express.json());

  const testUserId = 'test-student-' + Date.now();
  const testToken = 'token-' + Date.now();
  serverDb.setSession(testToken, testUserId);

  const mockDeps: any = {
    useSupabase: false,
    getAuthUserId: async (req: any) => {
      const auth = req.headers.authorization;
      if (!auth) return null;
      const tok = auth.replace('Bearer ', '').trim();
      return serverDb.getSession(tok) || null;
    },
    ensureUserInSupabase: async () => 'mock-uuid',
    getAuthoritativeSavedNote: async (userId: string, noteId: string) => ({ id: noteId, title: 'Macro', notesText: '# Content' }),
    awardUserXpAndStreak: async () => {},
    generateWithProviderFallback: async () => ({})
  };

  registerLearningPathRoutes(app, mockDeps);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const courses = serverDb.getLearningPathCourses();
    const progressList = serverDb.getLearningPathProgress();
    const testCourseId = 'course-lp-' + Date.now();
    const noteId = 'note-macro-456';

    // 1. Create a course with 6 lessons
    const mockLessons = Array.from({ length: 6 }, (_, i) => ({
      id: `les-${i + 1}`,
      order: i + 1,
      title: `Lesson ${i + 1} Principles`,
      subtitle: 'Core study material',
      concept: { title: `Concept ${i + 1}`, definition: 'Definition' },
      explanation: 'Detailed explanation text',
      example: 'Example',
      application: 'Application',
      reasoning: 'Reasoning',
      quickCheck: { question: 'Check Q', correctAnswer: 'A', explanation: 'exp' },
      assessmentQuestions: [
        { id: `q-${i+1}-1`, type: 'mcq', question: `Question ${i+1}.1`, options: ['Option A', 'Option B', 'Option C', 'Option D'], correctAnswer: 'Option A', explanation: 'exp' },
        { id: `q-${i+1}-2`, type: 'true_false', question: `Question ${i+1}.2`, correctAnswer: true, explanation: 'exp' },
        { id: `q-${i+1}-3`, type: 'fill_blank', question: `Question ${i+1}.3 ___`, correctAnswer: 'term', acceptedAlternatives: [], explanation: 'exp' }
      ]
    }));

    const mockCourse: any = {
      id: testCourseId,
      userId: testUserId,
      noteId,
      title: 'Advanced Macroeconomics',
      description: 'Course description',
      learningObjectives: ['Mastery'],
      lessons: mockLessons,
      masterTest: {
        id: 'mt-' + testCourseId,
        title: 'Master Comprehensive Test',
        description: 'Final cumulative assessment',
        questions: [
          { id: 'mt-q-1', type: 'mcq', question: 'Original MT Q1', options: ['Option A', 'Option B', 'Option C', 'Option D'], correctAnswer: 'Option A', explanation: 'exp' }
        ]
      },
      createdAt: new Date().toISOString()
    };

    courses.unshift(mockCourse);
    serverDb.setLearningPathCourses(courses);

    // Initial progress
    const initialProgress = {
      userId: testUserId,
      courseId: testCourseId,
      noteId,
      unlockedLessonIds: ['les-1'],
      completedLessonIds: [],
      lessonScores: {},
      lessonAttempts: {},
      submittedAnswers: {},
      masterTestCompleted: false,
      masterTestScore: 0,
      totalXpEarned: 0
    };
    progressList.unshift(initialProgress);
    serverDb.setLearningPathProgress(progressList);

    // ==============================================================
    // PART 1: GET /api/learning-path/:noteId -> Master Quiz Q count
    // ==============================================================
    console.log('1️⃣ Fetching Learning Path and verifying Master Quiz question scaling...');
    const getRes = await fetch(`${baseUrl}/api/learning-path/${noteId}`, {
      headers: { 'Authorization': `Bearer ${testToken}` }
    });
    const getData = await getRes.json();
    assert.strictEqual(getData.success, true);
    const mtQuestions = getData.course.masterTest?.questions || [];
    console.log('   Master Quiz questions count:', mtQuestions.length);
    assert(mtQuestions.length >= 10 && mtQuestions.length <= 20, 'Master Quiz questions must be between 10 and 20');
    assert.strictEqual(mtQuestions.length, 12, 'For 6 lessons, Master Quiz questions should scale to 12');
    console.log('   ✅ Master Quiz question count correctly scaled to 12 questions based on 6 lessons (between 10-20)');

    // ==============================================================
    // PART 2: POST /api/learning-path/lesson/submit -> NO pass barrier
    // User scores 0% or low score, but next lesson MUST unlock!
    // ==============================================================
    console.log('2️⃣ Submitting Lesson 1 with deliberately WRONG answers (Score: 0%)...');
    const submitLessonRes = await fetch(`${baseUrl}/api/learning-path/lesson/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${testToken}`
      },
      body: JSON.stringify({
        courseId: testCourseId,
        lessonId: 'les-1',
        answers: {
          'q-1-1': 'Wrong Answer',
          'q-1-2': false, // wrong
          'q-1-3': 'wrong'
        }
      })
    });
    const submitLessonData = await submitLessonRes.json();
    console.log('   Lesson Submit Response:', { score: submitLessonData.score, passed: submitLessonData.passed, xp: submitLessonData.xpEarned });
    assert.strictEqual(submitLessonData.success, true);
    assert.strictEqual(submitLessonData.score, 0);
    assert.strictEqual(submitLessonData.passed, true, 'Lesson MUST be marked passed/completed regardless of score!');
    
    // Check progress state
    const currentProgress = serverDb.getLearningPathProgress().find(p => p.courseId === testCourseId && p.userId === testUserId);
    assert(currentProgress, 'Progress must exist');
    assert(currentProgress.completedLessonIds.includes('les-1'), 'Lesson 1 must be in completedLessonIds');
    assert(currentProgress.unlockedLessonIds.includes('les-2'), 'Lesson 2 MUST be unlocked in unlockedLessonIds!');
    console.log('   ✅ Passing system removed in learning mode: Lesson 1 completed and Lesson 2 unlocked with 0% score!');

    // ==============================================================
    // PART 3: Complete remaining lessons (les-2 through les-6)
    // ==============================================================
    console.log('3️⃣ Completing all remaining lessons (les-2 through les-6)...');
    for (let i = 2; i <= 6; i++) {
      const lesId = `les-${i}`;
      const res = await fetch(`${baseUrl}/api/learning-path/lesson/submit`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${testToken}`
        },
        body: JSON.stringify({
          courseId: testCourseId,
          lessonId: lesId,
          answers: { [`q-${i}-1`]: 'Option A' }
        })
      });
      const data = await res.json();
      assert.strictEqual(data.success, true);
      assert.strictEqual(data.passed, true);
    }
    const progAfterAllLessons = serverDb.getLearningPathProgress().find(p => p.courseId === testCourseId && p.userId === testUserId);
    assert.strictEqual(progAfterAllLessons?.completedLessonIds.length, 6, 'All 6 lessons must be completed');
    console.log('   ✅ All 6 lessons completed and Master Quiz is unlocked!');

    // ==============================================================
    // PART 4: POST /api/learning-path/master-test/submit -> 70% PASS SYSTEM
    // Case A: Score 50% (< 70%) -> MUST FAIL (passed === false)
    // ==============================================================
    console.log('4️⃣ Submitting Master Quiz with 50% score (6 of 12 correct)...');
    const mtAnswers50: Record<string, any> = {};
    mtQuestions.forEach((q: any, idx: number) => {
      // First 6 correct, last 6 wrong
      mtAnswers50[q.id] = idx < 6 ? q.correctAnswer : 'Definitely Wrong Answer';
    });
    const mtFailRes = await fetch(`${baseUrl}/api/learning-path/master-test/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${testToken}`
      },
      body: JSON.stringify({
        courseId: testCourseId,
        answers: mtAnswers50
      })
    });
    const mtFailData = await mtFailRes.json();
    console.log('   Master Quiz 50% result:', { score: mtFailData.score, passed: mtFailData.passed });
    assert.strictEqual(mtFailData.score, 50);
    assert.strictEqual(mtFailData.passed, false, 'Score 50% MUST NOT pass Master Quiz (Need 70%)');
    const progAfterFail = serverDb.getLearningPathProgress().find(p => p.courseId === testCourseId && p.userId === testUserId);
    assert.strictEqual(progAfterFail?.masterTestCompleted, false, 'Master test must not be marked completed on 50%');
    console.log('   ✅ Master Quiz correctly rejected 50% score (Need 70% to pass)');

    // Case B: Score 75% (9 of 12 correct) -> MUST PASS (passed === true)
    console.log('5️⃣ Submitting Master Quiz with 75% score (9 of 12 correct)...');
    const mtAnswers75: Record<string, any> = {};
    mtQuestions.forEach((q: any, idx: number) => {
      // First 9 correct, last 3 wrong
      mtAnswers75[q.id] = idx < 9 ? q.correctAnswer : 'Definitely Wrong Answer';
    });
    const mtPassRes = await fetch(`${baseUrl}/api/learning-path/master-test/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${testToken}`
      },
      body: JSON.stringify({
        courseId: testCourseId,
        answers: mtAnswers75
      })
    });
    const mtPassData = await mtPassRes.json();
    console.log('   Master Quiz 75% result:', { score: mtPassData.score, passed: mtPassData.passed, xp: mtPassData.xpEarned });
    assert.strictEqual(mtPassData.score, 75);
    assert.strictEqual(mtPassData.passed, true, 'Score 75% (>= 70%) MUST pass Master Quiz!');
    const progAfterPass = serverDb.getLearningPathProgress().find(p => p.courseId === testCourseId && p.userId === testUserId);
    assert.strictEqual(progAfterPass?.masterTestCompleted, true, 'Master test must be marked completed on >= 70%');
    console.log('   ✅ Master Quiz correctly passed with 75% (>= 70% threshold) and course mastery recorded!');

    console.log('\n🎉 ALL LEARNING MODE & MASTER QUIZ TESTS PASSED 100%! 🎉\n');
  } finally {
    server.close();
  }
}

run().catch(err => {
  console.error('Test Suite Failed:', err);
  process.exit(1);
});
