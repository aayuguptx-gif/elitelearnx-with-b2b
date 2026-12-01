import assert from 'assert';
import { instituteStore, scoreExamAttemptOnServer } from '../src/institute/instituteStore';
import type {
  Institute,
  InstituteScheduledExam,
  InstituteExamAttempt,
  ExamQuestionItem,
  InstituteBatch,
  InstituteMember
} from '../src/institute/instituteTypes';

async function runReportsLeaderboardDeletionTest() {
  console.log('--- STARTING B2B REPORTS, LEADERBOARD & DELETION VERIFICATION ---');

  const instId = `inst-rep-${Date.now()}`;
  const teacherId = `teacher-${Date.now()}`;
  const stu1Id = `stu-1-${Date.now()}`;
  const stu2Id = `stu-2-${Date.now()}`;
  const batchId = `batch-rep-${Date.now()}`;

  // 1. Create institute
  const institute = {
    id: instId,
    name: 'Test Academy',
    code: 'TAC',
    planType: 'pro',
    ownerUserId: 'user-owner',
    ownerName: 'Owner',
    contactEmail: 'owner@test.com',
    contactPhone: '9999999999',
    branding: { instituteName: 'Test Academy' },
    pricing: { pricePerStudentPerMonthInr: 200, billingBasis: 'monthly_prepaid', allowStudentB2cGeneration: false, lowBalanceThresholdInr: 1000 },
    walletBalanceInr: 10000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'verified' as const
  };
  instituteStore.setInstitutes([...instituteStore.getInstitutes(), institute as any]);

  // 2. Create batch
  const batch = {
    id: batchId,
    instituteId: instId,
    name: 'Batch Alpha',
    description: 'Alpha',
    courseOrSubject: 'Economics',
    teacherIds: [teacherId],
    studentIds: [stu1Id, stu2Id],
    status: 'active' as const,
    createdByUserId: teacherId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setBatches([...instituteStore.getBatches(), batch as any]);

  // 3. Create members
  const memberStu1 = {
    id: `mem-${stu1Id}`,
    instituteId: instId,
    userId: stu1Id,
    loginId: 'STU001',
    name: 'Aarav Patel',
    email: 'stu1@test.com',
    role: 'institute_student' as const,
    status: 'active' as const,
    batchIds: [batchId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const memberStu2 = {
    id: `mem-${stu2Id}`,
    instituteId: instId,
    userId: stu2Id,
    loginId: 'STU002',
    name: 'Bhavna Sharma',
    email: 'stu2@test.com',
    role: 'institute_student' as const,
    status: 'active' as const,
    batchIds: [batchId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMembers([...instituteStore.getMembers(), memberStu1 as any, memberStu2 as any]);

  // 4. Create an exam
  const examId = `exam-rep-${Date.now()}`;
  const mockQuestions: ExamQuestionItem[] = [
    {
      id: 'q1',
      question: 'What is the law of demand?',
      options: ['Price up, demand down', 'Price up, demand up', 'No effect', 'Supply increases'],
      correctAnswerIndex: 0,
      correctAnswerText: 'Price up, demand down',
      explanation: 'Demand inversely varies with price.',
      topic: 'Economics',
      marks: 2
    },
    {
      id: 'q2',
      question: 'What is equilibrium?',
      options: ['QD > QS', 'QD = QS', 'QD < QS', 'None'],
      correctAnswerIndex: 1,
      correctAnswerText: 'QD = QS',
      explanation: 'Equilibrium is where quantity demanded equals quantity supplied.',
      topic: 'Economics',
      marks: 3
    }
  ];

  const exam: InstituteScheduledExam = {
    id: examId,
    instituteId: instId,
    title: 'Economics Mastery Test',
    instructions: 'Read questions carefully.',
    subject: 'Economics',
    topic: 'Microeconomics',
    roomType: 'instant',
    batchIds: [batchId],
    studentUserIds: [stu1Id, stu2Id],
    sourceNoteIds: [],
    version: 1,
    entryWindowMinutes: 10,
    requestedQuestionCount: 25 as any,
    actualQuestionCount: 2,
    questions: mockQuestions,
    scheduledStartAt: new Date().toISOString(),
    durationMinutes: 30,
    marksPerQuestion: 2,
    totalMarks: 5,
    allowLateEntryPolicy: true,
    lateEntryExceptionStudentIds: [],
    resultReleaseMode: 'immediate',
    resultsReleased: true,
    allowRetake: false,
    createdByUserId: teacherId,
    createdByName: 'Prof Teacher',
    status: 'live',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setExams([...instituteStore.getExams(), exam]);

  // 5. Create attempt for student 1 (both correct)
  const attempt1Id = `att-1-${Date.now()}`;
  const attempt1: InstituteExamAttempt = {
    id: attempt1Id,
    instituteId: instId,
    examId,
    examVersion: 1,
    studentUserId: stu1Id,
    studentName: 'Aarav Patel',
    batchId,
    admittedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 1800000).toISOString(),
    status: 'in_progress',
    questionOrder: ['q1', 'q2'],
    optionPermutationByQuestion: {
      q1: [0, 1, 2, 3],
      q2: [0, 1, 2, 3]
    },
    selectedOptionKeyByQuestion: {
      q1: 'OPT_0',
      q2: 'OPT_1'
    },
    timeSpentByQuestionSeconds: { q1: 15, q2: 25 },
    score: 0,
    totalQuestions: 2,
    percentage: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 2,
    totalTimeSeconds: 40,
    questionResults: [],
    topicPerformance: {},
    xpAwarded: 0
  };
  const scored1 = scoreExamAttemptOnServer(
    exam,
    attempt1,
    { q1: 'OPT_0', q2: 'OPT_1' },
    { q1: 15, q2: 25 }
  );

  // 6. Create attempt for student 2 (one wrong)
  const attempt2Id = `att-2-${Date.now()}`;
  const attempt2: InstituteExamAttempt = {
    id: attempt2Id,
    instituteId: instId,
    examId,
    examVersion: 1,
    studentUserId: stu2Id,
    studentName: 'Bhavna Sharma',
    batchId,
    admittedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 1800000).toISOString(),
    status: 'in_progress',
    questionOrder: ['q1', 'q2'],
    optionPermutationByQuestion: {
      q1: [0, 1, 2, 3],
      q2: [0, 1, 2, 3]
    },
    selectedOptionKeyByQuestion: {
      q1: 'OPT_1', // wrong!
      q2: 'OPT_1'  // correct
    },
    timeSpentByQuestionSeconds: { q1: 10, q2: 20 },
    score: 0,
    totalQuestions: 2,
    percentage: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 2,
    totalTimeSeconds: 30,
    questionResults: [],
    topicPerformance: {},
    xpAwarded: 0
  };
  const scored2 = scoreExamAttemptOnServer(
    exam,
    attempt2,
    { q1: 'OPT_1', q2: 'OPT_1' },
    { q1: 10, q2: 20 }
  );
  instituteStore.setExamAttempts([...instituteStore.getExamAttempts(), scored1, scored2]);

  // Verify scoring
  assert.strictEqual(scored1.correctCount, 2, 'Student 1 should have 2 correct');
  assert.strictEqual(scored1.marksObtained, 4, 'Student 1 should have 4 marks');
  assert.strictEqual(scored1.percentage, 100, 'Student 1 should have 100%');
  console.log('✓ Student 1 scoring verified');

  assert.strictEqual(scored2.correctCount, 1, 'Student 2 should have 1 correct');
  assert.strictEqual(scored2.incorrectCount, 1, 'Student 2 should have 1 incorrect');
  assert.strictEqual(scored2.marksObtained, 2, 'Student 2 should have 2 marks');
  console.log('✓ Student 2 scoring verified');

  // Verify questionResults has explanation and texts
  assert.strictEqual(scored2.questionResults[0].status, 'incorrect');
  assert.strictEqual(scored2.questionResults[0].correctText, 'Price up, demand down');
  assert.strictEqual(scored2.questionResults[0].selectedText, 'Price up, demand up');
  assert.strictEqual(scored2.questionResults[0].explanation, 'Demand inversely varies with price.');
  console.log('✓ Question explanations and student answers verified');

  // Test individual attempt deletion
  const deletedAttempt = instituteStore.deleteExamAttempt(instId, attempt2Id);
  assert.strictEqual(deletedAttempt, true, 'deleteExamAttempt should return true');
  const remainingAttempts = instituteStore.getExamAttempts().filter(a => a.examId === examId);
  assert.strictEqual(remainingAttempts.length, 1, 'Only 1 attempt should remain after deleting student 2 attempt');
  assert.strictEqual(remainingAttempts[0].id, attempt1Id);
  console.log('✓ deleteExamAttempt successfully deleted student 2 report');

  // Test full exam deletion
  const deletedExam = instituteStore.deleteExam(instId, examId);
  assert.strictEqual(deletedExam, true, 'deleteExam should return true');
  const examCheck = instituteStore.getExams().find(e => e.id === examId);
  assert.strictEqual(examCheck, undefined, 'Exam should no longer exist in store');
  const attemptsCheck = instituteStore.getExamAttempts().filter(a => a.examId === examId);
  assert.strictEqual(attemptsCheck.length, 0, 'All attempts for deleted exam should be cleaned up');
  console.log('✓ deleteExam successfully removed exam room and all associated attempts');

  console.log('\n--- ALL VERIFICATION TESTS PASSED SUCCESSFULLY! ---');
}

runReportsLeaderboardDeletionTest().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
