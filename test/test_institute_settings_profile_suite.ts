import express from 'express';
import { instituteStore } from '../src/institute/instituteStore';
import { registerInstituteRoutes } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import { hashPassword } from '../src/utils/password';

async function runSettingsProfileTestSuite() {
  console.log('🧪 Starting Institute Settings & Onboarding Profile Verification Tests...\n');

  const app = express();
  app.use(express.json());
  const sessions: Record<string, string> = {};
  registerInstituteRoutes(app, {
    getAuthUserId: async (req: any) => {
      const auth = req.headers.authorization;
      if (!auth) return null;
      const token = auth.replace('Bearer ', '').trim();
      return sessions[token] || serverDb.validateAccessToken(token) || null;
    },
    sessions,
    serverDb,
    isAdmin: (email: string) => email === 'platform.admin@elitelearnx.local',
    awardUserXpAndStreak: async () => ({}),
    saveWeakTopic: async () => ({}),
    scheduleSpacedRevision: async () => ({}),
    generateWithProviderFallback: async () => ({ questions: [] }),
    handleCreateOrGenerateNote: async () => ({})
  } as any);

  const server = app.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  console.log(`📡 Test server running at ${baseUrl}`);

  try {
    const timestamp = Date.now().toString();
    const instCode = `SP${timestamp.slice(-4)}`;
    const adminEmail = `director.${timestamp}@stpaul.edu`;
    const initialPassword = 'DirectorInitial@123';

    // Step 1: Register Institute
    const regRes = await fetch(`${baseUrl}/api/institute/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        instituteName: 'St Paul International Academy',
        instituteCode: instCode,
        ownerName: 'Father Joseph',
        contactEmail: adminEmail,
        contactPhone: '+91 9876500000',
        password: initialPassword
      })
    });
    const regData = await regRes.json();
    if (!regData.success) {
      throw new Error(`Registration failed: ${regData.error}`);
    }
    const token = regData.token;
    const instId = regData.institute.id;
    console.log(`✅ Institute registered: ${instData(instId, instCode)}`);

    // Step 2: Complete Onboarding
    await fetch(`${baseUrl}/api/institute/${instId}/onboarding`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        instituteName: 'St Paul International Academy',
        institutionType: 'School',
        designation: 'Principal',
        studentCountRange: '500–1,000',
        teacherCountRange: '26–50',
        learningGoals: ['Improve student academic performance', 'Digitalize institute education'],
        interestedAiTools: ['AI Notes', 'AI Quiz', 'AI Mind Maps'],
        discoverySource: 'Google Search',
        brandColor: '#DC2626',
        tagline: 'Faith and Knowledge'
      })
    });
    console.log('✅ Initial onboarding completed.');

    // Step 2b: Verify pending institute cannot access /settings, then approve as Platform Admin
    const pendingRes = await fetch(`${baseUrl}/api/institute/${instId}/settings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ instituteName: 'Blocked Pending Update' })
    });
    const pendingData = await pendingRes.json();
    if (pendingRes.status !== 403 || pendingData.error !== 'INSTITUTE_PENDING_APPROVAL') {
      throw new Error(`Expected 403 INSTITUTE_PENDING_APPROVAL before approval, got ${pendingRes.status}: ${JSON.stringify(pendingData)}`);
    }

    const adminUid = `usr-padmin-settings-${timestamp}`;
    const usersList = serverDb.getUsers();
    usersList.push({
      id: adminUid,
      name: 'Platform Admin',
      email: 'platform.admin@elitelearnx.local',
      role: 'admin',
      plan: 'Lifetime',
      createdAt: new Date().toISOString(),
      creditsRemaining: 999,
      signupBonusGranted: true
    } as any);
    serverDb.setUsers(usersList);
    const adminToken = serverDb.issueSessionPair(adminUid).token;

    const approveRes = await fetch(`${baseUrl}/api/institute/platform/institutes/${instId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'approved' })
    });
    if (approveRes.status !== 200) {
      throw new Error(`Failed to approve institute: ${approveRes.status}`);
    }
    console.log('✅ Verified pending lock (403) and approved institute as Platform Admin.');

    // Step 3: Test Settings Update (Update Profile + Onboarding + Default Passwords)
    console.log('\n--- Step 3: Test POST /api/institute/:instituteId/settings (Profile + Onboarding + Passwords) ---');
    const updateRes = await fetch(`${baseUrl}/api/institute/${instId}/settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        instituteName: 'St Paul Global Academy',
        ownerName: 'Dr. Father Joseph S.J.',
        contactEmail: `director.updated.${timestamp}@stpaul.edu`,
        contactPhone: '+91 9998887776',
        institutionType: 'College / University',
        designation: 'Director',
        studentCountRange: '1,000–5,000',
        teacherCountRange: '51–100',
        learningGoals: ['Improve student academic performance', 'Better examination and assessment'],
        interestedAiTools: ['AI Notes', 'Master Quiz'],
        discoverySource: 'College / Institute Recommendation',
        defaultStudentPassword: 'StPaulStudent#2026',
        defaultTeacherPassword: 'StPaulFaculty#2026'
      })
    });
    const updateData = await updateRes.json();
    if (!updateData.success) {
      throw new Error(`Settings update failed: ${updateData.error}`);
    }
    console.log('✅ Settings update succeeded:', updateData.message);

    // Verify stored institute attributes
    const instInStore = instituteStore.getInstitutes().find(i => i.id === instId);
    if (!instInStore) throw new Error('Institute not found in store');
    if (instInStore.name !== 'St Paul Global Academy') throw new Error('Institute name mismatch');
    if (instInStore.ownerName !== 'Dr. Father Joseph S.J.') throw new Error('Owner name mismatch');
    if (instInStore.defaultStudentPassword !== 'StPaulStudent#2026') throw new Error('Default student password mismatch');
    if (instInStore.defaultTeacherPassword !== 'StPaulFaculty#2026') throw new Error('Default teacher password mismatch');
    if (instInStore.onboarding?.institutionType !== 'College / University') throw new Error('Institution type mismatch');
    if (instInStore.onboarding?.studentCountRange !== '1,000–5,000') throw new Error('Student count range mismatch');
    if (!instInStore.onboarding?.interestedAiTools.includes('Master Quiz')) throw new Error('AI tools mismatch');
    console.log('✅ Verified all profile and onboarding attributes updated in store.');

    // Step 4: Test Password Change with incorrect current password (Must Fail)
    console.log('\n--- Step 4: Test Password Change with Incorrect Current Password (Must Fail) ---');
    const wrongPassRes = await fetch(`${baseUrl}/api/institute/${instId}/settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        currentPassword: 'WrongPassword@999',
        newPassword: 'BrandNewPassword@2026',
        confirmPassword: 'BrandNewPassword@2026'
      })
    });
    const wrongPassData = await wrongPassRes.json();
    if (wrongPassData.success) {
      throw new Error('Password change should have failed with wrong current password!');
    }
    console.log('✅ Rejected incorrect current password with error:', wrongPassData.error);

    // Step 5: Test Password Change with valid current password (Must Succeed)
    console.log('\n--- Step 5: Test Password Change with Valid Current Password (Must Succeed) ---');
    const newPassword = 'BrandNewPassword@2026';
    const correctPassRes = await fetch(`${baseUrl}/api/institute/${instId}/settings`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        currentPassword: initialPassword,
        newPassword: newPassword,
        confirmPassword: newPassword
      })
    });
    const correctPassData = await correctPassRes.json();
    if (!correctPassData.success || !correctPassData.passwordChanged) {
      throw new Error(`Password change failed: ${correctPassData.error}`);
    }
    console.log('✅ Password change succeeded:', correctPassData.message);

    // Step 6: Verify Login with New Password
    console.log('\n--- Step 6: Verify Login with New Password ---');
    const loginRes = await fetch(`${baseUrl}/api/institute/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        loginIdOrEmail: `director.updated.${timestamp}@stpaul.edu`,
        password: newPassword
      })
    });
    const loginData = await loginRes.json();
    if (!loginData.success) {
      throw new Error(`Login with new password failed: ${loginData.error}`);
    }
    console.log('✅ Successfully authenticated using newly changed director password!');

    console.log('\n🎉 ALL SETTINGS, PROFILE, ONBOARDING & PASSWORD TESTS PASSED! 🎉\n');
  } finally {
    server.close();
  }
}

function instData(id: string, code: string) {
  return `${id} (Code: ${code})`;
}

runSettingsProfileTestSuite().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
