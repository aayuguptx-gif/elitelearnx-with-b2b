import assert from 'node:assert';
import http from 'node:http';
import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { serverDb } from '../src/serverDb';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';

async function runInstituteOnboardingTests() {
  console.log('🧪 Starting Institute B2B Onboarding Flow & Branding Verification Tests...\n');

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
    const timestamp = Date.now();
    const instCode = `OB${String(timestamp).slice(-4)}`;

    // 1. Step 1: Account Creation via Registration Form
    console.log('--- Step 1: Submit Institute Registration Form ---');
    const resReg = await fetch(`${baseUrl}/api/institute/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instituteName: 'Apex Resonance Academy',
        instituteCode: instCode,
        ownerName: 'Dr. Ramesh Sharma',
        contactEmail: `director.onboarding.${timestamp}@apex.edu`,
        contactPhone: '9876543210',
        tagline: 'Excellence in JEE & NEET Preparation',
        password: 'Password@123',
        initialWalletTopupInr: 5000
      })
    });

    const dataReg = await resReg.json();
    assert.strictEqual(resReg.status, 200, `Registration failed: ${JSON.stringify(dataReg)}`);
    assert(dataReg.success, 'Registration should be successful');
    assert(dataReg.institute, 'Should return created institute');
    assert.strictEqual(dataReg.institute.onboardingCompleted, false, 'New institute should have onboardingCompleted=false');
    console.log('✅ Institute successfully registered with onboardingCompleted=false:', dataReg.institute.id);

    const token = dataReg.token;
    assert(token, 'Should return auth token');
    const instId = dataReg.institute.id;

    // 2. Step 2: Complete the 8 Questions + 3 Branding Questions Onboarding
    console.log('\n--- Step 2: Submit 8 Questions + 3 Branding Fields Onboarding ---');
    const resOnboarding = await fetch(`${baseUrl}/api/institute/${instId}/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        instituteName: 'Apex Resonance Academy',
        institutionType: 'Coaching Institute',
        designation: 'Director',
        studentCountRange: '500–1,000',
        teacherCountRange: '26–50',
        learningGoals: [
          'Improve student academic performance',
          'Personalized AI-powered learning',
          'Better examination and assessment'
        ],
        interestedAiTools: [
          'AI Notes',
          'AI Handwritten Notes',
          'AI Quiz',
          'Master Quiz'
        ],
        discoverySource: 'College / Institute Recommendation',
        // 3 Branding fields
        brandColor: '#2563EB', // Royal Blue customized by user
        tagline: 'Empowering Champions for JEE & NEET with AI',
        logoUrl: 'https://cdn.example.com/apex-resonance-logo.png'
      })
    });

    const dataOnboarding = await resOnboarding.json();
    assert.strictEqual(resOnboarding.status, 200, `Onboarding failed: ${JSON.stringify(dataOnboarding)}`);
    assert(dataOnboarding.success, 'Onboarding submission should succeed');
    assert(dataOnboarding.institute, 'Should return updated institute');
    console.log('✅ Onboarding response received successfully');

    // 3. Step 3: Verify Persistence & Branding in Store
    console.log('\n--- Step 3: Verify Persistence in Store & Dashboard ---');
    const updatedInst = instituteStore.getInstitutes().find(i => i.id === instId);
    assert(updatedInst, 'Institute must exist in store');
    assert.strictEqual(updatedInst.onboardingCompleted, true, 'onboardingCompleted must be set to true');

    // Check Branding Fields
    assert.strictEqual(updatedInst.branding.primaryColor, '#2563EB', 'Brand color must be updated to #2563EB');
    assert.strictEqual(
      updatedInst.branding.tagline,
      'Empowering Champions for JEE & NEET with AI',
      'Tagline must be updated'
    );
    assert.strictEqual(
      updatedInst.branding.logoUrl,
      'https://cdn.example.com/apex-resonance-logo.png',
      'Logo URL must be updated'
    );
    console.log('✅ Branding attributes verified:', {
      primaryColor: updatedInst.branding.primaryColor,
      tagline: updatedInst.branding.tagline,
      logoUrl: updatedInst.branding.logoUrl
    });

    // Check 8 Onboarding Question Answers
    assert(updatedInst.onboarding, 'Onboarding data must exist');
    assert.strictEqual(updatedInst.onboarding.institutionType, 'Coaching Institute');
    assert.strictEqual(updatedInst.onboarding.designation, 'Director');
    assert.strictEqual(updatedInst.onboarding.studentCountRange, '500–1,000');
    assert.strictEqual(updatedInst.onboarding.teacherCountRange, '26–50');
    assert.deepStrictEqual(updatedInst.onboarding.learningGoals, [
      'Improve student academic performance',
      'Personalized AI-powered learning',
      'Better examination and assessment'
    ]);
    assert.deepStrictEqual(updatedInst.onboarding.interestedAiTools, [
      'AI Notes',
      'AI Handwritten Notes',
      'AI Quiz',
      'Master Quiz'
    ]);
    assert.strictEqual(updatedInst.onboarding.discoverySource, 'College / Institute Recommendation');
    console.log('✅ All 8 onboarding question responses verified in store metadata');

    // 4. Step 4: Verify Pending Approval Gate, Approve as Platform Admin, & Verify Dashboard Scoping
    console.log('\n--- Step 4: Verify Pending Approval Gate & Dashboard after approval ---');
    const resPending = await fetch(`${baseUrl}/api/institute/${instId}/dashboard`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    const dataPending = await resPending.json();
    assert.strictEqual(resPending.status, 403, 'Pending institute must be blocked from dashboard');
    assert.strictEqual(dataPending.error, 'INSTITUTE_PENDING_APPROVAL');

    const adminUid = `usr-padmin-onboard-${timestamp}`;
    const users = serverDb.getUsers();
    users.push({
      id: adminUid,
      name: 'Platform Admin',
      email: 'platform.admin@elitelearnx.local',
      role: 'admin',
      plan: 'Lifetime',
      createdAt: new Date().toISOString(),
      creditsRemaining: 999,
      signupBonusGranted: true
    } as any);
    serverDb.setUsers(users);
    const adminToken = serverDb.issueSessionPair(adminUid).token;

    const resApprove = await fetch(`${baseUrl}/api/institute/platform/institutes/${instId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'approved' })
    });
    assert.strictEqual(resApprove.status, 200, 'Platform Admin approval should succeed');

    const resDash = await fetch(`${baseUrl}/api/institute/${instId}/dashboard`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}` }
    });
    const dataDash = await resDash.json();
    assert.strictEqual(resDash.status, 200, 'Dashboard request should succeed after approval');
    assert.strictEqual(dataDash.institute.branding.primaryColor, '#2563EB');
    assert.strictEqual(dataDash.institute.onboardingCompleted, true);
    console.log('✅ Dashboard returned newly branded institute with approved status');

    console.log('\n🎉 ALL B2B INSTITUTE ONBOARDING & BRANDING TESTS PASSED! 🎉\n');
  } finally {
    server.close();
  }
}

runInstituteOnboardingTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
