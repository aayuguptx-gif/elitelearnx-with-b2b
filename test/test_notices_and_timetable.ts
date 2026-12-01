import assert from 'assert';
import { instituteStore } from '../src/institute/instituteStore';
import type { InstituteNotice, InstituteTimetableEntry } from '../src/institute/instituteTypes';

async function testNoticesAndTimetable() {
  console.log('🧪 Starting Notices & Timetable Integration Test...');

  const testInstId = 'inst-notices-test-1';
  const batchA = 'batch-alpha-1';
  const batchB = 'batch-beta-1';

  // 1. Create a Batch-specific Notice
  const noticeBatch: InstituteNotice = {
    id: `ntc-test-batch-${Date.now()}`,
    instituteId: testInstId,
    targetScope: 'batch',
    batchIds: [batchA],
    title: 'Batch Alpha Urgent Class Announcement',
    description: 'Special revision class scheduled for Batch Alpha only.',
    category: 'general',
    createdByUserId: 'usr-admin-1',
    createdByName: 'Admin',
    createdByRole: 'institute_admin',
    readByUserIds: [],
    createdAt: new Date().toISOString()
  };

  // 2. Create a General / Important Pinned Notice
  const noticePinned: InstituteNotice = {
    id: `ntc-test-pinned-${Date.now()}`,
    instituteId: testInstId,
    targetScope: 'institute',
    batchIds: [],
    title: 'Semester End Holiday Schedule',
    description: 'Institute closed from Friday for all batches.',
    category: 'urgent',
    createdByUserId: 'usr-admin-1',
    createdByName: 'Admin',
    createdByRole: 'institute_admin',
    readByUserIds: [],
    createdAt: new Date(Date.now() - 100000).toISOString(),
    isPinned: true
  };

  const currentNotices = instituteStore.getNotices();
  instituteStore.setNotices([noticeBatch, noticePinned, ...currentNotices]);

  // 3. Verify student filtering:
  // Student in batchA should see both noticeBatch and noticePinned
  const noticesForStudentA = instituteStore
    .getNotices()
    .filter(
      n =>
        n.instituteId === testInstId &&
        (n.targetScope === 'institute' || n.batchIds.includes(batchA))
    )
    .sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  assert.strictEqual(noticesForStudentA.length, 2, 'Student in Batch A should receive 2 notices');
  assert.strictEqual(noticesForStudentA[0].id, noticePinned.id, 'Pinned notice must float to index 0');

  // Student in batchB should NOT see noticeBatch, only noticePinned
  const noticesForStudentB = instituteStore
    .getNotices()
    .filter(
      n =>
        n.instituteId === testInstId &&
        (n.targetScope === 'institute' || n.batchIds.includes(batchB))
    );
  assert.strictEqual(noticesForStudentB.length, 1, 'Student in Batch B must only see the general pinned notice');
  assert.strictEqual(noticesForStudentB[0].id, noticePinned.id);

  console.log('✅ Notice targeting, batch isolation, and pinned sorting verified.');

  // 4. Test Notice Deletion
  const deletedNotice = instituteStore.deleteNotice(testInstId, noticeBatch.id);
  assert.strictEqual(deletedNotice, true, 'Notice deletion must return true');
  const remainingNotices = instituteStore.getNotices().filter(n => n.id === noticeBatch.id);
  assert.strictEqual(remainingNotices.length, 0, 'Deleted notice must no longer exist in store');
  console.log('✅ Notice deletion verified.');

  // 5. Create Timetable Entry for Batch A
  const ttEntry: InstituteTimetableEntry = {
    id: `tt-test-${Date.now()}`,
    instituteId: testInstId,
    batchId: batchA,
    batchName: 'Batch Alpha',
    dayOfWeek: 'Monday',
    startTime: '10:00',
    endTime: '11:30',
    subject: 'Thermodynamics',
    topicTitle: 'Heat Engines',
    teacherName: 'Dr. Sharma',
    createdAt: new Date().toISOString()
  };

  const currentTt = instituteStore.getTimetable();
  instituteStore.setTimetable([ttEntry, ...currentTt]);

  // Verify student filtering for timetable
  const ttForStudentA = instituteStore
    .getTimetable()
    .filter(t => t.instituteId === testInstId && t.batchId === batchA);
  assert.strictEqual(ttForStudentA.length, 1, 'Student in Batch A must see their timetable slot');

  const ttForStudentB = instituteStore
    .getTimetable()
    .filter(t => t.instituteId === testInstId && t.batchId === batchB);
  assert.strictEqual(ttForStudentB.length, 0, 'Student in Batch B must not see Batch A timetable slots');

  // 6. Test Timetable Deletion
  const deletedTt = instituteStore.deleteTimetableEntry(testInstId, ttEntry.id);
  assert.strictEqual(deletedTt, true, 'Timetable entry deletion must return true');
  const remainingTt = instituteStore.getTimetable().filter(t => t.id === ttEntry.id);
  assert.strictEqual(remainingTt.length, 0, 'Deleted timetable entry must no longer exist in store');
  console.log('✅ Timetable targeting and deletion verified.');

  // Cleanup test pinned notice
  instituteStore.deleteNotice(testInstId, noticePinned.id);

  console.log('🎉 ALL NOTICES & TIMETABLE TESTS PASSED SUCCESSFULLY!');
}

testNoticesAndTimetable().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
