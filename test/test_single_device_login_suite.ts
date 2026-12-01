import assert from 'assert';
import http from 'http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { registerAuthRoutes } from '../src/server/routes/authRoutes';
import { serverDb } from '../src/serverDb';
import { hashPassword } from '../src/utils/password';

async function runSingleDeviceLoginTestSuite() {
  console.log('🧪 Starting Single Device Login & Multi-Device Rejection Test Suite...\n');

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
        return serverDb.validateAccessToken(token) || null;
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

  registerAuthRoutes(app, {
    useSupabase: false,
    sessions: mockSessions,
    resolveUserIdFromToken: async (token?: string) => {
      if (!token) return null;
      return serverDb.validateAccessToken(token) || null;
    },
    getAuthUserId: async (req: any) => {
      const authHeader = req.headers?.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.replace('Bearer ', '').trim();
        return serverDb.validateAccessToken(token) || null;
      }
      return null;
    },
    ensureUserInSupabase: async () => 'test-id',
    enrichUser: async (u: any) => u,
    getSupabaseCredits: async () => ({ creditsUsed: 0, totalGranted: 10 }),
    getUserCreditSummary: async () => ({ creditsRemaining: 10, creditsUsed: 0, totalGranted: 10 })
  });

  // Setup test institute and member
  const testInstId = `inst-single-dev-${Date.now()}`;
  const dirEmail = `director.${Date.now()}@deviceguard.edu`;
  const stuLoginId = `ELX-DEV-STU-${Date.now().toString().slice(-4)}`;
  const stuPassword = 'SecureStudentPass@123';
  const stuUid = `usr-dev-${Date.now()}`;

  const institutes = instituteStore.getInstitutes();
  institutes.push({
    id: testInstId,
    name: 'Device Guard Academy',
    code: 'DGA01',
    ownerUserId: `usr-owner-${Date.now()}`,
    ownerName: 'Director Sharma',
    contactEmail: dirEmail,
    contactPhone: '9876543210',
    branding: {
      instituteName: 'Device Guard Academy',
      logoUrl: '',
      primaryColor: '#7C4DEF',
      secondaryColor: '#6337D6',
      contactEmail: dirEmail,
      whatsappNumber: '',
      address: '',
      tagline: ''
    },
    defaultStudentPassword: '',
    defaultTeacherPassword: '',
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

  // Add student member and user with hashed password
  const members = instituteStore.getMembers();
  members.push({
    id: `mem-stu-${Date.now()}`,
    instituteId: testInstId,
    userId: stuUid,
    name: 'Rohan DeviceTest',
    email: `rohan.${Date.now()}@deviceguard.edu`,
    loginId: stuLoginId,
    role: 'institute_student',
    status: 'active',
    batchIds: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  });
  instituteStore.setMembers(members);

  const users = serverDb.getUsers();
  users.push({
    id: stuUid,
    name: 'Rohan DeviceTest',
    email: `rohan.${Date.now()}@deviceguard.edu`,
    passwordHash: hashPassword(stuPassword),
    role: 'user',
    plan: 'Free',
    createdAt: new Date().toISOString(),
    creditsRemaining: 10,
    signupBonusGranted: true,
    onboardingCompleted: true
  });
  serverDb.setUsers(users);

  // Ensure any previous session for this user is clear
  serverDb.revokeUserSessions(stuUid);

  try {
    // ==============================================================
    // PART A: Testing /api/institute/login Multi-Device Enforcement
    // ==============================================================
    console.log('--- PART A: Testing /api/institute/login ---');
    console.log('1️⃣ Logging in from Device 1 via /api/institute/login...');
    const dev1LoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: stuPassword
      })
    });
    const dev1Data = await dev1LoginRes.json();
    assert.strictEqual(dev1LoginRes.status, 200, `Device 1 login should succeed: ${JSON.stringify(dev1Data)}`);
    assert.strictEqual(dev1Data.success, true);
    assert(dev1Data.token, 'Device 1 must receive an active session token');
    const dev1Token = dev1Data.token;
    console.log('   ✅ Device 1 logged in successfully. Token:', dev1Token.slice(0, 15) + '...');

    // Verify session is active in serverDb
    const activeSession = serverDb.getActiveSession(stuUid);
    assert(activeSession, 'User must have an active session in serverDb');
    assert.strictEqual(activeSession.token, dev1Token);
    console.log('   ✅ Active session verified in serverDb');

    console.log('\n2️⃣ Attempting login from Device 2 (should be DENIED)...');
    const dev2LoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: stuPassword
      })
    });
    const dev2Data = await dev2LoginRes.json();
    assert.strictEqual(dev2LoginRes.status, 403, `Device 2 login must be rejected with 403 Forbidden. Got ${dev2LoginRes.status}`);
    assert.strictEqual(dev2Data.success, false);
    assert.strictEqual(dev2Data.alreadyLoggedIn, true, 'alreadyLoggedIn flag must be true');
    assert.strictEqual(dev2Data.errorCode, 'ACCOUNT_ALREADY_LOGGED_IN');
    assert(
      dev2Data.error.includes('already logged in on another device') || dev2Data.error.includes('pehle se kisi aur device'),
      `Error message must inform user to logout from existing device: ${dev2Data.error}`
    );
    console.log('   ✅ Device 2 login DENIED with 403:');
    console.log('   📋 Message:', dev2Data.error);

    console.log('\n3️⃣ Logging out from Device 1 via /api/auth/logout...');
    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${dev1Token}`
      },
      body: JSON.stringify({ refreshToken: dev1Data.refreshToken })
    });
    assert.strictEqual(logoutRes.status, 200);

    const checkNoSession = serverDb.getActiveSession(stuUid);
    assert.strictEqual(checkNoSession, null, 'Active session must be null after logout');
    console.log('   ✅ Device 1 session successfully cleared by /api/auth/logout');

    console.log('\n4️⃣ Attempting login from Device 2 again (should now SUCCEED)...');
    const dev2SecondLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: stuPassword
      })
    });
    const dev2SecondData = await dev2SecondLoginRes.json();
    assert.strictEqual(dev2SecondLoginRes.status, 200, `Device 2 login should succeed after Device 1 logout: ${JSON.stringify(dev2SecondData)}`);
    assert.strictEqual(dev2SecondData.success, true);
    assert(dev2SecondData.token, 'Device 2 must receive a valid token');
    const dev2Token = dev2SecondData.token;
    assert.notStrictEqual(dev2Token, dev1Token, 'New token must differ from old token');
    console.log('   ✅ Device 2 logged in successfully. Token:', dev2Token.slice(0, 15) + '...');

    console.log('\n5️⃣ Now Device 1 attempts to login while Device 2 is active (MUST BE DENIED)...');
    const dev1SecondLoginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: stuPassword
      })
    });
    const dev1SecondData = await dev1SecondLoginRes.json();
    assert.strictEqual(dev1SecondLoginRes.status, 403, `Device 1 login must now be rejected with 403 Forbidden`);
    assert.strictEqual(dev1SecondData.alreadyLoggedIn, true);
    console.log('   ✅ Device 1 login DENIED because Device 2 is active');

    // ==============================================================
    // PART A2: Inactivity Auto-Recovery Test (No override button needed)
    // ==============================================================
    console.log('\n6️⃣ Simulating 16 minutes of inactivity on Device 2 (closed browser)...');
    const d2Active = serverDb.getActiveSession(stuUid);
    assert(d2Active, 'Device 2 session must exist');
    if ((serverDb as any).data.sessionMeta?.[d2Active.token]) {
      (serverDb as any).data.sessionMeta[d2Active.token].lastSeenAt = Date.now() - (16 * 60 * 1000);
      (serverDb as any).data.sessionMeta[d2Active.token].issuedAt = Date.now() - (16 * 60 * 1000);
    }
    console.log('   Now Device 1 logs in after 16 mins inactivity (SHOULD SUCCEED)...');
    const dev1AfterInactivityRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: stuLoginId,
        password: stuPassword
      })
    });
    const dev1AfterData = await dev1AfterInactivityRes.json();
    assert.strictEqual(dev1AfterInactivityRes.status, 200, `Device 1 login should succeed after inactivity window`);
    assert.strictEqual(dev1AfterData.success, true);
    console.log('   ✅ Inactivity auto-recovery passed: Device 1 logged in without permanent lockout!');

    // Clean up Device session
    serverDb.revokeUserSessions(stuUid);

    // ==============================================================
    // PART B: Testing /api/auth/login Multi-Device Enforcement
    // ==============================================================
    console.log('\n--- PART B: Testing /api/auth/login (Standard / B2C / Unified Auth) ---');
    const b2cEmail = `testuser.${Date.now()}@b2c.com`;
    const b2cPassword = 'B2cUserPassword@123';
    const b2cUid = `usr-b2c-${Date.now()}`;

    users.push({
      id: b2cUid,
      name: 'B2C Test User',
      email: b2cEmail,
      passwordHash: hashPassword(b2cPassword),
      role: 'user',
      plan: 'Free',
      createdAt: new Date().toISOString(),
      creditsRemaining: 10,
      signupBonusGranted: true,
      onboardingCompleted: true
    });
    serverDb.setUsers(users);

    console.log('1️⃣ Logging in B2C user on Device 1 via /api/auth/login...');
    const b2cDev1Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: b2cEmail, password: b2cPassword })
    });
    const b2cDev1Data = await b2cDev1Res.json();
    assert.strictEqual(b2cDev1Res.status, 200, `B2C Device 1 login failed: ${JSON.stringify(b2cDev1Data)}`);
    assert(b2cDev1Data.token, 'Must return token');
    const b2cDev1Token = b2cDev1Data.token;
    console.log('   ✅ B2C Device 1 logged in successfully. Token:', b2cDev1Token.slice(0, 15) + '...');

    console.log('2️⃣ Attempting B2C login on Device 2 while Device 1 is active (MUST BE DENIED)...');
    const b2cDev2Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: b2cEmail, password: b2cPassword })
    });
    const b2cDev2Data = await b2cDev2Res.json();
    assert.strictEqual(b2cDev2Res.status, 403, `B2C Device 2 login must be rejected with 403 Forbidden`);
    assert.strictEqual(b2cDev2Data.alreadyLoggedIn, true);
    assert.strictEqual(b2cDev2Data.errorCode, 'ACCOUNT_ALREADY_LOGGED_IN');
    console.log('   ✅ B2C Device 2 login DENIED with 403:');
    console.log('   📋 Message:', b2cDev2Data.error);

    console.log('3️⃣ Logging out B2C Device 1...');
    const b2cLogoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${b2cDev1Token}`
      },
      body: JSON.stringify({ refreshToken: b2cDev1Data.refreshToken })
    });
    assert.strictEqual(b2cLogoutRes.status, 200);
    console.log('   ✅ B2C Device 1 logged out');

    console.log('4️⃣ Logging in B2C user on Device 2 after Device 1 logout (MUST SUCCEED)...');
    const b2cDev2SecondRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: b2cEmail, password: b2cPassword })
    });
    const b2cDev2SecondData = await b2cDev2SecondRes.json();
    assert.strictEqual(b2cDev2SecondRes.status, 200, `B2C Device 2 login should now succeed`);
    assert(b2cDev2SecondData.token);
    console.log('   ✅ B2C Device 2 logged in successfully after Device 1 logout!');

    console.log('\n🎉 ALL SINGLE DEVICE LOGIN & LOGOUT ENFORCEMENT TESTS PASSED 100%!\n');
  } finally {
    server.close();
  }
}

runSingleDeviceLoginTestSuite().catch((err) => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});
