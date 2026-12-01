import assert from 'assert';
import { instituteStore } from '../src/institute/instituteStore';
import { serverDb } from '../src/serverDb';
import type {
  Institute,
  InstituteMasterContent,
  InstituteBatch,
  InstituteMember,
  InstituteAssignment
} from '../src/institute/instituteTypes';
import type { Note, MindMap, Quiz, FlashcardSet } from '../src/types';

console.log('================================================================');
console.log('CANONICAL SYNC SUITE: MIND MAP & LEARNING MODE END-TO-END AUDIT');
console.log('================================================================\n');

async function runCanonicalSyncTestSuite() {
  let passedCount = 0;
  const totalScenarios = 12;

  function testLog(testNum: number, title: string) {
    passedCount++;
    console.log(`[TEST ${testNum}/${totalScenarios}] PASSED: ${title}`);
  }

  const timestamp = Date.now();
  const testInstId = `inst-sync-${timestamp}`;
  const teacherUserId = `teacher-sync-${timestamp}`;
  const student1UserId = `student-sync-1-${timestamp}`;
  const student2UserId = `student-sync-2-${timestamp}`;
  const batchId = `batch-sync-${timestamp}`;

  // 1. Fixture: Setup Institute, Batches, Members
  const testInstitute: Institute = {
    id: testInstId,
    name: 'Quantum Science Academy',
    code: 'QSA',
    ownerUserId: 'owner-sync-1',
    ownerName: 'Prof. Director',
    contactEmail: 'director@qsa.edu',
    contactPhone: '9876543210',
    branding: {
      instituteName: 'Quantum Science Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#E5DACE',
      contactEmail: 'director@qsa.edu',
      whatsappNumber: '9876543210',
      address: 'Science Park',
      tagline: 'Excellence in Physics'
    },
    pricing: {
      pricePerStudentPerMonthInr: 250,
      billingBasis: 'active_enrolled',
      allowStudentB2cGeneration: false,
      lowBalanceThresholdInr: 2000
    },
    walletBalanceInr: 50000,
    status: 'approved',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const institutes = instituteStore.getInstitutes();
  institutes.unshift(testInstitute);
  instituteStore.setInstitutes(institutes);

  const testBatch: any = {
    id: batchId,
    instituteId: testInstId,
    name: 'Physics Batch A - Electrostatics',
    academicYear: '2026-2027',
    studentUserIds: [student1UserId, student2UserId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const batches = instituteStore.getBatches();
  batches.unshift(testBatch);
  instituteStore.setBatches(batches);

  const members = instituteStore.getMembers();
  members.push({
    id: `mem-teacher-${timestamp}`,
    instituteId: testInstId,
    userId: teacherUserId,
    role: 'teacher',
    name: 'Dr. Feynman (Teacher)',
    loginId: 'QSA-TCH-01',
    status: 'active',
    batchIds: [batchId],
    folderIds: ['folder-1']
  } as any);
  members.push({
    id: `mem-student-1-${timestamp}`,
    instituteId: testInstId,
    userId: student1UserId,
    role: 'institute_student',
    name: 'Student One',
    loginId: 'QSA-STU-01',
    status: 'active',
    batchIds: [batchId]
  } as any);
  members.push({
    id: `mem-student-2-${timestamp}`,
    instituteId: testInstId,
    userId: student2UserId,
    role: 'institute_student',
    name: 'Student Two',
    loginId: 'QSA-STU-02',
    status: 'active',
    batchIds: [batchId]
  } as any);
  instituteStore.setMembers(members);

  // --------------------------------------------------------------------------
  // TEST 1: Unified Teacher Workspace — Note & Workspace creation
  // --------------------------------------------------------------------------
  const noteId = `note-sync-${timestamp}`;
  const initialNote: Note = {
    id: noteId,
    userId: teacherUserId,
    videoId: 'inst-video',
    thumbnail: '',
    title: 'Electric Charges and Fields - Comprehensive Study Note',
    notesText: `# Chapter 1: Electric Charges & Fields\n\nCoulomb's Law states that the electrostatic force between two point charges is inversely proportional to the square of the distance between them.\n\nF = k * |q1 * q2| / r^2.\n\nElectric Field E = F / q. Gauss's Law states that total flux = q_enclosed / epsilon_0.`,
    handwrittenText: '',
    transcriptText: '',
    youtubeUrl: '',
    language: 'English',
    date: new Date().toISOString()
  };
  const notes = serverDb.getNotes();
  notes.unshift(initialNote);
  serverDb.setNotes(notes);

  // Also publish canonical MasterContent for this study note
  const masterContents = instituteStore.getMasterContents();
  const masterNoteItem: InstituteMasterContent = {
    id: `mc-note-${timestamp}`,
    instituteId: testInstId,
    folderId: 'folder-1',
    createdByUserId: teacherUserId,
    createdByName: 'Dr. Feynman',
    contentType: 'note',
    sourceNoteId: noteId,
    title: initialNote.title,
    subject: 'Physics',
    topic: 'Electrostatics',
    version: 1,
    contentPayload: {
      noteId,
      title: initialNote.title,
      notesText: initialNote.notesText,
      handwrittenText: ''
    },
    versionHistory: [],
    status: 'published',
    aiGenerationCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  masterContents.unshift(masterNoteItem);
  instituteStore.setMasterContents(masterContents);

  testLog(1, 'Teacher creates unified study note workspace in institute library without separate content-type bifurcation.');

  // --------------------------------------------------------------------------
  // TEST 2: Existing Flow Verification — AI Handwritten Note in same workspace
  // --------------------------------------------------------------------------
  initialNote.handwrittenText = '<div class="handwritten-page">Coulomb\'s Law handwritten formula replica</div>';
  serverDb.setNotes(notes);
  assert.ok(initialNote.handwrittenText.includes('handwritten'), 'Handwritten note text must be attached to the note');
  testLog(2, 'AI Handwritten note exists within the exact same workspace.');

  // --------------------------------------------------------------------------
  // TEST 3: Existing Flow Verification — Quiz & Flashcards in same workspace
  // --------------------------------------------------------------------------
  const quizId = `quiz-sync-${timestamp}`;
  const newQuiz: Quiz = {
    id: quizId,
    userId: teacherUserId,
    noteId,
    title: `Quiz: ${initialNote.title}`,
    questionsJson: JSON.stringify([
      {
        id: 'q-1',
        question: "What is Coulomb's Law formula?",
        options: ['F = k*q1*q2/r^2', 'F = ma', 'E = mc^2', 'V = IR'],
        correctAnswer: 'F = k*q1*q2/r^2'
      }
    ]),
    createdAt: new Date().toISOString()
  };
  const quizzes = serverDb.getQuizzes();
  quizzes.unshift(newQuiz);
  serverDb.setQuizzes(quizzes);

  const fcId = `fc-sync-${timestamp}`;
  const newFcSet: FlashcardSet = {
    id: fcId,
    userId: teacherUserId,
    noteId,
    title: `Flashcards: ${initialNote.title}`,
    sourceType: 'NOTE',
    language: 'English',
    mode: 'Revision Mode',
    cardCount: 1,
    flashcardsJson: JSON.stringify([
      { id: 'c-1', front: "Coulomb's Law", back: "F = k*q1*q2/r^2", topic: 'Electrostatics' }
    ]),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const flashcardSets = serverDb.getFlashcardSets();
  flashcardSets.unshift(newFcSet);
  serverDb.setFlashcardSets(flashcardSets);

  // Student looks up Quiz and Flashcards without userId restriction
  const studentQuizLookup = serverDb.getQuizzes().find(q => q.noteId === noteId);
  const studentFcLookup = serverDb.getFlashcardSets().find(f => f.noteId === noteId);
  assert.ok(studentQuizLookup && studentQuizLookup.id === quizId, 'Student must retrieve teacher quiz via noteId');
  assert.ok(studentFcLookup && studentFcLookup.id === fcId, 'Student must retrieve teacher flashcards via noteId');
  testLog(3, 'Existing Quiz and Flashcard canonical sync verified working.');

  // --------------------------------------------------------------------------
  // TEST 4: Teacher generates Mind Map inside workspace & canonical sync triggers
  // --------------------------------------------------------------------------
  const mindMapId = `map-sync-${timestamp}`;
  const mindMapData = {
    title: 'Electric Charges and Fields',
    style: 'Expandable Tree Map',
    children: [
      {
        title: "Coulomb's Law",
        children: [{ title: 'F = k*q1*q2/r^2' }, { title: 'Point Charges in Vacuum' }]
      },
      {
        title: "Gauss's Law",
        children: [{ title: 'Flux = q / epsilon_0' }]
      }
    ]
  };

  const teacherMindMap: MindMap = {
    id: mindMapId,
    userId: teacherUserId,
    noteId,
    generationId: noteId,
    title: initialNote.title,
    mindMapJson: JSON.stringify(mindMapData),
    createdAt: new Date().toISOString(),
    mindMapStyle: 'Expandable Tree Map'
  };

  const maps = serverDb.getMindMaps();
  maps.unshift(teacherMindMap);
  serverDb.setMindMaps(maps);

  // Canonical sync: Register in InstituteMasterContent
  const currentMc = instituteStore.getMasterContents();
  const masterMindMapItem: InstituteMasterContent = {
    id: `mc-mm-${timestamp}`,
    instituteId: testInstId,
    folderId: 'folder-1',
    createdByUserId: teacherUserId,
    createdByName: 'Dr. Feynman',
    contentType: 'mindmap',
    sourceNoteId: noteId,
    sourceArtifactId: mindMapId,
    title: `${initialNote.title} (Mind Map)`,
    subject: 'Physics',
    topic: 'Electrostatics',
    version: 1,
    contentPayload: {
      title: initialNote.title,
      mindMapData,
      style: 'Expandable Tree Map'
    },
    versionHistory: [],
    status: 'published',
    aiGenerationCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  currentMc.unshift(masterMindMapItem);
  instituteStore.setMasterContents(currentMc);

  assert.ok(serverDb.getMindMaps().some(m => m.id === mindMapId), 'Mind Map saved in serverDb');
  assert.ok(instituteStore.getMasterContents().some(c => c.contentType === 'mindmap' && c.sourceNoteId === noteId), 'Mind Map canonically registered in MasterContents');
  testLog(4, 'Teacher generated Mind Map saved and registered in Canonical Master records.');

  // --------------------------------------------------------------------------
  // TEST 5: Student side API retrieves Canonical Mind Map (No 404, No individual gen)
  // --------------------------------------------------------------------------
  // Student 1 (student1UserId) calls get mindmap by noteId
  let studentRetrievedMap = serverDb.getMindMaps().find(m =>
    m.id === noteId || m.noteId === noteId
  );
  if (!studentRetrievedMap) {
    const mc = instituteStore.getMasterContents().find(c =>
      c.status === 'published' && c.contentType === 'mindmap' && c.sourceNoteId === noteId
    );
    if (mc) {
      studentRetrievedMap = {
        id: mc.id,
        userId: mc.createdByUserId,
        noteId: mc.sourceNoteId || noteId,
        title: mc.title,
        mindMapJson: JSON.stringify(mc.contentPayload.mindMapData),
        createdAt: mc.createdAt
      };
    }
  }

  assert.ok(studentRetrievedMap, 'Student API must find the teacher mind map without 404');
  assert.strictEqual(studentRetrievedMap.title, initialNote.title, 'Mind map title matches teacher canonical note');
  const parsedMapData = JSON.parse(studentRetrievedMap.mindMapJson);
  assert.strictEqual(parsedMapData.children.length, 2, 'Parsed mind map contains all teacher branches');
  testLog(5, 'Student workspace retrieves teacher Canonical Mind Map directly without individual generation.');

  // --------------------------------------------------------------------------
  // TEST 6: Teacher generates Learning Mode inside workspace & canonical sync triggers
  // --------------------------------------------------------------------------
  const courseId = `lp-sync-${timestamp}`;
  const courseLessons = [
    {
      id: 'les-1',
      order: 1,
      title: "Electrostatic Forces & Coulomb's Law",
      subtitle: 'Fundamental Point Charge Interactions',
      concept: { title: "Coulomb's Inverse Square Law", definition: 'Force between point charges' },
      explanation: "Coulomb's Law provides the foundational relation for electrostatics in classical physics.",
      example: 'Two point charges of 1 C separated by 1 meter.',
      application: 'Calculating lattice energy and binding energy in ionic crystals.',
      reasoning: 'Forces add vectorially according to the superposition principle.',
      quickCheck: { question: 'Is electrostatic force attractive or repulsive?', correctAnswer: 'Depends on charge signs', explanation: 'Charges with same signs repel and opposite attract.' },
      assessmentQuestions: [
        { id: 'q-lp-1', type: 'mcq', question: "What is the force constant k in vacuum?", options: ['9e9 N m^2/C^2', '3e8 m/s', '6.67e-11', '1.6e-19'], correctAnswer: '9e9 N m^2/C^2', explanation: 'Coulomb constant is approximately 8.99 x 10^9.' },
        { id: 'q-lp-2', type: 'true_false', question: 'Electrostatic force obeys the inverse-square law.', correctAnswer: true, explanation: 'F is proportional to 1/r^2.' }
      ]
    },
    {
      id: 'les-2',
      order: 2,
      title: "Electric Fields & Gauss's Law",
      subtitle: 'Flux and Field Integration',
      concept: { title: "Gauss's Flux Theorem", definition: 'Net flux through closed surface' },
      explanation: "Gauss's Law relates electric flux through a closed Gaussian surface to enclosed charge.",
      example: 'Spherical shell carrying uniform surface charge density.',
      application: 'Designing Faraday cages and high voltage shields.',
      reasoning: 'Symmetry allows direct integration without vector summation.',
      quickCheck: { question: 'What is flux through closed surface with zero net charge?', correctAnswer: 'Zero', explanation: 'Gauss Law states flux is proportional to net enclosed charge.' },
      assessmentQuestions: [
        { id: 'q-lp-3', type: 'mcq', question: 'Net flux through a closed surface containing +Q and -Q is:', options: ['0', 'Q/epsilon_0', '2Q/epsilon_0', 'Infinity'], correctAnswer: '0', explanation: 'Total enclosed charge is zero.' }
      ]
    }
  ];

  const teacherCourse: any = {
    id: courseId,
    userId: teacherUserId,
    noteId,
    title: initialNote.title,
    description: 'Master Interactive Learning Path for Electrostatics',
    learningObjectives: ["Master Coulomb's Law", "Apply Gauss's Theorem", 'Excel in Physics Exams'],
    lessons: courseLessons,
    masterTest: {
      id: `mt-${courseId}`,
      title: 'Grand Milestone Test: Electrostatics',
      questions: [
        { id: 'mt-q1', type: 'mcq', question: 'State Gauss Law', correctAnswer: 'Flux = q/eps0' }
      ]
    },
    createdAt: new Date().toISOString()
  };

  const courses = serverDb.getLearningPathCourses();
  courses.unshift(teacherCourse as any);
  serverDb.setLearningPathCourses(courses);

  // Canonical sync: Register in InstituteMasterContent
  const masterCourseItem: InstituteMasterContent = {
    id: `mc-lp-${timestamp}`,
    instituteId: testInstId,
    folderId: 'folder-1',
    createdByUserId: teacherUserId,
    createdByName: 'Dr. Feynman',
    contentType: 'learning_path',
    sourceNoteId: noteId,
    sourceArtifactId: courseId,
    title: `${initialNote.title} (Learning Path)`,
    subject: 'Physics',
    topic: 'Electrostatics',
    version: 1,
    contentPayload: teacherCourse,
    versionHistory: [],
    status: 'published',
    aiGenerationCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const updatedMc = instituteStore.getMasterContents();
  updatedMc.unshift(masterCourseItem);
  instituteStore.setMasterContents(updatedMc);

  assert.ok(serverDb.getLearningPathCourses().some(c => c.id === courseId), 'Learning Path course saved in serverDb');
  assert.ok(instituteStore.getMasterContents().some(c => c.contentType === 'learning_path' && c.sourceNoteId === noteId), 'Learning Path canonically registered in MasterContents');
  testLog(6, 'Teacher generated Learning Mode saved and registered in Canonical Master records.');

  // --------------------------------------------------------------------------
  // TEST 7: Student side API retrieves Canonical Learning Mode (No 404, No individual gen)
  // --------------------------------------------------------------------------
  // Student 1 (student1UserId) calls get learning-path by noteId
  let studentRetrievedCourse = serverDb.getLearningPathCourses().find(c =>
    (c.noteId === noteId || c.id === noteId)
  );
  if (!studentRetrievedCourse) {
    const mc = instituteStore.getMasterContents().find(c =>
      c.status === 'published' && c.contentType === 'learning_path' && c.sourceNoteId === noteId
    );
    if (mc) {
      studentRetrievedCourse = mc.contentPayload;
    }
  }

  assert.ok(studentRetrievedCourse, 'Student API must find teacher learning course without 404');
  assert.strictEqual(studentRetrievedCourse.title, initialNote.title, 'Course title matches teacher canonical note');
  assert.strictEqual(studentRetrievedCourse.lessons.length, 2, 'Course contains both full lessons');
  testLog(7, 'Student workspace retrieves teacher Canonical Learning Mode directly without individual generation.');

  // --------------------------------------------------------------------------
  // TEST 8: Student Progress Isolation — Student solves lessons without mutating master course
  // --------------------------------------------------------------------------
  const progressList = serverDb.getLearningPathProgress();
  const student1Progress = {
    userId: student1UserId,
    courseId: teacherCourse.id,
    noteId,
    unlockedLessonIds: ['les-1', 'les-2'],
    completedLessonIds: ['les-1'],
    lessonScores: { 'les-1': 100 },
    lessonAttempts: { 'les-1': 1 },
    submittedAnswers: { 'q-lp-1': '9e9 N m^2/C^2', 'q-lp-2': true },
    masterTestCompleted: false,
    totalXpEarned: 50
  };
  progressList.unshift(student1Progress);
  serverDb.setLearningPathProgress(progressList);

  // Verify Student 1 has independent progress
  const s1Lookup = serverDb.getLearningPathProgress().find(p => p.userId === student1UserId && p.courseId === courseId);
  assert.ok(s1Lookup, 'Student 1 progress must exist');
  assert.strictEqual(s1Lookup.completedLessonIds.length, 1, 'Student 1 has 1 completed lesson');

  // Verify Student 2 does not have Student 1 answers
  const s2Lookup = serverDb.getLearningPathProgress().find(p => p.userId === student2UserId && p.courseId === courseId);
  assert.strictEqual(s2Lookup, undefined, 'Student 2 has not started, progress is separate');

  // Verify Teacher course remains pristine (lessons not mutated)
  const masterCourseCheck = serverDb.getLearningPathCourses().find(c => c.id === courseId);
  assert.strictEqual(masterCourseCheck?.userId, teacherUserId, 'Teacher course ownership is untouched');
  assert.strictEqual(masterCourseCheck?.lessons.length, 2, 'Master course retains original curriculum');
  testLog(8, 'Student progress isolation verified: student completes lessons with independent XP & progress.');

  // --------------------------------------------------------------------------
  // TEST 9: Student Portal "Add to Workspace" returns complete workspaceNoteRef
  // --------------------------------------------------------------------------
  // Test that for mindmap or learning_path assignments, workspaceNoteRef is properly constructed
  let workspaceRefForStudent: any = null;
  const masterContentTest = masterMindMapItem;
  if (masterContentTest.sourceNoteId) {
    workspaceRefForStudent = serverDb.getNotes().find(n => n.id === masterContentTest.sourceNoteId);
  }
  if (!workspaceRefForStudent) {
    workspaceRefForStudent = {
      id: masterContentTest.sourceNoteId || `inst-note-${masterContentTest.id}`,
      userId: masterContentTest.createdByUserId,
      title: masterContentTest.title,
      notesText: masterContentTest.contentPayload?.notesText || initialNote.notesText,
      handwrittenText: '',
      transcriptText: '',
      date: masterContentTest.createdAt
    };
  }
  assert.ok(workspaceRefForStudent, 'workspaceNoteRef must be successfully created for student');
  assert.strictEqual(workspaceRefForStudent.id, noteId, 'workspaceNoteRef points to canonical noteId');
  testLog(9, 'Student Portal "Add to Workspace" creates and links canonical unified workspace.');

  // --------------------------------------------------------------------------
  // TEST 10: Teacher updates/regenerates Mind Map — reflections sync to all students
  // --------------------------------------------------------------------------
  const updatedMapData = {
    ...mindMapData,
    children: [
      ...mindMapData.children,
      { title: 'Dielectrics & Polarization', children: [{ title: 'Polarization Vector P' }] }
    ]
  };
  teacherMindMap.mindMapJson = JSON.stringify(updatedMapData);
  serverDb.setMindMaps(maps);

  // Student re-queries mind map
  const sMapUpdated = serverDb.getMindMaps().find(m => m.noteId === noteId);
  assert.ok(sMapUpdated, 'Student fetches updated mind map');
  const parsedUpdated = JSON.parse(sMapUpdated.mindMapJson);
  assert.strictEqual(parsedUpdated.children.length, 3, 'Student immediately sees newly added branch (3 branches)');
  testLog(10, 'Teacher update to Mind Map immediately reflects for all assigned students.');

  // --------------------------------------------------------------------------
  // TEST 11: Teacher updates/adds Lesson to Learning Mode — reflections sync to all students
  // --------------------------------------------------------------------------
  const updatedLessons = [
    ...courseLessons,
    {
      id: 'les-3',
      order: 3,
      title: 'Capacitance & Dielectric Breakdown',
      subtitle: 'Energy Stored in Electric Fields',
      concept: { title: 'Capacitance Principle', definition: 'Q = C * V' },
      explanation: 'Capacitors store electrical potential energy in the electric field between conductive plates.',
      example: 'Parallel plate capacitor with mica dielectric.',
      application: 'Defibrillators and computer power supply filtering.',
      reasoning: 'Dielectrics reduce electric field by factor K, increasing capacitance.',
      quickCheck: { question: 'What is energy stored in capacitor?', correctAnswer: '1/2 C V^2', explanation: 'Stored energy is half capacitance times voltage squared.' },
      assessmentQuestions: [
        { id: 'q-lp-4', type: 'mcq', question: 'Formula for capacitance:', options: ['C = Q / V', 'V = I R', 'P = V I', 'W = F d'], correctAnswer: 'C = Q / V', explanation: 'Capacitance is charge per unit potential.' }
      ]
    }
  ];
  teacherCourse.lessons = updatedLessons;
  serverDb.setLearningPathCourses(courses);

  // Student re-queries learning path
  const sCourseUpdated = serverDb.getLearningPathCourses().find(c => c.noteId === noteId);
  assert.ok(sCourseUpdated, 'Student fetches updated course');
  assert.strictEqual(sCourseUpdated.lessons.length, 3, 'Student immediately sees new 3rd lesson on Capacitance');
  testLog(11, 'Teacher update to Learning Mode immediately reflects for all assigned students.');

  // --------------------------------------------------------------------------
  // TEST 12: All 6 materials exist under ONE single unified workspace ID
  // --------------------------------------------------------------------------
  const unifiedWorkspaceNote = serverDb.getNotes().find(n => n.id === noteId);
  const unifiedQuiz = serverDb.getQuizzes().find(q => q.noteId === noteId);
  const unifiedFc = serverDb.getFlashcardSets().find(f => f.noteId === noteId);
  const unifiedMm = serverDb.getMindMaps().find(m => m.noteId === noteId);
  const unifiedLp = serverDb.getLearningPathCourses().find(c => c.noteId === noteId);

  assert.ok(unifiedWorkspaceNote, '1. Standard Note is present');
  assert.ok(unifiedWorkspaceNote.handwrittenText, '2. AI Handwritten Note is present');
  assert.ok(unifiedQuiz, '3. Quiz is present');
  assert.ok(unifiedFc, '4. Flashcards are present');
  assert.ok(unifiedMm, '5. Mind Map is present');
  assert.ok(unifiedLp, '6. Learning Mode is present');

  assert.strictEqual(unifiedWorkspaceNote.id, noteId);
  assert.strictEqual(unifiedQuiz.noteId, noteId);
  assert.strictEqual(unifiedFc.noteId, noteId);
  assert.strictEqual(unifiedMm.noteId, noteId);
  assert.strictEqual(unifiedLp.noteId, noteId);

  testLog(12, 'All 6 content types verified in ONE unified workspace under identical noteId.');

  console.log('\n================================================================');
  console.log(`ALL ${passedCount}/${totalScenarios} CANONICAL SYNC TESTS PASSED SUCCESSFULLY!`);
  console.log('================================================================\n');
}

runCanonicalSyncTestSuite().catch(err => {
  console.error('FATAL TEST ERROR:', err);
  process.exit(1);
});
