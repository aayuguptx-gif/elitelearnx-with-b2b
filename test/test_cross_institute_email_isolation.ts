import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { serverDb } from '../src/serverDb';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { hashPassword } from '../src/utils/password';

async function runCrossInstituteEmailIsolationTests() {
  console.log('🧪 Starting End-to-End Cross-Institute Email Isolation & Login Security Suite...\n');

  const app = express();
  app.use(express.json());

  const sessions: Record<string, string> = {};
  const mockDeps = {
    getAuthUserId: async (req: any) => {
      const header = req.headers.authorization;
      if (!header || !header.startsWith('Bearer ')) return null;
      const token = header.slice(7);
      return sessions[token] || serverDb.getSession(token) || null;
    },
    serverDb,
    sessions,
    isAdmin: (email: string) => email === 'platform.admin@elitelearnx.local',
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => ({}),
    scheduleSpacedRevision: async () => ({}),
    generateWithProviderFallback: async () => ({ questions: [] }),
    handleCreateOrGenerateNote: async () => ({})
  };

  registerInstituteRoutes(app, mockDeps);

  const server = http.createServer(app);
  await new Promise<void>(resolve => server.listen(0, resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  console.log(`📡 Test server running at ${baseUrl}`);

  try {
    const nowIso = new Date().toISOString();
    const timestamp = Date.now();

    // 1. Setup Institute A ("EliteLearnX") and Institute B ("Akash")
    const instAId = `inst-elx-${timestamp}`;
    const instBId = `inst-aka-${timestamp}`;

    const adminAUserId = `adm-elx-${timestamp}`;
    const adminBUserId = `adm-aka-${timestamp}`;

    const adminAToken = `token-adm-a-${timestamp}`;
    const adminBToken = `token-adm-b-${timestamp}`;

    sessions[adminAToken] = adminAUserId;
    sessions[adminBToken] = adminBUserId;

    const userAdminA = {
      id: adminAUserId,
      name: 'Admin EliteLearnX',
      email: `admin.elx.${timestamp}@test.local`,
      passwordHash: hashPassword('AdminPass@123'),
      role: 'user' as const,
      plan: 'Monthly' as const,
      createdAt: nowIso
    };
    const userAdminB = {
      id: adminBUserId,
      name: 'Admin Akash',
      email: `admin.aka.${timestamp}@test.local`,
      passwordHash: hashPassword('AdminPass@123'),
      role: 'user' as const,
      plan: 'Monthly' as const,
      createdAt: nowIso
    };
    serverDb.setUsers([...serverDb.getUsers(), userAdminA, userAdminB]);

    const codeA = `EA${String(timestamp).slice(-3)}`;
    const codeB = `EB${String(timestamp).slice(-3)}`;

    const instA = {
      id: instAId,
      name: 'EliteLearnX Institute',
      code: codeA,
      ownerUserId: adminAUserId,
      ownerName: 'Admin EliteLearnX',
      contactEmail: userAdminA.email,
      contactPhone: '9876543210',
      branding: {
        instituteName: 'EliteLearnX Institute',
        logoUrl: '',
        primaryColor: '#7C4DEF',
        secondaryColor: '#6337D6',
        contactEmail: userAdminA.email,
        whatsappNumber: '',
        address: '',
        tagline: ''
      },
      walletBalanceInr: 50000,
      pricing: {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled' as const,
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 1000
      },
      status: 'approved' as const,
      defaultTeacherPassword: 'Teacher@123',
      defaultStudentPassword: 'Student@123',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    const instB = {
      id: instBId,
      name: 'Akash Institute',
      code: codeB,
      ownerUserId: adminBUserId,
      ownerName: 'Admin Akash',
      contactEmail: userAdminB.email,
      contactPhone: '9876543211',
      branding: {
        instituteName: 'Akash Institute',
        logoUrl: '',
        primaryColor: '#7C4DEF',
        secondaryColor: '#6337D6',
        contactEmail: userAdminB.email,
        whatsappNumber: '',
        address: '',
        tagline: ''
      },
      walletBalanceInr: 50000,
      pricing: {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled' as const,
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 1000
      },
      status: 'approved' as const,
      defaultTeacherPassword: 'Teacher@123',
      defaultStudentPassword: 'Student@123',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    instituteStore.setInstitutes([...instituteStore.getInstitutes(), instA, instB]);

    // Batches
    const batchA = {
      id: `bat-elx-${timestamp}`,
      instituteId: instAId,
      name: 'Batch ELX Physics',
      description: 'ELX Physics',
      courseOrSubject: 'Physics',
      teacherIds: [],
      studentIds: [],
      status: 'active' as const,
      createdByUserId: adminAUserId,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    const batchB = {
      id: `bat-aka-${timestamp}`,
      instituteId: instBId,
      name: 'Batch AKA Chemistry',
      description: 'AKA Chemistry',
      courseOrSubject: 'Chemistry',
      teacherIds: [],
      studentIds: [],
      status: 'active' as const,
      createdByUserId: adminBUserId,
      createdAt: nowIso,
      updatedAt: nowIso
    };
    instituteStore.setBatches([...instituteStore.getBatches(), batchA, batchB]);

    // =========================================================================
    // STEP 1: EliteLearnX Admin adds a teacher with email xyz@mail.com
    // =========================================================================
    console.log('\n--- Step 1: EliteLearnX Admin adds teacher (xyz@mail.com, pass: 123456) ---');
    const teacherEmail = `teacher.xyz.${timestamp}@mail.com`;
    const resTeacherA = await fetch(`${baseUrl}/api/institute/${instAId}/teachers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAToken}`
      },
      body: JSON.stringify({
        name: 'Teacher ELX',
        email: teacherEmail,
        initialPassword: 'PasswordELX1234',
        batchIds: [batchA.id]
      })
    });
    const dataTeacherA = await resTeacherA.json();
    assert.strictEqual(resTeacherA.status, 200, `Teacher creation in EliteLearnX failed: ${JSON.stringify(dataTeacherA)}`);
    assert(dataTeacherA.success, 'Teacher A should be created successfully');
    console.log('✅ EliteLearnX Teacher created successfully:', dataTeacherA.teacher.loginId, dataTeacherA.teacher.email);

    // =========================================================================
    // STEP 2: Akash Admin attempts to add a teacher with the SAME email (xyz@mail.com)
    // MUST BE REJECTED WITH 400!
    // =========================================================================
    console.log('\n--- Step 2: Akash Admin attempts to add teacher with same email (Must Be Rejected) ---');
    const resTeacherBCollision = await fetch(`${baseUrl}/api/institute/${instBId}/teachers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminBToken}`
      },
      body: JSON.stringify({
        name: 'Teacher Akash',
        email: teacherEmail, // Same email!
        initialPassword: 'PasswordAKA1234',
        batchIds: [batchB.id]
      })
    });
    const dataTeacherBCollision = await resTeacherBCollision.json();
    assert.strictEqual(resTeacherBCollision.status, 400, 'Colliding teacher creation must return 400 Bad Request');
    assert.strictEqual(dataTeacherBCollision.success, false);
    assert(
      dataTeacherBCollision.error.includes('already registered with "EliteLearnX Institute"'),
      `Error message should reference EliteLearnX Institute, got: ${dataTeacherBCollision.error}`
    );
    console.log('✅ Akash teacher creation with duplicate email rejected with error:', dataTeacherBCollision.error);

    // =========================================================================
    // STEP 3: Verify EliteLearnX teacher's password was NOT overwritten
    // =========================================================================
    console.log('\n--- Step 3: Verify EliteLearnX teacher credentials intact ---');
    const resLoginELX = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: teacherEmail,
        password: 'PasswordELX1234'
      })
    });
    const dataLoginELX = await resLoginELX.json();
    assert.strictEqual(resLoginELX.status, 200, 'EliteLearnX teacher login must succeed with original password');
    assert.strictEqual(dataLoginELX.member.instituteId, instAId, 'Login must strictly route to EliteLearnX Institute');
    console.log('✅ EliteLearnX teacher login succeeded and routed exclusively to EliteLearnX Institute');

    // Trying to login with Akash's password on ELX teacher must FAIL
    const resLoginELXWrongPass = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: teacherEmail,
        password: 'PasswordAKA1234'
      })
    });
    assert.strictEqual(resLoginELXWrongPass.status, 401, 'Login with wrong password must fail');
    console.log('✅ Attempt to use Akash password against EliteLearnX teacher rejected (401 Unauthorized)');

    // =========================================================================
    // STEP 4: Akash Admin adds teacher with unique email
    // =========================================================================
    console.log('\n--- Step 4: Akash Admin adds teacher with a unique email ---');
    const teacherAkashEmail = `teacher.akash.${timestamp}@mail.com`;
    const resTeacherBAccepted = await fetch(`${baseUrl}/api/institute/${instBId}/teachers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminBToken}`
      },
      body: JSON.stringify({
        name: 'Teacher Akash Genuine',
        email: teacherAkashEmail,
        initialPassword: 'PasswordAKA1234',
        batchIds: [batchB.id]
      })
    });
    const dataTeacherBAccepted = await resTeacherBAccepted.json();
    assert.strictEqual(resTeacherBAccepted.status, 200, 'Akash teacher with unique email must be created');
    console.log('✅ Akash teacher created successfully:', dataTeacherBAccepted.teacher.loginId, dataTeacherBAccepted.teacher.email);

    // =========================================================================
    // STEP 5: Akash teacher logs in via email -> Routes strictly to Akash
    // =========================================================================
    console.log('\n--- Step 5: Akash teacher signs in via email ---');
    const resLoginAKA = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: teacherAkashEmail,
        password: 'PasswordAKA1234'
      })
    });
    const dataLoginAKA = await resLoginAKA.json();
    assert.strictEqual(resLoginAKA.status, 200, 'Akash teacher login must succeed');
    assert.strictEqual(dataLoginAKA.member.instituteId, instBId, 'Login must strictly route to Akash Institute');
    console.log('✅ Akash teacher login routed strictly to Akash Institute');

    // =========================================================================
    // STEP 6: Both teachers log in via their unique Institute Login IDs
    // =========================================================================
    console.log('\n--- Step 6: Verify Login ID resolution for both teachers ---');
    const resLoginIdA = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: dataTeacherA.teacher.loginId,
        password: 'PasswordELX1234'
      })
    });
    const dataLoginIdA = await resLoginIdA.json();
    assert.strictEqual(dataLoginIdA.member.instituteId, instAId, 'Login ID A must route to Institute A');

    const resLoginIdB = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: dataTeacherBAccepted.teacher.loginId,
        password: 'PasswordAKA1234'
      })
    });
    const dataLoginIdB = await resLoginIdB.json();
    assert.strictEqual(dataLoginIdB.member.instituteId, instBId, 'Login ID B must route to Institute B');
    console.log('✅ Both teachers logged in successfully using their unique Institute Login IDs');

    // =========================================================================
    // STEP 7: Student Cross-Institute Duplicate Email Rejection
    // =========================================================================
    console.log('\n--- Step 7: Verify Student Duplicate Email Rejection across Institutes ---');
    const studentSharedEmail = `student.shared.${timestamp}@test.local`;
    const resStuA = await fetch(`${baseUrl}/api/institute/${instAId}/students`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminAToken}`
      },
      body: JSON.stringify({
        name: 'Student Elite',
        email: studentSharedEmail,
        batchIds: [batchA.id],
        planDurationMonths: 3
      })
    });
    const dataStuA = await resStuA.json();
    assert.strictEqual(resStuA.status, 200, 'Student in Institute A should be created');
    console.log('✅ Student created in EliteLearnX Institute:', dataStuA.student.loginId);

    // Try creating student with same email in Akash Institute
    const resStuB = await fetch(`${baseUrl}/api/institute/${instBId}/students`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminBToken}`
      },
      body: JSON.stringify({
        name: 'Student Akash',
        email: studentSharedEmail,
        batchIds: [batchB.id],
        planDurationMonths: 3
      })
    });
    const dataStuB = await resStuB.json();
    assert.strictEqual(resStuB.status, 400, 'Duplicate student email in another institute must be rejected');
    assert(dataStuB.error.includes('already registered with "EliteLearnX Institute"'));
    console.log('✅ Duplicate student email rejected with error:', dataStuB.error);

    console.log('\n🎉 ALL CROSS-INSTITUTE EMAIL ISOLATION & LOGIN TESTS PASSED SUCCESSFULLY! 🎉\n');
  } finally {
    server.close();
  }
}

runCrossInstituteEmailIsolationTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
