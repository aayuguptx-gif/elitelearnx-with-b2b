import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import { hashPassword } from '../src/utils/password';

async function runBatchIsolationSuite() {
  console.log('🧪 Starting Batch-Scoped Content Isolation Verification Suite...\n');

  const app = express();
  app.use(express.json());

  const mockSessions: Record<string, string> = {};

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`📡 Test server running at ${baseUrl}`);

  const mockDeps = {
    serverDb,
    sessions: mockSessions,
    getAuthUserId: async (req: express.Request) => {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.replace('Bearer ', '').trim();
        return mockSessions[token] || null;
      }
      return null;
    },
    isAdmin: (email: string) => email === 'admin@elitelearnx.com',
    getNotesForUser: () => [],
    recordActivity: () => {},
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => {},
    scheduleSpacedRevision: async () => {},
    generateWithProviderFallback: async () => ({ text: 'ok' }),
    handleCreateOrGenerateNote: async () => ({})
  };

  registerInstituteRoutes(app, mockDeps);

  // Setup test institute
  const testInstId = `inst-iso-test-${Date.now()}`;
  const dirUserId = `usr-dir-${Date.now()}`;
  const ayushUserId = `usr-ayush-${Date.now()}`;
  const abhayUserId = `usr-abhay-${Date.now()}`;

  const dirToken = `dir-token-${Date.now()}`;
  const ayushToken = `ayush-token-${Date.now()}`;
  const abhayToken = `abhay-token-${Date.now()}`;

  mockSessions[dirToken] = dirUserId;
  mockSessions[ayushToken] = ayushUserId;
  mockSessions[abhayToken] = abhayUserId;

  const institutes = instituteStore.getInstitutes();
  institutes.push({
    id: testInstId,
    name: 'Apex Target Academy',
    code: 'ATA01',
    ownerUserId: dirUserId,
    ownerName: 'Director Verma',
    contactEmail: `director.${Date.now()}@apex.edu`,
    contactPhone: '9876543210',
    branding: {
      instituteName: 'Apex Target Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#6337D6',
      contactEmail: `director.${Date.now()}@apex.edu`,
      whatsappNumber: '',
      address: '',
      tagline: ''
    },
    status: 'approved',
    pricing: {
      pricePerStudentPerMonthInr: 200,
      billingBasis: 'active_enrolled',
      allowStudentB2cGeneration: false,
      lowBalanceThresholdInr: 500
    },
    walletBalanceInr: 5000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setInstitutes(institutes);

  // Create Batches: NEET and JEE
  const batchNeetId = `batch-neet-${Date.now()}`;
  const batchJeeId = `batch-jee-${Date.now()}`;

  const batches = instituteStore.getBatches();
  batches.push({
    id: batchNeetId,
    instituteId: testInstId,
    name: 'Batch NEET 2026',
    description: 'Medical Entrance Batch',
    courseOrSubject: 'NEET',
    status: 'active',
    teacherIds: [],
    studentIds: [ayushUserId],
    createdByUserId: dirUserId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  batches.push({
    id: batchJeeId,
    instituteId: testInstId,
    name: 'Batch JEE 2026',
    description: 'Engineering Entrance Batch',
    courseOrSubject: 'JEE',
    status: 'active',
    teacherIds: [],
    studentIds: [abhayUserId],
    createdByUserId: dirUserId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setBatches(batches);

  // Add members: Director, Ayush (NEET), Abhay (JEE)
  const members = instituteStore.getMembers();
  members.push({
    id: `mem-dir-${Date.now()}`,
    instituteId: testInstId,
    userId: dirUserId,
    name: 'Director Verma',
    email: `director.${Date.now()}@apex.edu`,
    loginId: 'ATA01-DIR',
    role: 'institute_admin',
    status: 'active',
    batchIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  members.push({
    id: `mem-ayush-${Date.now()}`,
    instituteId: testInstId,
    userId: ayushUserId,
    name: 'Ayush',
    email: `ayush.${Date.now()}@student.apex.edu`,
    loginId: 'ATA-NEET-001',
    role: 'institute_student',
    status: 'active',
    batchIds: [batchNeetId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  members.push({
    id: `mem-abhay-${Date.now()}`,
    instituteId: testInstId,
    userId: abhayUserId,
    name: 'Abhay',
    email: `abhay.${Date.now()}@student.apex.edu`,
    loginId: 'ATA-JEE-001',
    role: 'institute_student',
    status: 'active',
    batchIds: [batchJeeId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setMembers(members);

  // Add users to serverDb
  const currentUsers = serverDb.getUsers().filter(u => ![dirUserId, ayushUserId, abhayUserId].includes(u.id));
  serverDb.setUsers([
    ...currentUsers,
    {
      id: dirUserId,
      name: 'Director Verma',
      email: `director.${Date.now()}@apex.edu`,
      role: 'user',
      plan: 'Free',
      createdAt: new Date().toISOString(),
      creditsRemaining: 10,
      signupBonusGranted: true,
      onboardingCompleted: true
    },
    {
      id: ayushUserId,
      name: 'Ayush',
      email: `ayush.${Date.now()}@student.apex.edu`,
      role: 'user',
      plan: 'Free',
      createdAt: new Date().toISOString(),
      creditsRemaining: 10,
      signupBonusGranted: true,
      onboardingCompleted: true
    },
    {
      id: abhayUserId,
      name: 'Abhay',
      email: `abhay.${Date.now()}@student.apex.edu`,
      role: 'user',
      plan: 'Free',
      createdAt: new Date().toISOString(),
      creditsRemaining: 10,
      signupBonusGranted: true,
      onboardingCompleted: true
    }
  ]);

  // Create NEET Study Note in Master Contents
  const neetNoteId = `mc-neet-note-${Date.now()}`;
  const masterContents = instituteStore.getMasterContents();
  masterContents.push({
    id: neetNoteId,
    instituteId: testInstId,
    title: 'Human Physiology: Digestion & Absorption',
    subject: 'Biology (NEET)',
    topic: 'Human Physiology',
    contentType: 'note',
    contentPayload: { notesText: '# Human Physiology Notes for NEET' },
    status: 'published',
    version: 1,
    aiGenerationCount: 1,
    versionHistory: [],
    createdByUserId: dirUserId,
    createdByName: 'Director Verma',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setMasterContents(masterContents);

  try {
    // Step 1: Assign NEET Note specifically to Batch NEET ONLY
    console.log('1️⃣ Assigning Study Note specifically to Batch NEET...');
    const assignRes = await fetch(`${baseUrl}/api/institute/${testInstId}/assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dirToken}`
      },
      body: JSON.stringify({
        masterContentId: neetNoteId,
        batchIds: [batchNeetId],
        instructions: 'Read Chapter 1 carefully for upcoming mock test.'
      })
    });
    const assignData = await assignRes.json();
    assert.strictEqual(assignRes.status, 200, `Assignment failed: ${JSON.stringify(assignData)}`);
    assert.strictEqual(assignData.success, true);
    console.log('   ✅ Note successfully assigned to Batch NEET only');

    // Step 2: Ayush (Batch NEET) opens Student Portal -> MUST see the assigned note
    console.log('\n2️⃣ Testing Ayush (Batch NEET) Student Portal View...');
    const ayushPortalRes = await fetch(`${baseUrl}/api/institute/${testInstId}/student/portal`, {
      headers: { Authorization: `Bearer ${ayushToken}` }
    });
    const ayushPortal = await ayushPortalRes.json();
    assert.strictEqual(ayushPortalRes.status, 200);
    assert.strictEqual(ayushPortal.assignedMaterials.length, 1, 'Ayush (NEET) must have 1 assigned material');
    assert.strictEqual(
      ayushPortal.assignedMaterials[0].masterContent.title,
      'Human Physiology: Digestion & Absorption'
    );
    console.log('   ✅ Ayush (Batch NEET) sees assigned NEET material correctly');

    // Step 3: Abhay (Batch JEE) opens Student Portal -> MUST NOT see NEET note (0 materials)
    console.log('\n3️⃣ Testing Abhay (Batch JEE) Student Portal View (Strict Isolation Check)...');
    const abhayPortalRes = await fetch(`${baseUrl}/api/institute/${testInstId}/student/portal`, {
      headers: { Authorization: `Bearer ${abhayToken}` }
    });
    const abhayPortal = await abhayPortalRes.json();
    assert.strictEqual(abhayPortalRes.status, 200);
    assert.strictEqual(
      abhayPortal.assignedMaterials.length,
      0,
      'Abhay (Batch JEE) must have exactly 0 materials! NEET content must NOT leak to JEE!'
    );
    console.log('   ✅ Abhay (Batch JEE) has 0 materials — Zero cross-batch leakage confirmed!');

    // Step 4: Abhay opens Dashboard -> Batch & Assignment Scoping Verification
    console.log('\n4️⃣ Testing Abhay (Batch JEE) Dashboard Scoping...');
    const abhayDashRes = await fetch(`${baseUrl}/api/institute/${testInstId}/dashboard`, {
      headers: { Authorization: `Bearer ${abhayToken}` }
    });
    const abhayDash = await abhayDashRes.json();
    assert.strictEqual(abhayDashRes.status, 200);
    assert.strictEqual(abhayDash.batches.length, 1, 'Abhay should only see his enrolled batch (JEE)');
    assert.strictEqual(abhayDash.batches[0].name, 'Batch JEE 2026');
    assert.strictEqual(abhayDash.assignments.length, 0, 'Abhay should see 0 assignments');
    assert.strictEqual(abhayDash.masterContents.length, 0, 'Abhay should see 0 master contents');
    console.log('   ✅ Abhay Dashboard is strictly scoped to Batch JEE');

    // Step 5: Now assign a JEE note to Batch JEE, and verify independent access
    console.log('\n5️⃣ Assigning JEE Physics note to Batch JEE only...');
    const jeeNoteId = `mc-jee-note-${Date.now()}`;
    const updatedMasterContents = instituteStore.getMasterContents();
    updatedMasterContents.push({
      id: jeeNoteId,
      instituteId: testInstId,
      title: 'Rotational Dynamics & Moment of Inertia',
      subject: 'Physics (JEE)',
      topic: 'Rotational Motion',
      contentType: 'note',
      contentPayload: { notesText: '# Rotational Dynamics Notes for JEE' },
      status: 'published',
      version: 1,
      aiGenerationCount: 1,
      versionHistory: [],
      createdByUserId: dirUserId,
      createdByName: 'Director Verma',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    });
    instituteStore.setMasterContents(updatedMasterContents);

    await fetch(`${baseUrl}/api/institute/${testInstId}/assignments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dirToken}`
      },
      body: JSON.stringify({
        masterContentId: jeeNoteId,
        batchIds: [batchJeeId],
        instructions: 'Solve practice problems 1 to 20.'
      })
    });

    // Check Abhay portal again: should see exactly 1 material (JEE Physics)
    const abhayUpdatedPortalRes = await fetch(`${baseUrl}/api/institute/${testInstId}/student/portal`, {
      headers: { Authorization: `Bearer ${abhayToken}` }
    });
    const abhayUpdatedPortal = await abhayUpdatedPortalRes.json();
    assert.strictEqual(abhayUpdatedPortal.assignedMaterials.length, 1);
    assert.strictEqual(
      abhayUpdatedPortal.assignedMaterials[0].masterContent.title,
      'Rotational Dynamics & Moment of Inertia'
    );
    console.log('   ✅ Abhay sees only his JEE Physics note (count = 1)');

    // Check Ayush portal again: should still see only 1 material (NEET Biology), not JEE Physics
    const ayushRecheckPortalRes = await fetch(`${baseUrl}/api/institute/${testInstId}/student/portal`, {
      headers: { Authorization: `Bearer ${ayushToken}` }
    });
    const ayushRecheckPortal = await ayushRecheckPortalRes.json();
    assert.strictEqual(ayushRecheckPortal.assignedMaterials.length, 1);
    assert.strictEqual(
      ayushRecheckPortal.assignedMaterials[0].masterContent.title,
      'Human Physiology: Digestion & Absorption'
    );
    console.log('   ✅ Ayush sees only his NEET Biology note (count = 1)');

    console.log('\n🎉 ALL BATCH-SCOPED CONTENT ISOLATION TESTS PASSED 100%!');
  } finally {
    // Clean up test fixtures
    instituteStore.deleteInstitute(testInstId);
    const cleanedUsers = serverDb.getUsers().filter(u => ![dirUserId, ayushUserId, abhayUserId].includes(u.id));
    serverDb.setUsers(cleanedUsers);
    server.close();
  }
}

runBatchIsolationSuite().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
