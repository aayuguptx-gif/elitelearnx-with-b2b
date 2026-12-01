import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import { hashPassword } from '../src/utils/password';

async function runLoginVerificationSuite() {
  console.log('🧪 Starting Login Verification & Auto-Healing Test Suite...\n');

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
    isAdmin: (email: string) => email === 'ayusheditz63@gmail.com' || email === 'admin@elitelearnx.com',
    getNotesForUser: () => [],
    recordActivity: () => {},
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => {},
    scheduleSpacedRevision: async () => {},
    generateWithProviderFallback: async () => ({ text: 'ok' }),
    handleCreateOrGenerateNote: async () => ({})
  };

  registerInstituteRoutes(app, mockDeps);

  // Setup test institute with default passwords
  const testInstId = `inst-login-test-${Date.now()}`;
  const dirEmail = `director.${Date.now()}@logintest.edu`;
  const stuLoginId = `ELX-TEST-STU-${Date.now().toString().slice(-4)}`;
  const tchLoginId = `ELX-TEST-TCH-${Date.now().toString().slice(-4)}`;

  const institutes = instituteStore.getInstitutes();
  institutes.push({
    id: testInstId,
    name: 'Login Test Academy',
    code: 'LTA01',
    ownerUserId: `usr-owner-${Date.now()}`,
    ownerName: 'Director Verma',
    contactEmail: dirEmail,
    contactPhone: '9876543210',
    branding: {
      instituteName: 'Login Test Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#6337D6',
      contactEmail: dirEmail,
      whatsappNumber: '',
      address: '',
      tagline: ''
    },
    defaultStudentPassword: 'CustomStudent@2026',
    defaultTeacherPassword: 'CustomTeacher@2026',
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

  // Add student and teacher members WITHOUT pre-creating them in serverDb (testing Auto-Healing)
  const members = instituteStore.getMembers();
  const testStuMemberId = `mem-stu-${Date.now()}`;
  const testTchMemberId = `mem-tch-${Date.now()}`;

  members.push({
    id: testStuMemberId,
    instituteId: testInstId,
    userId: `usr-missing-stu-${Date.now()}`,
    name: 'Aarav Student',
    email: `aarav.${Date.now()}@logintest.edu`,
    loginId: stuLoginId,
    role: 'institute_student',
    status: 'active',
    batchIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });

  members.push({
    id: testTchMemberId,
    instituteId: testInstId,
    userId: `usr-missing-tch-${Date.now()}`,
    name: 'Prof. Anjali Teacher',
    email: `anjali.${Date.now()}@logintest.edu`,
    loginId: tchLoginId,
    role: 'teacher',
    status: 'active',
    batchIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setMembers(members);

  try {
    // 1. Test Student Login with Login ID + Default Password (and Auto-Healing)
    console.log('1️⃣ Testing Student Login with Institute Default Password & Auto-Healing...');
    const stuLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: 'CustomStudent@2026'
      })
    });
    const stuData = await stuLoginRes.json();
    assert.strictEqual(stuLoginRes.status, 200, `Student login failed: ${JSON.stringify(stuData)}`);
    assert.strictEqual(stuData.success, true);
    assert(stuData.token, 'Token must be issued');
    assert.strictEqual(stuData.user.name, 'Aarav Student');
    console.log('   ✅ Student logged in successfully using Institute Default Password (Auto-healed user)');

    // 2. Test Teacher Login with Login ID + Default Teacher Password
    console.log('\n2️⃣ Testing Teacher Login with Institute Default Password...');
    const tchLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: tchLoginId,
        password: 'CustomTeacher@2026'
      })
    });
    const tchData = await tchLoginRes.json();
    assert.strictEqual(tchLoginRes.status, 200, `Teacher login failed: ${JSON.stringify(tchData)}`);
    assert.strictEqual(tchData.success, true);
    assert.strictEqual(tchData.user.name, 'Prof. Anjali Teacher');
    console.log('   ✅ Teacher logged in successfully using Institute Default Password');

    // 3. Test Director Login via Institute Login Route (P0-4: unhashed accounts must NOT adopt arbitrary passwords)
    console.log('\n3️⃣ Testing Director Login Security & Valid Hash Verification...');
    const blockedDirRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: dirEmail,
        password: 'DirectorPassword@123'
      })
    });
    assert.strictEqual(
      blockedDirRes.status,
      401,
      'Unhashed director account must NOT adopt arbitrary password on login'
    );

    const existingUsers = serverDb.getUsers();
    const dirUser = existingUsers.find((u: any) => u.email?.toLowerCase() === dirEmail.toLowerCase());
    assert(dirUser, 'Director user should exist in serverDb');
    dirUser.passwordHash = hashPassword('DirectorPassword@123');
    serverDb.setUsers(existingUsers);

    const wrongDirRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: dirEmail,
        password: 'WrongDirectorPassword@999'
      })
    });
    assert.strictEqual(wrongDirRes.status, 401, 'Wrong director password must be rejected');

    const dirLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: dirEmail,
        password: 'DirectorPassword@123'
      })
    });
    const dirData = await dirLoginRes.json();
    assert.strictEqual(dirLoginRes.status, 200, `Director login failed: ${JSON.stringify(dirData)}`);
    assert.strictEqual(dirData.success, true);
    assert.strictEqual(dirData.user.name, 'Director Verma');
    assert(serverDb.validateAccessToken(dirData.token), 'Director token must validate in serverDb');
    console.log('   ✅ Director arbitrary adoption rejected (401) & verified hash login succeeded');

    // 4. Test Super Admin Login (ayusheditz63@gmail.com) with strict hash verification
    console.log('\n4️⃣ Testing Super Admin Login (ayusheditz63@gmail.com)...');
    const adminUsers = serverDb.getUsers();
    let adminUser = adminUsers.find((u: any) => u.email?.toLowerCase() === 'ayusheditz63@gmail.com');
    const seededAdmin = !adminUser;
    const prevAdminHash = adminUser?.passwordHash;
    if (!adminUser) {
      adminUser = {
        id: 'admin-id',
        name: 'Ayush Admin',
        email: 'ayusheditz63@gmail.com',
        role: 'admin' as any,
        plan: 'Lifetime' as any,
        createdAt: new Date().toISOString(),
        creditsRemaining: 500,
        signupBonusGranted: true,
        onboardingCompleted: true
      };
      adminUsers.push(adminUser);
    }
    adminUser.passwordHash = hashPassword('MySecurePassword@123');
    serverDb.setUsers(adminUsers);
    serverDb.revokeUserSessions(adminUser.id);

    const wrongAdminRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: 'ayusheditz63@gmail.com',
        password: 'WrongAdminPassword'
      })
    });
    assert.strictEqual(wrongAdminRes.status, 401, 'Wrong admin password must be rejected');

    const adminLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: 'ayusheditz63@gmail.com',
        password: 'MySecurePassword@123'
      })
    });
    const adminData = await adminLoginRes.json();
    assert.strictEqual(adminLoginRes.status, 200, `Super Admin login failed: ${JSON.stringify(adminData)}`);
    assert.strictEqual(adminData.success, true);
    assert.strictEqual(adminData.user.role, 'admin');
    console.log('   ✅ Super Admin wrong password rejected (401) & valid credentials succeeded');

    if (seededAdmin) {
      serverDb.setUsers(serverDb.getUsers().filter((u: any) => u.id !== 'admin-id'));
    } else if (adminUser) {
      adminUser.passwordHash = prevAdminHash;
      serverDb.setUsers(serverDb.getUsers());
    }

    console.log('\n🎉 ALL LOGIN & AUTO-HEALING TESTS PASSED SUCCESSFULLY!');
  } finally {
    // Clean up test data
    instituteStore.deleteInstitute(testInstId);
    server.close();
  }
}

runLoginVerificationSuite().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
