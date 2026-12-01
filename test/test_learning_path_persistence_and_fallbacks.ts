import assert from 'assert';
import http from 'http';
import express from 'express';
import { serverDb } from '../src/serverDb';
import { registerLearningPathRoutes } from '../src/server/routes/learningPathRoutes';
import { toUuid } from '../src/utils/uuid';

console.log('🧪 Starting Test for Course Resolution, UUID matching, Reload Persistence & Question Fallbacks...');

async function run() {
  const app = express();
  app.use(express.json());

  const testUserId = 'test-persistence-user-' + Date.now();
  const testToken = 'token-p-' + Date.now();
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
    getAuthoritativeSavedNote: async (userId: string, noteId: string) => ({ id: noteId, title: 'Demand Forecasting', notesText: '# Content' }),
    awardUserXpAndStreak: async () => {},
    generateWithProviderFallback: async () => ({})
  };

  registerLearningPathRoutes(app, mockDeps);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const rawCourseId = 'lp-1795282627031';
    const noteId = 'd820d43d-9650-444f-ab32-5ef96929bbc7';
    const courseUuid = toUuid(rawCourseId);

    const mockLessons = [
      {
        id: 'les-1',
        order: 1,
        title: 'Introduction',
        subtitle: 'Sub',
        concept: { title: 'Intro', definition: 'Def' },
        explanation: 'Exp',
        example: 'Ex',
        application: 'App',
        reasoning: 'Reas',
        quickCheck: { question: 'Is demand critical?', correctAnswer: 'True', options: ['True', 'False'], explanation: 'Yes' },
        assessmentQuestions: [
          { id: 'q-1-1', type: 'mcq', question: 'What is demand forecasting?', options: ['A', 'B'], correctAnswer: 'A', explanation: 'A' }
        ]
      },
      {
        id: 'les-2',
        order: 2,
        title: 'Concept & Definition',
        subtitle: 'Sub',
        concept: { title: 'Concept', definition: 'Def' },
        explanation: 'Exp',
        example: 'Ex',
        application: 'App',
        reasoning: 'Reas',
        quickCheck: { question: 'Data is foundational?', correctAnswer: 'True', options: ['True', 'False'], explanation: 'Yes' },
        assessmentQuestions: [
          { id: 'q-2-1', type: 'one_word', question: 'What single term describes data foundation?', correctAnswer: 'data', explanation: 'data' }
        ]
      },
      {
        id: 'les-3',
        order: 3,
        title: 'Methods',
        subtitle: 'Sub',
        concept: { title: 'Methods', definition: 'Def' },
        explanation: 'Exp',
        example: 'Ex',
        application: 'App',
        reasoning: 'Reas',
        quickCheck: { question: 'Qualitative or quantitative?', correctAnswer: 'Both', options: ['Both', 'Neither'], explanation: 'Both' },
        assessmentQuestions: [] // Deliberately empty to test fallback
      }
    ];

    const courses = serverDb.getLearningPathCourses();
    const progressList = serverDb.getLearningPathProgress();

    // Store course under UUID in serverDb (replicating Supabase relational storage)
    const storedCourse = {
      id: courseUuid,
      userId: testUserId,
      noteId,
      title: 'Demand Forecasting 3',
      description: 'Comprehensive guide',
      learningObjectives: ['Learn'],
      lessons: mockLessons,
      masterTest: { id: `mt-${courseUuid}`, title: 'Master Test', questions: [] },
      createdAt: new Date().toISOString()
    };
    courses.unshift(storedCourse as any);
    serverDb.setLearningPathCourses(courses);

    // Progress stored with rawCourseId lp-xxx
    const storedProgress = {
      userId: testUserId,
      courseId: rawCourseId,
      noteId,
      unlockedLessonIds: ['les-1', 'les-2'],
      completedLessonIds: ['les-1'],
      lessonScores: { 'les-1': 100 },
      lessonAttempts: { 'les-1': 1 },
      submittedAnswers: {},
      masterTestCompleted: false,
      masterTestScore: 0,
      totalXpEarned: 50,
      currentActiveLessonId: 'les-2'
    };
    progressList.unshift(storedProgress);
    serverDb.setLearningPathProgress(progressList);

    console.log('1️⃣ Testing submission when client sends raw course ID (lp-xxx) and noteId...');
    // Submit Lesson 2 using rawCourseId (even though stored course is UUID!)
    const submitRes = await fetch(`${baseUrl}/api/learning-path/lesson/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${testToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: rawCourseId,
        lessonId: 'les-2',
        answers: { 'q-2-1': 'data' },
        noteId
      })
    });

    const submitJson = await submitRes.json();
    console.log('   Lesson 2 Submit result:', submitJson);
    assert.strictEqual(submitRes.status, 200, `Expected 200, got ${submitRes.status}: ${JSON.stringify(submitJson)}`);
    assert.strictEqual(submitJson.success, true);
    assert.strictEqual(submitJson.passed, true);
    console.log('   ✅ Submission succeeded! No "Course not found" error!');

    console.log('2️⃣ Testing page reload / refresh (GET /api/learning-path/:noteId)...');
    const getRes = await fetch(`${baseUrl}/api/learning-path/${noteId}`, {
      headers: { 'Authorization': `Bearer ${testToken}` }
    });
    const getJson = await getRes.json();
    assert.strictEqual(getRes.status, 200);
    assert.strictEqual(getJson.success, true);
    assert.ok(getJson.progress.completedLessonIds.includes('les-1'), 'Lesson 1 must remain completed');
    assert.ok(getJson.progress.completedLessonIds.includes('les-2'), 'Lesson 2 must remain completed');
    assert.ok(getJson.progress.unlockedLessonIds.includes('les-3'), 'Lesson 3 must be unlocked');
    console.log('   Completed lessons:', getJson.progress.completedLessonIds);
    console.log('   Unlocked lessons:', getJson.progress.unlockedLessonIds);
    console.log('   ✅ Reload verified: Progress NOT reset to lesson 1, all unlocked lessons preserved!');

    console.log('3️⃣ Testing Lesson 3 submission (empty assessment questions)...');
    const submit3Res = await fetch(`${baseUrl}/api/learning-path/lesson/submit`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${testToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        courseId: courseUuid,
        lessonId: 'les-3',
        answers: {},
        noteId
      })
    });
    const submit3Json = await submit3Res.json();
    assert.strictEqual(submit3Res.status, 200);
    assert.strictEqual(submit3Json.success, true);
    assert.strictEqual(submit3Json.passed, true);
    console.log('   ✅ Empty question lesson completed successfully without locking user out!');

    console.log('\n🎉 ALL PERSISTENCE AND COURSE RESOLUTION TESTS PASSED! 🎉');
  } finally {
    server.close();
  }
}

run().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
