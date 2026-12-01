import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';

async function runB2bApprovalWorkflowSuite() {
  console.log('🧪 Starting B2B Institute Registration Approval & Rejection Workflow Test Suite...\n');

  // Setup express test server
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
    isAdmin: (email: string) => email === 'superadmin@elitelearnx.com',
    getNotesForUser: () => [],
    recordActivity: () => {},
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => {},
    scheduleSpacedRevision: async () => {},
    generateWithProviderFallback: async () => ({ text: 'ok' }),
    handleCreateOrGenerateNote: async () => ({})
  };

  registerInstituteRoutes(app, mockDeps);

  // Users
  const superAdminId = 'super-admin-root';
  const directorAId = 'director-pending-user';
  const directorBId = 'director-reject-user';

  const initialUsers = [
    {
      id: superAdminId,
      email: 'superadmin@elitelearnx.com',
      name: 'Platform Super Admin',
      role: 'admin'
    },
    {
      id: directorAId,
      email: 'owner@resolearn.com',
      name: 'Reso Director',
      role: 'user'
    },
    {
      id: directorBId,
      email: 'owner@fakeacademy.com',
      name: 'Fake Academy Director',
      role: 'user'
    }
  ];

  serverDb.getUsers = () => initialUsers as any;
  mockSessions['token-super-admin'] = superAdminId;
  mockSessions['token-director-a'] = directorAId;
  mockSessions['token-director-b'] = directorBId;

  // Backup existing data so test does not destroy real institutes
  const originalInstitutes = instituteStore.getInstitutes();
  const originalMembers = instituteStore.getMembers();

  try {
    // ------------------------------------------------------------------------
    // TEST 1: Register Institute A -> Must have status 'pending' and isVerified false
    // ------------------------------------------------------------------------
    console.log('Test 1: New B2B Institute Registration default status...');
    const testCodeA = `RESO${Math.floor(100 + Math.random() * 899)}`;
    const regRes = await fetch(`${baseUrl}/api/institute/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer token-director-a'
      },
      body: JSON.stringify({
        instituteName: `ResoLearn Premier Institute ${Date.now()}`,
        instituteCode: testCodeA,
        ownerName: 'Reso Director',
        contactEmail: `owner.${Date.now()}@resolearn.com`,
        contactPhone: '+91 9876543210',
        password: 'Password@123'
      })
    });

    const regData = await regRes.json();
    assert.strictEqual(regData.success, true, 'Registration must succeed');
    assert.strictEqual(regData.institute.status, 'pending', 'Newly registered institute status must be "pending"');
    assert.strictEqual(regData.institute.isVerified, false, 'Newly registered institute isVerified must be false');
    assert.strictEqual(regData.institute.onboardingCompleted, false, 'Newly registered institute onboardingCompleted must be false');
    assert.ok(regData.institute.submittedAt, 'submittedAt timestamp must be recorded');
    console.log('✅ PASS: Registered institute has status="pending", isVerified=false, and submittedAt recorded.');

    const instAId = regData.institute.id;

    // ------------------------------------------------------------------------
    // TEST 2: Director submits Onboarding profile while pending
    // ------------------------------------------------------------------------
    console.log('\nTest 2: Director submits onboarding configuration while pending...');
    const onboardRes = await fetch(`${baseUrl}/api/institute/${instAId}/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer token-director-a'
      },
      body: JSON.stringify({
        instituteName: 'ResoLearn Premier Institute',
        institutionType: 'Coaching Institute',
        designation: 'Managing Director',
        studentCountRange: '500–1000',
        teacherCountRange: '10–25',
        learningGoals: ['Board Exam Preparation', 'Competitive JEE/NEET Prep'],
        interestedAiTools: ['AI Notes', 'Quiz Maker', 'Mind Maps'],
        brandColor: '#7C4DEF',
        tagline: 'Leading Coaching Center'
      })
    });
    const onboardData = await onboardRes.json();
    assert.strictEqual(onboardData.success, true, 'Onboarding must be allowed during pending registration');
    assert.strictEqual(onboardData.institute.onboardingCompleted, true);
    assert.strictEqual(onboardData.institute.status, 'pending', 'Institute must remain pending after onboarding');
    console.log('✅ PASS: Onboarding profile submitted successfully while pending review.');

    // ------------------------------------------------------------------------
    // TEST 3: Institute Director attempts to access dashboard -> 403 Forbidden with INSTITUTE_PENDING_APPROVAL
    // ------------------------------------------------------------------------
    console.log('\nTest 3: Direct dashboard access blocked while pending review...');
    const dashRes = await fetch(`${baseUrl}/api/institute/${instAId}/dashboard`, {
      headers: { 'Authorization': 'Bearer token-director-a' }
    });
    assert.strictEqual(dashRes.status, 403, 'Pending institute dashboard access must return HTTP 403');
    const dashErr = await dashRes.json();
    assert.strictEqual(dashErr.error, 'INSTITUTE_PENDING_APPROVAL', 'Error code must be INSTITUTE_PENDING_APPROVAL');
    assert.strictEqual(dashErr.status, 'pending', 'Status in error payload must be pending');
    console.log('✅ PASS: Director blocked with 403 and INSTITUTE_PENDING_APPROVAL payload.');

    // ------------------------------------------------------------------------
    // TEST 3: Super Admin Metrics reflect pending institutes count
    // ------------------------------------------------------------------------
    console.log('\nTest 3: Super Admin metrics reflect pending review count...');
    const summaryRes = await fetch(`${baseUrl}/api/platform/institutes`, {
      headers: { 'Authorization': 'Bearer token-super-admin' }
    });
    const summaryData = await summaryRes.json();
    assert.strictEqual(summaryData.success, true);
    assert.strictEqual(summaryData.metrics.pendingInstitutes, 1, 'Metrics must show 1 pending institute');
    console.log('✅ PASS: Super Admin metrics show pendingInstitutes=1.');

    // ------------------------------------------------------------------------
    // TEST 4: Super Admin Approves Institute A
    // ------------------------------------------------------------------------
    console.log('\nTest 4: Super Admin approves Institute A...');
    const approveRes = await fetch(`${baseUrl}/api/platform/institutes/${instAId}/approve`, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer token-super-admin' }
    });
    const approveData = await approveRes.json();
    assert.strictEqual(approveData.success, true, 'Approval must succeed');
    assert.strictEqual(approveData.institute.status, 'approved', 'Status must now be approved');
    assert.strictEqual(approveData.institute.isVerified, true, 'isVerified must now be true');
    assert.ok(approveData.institute.approvedAt, 'approvedAt timestamp must be recorded');
    console.log('✅ PASS: Institute A approved, verified, and approvedAt set.');

    // ------------------------------------------------------------------------
    // TEST 5: Director A can now access full dashboard without 403
    // ------------------------------------------------------------------------
    console.log('\nTest 5: Director A accesses dashboard after approval...');
    const unlockedDashRes = await fetch(`${baseUrl}/api/institute/${instAId}/dashboard`, {
      headers: { 'Authorization': 'Bearer token-director-a' }
    });
    assert.strictEqual(unlockedDashRes.status, 200, 'Approved institute dashboard must return 200 OK');
    const unlockedDash = await unlockedDashRes.json();
    assert.strictEqual(unlockedDash.success, true);
    assert.strictEqual(unlockedDash.institute.status, 'approved');
    console.log('✅ PASS: Director A successfully accesses dashboard after approval.');

    // ------------------------------------------------------------------------
    // TEST 6: Register Institute B and Super Admin Rejects it with Reason
    // ------------------------------------------------------------------------
    console.log('\nTest 6: Register Institute B and Super Admin Rejects with Reason...');
    const testCodeB = `FAKE${Math.floor(100 + Math.random() * 899)}`;
    const regBRes = await fetch(`${baseUrl}/api/institute/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer token-director-b'
      },
      body: JSON.stringify({
        instituteName: `Suspicious Fake Academy ${Date.now()}`,
        instituteCode: testCodeB,
        ownerName: 'Fake Director',
        contactEmail: `owner.${Date.now()}@fakeacademy.com`,
        contactPhone: '+91 9111111111',
        password: 'Password@123'
      })
    });
    const regBData = await regBRes.json();
    const instBId = regBData.institute.id;

    const rejectRes = await fetch(`${baseUrl}/api/platform/institutes/${instBId}/reject`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer token-super-admin'
      },
      body: JSON.stringify({
        reason: 'Could not verify physical coaching center address and registration documentation.'
      })
    });
    const rejectData = await rejectRes.json();
    assert.strictEqual(rejectData.success, true, 'Rejection must succeed');
    assert.strictEqual(rejectData.institute.status, 'rejected', 'Status must be rejected');
    assert.strictEqual(rejectData.institute.rejectionReason, 'Could not verify physical coaching center address and registration documentation.');
    console.log('✅ PASS: Super admin rejected Institute B with custom audit remark.');

    // ------------------------------------------------------------------------
    // TEST 7: Director B attempts to access dashboard -> 403 with INSTITUTE_REJECTED
    // ------------------------------------------------------------------------
    console.log('\nTest 7: Director B blocked with rejection remark...');
    const rejectedDashRes = await fetch(`${baseUrl}/api/institute/${instBId}/dashboard`, {
      headers: { 'Authorization': 'Bearer token-director-b' }
    });
    assert.strictEqual(rejectedDashRes.status, 403, 'Rejected institute access must return 403');
    const rejectedDash = await rejectedDashRes.json();
    assert.strictEqual(rejectedDash.error, 'INSTITUTE_REJECTED');
    assert.strictEqual(rejectedDash.status, 'rejected');
    assert.strictEqual(rejectedDash.rejectionReason, 'Could not verify physical coaching center address and registration documentation.');
    console.log('✅ PASS: Director B receives 403 with INSTITUTE_REJECTED and rejection remark.');

    console.log('\n🎉 ALL 7 TESTS IN B2B APPROVAL WORKFLOW PASSED SUCCESFULLY!\n');
  } finally {
    instituteStore.setInstitutes(originalInstitutes);
    instituteStore.setMembers(originalMembers);
    server.close();
  }
}

runB2bApprovalWorkflowSuite().catch((err) => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
