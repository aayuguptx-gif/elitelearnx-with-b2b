import assert from 'assert';
import {
  instituteStore,
  deterministicShuffle,
  createShuffledOrderingForStudent,
  buildStudentExamQuestionsView,
  scoreExamAttemptOnServer
} from '../src/institute/instituteStore';
import type {
  Institute,
  InstituteScheduledExam,
  InstituteExamAttempt,
  ExamQuestionItem
} from '../src/institute/instituteTypes';

async function runTestSuite() {
  console.log('🧪 Starting Institute Mode B2B Verification Suite...');

  // 1. Verify Store Loading
  const state = instituteStore.getState();
  assert(state !== null && typeof state === 'object', 'State must be loaded as an object');
  assert(Array.isArray(state.institutes), 'Institutes must be an array');
  assert(Array.isArray(state.members), 'Members must be an array');
  console.log(`✅ Store loaded successfully. Existing institutes: ${state.institutes.length}, members: ${state.members.length}`);

  // 2. Deterministic Shuffle Verification
  const sampleItems = ['A', 'B', 'C', 'D', 'E'];
  const shuffle1 = deterministicShuffle(sampleItems, 'student_seed_alpha');
  const shuffle2 = deterministicShuffle(sampleItems, 'student_seed_alpha');
  const shuffle3 = deterministicShuffle(sampleItems, 'student_seed_beta');

  assert.deepStrictEqual(shuffle1, shuffle2, 'Deterministic shuffle with identical seed must yield identical order');
  assert.notDeepStrictEqual(shuffle1, shuffle3, 'Different seeds must produce different shuffle orderings');
  console.log('✅ Deterministic pseudo-random shuffling algorithm verified');

  // 3. Exam Creation & Student-Safe View Verification
  const dummyQuestions: ExamQuestionItem[] = [
    {
      id: 'q1',
      question: 'What is the powerhouse of the cell?',
      options: ['Mitochondria', 'Ribosome', 'Nucleus', 'Endoplasmic Reticulum'],
      correctAnswerIndex: 0,
      correctAnswerText: 'Mitochondria',
      explanation: 'Mitochondria produce ATP through cellular respiration.',
      topic: 'Cell Biology'
    },
    {
      id: 'q2',
      question: 'Which element has the atomic number 6?',
      options: ['Nitrogen', 'Oxygen', 'Carbon', 'Boron'],
      correctAnswerIndex: 2,
      correctAnswerText: 'Carbon',
      explanation: 'Carbon has 6 protons and atomic number 6.',
      topic: 'Chemistry'
    }
  ];

  const dummyExam: InstituteScheduledExam = {
    id: 'exam-test-1',
    instituteId: 'inst-test-1',
    title: 'Biology & Chemistry Unit Test',
    instructions: 'No calculators allowed',
    subject: 'Science',
    topic: 'Unit 1',
    requestedQuestionCount: 25,
    actualQuestionCount: 2,
    questions: dummyQuestions,
    version: 1,
    batchIds: ['batch-1'],
    studentUserIds: ['stu-user-1'],
    scheduledStartAt: new Date().toISOString(),
    entryWindowMinutes: 10,
    durationMinutes: 45,
    allowLateEntryPolicy: false,
    lateEntryExceptionStudentIds: [],
    resultReleaseMode: 'immediate',
    resultsReleased: true,
    allowRetake: false,
    createdByUserId: 'teacher-1',
    createdByName: 'Prof. Sharma',
    status: 'scheduled',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const studentOrder = createShuffledOrderingForStudent(dummyExam, 'stu-user-1', 1);
  assert(studentOrder.questionOrder.length === 2, 'Must order both questions');
  assert(studentOrder.optionPermutationByQuestion['q1'].length === 4, 'Option permutation must have 4 entries');

  const dummyAttempt: InstituteExamAttempt = {
    id: 'att-1',
    instituteId: 'inst-test-1',
    examId: dummyExam.id,
    examVersion: 1,
    studentUserId: 'stu-user-1',
    studentName: 'Rohan Sharma',
    admittedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 45 * 60000).toISOString(),
    status: 'in_progress',
    questionOrder: studentOrder.questionOrder,
    optionPermutationByQuestion: studentOrder.optionPermutationByQuestion,
    selectedOptionKeyByQuestion: {},
    timeSpentByQuestionSeconds: {},
    score: 0,
    totalQuestions: 2,
    percentage: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 2,
    totalTimeSeconds: 0,
    questionResults: [],
    topicPerformance: {},
    xpAwarded: 0
  };

  // Verify answer key stripping
  const studentSafeQuestions = buildStudentExamQuestionsView(dummyExam, dummyAttempt);
  assert.strictEqual(studentSafeQuestions.length, 2);
  studentSafeQuestions.forEach(q => {
    assert.strictEqual((q as any).correctAnswerIndex, undefined, 'Answer key index must never be exposed');
    assert.strictEqual((q as any).correctAnswerText, undefined, 'Answer key text must never be exposed');
    assert.strictEqual((q as any).explanation, undefined, 'Explanations must never be exposed during exam');
    assert.strictEqual(q.shuffledOptions.length, 4, 'Must provide 4 shuffled options');
  });
  console.log('✅ Student-safe exam view isolation verified (Zero answer-key leakage)');

  // 4. Server-Side Scoring Verification
  // Determine student's shuffled option slot for q1 (correct answer: Mitochondria, origIdx 0)
  const q1Perm = dummyAttempt.optionPermutationByQuestion['q1'];
  const correctSlotQ1 = q1Perm.indexOf(0);
  const correctOptionKeyQ1 = `OPT_${correctSlotQ1}`;

  // Intentionally submit wrong answer for q2
  const q2Perm = dummyAttempt.optionPermutationByQuestion['q2'];
  const wrongSlotQ2 = q2Perm.indexOf(0); // Nitrogen (wrong, Carbon is 2)
  const wrongOptionKeyQ2 = `OPT_${wrongSlotQ2}`;

  const submittedAnswers: Record<string, string> = {
    q1: correctOptionKeyQ1,
    q2: wrongOptionKeyQ2
  };

  const scoredAttempt = scoreExamAttemptOnServer(dummyExam, dummyAttempt, submittedAnswers, { q1: 30, q2: 45 });
  assert.strictEqual(scoredAttempt.status, 'submitted');
  assert.strictEqual(scoredAttempt.correctCount, 1);
  assert.strictEqual(scoredAttempt.incorrectCount, 1);
  assert.strictEqual(scoredAttempt.percentage, 50);
  assert.strictEqual(scoredAttempt.questionResults.length, 2);
  console.log(`✅ Server-side scoring engine verified. Accuracy: ${scoredAttempt.percentage}%, Correct: ${scoredAttempt.correctCount}/${scoredAttempt.totalQuestions}`);

  // 5. Restriction Check Verification
  const restriction = instituteStore.isUserRestrictedInstituteStudent('unrestricted-user-id');
  assert.strictEqual(restriction.restricted, false);
  console.log('✅ B2C generation restriction policy verification passed');

  console.log('\n🎉 ALL INSTITUTE MODE TESTS PASSED SUCCESSFULLY! 🎉\n');
}

runTestSuite().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
