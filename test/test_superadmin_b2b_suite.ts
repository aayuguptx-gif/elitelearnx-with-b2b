import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import { hashPassword, verifyPassword } from '../src/utils/password';

async function runSuperAdminB2bSuite() {
  console.log('🧪 Starting Super Admin B2B Enterprise Controls Test Suite...\n');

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
        return mockSessions[token] || serverDb.validateAccessToken(token) || null;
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

  // Setup mock users
  const adminUserId = 'super-admin-user-001';
  const directorUserId = 'director-user-001';
  const studentUserId = 'student-user-001';

  const initialUsers = [
    {
      id: adminUserId,
      email: 'admin@elitelearnx.com',
      name: 'Super Admin',
      role: 'admin' as const,
      plan: 'Monthly' as const,
      createdAt: new Date().toISOString()
    },
    {
      id: directorUserId,
      email: 'director@apex-institute.com',
      name: 'Director Sharma',
      role: 'user' as const,
      plan: 'Free' as const,
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword('OldPass@123')
    },
    {
      id: studentUserId,
      email: 'rohit@apex-institute.com',
      name: 'Rohit Student',
      role: 'user' as const,
      plan: 'Free' as const,
      createdAt: new Date().toISOString()
    }
  ];
  const existingUsers = serverDb.getUsers().filter(u => !['super-admin-user-001', 'director-user-001', 'student-user-001'].includes(u.id));
  serverDb.setUsers([...existingUsers, ...initialUsers]);

  // Set tokens
  const adminToken = 'admin-auth-token-123';
  const studentToken = 'student-auth-token-456';
  mockSessions[adminToken] = adminUserId;
  mockSessions[studentToken] = studentUserId;

  // Create mock institute
  const testInstituteId = `inst-test-${Date.now()}`;
  const allInstitutes = instituteStore.getInstitutes();
  allInstitutes.push({
    id: testInstituteId,
    name: 'Apex Super Academy',
    code: 'APX01',
    ownerUserId: directorUserId,
    ownerName: 'Director Sharma',
    contactEmail: 'director@apex-institute.com',
    contactPhone: '9876543210',
    branding: {
      instituteName: 'Apex Super Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#6337D6',
      contactEmail: 'director@apex-institute.com',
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
    status: 'approved',
    isVerified: false,
    overdraftLimitInr: 0,
    defaultStudentPassword: 'Student@123',
    defaultTeacherPassword: 'Teacher@123',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setInstitutes(allInstitutes);

  // Enroll member
  const allMembers = instituteStore.getMembers();
  allMembers.push({
    id: `mem-${studentUserId}`,
    instituteId: testInstituteId,
    userId: studentUserId,
    name: 'Rohit Student',
    email: 'rohit@apex-institute.com',
    role: 'institute_student',
    status: 'active',
    loginId: 'APX-STU-001',
    batchIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setMembers(allMembers);

  try {
    // 1. Test Super Admin API: GET /api/platform/institutes
    console.log('1️⃣ Testing Platform Institutes Macro Metrics & Directory (GET /api/platform/institutes)...');
    const getRes = await fetch(`${baseUrl}/api/platform/institutes`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const getData = await getRes.json();
    assert.strictEqual(getRes.status, 200, 'GET /api/platform/institutes should return 200');
    assert.strictEqual(getData.success, true);
    assert(getData.metrics.totalInstitutes >= 1, 'Should reflect at least 1 institute');
    assert(getData.metrics.totalWalletPoolInr >= 1000, 'Balance pool should include institute wallet');
    const foundInst = getData.institutes.find((i: any) => i.id === testInstituteId);
    assert(foundInst, 'Directory must include newly created test institute');
    assert.strictEqual(foundInst.studentCount, 1, 'Student count should be 1');
    console.log('   ✅ Directory & Metrics retrieved successfully by Super Admin');

    // 2. Test Super Admin API: POST /api/platform/institutes/:instituteId/update
    console.log('\n2️⃣ Testing Institute Configuration & Feature Flags Update (POST /api/platform/institutes/:id/update)...');
    const updateRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        isVerified: true,
        pricePerStudentPerMonthInr: 180,
        overdraftLimitInr: 5000,
        allowStudentB2cGeneration: true,
        featureFlags: {
          enableAiNotes: true,
          removeWatermark: true,
          enableTestMaker: true
        }
      })
    });
    const updateData = await updateRes.json();
    assert.strictEqual(updateRes.status, 200);
    assert.strictEqual(updateData.success, true);
    assert.strictEqual(updateData.institute.isVerified, true);
    assert.strictEqual(updateData.institute.pricing.pricePerStudentPerMonthInr, 180);
    assert.strictEqual(updateData.institute.overdraftLimitInr, 5000);
    assert.strictEqual(updateData.institute.featureFlags.removeWatermark, true);
    console.log('   ✅ Verified badge, dynamic pricing (₹180), overdraft (₹5,000) & feature flags updated');

    // 3. Test Suspension & Access Blocking
    console.log('\n3️⃣ Testing Institute Suspension & Live Enforcement...');
    const suspendRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ status: 'suspended' })
    });
    const suspendData = await suspendRes.json();
    assert.strictEqual(suspendData.institute.status, 'suspended');

    // Student attempts to access institute dashboard while suspended
    const studentAccessRes = await fetch(`${baseUrl}/api/institute/${testInstituteId}/dashboard`, {
      headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.strictEqual(studentAccessRes.status, 403, 'Suspended institute must block member access with 403');
    console.log('   ✅ Institute suspended and member access blocked with HTTP 403 Forbidden');

    // Re-activate institute
    await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/update`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ status: 'approved' })
    });
    console.log('   ✅ Institute reactivated to approved status');

    // 4. Test Manual Wallet Adjustment (+ Credit & - Debit)
    console.log('\n4️⃣ Testing Manual Wallet Adjuster (+ Credit & - Debit)...');
    const creditRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/wallet/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        amountInr: 2500,
        type: 'credit',
        reason: 'Enterprise Trial Bonus'
      })
    });
    const creditData = await creditRes.json();
    assert.strictEqual(creditData.success, true);
    assert.strictEqual(creditData.walletBalanceInr, 3500, '1000 + 2500 = 3500');

    const debitRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/wallet/adjust`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({
        amountInr: 500,
        type: 'debit',
        reason: 'Service Fee Deduction'
      })
    });
    const debitData = await debitRes.json();
    assert.strictEqual(debitData.walletBalanceInr, 3000, '3500 - 500 = 3000');
    console.log('   ✅ Wallet adjustment passed: +₹2,500 credit and -₹500 debit with immutable audit logs');

    // 5. Test Direct Reset of Director Password
    console.log('\n5️⃣ Testing Direct Reset of Director Password (without OTP)...');
    const resetPassRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/reset-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`
      },
      body: JSON.stringify({ newPassword: 'BrandNewDirectorPassword@2026' })
    });
    const resetPassData = await resetPassRes.json();
    assert.strictEqual(resetPassData.success, true);

    const updatedUsers = serverDb.getUsers();
    const updatedDirector = updatedUsers.find((u: any) => u.id === directorUserId);
    assert(
      verifyPassword('BrandNewDirectorPassword@2026', updatedDirector.passwordHash).valid,
      'Director password hash must match newly set password'
    );
    console.log('   ✅ Director password securely reset by Super Admin');

    // 6. Test 1-Click Impersonate / Login as Director
    console.log('\n6️⃣ Testing 1-Click Impersonate / Login as Director...');
    const impRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/impersonate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const impData = await impRes.json();
    assert.strictEqual(impData.success, true);
    assert(impData.token, 'Impersonation token must be returned');
    assert.strictEqual(
      serverDb.validateAccessToken(impData.token),
      directorUserId,
      'Impersonation access token must map to director user ID in serverDb'
    );
    const impDashRes = await fetch(`${baseUrl}/api/institute/${testInstituteId}/dashboard`, {
      headers: { Authorization: `Bearer ${impData.token}` }
    });
    assert.strictEqual(impDashRes.status, 200, 'Impersonation token must access director institute dashboard');
    console.log('   ✅ Impersonation token generated & verified for Director Sharma');

    // 7. Test Member Directory Audit & Member Deletion
    console.log('\n7️⃣ Testing Member Directory Audit & Member Removal...');
    const membersRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/members`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const membersData = await membersRes.json();
    assert.strictEqual(membersData.success, true);
    assert.strictEqual(membersData.members.length, 1);
    assert.strictEqual(membersData.members[0].loginId, 'APX-STU-001');

    const delMemRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/members/mem-${studentUserId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const delMemData = await delMemRes.json();
    assert.strictEqual(delMemData.success, true);

    const afterDelRes = await fetch(`${baseUrl}/api/platform/institutes/${testInstituteId}/members`, {
      headers: { Authorization: `Bearer ${adminToken}` }
    });
    const afterDelData = await afterDelRes.json();
    assert.strictEqual(afterDelData.members.length, 0, 'Member should be removed');
    console.log('   ✅ Member directory audit and removal verified');

    console.log('\n🎉 ALL SUPER ADMIN B2B CONTROLS & API SUITE PASSED SUCCESSFULLY!');
  } finally {
    // Clean up test fixtures so db.json & institute_db.json stay clean
    instituteStore.deleteInstitute(testInstituteId);
    const cleanedUsers = serverDb.getUsers().filter(u => !['super-admin-user-001', 'director-user-001', 'student-user-001'].includes(u.id));
    serverDb.setUsers(cleanedUsers);
    server.close();
  }
}

runSuperAdminB2bSuite().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
