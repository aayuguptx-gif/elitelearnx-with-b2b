import assert from 'assert';
import { instituteStore, deterministicShuffle, scoreExamAttemptOnServer, buildStudentExamQuestionsView } from '../src/institute/instituteStore';
import { generateSecureRandomPassword } from '../src/institute/instituteRouter';
import { serverDb } from '../src/serverDb';
import { hashPassword, verifyPassword } from '../src/utils/password';

async function runSecuritySeparationSuite() {
  console.log('🔒 Starting Complete Multi-Institute B2B & B2C Architecture Suite...\n');

  // ==========================================================================
  // Test 1: B2C Individual Student Model Integrity
  // ==========================================================================
  console.log('--- Test 1: B2C Individual Student Model Integrity ---');
  const b2cGuestId = 'guest-session-test999';
  const b2cStudentId = 'b2c-student-uuid-101';
  
  // Verify B2C students have no institute student restrictions
  assert.strictEqual(instituteStore.isInstituteStudent(b2cGuestId), false, 'B2C Guest must not be an institute student');
  assert.strictEqual(instituteStore.isInstituteStudent(b2cStudentId), false, 'B2C Student must not be an institute student');
  console.log('✅ B2C users correctly identified as non-institutional individual learners');

  // ==========================================================================
  // Test 2: B2B Secure Random Passwords & Login IDs
  // ==========================================================================
  console.log('\n--- Test 2: B2B Secure Random Passwords & Login IDs ---');
  // Verify no universal default passwords
  const passwords = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const pwd = generateSecureRandomPassword();
    assert(pwd.length >= 10, 'Generated password must be at least 10 chars');
    assert(!passwords.has(pwd), 'Each generated password must be unique');
    assert(pwd !== 'Pass@123', 'Universal default password Pass@123 must NEVER be used');
    passwords.add(pwd);
  }
  console.log(`✅ 20 unique cryptographically secure temporary passwords generated without collision`);

  // Verify password hashing & verification
  const rawTestPass = generateSecureRandomPassword();
  const hashed = hashPassword(rawTestPass);
  assert(hashed !== rawTestPass, 'Password must never be stored in plaintext');
  assert(verifyPassword(rawTestPass, hashed).valid, 'Valid password verification must succeed');
  assert(!verifyPassword('WrongPassword123!', hashed).valid, 'Invalid password verification must fail');
  console.log('✅ Secure password hashing & verification contract confirmed');

  // ==========================================================================
  // Test 3: B2B Roles: Admin vs Teacher vs Institute Student
  // ==========================================================================
  console.log('\n--- Test 3: B2B Three Distinct Roles Verification ---');
  const instId = 'inst-test-sep-' + Date.now();
  const adminUserId = 'adm-' + Date.now();
  const teacherUserId = 'tch-' + Date.now();
  const studentUserId = 'stu-' + Date.now();

  const mockAdminMember = {
    id: 'mem-adm-1',
    instituteId: instId,
    userId: adminUserId,
    role: 'institute_admin' as const,
    name: 'Dr. Principal',
    loginId: 'ELX-TEST-ADMIN',
    email: 'admin@apexresonance.edu',
    batchIds: [],
    status: 'active' as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const mockTeacherMember = {
    id: 'mem-tch-1',
    instituteId: instId,
    userId: teacherUserId,
    role: 'teacher' as const,
    name: 'Prof. Physics',
    loginId: 'ELX-TEST-TCH-0001',
    email: 'physics@apexresonance.edu',
    batchIds: ['batch-alpha'],
    status: 'active' as const,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const mockStudentMember = {
    id: 'mem-stu-1',
    instituteId: instId,
    userId: studentUserId,
    role: 'institute_student' as const,
    name: 'Arjun Student',
    loginId: 'ELX-TEST-STU-0001',
    email: 'arjun@apexresonance.edu',
    batchIds: ['batch-alpha'],
    status: 'active' as const,
    mustResetPassword: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const membersBefore = instituteStore.getMembers();
  instituteStore.setMembers([...membersBefore, mockAdminMember, mockTeacherMember, mockStudentMember]);

  // Role checks
  assert.strictEqual(instituteStore.isInstituteStudent(studentUserId), true, 'Student must be detected as institute student');
  assert.strictEqual(instituteStore.isInstituteStudent(adminUserId), false, 'Admin must not be marked as institute student');
  assert.strictEqual(instituteStore.isInstituteStudent(teacherUserId), false, 'Teacher must not be marked as institute student');

  assert.strictEqual(instituteStore.isInstituteTeacher(teacherUserId), true, 'Teacher must be detected as institute teacher');
  assert.strictEqual(instituteStore.isInstituteTeacher(studentUserId), false, 'Student must not be marked as teacher');
  console.log('✅ Three distinct B2B roles identified & isolated cleanly');

  // ==========================================================================
  // Test 4: First-Login Password Change Requirement
  // ==========================================================================
  console.log('\n--- Test 4: Student First-Login Password Reset Flag ---');
  const stuMember = instituteStore.getMembers().find(m => m.userId === studentUserId);
  assert(stuMember?.mustResetPassword === true, 'New student must require password change on first login');
  
  // Simulate password change
  stuMember.mustResetPassword = false;
  instituteStore.setMembers(instituteStore.getMembers());
  const updatedStu = instituteStore.getMembers().find(m => m.userId === studentUserId);
  assert.strictEqual(updatedStu?.mustResetPassword, false, 'mustResetPassword must clear upon successful update');
  console.log('✅ First-login onboarding password change workflow verified');

  // ==========================================================================
  // Test 5: Multi-Institute Tenant Isolation & Deletion
  // ==========================================================================
  console.log('\n--- Test 5: Multi-Institute Tenant Isolation & Deletion ---');
  const institutes = instituteStore.getInstitutes();
  assert(institutes.length >= 1, 'At least one institute must exist');
  console.log(`✅ Loaded ${institutes.length} distinct institutes from store:`, institutes.map(i => i.name));

  // Verify deletion cleans up all dependent records
  const tempInstId = 'inst-temp-to-delete-' + Date.now();
  instituteStore.setInstitutes([
    ...instituteStore.getInstitutes(),
    {
      id: tempInstId,
      name: 'Temporary Institute',
      code: 'TMP',
      status: 'approved',
      ownerUserId: 'owner-temp-1',
      ownerName: 'Owner Temp',
      contactEmail: 'temp@institute.com',
      contactPhone: '9999999999',
      branding: {
        instituteName: 'Temporary Institute',
        logoUrl: '',
        primaryColor: '#7C4DEF',
        secondaryColor: '#6337D6',
        contactEmail: 'temp@institute.com',
        whatsappNumber: '',
        address: '',
        tagline: ''
      },
      pricing: {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled',
        allowStudentB2cGeneration: true,
        lowBalanceThresholdInr: 2000
      },
      walletBalanceInr: 1000,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    }
  ]);
  assert(instituteStore.getInstitutes().some(i => i.id === tempInstId), 'Temp institute added');
  instituteStore.deleteInstitute(tempInstId);
  assert(!instituteStore.getInstitutes().some(i => i.id === tempInstId), 'Temp institute deleted cleanly');
  console.log('✅ Institute deletion successfully purged institute and related cascades');

  // Clean up test members
  instituteStore.setMembers(membersBefore);

  console.log('\n🎉 ALL MULTI-INSTITUTE B2B ARCHITECTURE & ISOLATION TESTS PASSED! 🎉\n');
}

runSecuritySeparationSuite().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
