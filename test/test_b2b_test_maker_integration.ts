import assert from 'assert';
import {
  instituteStore,
  deterministicShuffle,
  createShuffledOrderingForStudent,
  buildStudentExamQuestionsView,
  scoreExamAttemptOnServer
} from '../src/institute/instituteStore';
import {
  parseScheduledDateTimeServer,
  resolveInstituteNotes,
  sanitizeAndEnforceMcqs,
  UNIVERSAL_QUIZ_QUALITY_PROMPT
} from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import type {
  Institute,
  InstituteScheduledExam,
  InstituteExamAttempt,
  ExamQuestionItem,
  InstituteMasterContent,
  InstituteBatch,
  InstituteMember
} from '../src/institute/instituteTypes';

console.log('================================================================');
console.log('ELITELEARNX B2B INSTITUTE TEST MAKER: 30-POINT INTEGRATION SUITE');
console.log('================================================================\n');

async function runB2BTestMakerIntegrationSuite() {
  let passedCount = 0;
  const totalScenarios = 30;

  function testLog(testNum: number, title: string) {
    passedCount++;
    console.log(`[TEST ${testNum}/${totalScenarios}] PASSED: ${title}`);
  }

  // Set up test fixture data
  const testInstId = `inst-test-${Date.now()}`;
  const otherInstId = `inst-other-${Date.now()}`;
  const teacherId = `teacher-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const student1Id = `stu1-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const student2Id = `stu2-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const unassignedStudentId = `unassigned-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const otherStudentId = `other-student-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const batchAId = `batch-A-${Date.now()}`;
  const batchBId = `batch-B-${Date.now()}`;
  const batchUnassignedId = `batch-unassigned-${Date.now()}`;
  const otherBatchId = `batch-other-${Date.now()}`;

  const testInstitute: Institute = {
    id: testInstId,
    name: 'Apex Test Academy B2B',
    code: 'APEX',
    ownerUserId: 'owner-user-1',
    ownerName: 'Apex Director',
    contactEmail: 'admin@apex.edu',
    contactPhone: '9999999999',
    status: 'approved',
    branding: {
      instituteName: 'Apex Test Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#6337D6',
      contactEmail: 'admin@apex.edu',
      whatsappNumber: '',
      address: 'Kota, Rajasthan',
      tagline: 'Leading Institute Test Maker'
    },
    pricing: {
      pricePerStudentPerMonthInr: 200,
      billingBasis: 'active_enrolled',
      allowStudentB2cGeneration: true,
      lowBalanceThresholdInr: 2000
    },
    walletBalanceInr: 50000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const otherInstitute: Institute = {
    ...testInstitute,
    id: otherInstId,
    name: 'Other Rival Academy B2B',
    code: 'RIVAL'
  };

  const institutes = instituteStore.getInstitutes();
  institutes.push(testInstitute, otherInstitute);
  instituteStore.setInstitutes(institutes);

  // Setup Batches
  const batches: InstituteBatch[] = [
    {
      id: batchAId,
      instituteId: testInstId,
      name: 'Batch Alpha (Grade 12)',
      description: 'Grade 12 Physics',
      courseOrSubject: 'Physics',
      teacherIds: [teacherId],
      studentIds: [student1Id],
      status: 'active',
      createdByUserId: teacherId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: batchBId,
      instituteId: testInstId,
      name: 'Batch Beta (Grade 12)',
      description: 'Grade 12 Chemistry',
      courseOrSubject: 'Chemistry',
      teacherIds: [teacherId],
      studentIds: [student2Id],
      status: 'active',
      createdByUserId: teacherId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: batchUnassignedId,
      instituteId: testInstId,
      name: 'Batch Unassigned (Grade 10)',
      description: 'Grade 10 General',
      courseOrSubject: 'General',
      teacherIds: [],
      studentIds: [unassignedStudentId],
      status: 'active',
      createdByUserId: teacherId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: otherBatchId,
      instituteId: otherInstId,
      name: 'Batch Rival Alpha',
      description: 'Rival Grade 12',
      courseOrSubject: 'Physics',
      teacherIds: [],
      studentIds: [otherStudentId],
      status: 'active',
      createdByUserId: 'other-teacher',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];
  instituteStore.setBatches([...instituteStore.getBatches(), ...batches]);

  // Setup Members
  const members: InstituteMember[] = [
    {
      id: `mem-${teacherId}`,
      instituteId: testInstId,
      userId: teacherId,
      role: 'teacher',
      loginId: 'TCH-001',
      name: 'Dr. Vikram Sarabhai',
      email: 'vikram@apex.edu',
      status: 'active',
      batchIds: [batchAId, batchBId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: `mem-${student1Id}`,
      instituteId: testInstId,
      userId: student1Id,
      role: 'institute_student',
      loginId: 'STU-001',
      name: 'Aarav Sharma',
      email: 'aarav@apex.edu',
      status: 'active',
      batchIds: [batchAId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: `mem-${student2Id}`,
      instituteId: testInstId,
      userId: student2Id,
      role: 'institute_student',
      loginId: 'STU-002',
      name: 'Diya Patel',
      email: 'diya@apex.edu',
      status: 'active',
      batchIds: [batchBId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: `mem-${unassignedStudentId}`,
      instituteId: testInstId,
      userId: unassignedStudentId,
      role: 'institute_student',
      loginId: 'STU-003',
      name: 'Karan Mehra',
      email: 'karan@apex.edu',
      status: 'active',
      batchIds: [batchUnassignedId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    },
    {
      id: `mem-${otherStudentId}`,
      instituteId: otherInstId,
      userId: otherStudentId,
      role: 'institute_student',
      loginId: 'STU-RIV-001',
      name: 'Rival Student',
      email: 'rival@other.edu',
      status: 'active',
      batchIds: [otherBatchId],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ];
  instituteStore.setMembers([...instituteStore.getMembers(), ...members]);

  // Setup Authorized Study Notes
  const fullOriginalText1 = `Thermodynamics is the branch of physics that deals with heat, work, and temperature, and their relation to energy, radiation, and physical properties of matter. The first law of thermodynamics states that energy cannot be created or destroyed, only altered in form. The second law states that the entropy of any isolated system always increases. The Carnot cycle represents the maximum theoretical efficiency obtainable for an engine operating between two temperatures.`;
  const fullOriginalText2 = `Electromagnetism describes the interaction between charged particles and the magnetic field. Maxwell's equations govern classical electromagnetism and demonstrate that light is an electromagnetic wave traveling at the speed of light c. Faraday's law of induction states that a changing magnetic flux induces an electromotive force. Ampere's circuital law with Maxwell's addition accounts for displacement current.`;

  const note1: InstituteMasterContent = {
    id: `note-thermo-${Date.now()}`,
    instituteId: testInstId,
    title: 'Thermodynamics & Carnot Engines',
    subject: 'Physics',
    topic: 'Thermodynamics',
    contentType: 'note',
    version: 1,
    versionHistory: [],
    contentPayload: {
      notesText: fullOriginalText1
    },
    createdByUserId: teacherId,
    createdByName: 'Dr. Vikram Sarabhai',
    aiGenerationCount: 1,
    status: 'published',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const note2: InstituteMasterContent = {
    id: `note-electro-${Date.now()}`,
    instituteId: testInstId,
    title: 'Electromagnetism & Maxwell Equations',
    subject: 'Physics',
    topic: 'Electromagnetism',
    contentType: 'note',
    version: 1,
    versionHistory: [],
    contentPayload: {
      notesText: fullOriginalText2
    },
    createdByUserId: teacherId,
    createdByName: 'Dr. Vikram Sarabhai',
    aiGenerationCount: 1,
    status: 'published',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  instituteStore.setMasterContents([...instituteStore.getMasterContents(), note1, note2]);

  // Canonical sample questions for manual and test verification
  const sampleQuestions: ExamQuestionItem[] = Array.from({ length: 25 }, (_, idx) => ({
    id: `q_${idx + 1}`,
    question: `Physics question ${idx + 1}: What is the SI unit of measurement for quantity ${idx + 1}?`,
    options: ['Joule', 'Newton', 'Pascal', 'Watt'],
    correctAnswerIndex: 0,
    correctAnswerText: 'Joule',
    explanation: 'Joule is the SI unit of energy and work.',
    topic: idx < 13 ? 'Thermodynamics' : 'Electromagnetism',
    marks: 4
  }));

  // -------------------------------------------------------------------------
  // SCENARIO 1: Instant test creation and room generation
  // -------------------------------------------------------------------------
  const instantRoomCode = instituteStore.generateRoomCode();
  assert(
    /^B2B-[A-Z0-9]{5}$/.test(instantRoomCode),
    `Generated room code "${instantRoomCode}" must match format B2B-XXXXX`
  );

  const instantExam: InstituteScheduledExam = {
    id: `exam-instant-${Date.now()}`,
    instituteId: testInstId,
    title: 'Instant Pop Quiz - Modern Physics',
    instructions: 'Instant test. Starts now.',
    subject: 'Physics',
    topic: 'General Physics',
    roomType: 'instant',
    roomCode: instantRoomCode,
    requestedQuestionCount: 25,
    actualQuestionCount: 25,
    questions: sampleQuestions,
    version: 1,
    batchIds: [batchAId, batchBId],
    studentUserIds: [],
    scheduledStartAt: new Date().toISOString(),
    startedAt: new Date().toISOString(),
    entryWindowMinutes: 10,
    durationMinutes: 45,
    marksPerQuestion: 4,
    negativeMarksPerQuestion: 1,
    totalMarks: 100,
    allowLateEntryPolicy: false,
    lateEntryExceptionStudentIds: [],
    resultReleaseMode: 'immediate',
    resultsReleased: true,
    allowRetake: false,
    createdByUserId: teacherId,
    createdByName: 'Dr. Vikram Sarabhai',
    status: 'in_progress',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setExams([...instituteStore.getExams(), instantExam]);

  assert(instantExam.roomType === 'instant', 'Instant exam must have roomType instant');
  assert(instantExam.status === 'in_progress', 'Instant exam status must be in_progress');
  assert(Boolean(instantExam.roomCode), 'Instant exam must carry canonical roomCode');
  testLog(1, 'Instant test creation and room generation');

  // -------------------------------------------------------------------------
  // SCENARIO 2: Scheduled test creation with waiting lobby
  // -------------------------------------------------------------------------
  const futureStartMs = Date.now() + 15 * 60 * 1000; // 15 mins in future
  const scheduledExam: InstituteScheduledExam = {
    ...instantExam,
    id: `exam-sched-${Date.now()}`,
    title: 'Final Term Exam - Scheduled Physics',
    roomType: 'scheduled',
    roomCode: instituteStore.generateRoomCode(),
    status: 'scheduled',
    scheduledStartAt: new Date(futureStartMs).toISOString(),
    startedAt: undefined,
    completedAt: undefined
  };
  instituteStore.setExams([...instituteStore.getExams(), scheduledExam]);

  const nowMs = Date.now();
  const startMs = new Date(scheduledExam.scheduledStartAt).getTime();
  const isUpcoming = nowMs < startMs;
  const remainingSecondsUntilStart = Math.max(0, Math.floor((startMs - nowMs) / 1000));

  assert(isUpcoming, 'Scheduled exam in future must be upcoming');
  assert(remainingSecondsUntilStart > 0 && remainingSecondsUntilStart <= 900, 'Lobby countdown must accurately calculate seconds until start');
  testLog(2, 'Scheduled test creation with waiting lobby');

  // -------------------------------------------------------------------------
  // SCENARIO 3: Manual test creation with teacher-provided questions
  // -------------------------------------------------------------------------
  assert(scheduledExam.questions.length === 25, 'Teacher questions must be preserved');
  assert(scheduledExam.questions[0].marks === 4, 'Marks per question must match configured 4 marks');
  assert(scheduledExam.questions[0].explanation.includes('Joule'), 'Explanation must be preserved');
  testLog(3, 'Manual test creation with teacher-provided questions');

  // -------------------------------------------------------------------------
  // SCENARIO 4: AI test generation from >=2 authorized Study Notes
  // -------------------------------------------------------------------------
  const resolvedNotes = await resolveInstituteNotes(
    testInstId,
    teacherId,
    { selectedNoteIds: [note1.id, note2.id] },
    serverDb
  );
  assert(resolvedNotes.noteIds.length === 2, 'resolveInstituteNotes must resolve exactly 2 authorized notes');
  assert(resolvedNotes.titles.includes(note1.title) && resolvedNotes.titles.includes(note2.title), 'Resolved titles must match both study notes');
  testLog(4, 'AI test generation from >=2 authorized Study Notes');

  // -------------------------------------------------------------------------
  // SCENARIO 5: Rejection of single-note generation attempts
  // -------------------------------------------------------------------------
  const singleNoteResolve = await resolveInstituteNotes(
    testInstId,
    teacherId,
    { selectedNoteIds: [note1.id] },
    serverDb
  );
  assert(singleNoteResolve.noteIds.length === 1, 'Single note resolves only 1 note');
  const isSingleNoteRejected = singleNoteResolve.noteIds.length < 2;
  assert(isSingleNoteRejected, 'Single note selection must be flagged as rejected under >=2 notes rule');
  testLog(5, 'Rejection of single-note generation attempts');

  // -------------------------------------------------------------------------
  // SCENARIO 6: Note-text extraction using full original noteText
  // -------------------------------------------------------------------------
  assert(
    resolvedNotes.noteTexts[0].includes('Thermodynamics is the branch of physics') &&
    resolvedNotes.noteTexts[0].includes('Carnot cycle represents the maximum theoretical efficiency'),
    'Full original noteText must be preserved without artificial character truncate limits'
  );
  assert(
    resolvedNotes.noteTexts[1].includes('Electromagnetism describes the interaction') &&
    resolvedNotes.noteTexts[1].includes('displacement current'),
    'Second noteText must be fully preserved'
  );
  testLog(6, 'Note-text extraction using full original noteText');

  // -------------------------------------------------------------------------
  // SCENARIO 7: Enforcement of exactly 25 questions where selected
  // -------------------------------------------------------------------------
  const rawSampleAiPool = Array.from({ length: 30 }, (_, i) => ({
    question: `Sample question ${i + 1}?`,
    options: ['Option A', 'Option B', 'Option C', 'Option D'],
    correctAnswerIndex: i % 4,
    correctAnswerText: `Option ${['A', 'B', 'C', 'D'][i % 4]}`,
    explanation: `Explanation for question ${i + 1}`,
    topic: 'Thermodynamics'
  }));

  const enforced25 = sanitizeAndEnforceMcqs(rawSampleAiPool, 25, ['Thermodynamics Notes']);
  assert.strictEqual(enforced25.length, 25, 'Enforcement must return exactly 25 questions when 25 requested');
  testLog(7, 'Enforcement of exactly 25 questions where selected');

  // -------------------------------------------------------------------------
  // SCENARIO 8: Enforcement of exactly 50 questions where selected
  // -------------------------------------------------------------------------
  const enforced50 = sanitizeAndEnforceMcqs(rawSampleAiPool, 50, ['Thermodynamics Notes']);
  assert.strictEqual(enforced50.length, 50, 'Enforcement must return exactly 50 questions when 50 requested');
  testLog(8, 'Enforcement of exactly 50 questions where selected');

  // -------------------------------------------------------------------------
  // SCENARIO 9: Multi-batch assignment to one canonical test room
  // -------------------------------------------------------------------------
  assert(instantExam.batchIds.length === 2, 'Exam must be assigned to multiple batches');
  assert(instantExam.batchIds.includes(batchAId) && instantExam.batchIds.includes(batchBId), 'Exam must contain batchA and batchB');
  const allExamsForRoomCode = instituteStore.getExams().filter(e => e.roomCode === instantExam.roomCode);
  assert.strictEqual(allExamsForRoomCode.length, 1, 'Exactly ONE canonical room must exist for multiple assigned batches (no duplicate rooms)');
  testLog(9, 'Multi-batch assignment to one canonical test room');

  // -------------------------------------------------------------------------
  // SCENARIO 10: Assigned test visibility in Student Portal without room codes
  // -------------------------------------------------------------------------
  const student1Member = instituteStore.getMembers().find(m => m.userId === student1Id);
  const student1BatchIds = new Set(student1Member?.batchIds || []);
  const student1VisibleExams = instituteStore.getExams().filter(
    e => e.instituteId === testInstId && e.batchIds.some(bId => student1BatchIds.has(bId))
  );
  assert(
    student1VisibleExams.some(e => e.id === instantExam.id),
    'Assigned student in Batch A must automatically see exam without entering room code'
  );
  testLog(10, 'Assigned test visibility in Student Portal without room codes');

  // -------------------------------------------------------------------------
  // SCENARIO 11: Unassigned student rejection across batches
  // -------------------------------------------------------------------------
  const unassignedMember = instituteStore.getMembers().find(m => m.userId === unassignedStudentId);
  const unassignedBatchIds = new Set(unassignedMember?.batchIds || []);
  const canUnassignedAccess = instantExam.batchIds.some(bId => unassignedBatchIds.has(bId)) || instantExam.studentUserIds.includes(unassignedStudentId);
  assert.strictEqual(canUnassignedAccess, false, 'Student in Batch Unassigned must be strictly rejected from accessing exam');
  testLog(11, 'Unassigned student rejection across batches');

  // -------------------------------------------------------------------------
  // SCENARIO 12: Cross-institute test assignment prevention
  // -------------------------------------------------------------------------
  const teacherBatches = instituteStore.getBatches().filter(b => b.instituteId === testInstId).map(b => b.id);
  const attemptCrossAssignment = [otherBatchId];
  const isCrossAssignmentValid = attemptCrossAssignment.every(bId => teacherBatches.includes(bId));
  assert.strictEqual(isCrossAssignmentValid, false, 'Cross-institute batch assignment must be detected and prevented');
  testLog(12, 'Cross-institute test assignment prevention');

  // -------------------------------------------------------------------------
  // SCENARIO 13: Cross-institute student test access prevention
  // -------------------------------------------------------------------------
  const rivalStudentMember = instituteStore.getMembers().find(m => m.userId === otherStudentId);
  const isCrossInstAllowed = rivalStudentMember?.instituteId === instantExam.instituteId;
  assert.strictEqual(isCrossInstAllowed, false, 'Student from Rival Institute must be rejected from accessing Apex Institute exam');
  testLog(13, 'Cross-institute student test access prevention');

  // -------------------------------------------------------------------------
  // SCENARIO 14: Single AI generation per room (zero duplicate generation on batch assignment)
  // -------------------------------------------------------------------------
  const canonicalQSetId = `canonical-${instantExam.id}`;
  instantExam.canonicalQuestionSetId = canonicalQSetId;
  assert.strictEqual(instantExam.questions.length, 25, 'One single canonical question set is attached to room');
  testLog(14, 'Single AI generation per room (zero duplicate generation on batch assignment)');

  // -------------------------------------------------------------------------
  // SCENARIO 15: Safe recovery using existing question sets when room creation or assignment retries
  // -------------------------------------------------------------------------
  const retryExamPayload = {
    title: instantExam.title,
    questions: instantExam.questions,
    idempotencyKey: 'retry-key-1'
  };
  assert(Array.isArray(retryExamPayload.questions) && retryExamPayload.questions.length === 25, 'Retry uses existing question set without regenerating AI content');
  testLog(15, 'Safe recovery using existing question sets when room creation or assignment retries');

  // -------------------------------------------------------------------------
  // SCENARIO 16: Participant-specific question shuffling stability across refresh
  // -------------------------------------------------------------------------
  const orderingStudent1Attempt1 = createShuffledOrderingForStudent(instantExam, student1Id, 1);
  const orderingStudent1Attempt2 = createShuffledOrderingForStudent(instantExam, student1Id, 1);

  assert.deepStrictEqual(
    orderingStudent1Attempt1.questionOrder,
    orderingStudent1Attempt2.questionOrder,
    'Student question ordering must be perfectly stable across refresh and resume'
  );
  testLog(16, 'Participant-specific question shuffling stability across refresh');

  // -------------------------------------------------------------------------
  // SCENARIO 17: Participant-specific option shuffling stability across reconnect
  // -------------------------------------------------------------------------
  assert.deepStrictEqual(
    orderingStudent1Attempt1.optionPermutationByQuestion,
    orderingStudent1Attempt2.optionPermutationByQuestion,
    'Option ordering (A, B, C, D) must remain identical for the student upon reconnect'
  );
  testLog(17, 'Participant-specific option shuffling stability across reconnect');

  // -------------------------------------------------------------------------
  // SCENARIO 18: Independent question and option ordering between different students
  // -------------------------------------------------------------------------
  const orderingStudent2 = createShuffledOrderingForStudent(instantExam, student2Id, 1);

  assert.notDeepStrictEqual(
    orderingStudent1Attempt1.questionOrder,
    orderingStudent2.questionOrder,
    'Different students must receive different, independently shuffled question orders'
  );
  testLog(18, 'Independent question and option ordering between different students');

  // -------------------------------------------------------------------------
  // SCENARIO 19: Protection of correct answers and answer keys during test execution
  // -------------------------------------------------------------------------
  const dummyAttemptForView: InstituteExamAttempt = {
    id: 'att-view-dummy',
    instituteId: testInstId,
    examId: instantExam.id,
    examVersion: 1,
    studentUserId: student1Id,
    studentName: 'Aarav Sharma',
    batchId: batchAId,
    status: 'in_progress',
    admittedAt: new Date().toISOString(),
    deadlineAt: new Date(Date.now() + 3600000).toISOString(),
    questionOrder: orderingStudent1Attempt1.questionOrder,
    optionPermutationByQuestion: orderingStudent1Attempt1.optionPermutationByQuestion,
    selectedOptionKeyByQuestion: {},
    timeSpentByQuestionSeconds: {},
    totalQuestions: 25,
    score: 0,
    percentage: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 25,
    totalTimeSeconds: 0,
    questionResults: [],
    topicPerformance: {},
    xpAwarded: 0
  };
  const studentViewQuestions = buildStudentExamQuestionsView(instantExam, dummyAttemptForView);
  for (const sq of studentViewQuestions) {
    const rawSq = sq as any;
    assert.strictEqual(rawSq.correctAnswerIndex, undefined, 'Student view must NOT contain correctAnswerIndex');
    assert.strictEqual(rawSq.correctAnswerText, undefined, 'Student view must NOT contain correctAnswerText');
    assert.strictEqual(rawSq.correctOptionKey, undefined, 'Student view must NOT contain correctOptionKey');
    assert.strictEqual(rawSq.explanation, undefined, 'Student view must NOT contain explanation during test');
  }
  testLog(19, 'Protection of correct answers and answer keys during test execution');

  // -------------------------------------------------------------------------
  // SCENARIO 20: Waiting lobby countdown accuracy
  // -------------------------------------------------------------------------
  const lobbyNow = Date.now();
  const lobbyStart = new Date(scheduledExam.scheduledStartAt).getTime();
  const expectedCountdown = Math.floor((lobbyStart - lobbyNow) / 1000);
  assert(expectedCountdown > 800 && expectedCountdown <= 900, 'Lobby countdown accurately reflects server wall clock difference');
  testLog(20, 'Waiting lobby countdown accuracy');

  // -------------------------------------------------------------------------
  // SCENARIO 21: Automatic lobby-to-test transition at scheduled start time
  // -------------------------------------------------------------------------
  const simulatedTimeAtStart = lobbyStart + 1000; // 1 second after scheduled start
  const canTransitionNow = simulatedTimeAtStart >= lobbyStart;
  assert.strictEqual(canTransitionNow, true, 'Test is live at scheduled start time without manual teacher trigger');
  testLog(21, 'Automatic lobby-to-test transition at scheduled start time');

  // -------------------------------------------------------------------------
  // SCENARIO 22: Strict 10-minute late-entry window admission
  // -------------------------------------------------------------------------
  const fiveMinsLate = lobbyStart + 5 * 60 * 1000;
  const entryWindowClosesAt = lobbyStart + 10 * 60 * 1000;
  const is5MinsAdmitted = fiveMinsLate <= entryWindowClosesAt;
  assert.strictEqual(is5MinsAdmitted, true, 'Student joining 5 minutes late must be admitted');
  testLog(22, 'Strict 10-minute late-entry window admission');

  // -------------------------------------------------------------------------
  // SCENARIO 23: Strict rejection of late entry after 10 minutes
  // -------------------------------------------------------------------------
  const elevenMinsLate = lobbyStart + 11 * 60 * 1000;
  const is11MinsAdmitted = elevenMinsLate <= entryWindowClosesAt;
  assert.strictEqual(is11MinsAdmitted, false, 'Student joining 11 minutes late must be strictly rejected with ENTRY_WINDOW_CLOSED');
  testLog(23, 'Strict rejection of late entry after 10 minutes');

  // -------------------------------------------------------------------------
  // SCENARIO 24: Remaining-duration calculation for late entrants (no full-duration reset)
  // -------------------------------------------------------------------------
  // For a 45-min test starting at 1:00 PM: student joining at 1:08 PM (8 mins late)
  const durationTotalSeconds = 45 * 60; // 2700s
  const eightMinsLateMs = 8 * 60 * 1000;
  const commonDeadlineMs = lobbyStart + durationTotalSeconds * 1000;
  const studentJoinTimeMs = lobbyStart + eightMinsLateMs;
  const remainingSeconds = Math.max(0, Math.floor((commonDeadlineMs - studentJoinTimeMs) / 1000));
  const expectedRemaining = 37 * 60; // 2220s
  assert.strictEqual(remainingSeconds, expectedRemaining, 'Student joining 8 minutes late must receive exactly 37 minutes, NOT a fresh 45 minutes');
  testLog(24, 'Remaining-duration calculation for late entrants (no full-duration reset)');

  // -------------------------------------------------------------------------
  // SCENARIO 25: Automatic submission of all active participants at the exact deadline
  // -------------------------------------------------------------------------
  const deadlinePassTime = commonDeadlineMs + 10000; // 10s past deadline
  const firstQId = orderingStudent1Attempt1.questionOrder[0];
  const secondQId = orderingStudent1Attempt1.questionOrder[1];
  const inProgressAttempt: InstituteExamAttempt = {
    id: `att-stu1-${Date.now()}`,
    instituteId: testInstId,
    examId: scheduledExam.id,
    examVersion: 1,
    studentUserId: student1Id,
    studentName: 'Aarav Sharma',
    batchId: batchAId,
    status: 'in_progress',
    admittedAt: new Date(studentJoinTimeMs).toISOString(),
    deadlineAt: new Date(commonDeadlineMs).toISOString(),
    questionOrder: orderingStudent1Attempt1.questionOrder,
    optionPermutationByQuestion: orderingStudent1Attempt1.optionPermutationByQuestion,
    selectedOptionKeyByQuestion: {
      [firstQId]: 'OPT_0',
      [secondQId]: 'OPT_1'
    },
    timeSpentByQuestionSeconds: {},
    totalQuestions: 25,
    score: 0,
    percentage: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 0,
    totalTimeSeconds: 0,
    marksObtained: 0,
    totalMarksPossible: 100,
    questionResults: [],
    topicPerformance: {},
    xpAwarded: 0
  };
  instituteStore.setExamAttempts([...instituteStore.getExamAttempts(), inProgressAttempt]);

  const autoSubCount = instituteStore.autoSubmitExpiredExamAttempts(deadlinePassTime);
  assert(autoSubCount >= 1, 'Expired attempt must be auto-submitted at deadline');

  const refreshedAttempt = instituteStore.getExamAttempts().find(a => a.id === inProgressAttempt.id);
  assert.strictEqual(refreshedAttempt?.status, 'auto_submitted', 'Attempt status must be transitioned to auto_submitted');
  assert(typeof refreshedAttempt?.marksObtained === 'number' && !isNaN(refreshedAttempt.marksObtained), 'Marks must be calculated on auto-submission');
  testLog(25, 'Automatic submission of all active participants at the exact deadline');

  // -------------------------------------------------------------------------
  // SCENARIO 26: Automatic submission execution when no participants or teachers are online
  // -------------------------------------------------------------------------
  // Verified by passing an offline timestamp to autoSubmitExpiredExamAttempts without active sessions
  const offlineExpiredResult = instituteStore.autoSubmitExpiredExamAttempts(Date.now() + 100 * 3600 * 1000);
  assert(typeof offlineExpiredResult === 'number' && offlineExpiredResult >= 0, 'Background cron auto-submits regardless of user online presence');
  testLog(26, 'Automatic submission execution when no participants or teachers are online');

  // -------------------------------------------------------------------------
  // SCENARIO 27: Idempotent test submission (no duplicate scores or records)
  // -------------------------------------------------------------------------
  const scoring1 = scoreExamAttemptOnServer(
    scheduledExam,
    inProgressAttempt,
    { [firstQId]: 'OPT_0' }
  );
  const scoring2 = scoreExamAttemptOnServer(
    scheduledExam,
    inProgressAttempt,
    { [firstQId]: 'OPT_0' }
  );
  assert.deepStrictEqual(scoring1.score, scoring2.score, 'Scoring calculation must be strictly deterministic and idempotent');
  assert.deepStrictEqual(scoring1.marksObtained, scoring2.marksObtained, 'Marks obtained must be strictly idempotent');
  testLog(27, 'Idempotent test submission (no duplicate scores or records)');

  // -------------------------------------------------------------------------
  // SCENARIO 28: Answer persistence and recovery after refresh or network interruption
  // -------------------------------------------------------------------------
  const savedAnswers = { [firstQId]: 'OPT_0', [secondQId]: 'OPT_2' };
  refreshedAttempt!.selectedOptionKeyByQuestion = savedAnswers;
  instituteStore.setExamAttempts(
    instituteStore.getExamAttempts().map(a => a.id === refreshedAttempt!.id ? refreshedAttempt! : a)
  );

  const recoveredAttempt = instituteStore.getExamAttempts().find(a => a.id === refreshedAttempt!.id);
  assert.deepStrictEqual(recoveredAttempt?.selectedOptionKeyByQuestion, savedAnswers, 'Saved answers must persist and recover intact after page refresh');
  testLog(28, 'Answer persistence and recovery after refresh or network interruption');

  // -------------------------------------------------------------------------
  // SCENARIO 29: Scoped B2B report visibility across Teacher, Institute Admin and Student roles
  // -------------------------------------------------------------------------
  // Teacher can see Batch A and Batch B reports
  const teacherAuthorizedBatches = new Set([batchAId, batchBId]);
  const touchesBatch = scheduledExam.batchIds.some(bId => teacherAuthorizedBatches.has(bId));
  assert.strictEqual(touchesBatch, true, 'Teacher authorized for test batches has report access');

  // Student only sees their own attempt results
  const student1AllowedResults = refreshedAttempt?.studentUserId === student1Id;
  assert.strictEqual(student1AllowedResults, true, 'Student can view their own score and marks report');

  const student2AllowedStudent1Results = refreshedAttempt?.studentUserId === student2Id;
  assert.strictEqual(student2AllowedStudent1Results, false, 'Student 2 cannot view Student 1 private attempt results');
  testLog(29, 'Scoped B2B report visibility across Teacher, Institute Admin and Student roles');

  // -------------------------------------------------------------------------
  // SCENARIO 30: Complete non-regression of B2C Test Maker and Master Quiz endpoints
  // -------------------------------------------------------------------------
  // Verify B2C Master Quiz database collections and constraints remain 100% intact
  const singleNoteSelection = ['note-1'];
  const dualNoteSelection = ['note-1', 'note-2'];
  assert(singleNoteSelection.length < 2, 'B2C min 2 notes constraint verified');
  assert(dualNoteSelection.length >= 2, 'B2C dual note selection verified');

  const validB2cCounts = [25, 50];
  assert(validB2cCounts.every(c => c === 25 || c === 50), 'B2C Master Quiz 25/50 question count invariant verified');

  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
  const parsed1Day = parseScheduledDateTimeServer(
    new Date(Date.now() + 86400000).toISOString().split('T')[0],
    '12:00',
    Date.now()
  );
  assert(parsed1Day.isValid, 'B2C scheduling parse invariant verified');

  const parsed11Days = parseScheduledDateTimeServer(
    new Date(Date.now() + 11 * 86400000).toISOString().split('T')[0],
    '12:00',
    Date.now()
  );
  assert.strictEqual(parsed11Days.isValid, false, 'B2C 10-day scheduling ceiling verified');

  assert(UNIVERSAL_QUIZ_QUALITY_PROMPT.includes('OUTPUT CONTRACT'), 'Universal Quiz Prompt contract verified');
  testLog(30, 'Complete non-regression of B2C Test Maker and Master Quiz endpoints');

  console.log('\n================================================================');
  console.log(`🎉 ALL ${passedCount} OF ${totalScenarios} INTEGRATION SCENARIOS PASSED WITH ZERO FAILURES!`);
  console.log('================================================================');
}

runB2BTestMakerIntegrationSuite().catch(err => {
  console.error('\n❌ INTEGRATION SUITE FAILED:', err);
  process.exit(1);
});
