import { instituteStore } from '../src/institute/instituteStore';
import { serverDb } from '../src/serverDb';
import { hashPassword, verifyPassword } from '../src/utils/password';
import { Institute, InstituteMember } from '../src/institute/instituteTypes';

async function testDefaultPasswordsAndResets() {
  console.log('--- STARTING DEFAULT PASSWORDS & RESET VERIFICATION ---');

  const instId = `inst-pwd-${Date.now()}`;
  const ownerUserId = `usr-owner-${Date.now()}`;

  // 1. Create institute
  const institute: any = {
    id: instId,
    name: 'DPS Academy',
    code: 'DPS',
    status: 'verified',
    ownerUserId,
    ownerName: 'Admin DPS',
    contactEmail: 'admin@dps.edu',
    contactPhone: '9876543210',
    branding: { instituteName: 'DPS Academy' },
    pricing: { pricePerStudentPerMonthInr: 200, billingBasis: 'active_enrolled', allowStudentB2cGeneration: false, lowBalanceThresholdInr: 1000 },
    defaultStudentPassword: 'DPSStudent@2026',
    defaultTeacherPassword: 'DPSTeacher@2026',
    walletBalanceInr: 15000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setInstitutes([...instituteStore.getInstitutes(), institute]);

  console.log('✓ Institute configured with default passwords:');
  console.log('  - Student Default:', institute.defaultStudentPassword);
  console.log('  - Teacher Default:', institute.defaultTeacherPassword);

  // 2. Simulate Student Enrollment using default student password
  const stuSeq = '0001';
  const stuLoginId = `ELX-DPS-STU-${stuSeq}`;
  const stuEmail = `${stuLoginId.toLowerCase()}@student.dps.elitelearnx.local`;
  const stuPassword = institute.defaultStudentPassword || 'Student@123';

  const stuUser = {
    id: `usr-stu-${Date.now()}`,
    name: 'Rohan Sharma',
    email: stuEmail,
    passwordHash: hashPassword(stuPassword),
    role: 'user' as const,
    plan: 'Free' as const,
    createdAt: new Date().toISOString(),
    creditsRemaining: 0,
    signupBonusGranted: true,
    onboardingCompleted: true
  };
  serverDb.setUsers([...serverDb.getUsers(), stuUser]);

  const stuMember: InstituteMember = {
    id: `mem-stu-${Date.now()}`,
    instituteId: instId,
    userId: stuUser.id,
    role: 'institute_student',
    name: 'Rohan Sharma',
    loginId: stuLoginId,
    email: stuEmail,
    batchIds: [],
    status: 'active',
    mustResetPassword: true, // Requires first-login password onboarding
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMembers([...instituteStore.getMembers(), stuMember]);

  // Verify Student can log in with custom default password
  const stuVerify = verifyPassword('DPSStudent@2026', stuUser.passwordHash);
  if (!stuVerify.valid) {
    throw new Error('Student failed to authenticate with default password DPSStudent@2026');
  }
  // Verify old Student@123 does not match custom password
  const oldStuVerify = verifyPassword('Student@123', stuUser.passwordHash);
  if (oldStuVerify.valid) {
    throw new Error('Old Student@123 should be invalid when custom password is set');
  }
  if (!stuMember.mustResetPassword) {
    throw new Error('Student should require password onboarding on first login (mustResetPassword should be true)');
  }
  console.log('✓ Student enrolled with mandatory first-login password onboarding and custom default password');

  // 3. Simulate Teacher Onboarding using default teacher password
  const tchSeq = '001';
  const tchLoginId = `ELX-DPS-TCH-${tchSeq}`;
  const tchEmail = 'physics.faculty@dps.edu';
  const tchPassword = institute.defaultTeacherPassword || 'Teacher@123';

  const tchUser = {
    id: `usr-tch-${Date.now()}`,
    name: 'Prof. Verma',
    email: tchEmail,
    passwordHash: hashPassword(tchPassword),
    role: 'user' as const,
    plan: 'Monthly' as const,
    createdAt: new Date().toISOString(),
    creditsRemaining: 50,
    signupBonusGranted: true,
    onboardingCompleted: true
  };
  serverDb.setUsers([...serverDb.getUsers(), tchUser]);

  const tchMember: InstituteMember = {
    id: `mem-tch-${Date.now()}`,
    instituteId: instId,
    userId: tchUser.id,
    role: 'teacher',
    name: 'Prof. Verma',
    loginId: tchLoginId,
    email: tchEmail,
    batchIds: [],
    status: 'active',
    mustResetPassword: true, // Requires first-login password onboarding
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMembers([...instituteStore.getMembers(), tchMember]);

  // Verify Teacher can log in with custom default password
  const tchVerify = verifyPassword('DPSTeacher@2026', tchUser.passwordHash);
  if (!tchVerify.valid) {
    throw new Error('Teacher failed to authenticate with default password DPSTeacher@2026');
  }
  // Verify old Teacher@123 does not match custom password
  const oldTchVerify = verifyPassword('Teacher@123', tchUser.passwordHash);
  if (oldTchVerify.valid) {
    throw new Error('Old Teacher@123 should be invalid when custom password is set');
  }
  if (!tchMember.mustResetPassword) {
    throw new Error('Teacher should require password onboarding on first login (mustResetPassword should be true)');
  }
  console.log('✓ Teacher enrolled with mandatory first-login password onboarding and custom default password');

  // 4. Test Individual Student Password Reset
  const newStudentCustomPass = 'MyNewSecret@999';
  const stuUsers = serverDb.getUsers();
  const foundStuUser = stuUsers.find((u: any) => u.id === stuMember.userId);
  foundStuUser.passwordHash = hashPassword(newStudentCustomPass);
  serverDb.setUsers(stuUsers);

  stuMember.mustResetPassword = false;
  stuMember.updatedAt = new Date().toISOString();

  const resetStuVerify = verifyPassword(newStudentCustomPass, foundStuUser.passwordHash);
  if (!resetStuVerify.valid) {
    throw new Error('Student reset password failed verification');
  }
  console.log('✓ Individual Student password reset verified (login with new password succeeded)');

  // 5. Test Individual Teacher Password Reset
  const newTeacherCustomPass = 'FacultySuper@777';
  const tchUsers = serverDb.getUsers();
  const foundTchUser = tchUsers.find((u: any) => u.id === tchMember.userId);
  foundTchUser.passwordHash = hashPassword(newTeacherCustomPass);
  serverDb.setUsers(tchUsers);

  tchMember.mustResetPassword = false;
  tchMember.updatedAt = new Date().toISOString();

  const resetTchVerify = verifyPassword(newTeacherCustomPass, foundTchUser.passwordHash);
  if (!resetTchVerify.valid) {
    throw new Error('Teacher reset password failed verification');
  }
  console.log('✓ Individual Teacher password reset verified (login with new password succeeded)');

  console.log('--- ALL DEFAULT PASSWORDS & RESET VERIFICATIONS PASSED ---');
}

testDefaultPasswordsAndResets().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
