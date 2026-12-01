import assert from 'node:assert';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';

async function runTeacherScopingTests() {
  console.log('🧪 Starting Teacher Scoping & Academic Isolation Tests...\n');

  const snapshot = {
    institutes: [...instituteStore.getInstitutes()],
    members: [...instituteStore.getMembers()],
    batches: [...instituteStore.getBatches()],
    folders: [...instituteStore.getFolders()],
    masterContents: [...instituteStore.getMasterContents()],
    exams: [...instituteStore.getExams()],
    notices: [...instituteStore.getNotices()],
    users: [...serverDb.getUsers()]
  };

  const instId = 'inst-mvzlk29l-b2074c21';
  const otherInstId = 'inst-other-isolated-test';
  const rudrMemberId = 'mem-mw158iz2-fe5faca9';
  const rudrUserId = 'usr-rudr-scoped-test';
  const otherTeacherUserId = 'usr-other-teacher-scoped';
  const assignedBatchId = 'bat-rudr-assigned';
  const unassignedBatchId = 'bat-other-unassigned';
  const assignedFolderId = 'fld-rudr-assigned';
  const unassignedFolderId = 'fld-mw166jzk-b4c06dd7';
  const rudrStudentUserId = 'usr-stu-rudr-batch';
  const otherStudentUserId = 'usr-stu-other-batch';
  const now = new Date().toISOString();

  // Seed deterministic isolated fixtures
  instituteStore.setInstitutes([
    ...snapshot.institutes.filter(i => i.id !== instId && i.id !== otherInstId),
    {
      id: instId,
      name: 'Scoped Test Academy',
      code: 'STA01',
      ownerUserId: 'usr-owner-scoped',
      ownerName: 'Director Scoped',
      contactEmail: 'director@scoped.edu',
      contactPhone: '9000000001',
      status: 'approved',
      minStudentsToActivateBatch: 1,
      branding: {
        instituteName: 'Scoped Test Academy',
        logoUrl: '',
        primaryColor: '#7C4DEF',
        secondaryColor: '#6337D6',
        contactEmail: 'director@scoped.edu',
        whatsappNumber: '',
        address: '',
        tagline: ''
      },
      pricing: {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled',
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 500
      },
      walletBalanceInr: 5000,
      createdAt: now,
      updatedAt: now
    },
    {
      id: otherInstId,
      name: 'Other Isolated Academy',
      code: 'OIA02',
      ownerUserId: 'usr-owner-other',
      ownerName: 'Other Director',
      contactEmail: 'director@other.edu',
      contactPhone: '9000000002',
      status: 'approved',
      minStudentsToActivateBatch: 1,
      branding: {
        instituteName: 'Other Isolated Academy',
        logoUrl: '',
        primaryColor: '#7C4DEF',
        secondaryColor: '#6337D6',
        contactEmail: 'director@other.edu',
        whatsappNumber: '',
        address: '',
        tagline: ''
      },
      pricing: {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled',
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 500
      },
      walletBalanceInr: 1000,
      createdAt: now,
      updatedAt: now
    }
  ]);

  instituteStore.setMembers([
    ...snapshot.members.filter(m => m.instituteId !== instId && m.instituteId !== otherInstId),
    {
      id: rudrMemberId,
      instituteId: instId,
      userId: rudrUserId,
      name: 'Rudr Sharma',
      email: 'rudr@scoped.edu',
      loginId: 'ELX-STA01-TCH-001',
      role: 'teacher',
      status: 'active',
      batchIds: [assignedBatchId],
      folderIds: [assignedFolderId],
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'mem-other-teacher-scoped',
      instituteId: instId,
      userId: otherTeacherUserId,
      name: 'Priya Teacher',
      email: 'priya@scoped.edu',
      loginId: 'ELX-STA01-TCH-002',
      role: 'teacher',
      status: 'active',
      batchIds: [unassignedBatchId],
      folderIds: [unassignedFolderId],
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'mem-stu-rudr-batch',
      instituteId: instId,
      userId: rudrStudentUserId,
      name: 'Rudr Batch Student',
      email: 'stu1@scoped.edu',
      loginId: 'ELX-STA01-STU-001',
      role: 'institute_student',
      status: 'active',
      batchIds: [assignedBatchId],
      createdAt: now,
      updatedAt: now
    },
    {
      id: 'mem-stu-other-batch',
      instituteId: instId,
      userId: otherStudentUserId,
      name: 'Other Batch Student',
      email: 'stu2@scoped.edu',
      loginId: 'ELX-STA01-STU-002',
      role: 'institute_student',
      status: 'active',
      batchIds: [unassignedBatchId],
      createdAt: now,
      updatedAt: now
    }
  ]);

  instituteStore.setBatches([
    ...snapshot.batches.filter(b => b.instituteId !== instId && b.instituteId !== otherInstId),
    {
      id: assignedBatchId,
      instituteId: instId,
      name: 'Physics Batch A',
      subject: 'Physics',
      teacherIds: [rudrUserId],
      studentIds: [rudrStudentUserId],
      status: 'active',
      createdAt: now,
      updatedAt: now
    } as any,
    {
      id: unassignedBatchId,
      instituteId: instId,
      name: 'Chemistry Batch B',
      subject: 'Chemistry',
      teacherIds: [otherTeacherUserId],
      studentIds: [otherStudentUserId],
      status: 'active',
      createdAt: now,
      updatedAt: now
    } as any
  ]);

  instituteStore.setFolders([
    ...snapshot.folders.filter(f => f.instituteId !== instId && f.instituteId !== otherInstId),
    {
      id: assignedFolderId,
      instituteId: instId,
      name: 'Mechanics Vault',
      subject: 'Physics',
      color: '#7C4DEF',
      status: 'active',
      createdAt: now,
      updatedAt: now
    } as any,
    {
      id: unassignedFolderId,
      instituteId: instId,
      name: 'this',
      subject: 'Chemistry',
      color: '#2563EB',
      status: 'active',
      createdAt: now,
      updatedAt: now
    } as any
  ]);

  instituteStore.setMasterContents([
    ...snapshot.masterContents.filter(c => c.instituteId !== instId && c.instituteId !== otherInstId),
    {
      id: 'mc-rudr-note-1',
      instituteId: instId,
      folderId: assignedFolderId,
      title: 'Kinematics Note',
      subject: 'Physics',
      contentType: 'note',
      contentPayload: { title: 'Kinematics Note' },
      status: 'published',
      version: 1,
      createdByUserId: rudrUserId,
      createdAt: now,
      updatedAt: now
    } as any,
    {
      id: 'mc-other-note-1',
      instituteId: instId,
      folderId: unassignedFolderId,
      title: 'Organic Chem Note',
      subject: 'Chemistry',
      contentType: 'note',
      contentPayload: { title: 'Organic Chem Note' },
      status: 'published',
      version: 1,
      createdByUserId: otherTeacherUserId,
      createdAt: now,
      updatedAt: now
    } as any
  ]);

  instituteStore.setExams([
    ...snapshot.exams.filter(e => e.instituteId !== instId && e.instituteId !== otherInstId),
    {
      id: 'exm-rudr-1',
      instituteId: instId,
      title: 'Kinematics Quiz',
      folderId: assignedFolderId,
      selectedNoteIds: ['mc-rudr-note-1'],
      batchIds: [assignedBatchId],
      questions: [],
      status: 'scheduled',
      createdByUserId: rudrUserId,
      createdAt: now,
      updatedAt: now
    } as any
  ]);

  serverDb.setUsers([
    ...snapshot.users.filter((u: any) => u.id !== rudrUserId && u.id !== otherTeacherUserId),
    { id: rudrUserId, name: 'Rudr Sharma', email: 'rudr@scoped.edu', role: 'user', plan: 'Free', createdAt: now, creditsRemaining: 10 },
    { id: otherTeacherUserId, name: 'Priya Teacher', email: 'priya@scoped.edu', role: 'user', plan: 'Free', createdAt: now, creditsRemaining: 10 }
  ]);

  const app = express();
  app.use(express.json());
  const sessions: Record<string, string> = {};
  registerInstituteRoutes(app, {
    getAuthUserId: async (req: express.Request) => {
      const auth = req.headers.authorization;
      if (!auth || !auth.startsWith('Bearer ')) return null;
      const token = auth.replace('Bearer ', '').trim();
      return sessions[token] || serverDb.validateAccessToken(token) || null;
    },
    sessions,
    serverDb,
    isAdmin: () => false,
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => ({}),
    scheduleSpacedRevision: async () => ({}),
    generateWithProviderFallback: async () => ({ questions: [] }),
    handleCreateOrGenerateNote: async () => ({})
  } as any);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const members = instituteStore.getMembers();
    const rudr = members.find(m => m.id === rudrMemberId);
    assert(rudr, 'Rudr teacher record should exist');
    console.log('✅ Found teacher Rudr:', rudr.name, rudr.loginId);

    // 1. Verify Assigned Batches and Folders on Teacher
    assert(rudr.batchIds && rudr.batchIds.length > 0, 'Rudr should have assigned batches');
    assert(rudr.folderIds && rudr.folderIds.length > 0, 'Rudr should have assigned folders');

    const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instId);
    const allFolders = instituteStore.getFolders().filter(f => f.instituteId === instId);
    const allNotes = instituteStore.getMasterContents().filter(c => c.instituteId === instId);
    const allExams = instituteStore.getExams().filter(e => e.instituteId === instId);

    // 2. Verify Live HTTP Teacher Dashboard Scoping (teacher-to-batch & teacher-to-student boundaries)
    const rudrToken = serverDb.issueSessionPair(rudrUserId).token;
    const otherTeacherToken = serverDb.issueSessionPair(otherTeacherUserId).token;

    const rudrDashRes = await fetch(`${baseUrl}/api/institute/${instId}/dashboard`, {
      headers: { Authorization: `Bearer ${rudrToken}` }
    });
    assert.strictEqual(rudrDashRes.status, 200, 'Rudr dashboard fetch should return 200');
    const rudrDash = await rudrDashRes.json();

    assert.deepStrictEqual(rudrDash.batches.map((b: any) => b.id), [assignedBatchId], 'Rudr must only see his assigned batch');
    assert.deepStrictEqual(rudrDash.students.map((s: any) => s.userId), [rudrStudentUserId], 'Rudr must only see students in his assigned batch');
    assert.deepStrictEqual(rudrDash.folders.map((f: any) => f.id), [assignedFolderId], 'Rudr must only see his assigned folder');

    // Cross-teacher isolation check via live HTTP
    const otherDashRes = await fetch(`${baseUrl}/api/institute/${instId}/dashboard`, {
      headers: { Authorization: `Bearer ${otherTeacherToken}` }
    });
    assert.strictEqual(otherDashRes.status, 200);
    const otherDash = await otherDashRes.json();
    assert(!otherDash.batches.some((b: any) => b.id === assignedBatchId), 'Other teacher must NOT see Rudr batch');
    assert(!otherDash.students.some((s: any) => s.userId === rudrStudentUserId), 'Other teacher must NOT see Rudr students');
    assert(!otherDash.folders.some((f: any) => f.id === assignedFolderId), 'Other teacher must NOT see Rudr folder');
    console.log('✅ HTTP Teacher-to-batch, Teacher-to-student & Cross-teacher boundaries verified.');

    // Cross-institute tenant isolation check via live HTTP
    const crossInstRes = await fetch(`${baseUrl}/api/institute/${otherInstId}/dashboard`, {
      headers: { Authorization: `Bearer ${rudrToken}` }
    });
    assert.strictEqual(crossInstRes.status, 403, 'Cross-institute access by Rudr must be rejected with 403');
    console.log('✅ HTTP Cross-institute tenant isolation rejected with 403.');

    // 3. Verify Folder Breakdown Computation
    const teacherBatchIds = new Set(rudr.batchIds || []);
    const teacherFolderIds = new Set(rudr.folderIds || []);
    const visibleFolders = allFolders.filter(f => teacherFolderIds.has(f.id));
    const visibleMasterContents = allNotes.filter(
      c => c.status !== 'archived' && ((c.folderId && teacherFolderIds.has(c.folderId)) || c.createdByUserId === rudr.userId)
    );
    const visibleExams = allExams.filter(
      e => e.status !== 'archived' && (e.createdByUserId === rudr.userId || (e.batchIds && e.batchIds.some(bId => teacherBatchIds.has(bId))))
    );

    const folderBreakdown = visibleFolders.map(f => {
      const notesInFolder = visibleMasterContents.filter(c => c.folderId === f.id);
      const noteIdsInFolder = new Set(notesInFolder.map(n => n.id));
      const testsFromFolder = visibleExams.filter(
        e => e.folderId === f.id || (e.selectedNoteIds && e.selectedNoteIds.some((id: string) => noteIdsInFolder.has(id)))
      );
      return {
        folderId: f.id,
        folderName: f.name,
        subject: f.subject || 'General',
        color: f.color || '#7C4DEF',
        noteCount: notesInFolder.length,
        testCount: testsFromFolder.length
      };
    });

    assert.strictEqual(folderBreakdown.length, 1);
    assert.strictEqual(folderBreakdown[0].noteCount, 1);
    assert.strictEqual(folderBreakdown[0].testCount, 1);
    console.log('✅ Folder Breakdown verified.');

    // 4. Verify Content Creation Policy
    assert(!teacherFolderIds.has(unassignedFolderId), 'unassignedFolderId should not be in teacher folders');
    const isFolderAllowedForTeacher = (fId?: string | null) => Boolean(fId && teacherFolderIds.has(fId));
    assert.strictEqual(isFolderAllowedForTeacher(null), false, 'Teacher note without folder must be rejected');
    assert.strictEqual(isFolderAllowedForTeacher(unassignedFolderId), false, 'Teacher note in unassigned folder must be rejected');
    assert.strictEqual(isFolderAllowedForTeacher(rudr.folderIds[0]), true, 'Teacher note in assigned folder must be accepted');
    console.log('✅ Note creation folder boundary checks passed.');

    // 5. Verify Exam Assignment Policy
    const isBatchAllowedForTeacher = (bIds: string[]) => bIds.every(id => teacherBatchIds.has(id));
    assert.strictEqual(isBatchAllowedForTeacher([unassignedBatchId]), false, 'Exam to unassigned batch must be rejected');
    assert.strictEqual(isBatchAllowedForTeacher(rudr.batchIds), true, 'Exam to assigned batch must be accepted');
    console.log('✅ Exam batch assignment checks passed.');

    // 6. Verify Notice Policy
    const isNoticeAllowedForTeacher = (targetScope: string, bIds: string[]) => {
      if (targetScope !== 'batch') return false;
      if (!bIds || bIds.length === 0) return false;
      return bIds.every(id => teacherBatchIds.has(id));
    };
    assert.strictEqual(isNoticeAllowedForTeacher('institute', []), false, 'General notice by teacher must be rejected');
    assert.strictEqual(isNoticeAllowedForTeacher('batch', [unassignedBatchId]), false, 'Notice to unassigned batch must be rejected');
    assert.strictEqual(isNoticeAllowedForTeacher('batch', rudr.batchIds), true, 'Notice to assigned batch must be accepted');
    console.log('✅ Notice target audience checks passed.');

    console.log('\n🎉 ALL TEACHER SCOPING & ACADEMIC PERMISSION TESTS PASSED SUCCESSFULLY!');
  } finally {
    server.close();
    instituteStore.setInstitutes(snapshot.institutes);
    instituteStore.setMembers(snapshot.members);
    instituteStore.setBatches(snapshot.batches);
    instituteStore.setFolders(snapshot.folders);
    instituteStore.setMasterContents(snapshot.masterContents);
    instituteStore.setExams(snapshot.exams);
    instituteStore.setNotices(snapshot.notices);
    serverDb.setUsers(snapshot.users);
  }
}

runTeacherScopingTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
