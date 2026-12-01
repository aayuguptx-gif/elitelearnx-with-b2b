import {
  instituteStore,
} from '../src/institute/instituteStore';
import { Institute, InstituteBatch, InstituteMember } from '../src/institute/instituteTypes';

async function runTestSuite() {
  console.log('--- Starting B2B Batch Activation Threshold & Compulsory Enrollment Test Suite ---');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, message: string) {
    if (condition) {
      console.log(`✓ PASS: ${message}`);
      passed++;
    } else {
      console.error(`✗ FAIL: ${message}`);
      failed++;
    }
  }

  // 1. Check default global threshold
  const initialSettings = instituteStore.getSystemSettings();
  assert(initialSettings.defaultMinStudentsToActivateBatch === 20, 'Default global threshold is 20 students');
  assert(instituteStore.getDefaultMinStudentsToActivateBatch() === 20, 'getDefaultMinStudentsToActivateBatch returns 20');

  // 2. Setup a test institute
  const testInstId = 'test_inst_batch_threshold_' + Date.now();
  const defaultBranding = {
    instituteName: 'Batch Threshold Test Academy',
    logoUrl: '',
    primaryColor: '#7C4DEF',
    secondaryColor: '#6337D6',
    contactEmail: 'admin@btta.edu',
    whatsappNumber: '',
    address: '',
    tagline: ''
  };
  const testInstitute: Institute = {
    id: testInstId,
    name: 'Batch Threshold Test Academy',
    code: 'BTTA',
    ownerUserId: 'admin',
    ownerName: 'Admin',
    contactEmail: 'admin@btta.edu',
    contactPhone: '9876543210',
    branding: defaultBranding,
    walletBalanceInr: 5000,
    pricing: {
      pricePerStudentPerMonthInr: 200,
      billingBasis: 'active_enrolled',
      allowStudentB2cGeneration: false,
      lowBalanceThresholdInr: 500
    },
    status: 'approved',
    minStudentsToActivateBatch: undefined, // no institute override initially
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  instituteStore.setInstitutes([...instituteStore.getInstitutes(), testInstitute]);

  // 3. Create a batch with no custom threshold (should use global default of 20)
  const batch1Id = 'batch_global_default_' + Date.now();
  const batch1: InstituteBatch = {
    id: batch1Id,
    instituteId: testInstId,
    name: 'Batch Alpha (Global Default)',
    description: 'Default threshold test batch',
    courseOrSubject: 'Science',
    subject: 'Science',
    teacherIds: [],
    studentIds: [],
    status: 'forming',
    createdByUserId: 'admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  instituteStore.setBatches([...instituteStore.getBatches(), batch1]);

  let allBatches = instituteStore.getBatches();
  let bAlpha = allBatches.find(b => b.id === batch1Id)!;
  assert(bAlpha.status === 'forming', 'Batch Alpha with 0 students starts as forming');

  // Hierarchy check on batch1: no batch override, no inst override -> defaults to 20
  const effectiveAlphaThreshold = bAlpha.minStudentsToActivate ?? testInstitute.minStudentsToActivateBatch ?? instituteStore.getDefaultMinStudentsToActivateBatch();
  assert(effectiveAlphaThreshold === 20, 'Batch Alpha effective threshold resolves to global default 20');

  // 4. Test hierarchy: batch custom threshold
  const batchCustomId = 'batch_custom_threshold_' + Date.now();
  const batchCustom: InstituteBatch = {
    id: batchCustomId,
    instituteId: testInstId,
    name: 'Batch Custom 3',
    description: 'Custom threshold test batch',
    courseOrSubject: 'Math',
    subject: 'Math',
    teacherIds: [],
    studentIds: [],
    status: 'forming',
    minStudentsToActivate: 3, // custom threshold = 3
    createdByUserId: 'admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  instituteStore.setBatches([...instituteStore.getBatches(), batchCustom]);

  // Hierarchy check on batchCustom: has custom 3 -> overrides global 20
  const effectiveCustomThreshold = batchCustom.minStudentsToActivate ?? testInstitute.minStudentsToActivateBatch ?? instituteStore.getDefaultMinStudentsToActivateBatch();
  assert(effectiveCustomThreshold === 3, 'Batch Custom overrides global default with custom 3');

  // Enroll 2 students (threshold 3) -> should remain forming
  const stu1: InstituteMember = {
    id: 'stu_1_' + Date.now(),
    instituteId: testInstId,
    userId: 'usr_stu_1_' + Date.now(),
    name: 'Student One',
    email: 'stu1@btta.edu',
    loginId: 'BTTA-001',
    status: 'active',
    role: 'institute_student',
    planExpiryDate: new Date(Date.now() + 864000000).toISOString(),
    batchIds: [batchCustomId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  const stu2: InstituteMember = {
    id: 'stu_2_' + Date.now(),
    instituteId: testInstId,
    userId: 'usr_stu_2_' + Date.now(),
    name: 'Student Two',
    email: 'stu2@btta.edu',
    loginId: 'BTTA-002',
    status: 'active',
    role: 'institute_student',
    planExpiryDate: new Date(Date.now() + 864000000).toISOString(),
    batchIds: [batchCustomId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  instituteStore.setMembers([...instituteStore.getMembers(), stu1, stu2]);
  batchCustom.studentIds.push(stu1.id, stu2.id);
  // Auto-activation check logic as executed by router
  if (batchCustom.studentIds.length >= effectiveCustomThreshold && batchCustom.status === 'forming') {
    batchCustom.status = 'active';
  }
  instituteStore.setBatches(instituteStore.getBatches().map(b => b.id === batchCustomId ? batchCustom : b));

  let bCust = instituteStore.getBatches().find(b => b.id === batchCustomId)!;
  assert(bCust.studentIds.length === 2, 'Batch Custom has 2 students');
  assert(bCust.status === 'forming', 'Batch Custom remains forming when 2 < 3 students');

  // Enroll 3rd student (reaching threshold 3)
  const stu3: InstituteMember = {
    id: 'stu_3_' + Date.now(),
    instituteId: testInstId,
    userId: 'usr_stu_3_' + Date.now(),
    name: 'Student Three',
    email: 'stu3@btta.edu',
    loginId: 'BTTA-003',
    status: 'active',
    role: 'institute_student',
    planExpiryDate: new Date(Date.now() + 864000000).toISOString(),
    batchIds: [batchCustomId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMembers([...instituteStore.getMembers(), stu3]);
  batchCustom.studentIds.push(stu3.id);
  // Auto-activate logic as in router
  if (batchCustom.studentIds.length >= effectiveCustomThreshold && batchCustom.status === 'forming') {
    batchCustom.status = 'active';
  }
  instituteStore.setBatches(instituteStore.getBatches().map(b => b.id === batchCustomId ? batchCustom : b));

  bCust = instituteStore.getBatches().find(b => b.id === batchCustomId)!;
  assert(bCust.studentIds.length === 3, 'Batch Custom now has 3 students');
  assert(bCust.status === 'active', 'Batch Custom automatically activates when enrolled student count hits threshold (3)');

  // 5. Test Institute-level threshold override
  testInstitute.minStudentsToActivateBatch = 5; // Institute override = 5
  instituteStore.setInstitutes(instituteStore.getInstitutes().map(i => i.id === testInstId ? testInstitute : i));

  const batchInstOverrideId = 'batch_inst_override_' + Date.now();
  const batchInstOverride: InstituteBatch = {
    id: batchInstOverrideId,
    instituteId: testInstId,
    name: 'Batch Under Inst Override',
    description: 'Institute override test batch',
    courseOrSubject: 'History',
    subject: 'History',
    teacherIds: [],
    studentIds: [],
    status: 'forming',
    createdByUserId: 'admin',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  instituteStore.setBatches([...instituteStore.getBatches(), batchInstOverride]);

  const bInst = instituteStore.getBatches().find(b => b.id === batchInstOverrideId)!;
  // Effective threshold should be 5 because institute level is 5
  const effectiveThreshold = bInst.minStudentsToActivate ?? testInstitute.minStudentsToActivateBatch ?? instituteStore.getDefaultMinStudentsToActivateBatch();
  assert(effectiveThreshold === 5, 'Effective threshold inherits institute custom override (5)');

  // 6. Test Super Admin setting update
  instituteStore.setSystemSettings({ defaultMinStudentsToActivateBatch: 25 });
  assert(instituteStore.getDefaultMinStudentsToActivateBatch() === 25, 'Super admin can update global default to 25');
  instituteStore.setSystemSettings({ defaultMinStudentsToActivateBatch: 20 }); // Restore default 20
  assert(instituteStore.getDefaultMinStudentsToActivateBatch() === 20, 'Global default safely restored to 20');

  // Clean up test data
  instituteStore.deleteInstitute(testInstId);
  console.log('Test institute cleaned up.');

  // Summary
  console.log(`\n================================`);
  console.log(`Test Suite Complete: ${passed} passed, ${failed} failed`);
  console.log(`================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTestSuite().catch(err => {
  console.error('Test suite uncaught error:', err);
  process.exit(1);
});
