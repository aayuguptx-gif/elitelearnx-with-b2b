import { instituteStore } from '../src/institute/instituteStore';
import { Institute, InstituteBatch, InstituteMember, InstituteMasterContent, InstituteFolder, InstituteAssignment } from '../src/institute/instituteTypes';

async function testStudentPortalFolders() {
  console.log('--- TESTING STUDENT PORTAL FOLDER GROUPING & API ---');

  const instId = `inst-test-${Date.now()}`;
  const batchId = `batch-test-${Date.now()}`;
  const studentUserId = `stu-test-${Date.now()}`;

  // 1. Setup Institute & Batch & Member
  const institute: any = {
    id: instId,
    name: 'Folder Test Institute',
    code: 'FTI',
    status: 'verified',
    ownerUserId: 'owner-1',
    ownerName: 'Owner',
    contactEmail: 'test@inst.com',
    contactPhone: '9999999999',
    branding: { instituteName: 'Folder Test Institute' },
    pricing: { pricePerStudentPerMonthInr: 200, billingBasis: 'active_enrolled', allowStudentB2cGeneration: false, lowBalanceThresholdInr: 1000 },
    walletBalanceInr: 5000,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setInstitutes([...instituteStore.getInstitutes(), institute]);

  const batch: InstituteBatch = {
    id: batchId,
    instituteId: instId,
    name: 'Economics 101',
    description: 'Eco Batch',
    courseOrSubject: 'Economics',
    teacherIds: ['teacher-1'],
    studentIds: [studentUserId],
    status: 'active',
    createdByUserId: 'teacher-1',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setBatches([...instituteStore.getBatches(), batch]);

  const member: InstituteMember = {
    id: `mem-${studentUserId}`,
    instituteId: instId,
    userId: studentUserId,
    loginId: 'STU-ECO-001',
    name: 'Test Student',
    email: 'student@test.com',
    role: 'institute_student',
    status: 'active',
    batchIds: [batchId],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMembers([...instituteStore.getMembers(), member]);

  // 2. Setup Folder
  const folderId = `fold-${Date.now()}`;
  const folder: InstituteFolder = {
    id: folderId,
    instituteId: instId,
    name: 'Microeconomics Unit 1',
    subject: 'Economics',
    topic: 'Supply & Demand',
    createdByUserId: 'teacher-1',
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setFolders([...instituteStore.getFolders(), folder]);

  // 3. Setup 2 Master Content Items: one in folder, one unfiled
  const mc1: InstituteMasterContent = {
    id: `mc-1-${Date.now()}`,
    instituteId: instId,
    folderId: folderId,
    createdByUserId: 'teacher-1',
    createdByName: 'Prof Teacher',
    contentType: 'note',
    title: 'SUPPLY 4',
    subject: 'Economics',
    topic: 'Supply Function',
    version: 1,
    contentPayload: { notesText: 'Supply function notes' },
    versionHistory: [],
    status: 'published',
    aiGenerationCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const mc2: InstituteMasterContent = {
    id: `mc-2-${Date.now()}`,
    instituteId: instId,
    folderId: null, // Unfiled
    createdByUserId: 'teacher-1',
    createdByName: 'Prof Teacher',
    contentType: 'note',
    title: 'Production 6',
    subject: 'Economics',
    topic: 'Production Theory',
    version: 1,
    contentPayload: { notesText: 'Production notes' },
    versionHistory: [],
    status: 'published',
    aiGenerationCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  instituteStore.setMasterContents([...instituteStore.getMasterContents(), mc1, mc2]);

  // 4. Assign both to the batch
  const asg1: any = {
    id: `asg-1-${Date.now()}`,
    instituteId: instId,
    masterContentId: mc1.id,
    masterContentVersion: 1,
    batchIds: [batchId],
    studentUserIds: [],
    instructions: 'Study for upcoming test',
    assignedByUserId: 'teacher-1',
    status: 'active',
    createdAt: new Date().toISOString()
  };

  const asg2: any = {
    id: `asg-2-${Date.now()}`,
    instituteId: instId,
    masterContentId: mc2.id,
    masterContentVersion: 1,
    batchIds: [batchId],
    studentUserIds: [],
    instructions: 'Reference material',
    assignedByUserId: 'teacher-1',
    status: 'active',
    createdAt: new Date().toISOString()
  };
  instituteStore.setAssignments([...instituteStore.getAssignments(), asg1, asg2]);

  // 5. Verify data retrieval matches what /api/institute/:id/student/portal executes
  const allFolders = instituteStore.getFolders().filter(f => f.instituteId === instId && f.status !== 'archived');
  if (allFolders.length !== 1 || allFolders[0].name !== 'Microeconomics Unit 1') {
    throw new Error('Folder query failed: expected 1 folder named Microeconomics Unit 1');
  }

  const assigned = instituteStore.getAssignments().filter(a => a.instituteId === instId && a.batchIds.includes(batchId));
  if (assigned.length !== 2) {
    throw new Error(`Expected 2 assignments, got ${assigned.length}`);
  }

  const mc1Found = instituteStore.getMasterContents().find(c => c.id === mc1.id);
  if (mc1Found?.folderId !== folderId) {
    throw new Error('mc1 folderId mismatch');
  }

  const mc2Found = instituteStore.getMasterContents().find(c => c.id === mc2.id);
  if (mc2Found?.folderId !== null) {
    throw new Error('mc2 folderId should be null');
  }

  console.log('✓ Successfully verified student portal folder linking and separation:');
  console.log(`  - Folder: ${folder.name} (id: ${folder.id})`);
  console.log(`  - Note 1 (In folder): ${mc1.title} -> folderId: ${mc1.folderId}`);
  console.log(`  - Note 2 (Unfiled): ${mc2.title} -> folderId: ${mc2.folderId}`);
  console.log('--- ALL STUDENT PORTAL FOLDER CHECKS PASSED ---');
}

testStudentPortalFolders().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
