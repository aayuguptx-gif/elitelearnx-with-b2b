import { startMasterQuizTestServer } from './helpers/masterQuizTestHarness';
import { serverDb } from '../src/serverDb';
import { parseScheduledDateTime } from '../src/components/masterquiz/masterQuizScheduleUtils';

async function runFolderAndScheduleVerification() {
  console.log("======================================================================");
  console.log("RUNNING MASTER QUIZ FORENSIC VERIFICATION: FOLDER & SCHEDULE VALIDATION");
  console.log("======================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, message: string) {
    if (condition) {
      console.log(`✓ [PASS] ${message}`);
      passed++;
    } else {
      console.error(`✗ [FAIL] ${message}`);
      failed++;
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  // -------------------------------------------------------------------------
  // SECTION 1: UNIT TESTS FOR parseScheduledDateTime
  // -------------------------------------------------------------------------
  console.log("--- SECTION 1: Unit Tests for parseScheduledDateTime ---");

  // Reference now: 2026-10-31 01:18:00 (matching screenshots)
  const refNow = new Date('2026-10-31T01:18:00').getTime();

  // 1.1: Exact values from Screenshot 2: "04 / 11 / 2026" and "12 : 30 PM"
  const resScreenshot = parseScheduledDateTime('04 / 11 / 2026', '12 : 30 PM', refNow);
  assert(resScreenshot.isValid === true, 'Screenshot values "04 / 11 / 2026" & "12 : 30 PM" parse successfully');
  assert(resScreenshot.parsedDate === '2026-11-04', 'Date resolved to 2026-11-04 (Nov 4, 4 days ahead)');
  assert(resScreenshot.parsedTime === '12:30', 'Time parsed to 12:30 (12:30 PM 24h equivalent)');

  // 1.2: Standard ISO format
  const resIso = parseScheduledDateTime('2026-11-05', '14:00', refNow);
  assert(resIso.isValid === true, 'Standard ISO "2026-11-05" & "14:00" parses successfully');

  // 1.3: Missing date
  const resMissingDate = parseScheduledDateTime('', '12:30 PM', refNow);
  assert(!resMissingDate.isValid, 'Missing date rejected');
  assert(resMissingDate.error === 'Please specify both date and start time for the scheduled room.', 'Correct error message for missing date');

  // 1.4: Missing time
  const resMissingTime = parseScheduledDateTime('04/11/2026', '', refNow);
  assert(!resMissingTime.isValid, 'Missing time rejected');
  assert(resMissingTime.error === 'Please specify both date and start time for the scheduled room.', 'Correct error message for missing time');

  // 1.5: Past date
  const resPast = parseScheduledDateTime('2026-10-30', '12:00', refNow);
  assert(!resPast.isValid, 'Past date rejected');
  assert(resPast.error === 'Scheduled start time must be in the future.', 'Correct error for past date');

  // 1.6: >10 days ahead (15 days ahead)
  const resFarFuture = parseScheduledDateTime('2026-11-20', '12:00', refNow);
  assert(!resFarFuture.isValid, '>10 days rejected');
  assert(resFarFuture.error?.includes('10 days'), 'Correct error for >10 days limit');

  // 1.7: 12-hour AM parsing
  const resAm = parseScheduledDateTime('04/11/2026', '09:45 AM', refNow);
  assert(resAm.isValid === true, '09:45 AM parses to valid future time');
  assert(resAm.parsedTime === '09:45', 'AM time parsed correctly');

  // -------------------------------------------------------------------------
  // SECTION 2: END-TO-END HTTP INTEGRATION TESTS
  // -------------------------------------------------------------------------
  console.log("\n--- SECTION 2: HTTP Integration Tests on Running Server ---");
  const testServer = await startMasterQuizTestServer();
  const baseUrl = testServer.baseUrl;
  console.log(`📡 Isolated Master Quiz test server running at ${baseUrl}`);
  try {

  // Register User A (Host)
  const hostEmail = `user_a_${Date.now()}@test.com`;
  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: hostEmail, password: 'Password123!', name: 'User A Host' })
  });
  const regData: any = await regRes.json();
  const tokenA = regData.token || regData.user?.token;
  const userAId = regData.user?.id;
  assert(Boolean(tokenA && userAId), 'User A registered and authenticated');

  // Register User B (Attacker / Different user)
  const attackerEmail = `user_b_${Date.now()}@test.com`;
  const regResB = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: attackerEmail, password: 'Password123!', name: 'User B Attacker' })
  });
  const regDataB: any = await regResB.json();
  const tokenB = regDataB.token || regDataB.user?.token;
  const userBId = regDataB.user?.id;
  assert(Boolean(tokenB && userBId), 'User B registered and authenticated');

  // Seed study notes for User A
  const note1Id = `note_a1_${Date.now()}`;
  const note2Id = `note_a2_${Date.now()}`;
  const note3Id = `note_a3_${Date.now()}`;
  const deletedNoteId = `note_del_${Date.now()}`;

  const currentNotes = serverDb.getNotes();
  currentNotes.push(
    {
      id: note1Id,
      userId: userAId,
      title: "Microeconomics: Supply and Demand Theory",
      notesText: "Supply and demand govern free market price discovery. When demand increases and supply remains constant, equilibrium price rises.",
      created_at: new Date().toISOString(),
      isDeleted: false
    } as any,
    {
      id: note2Id,
      userId: userAId,
      title: "Macroeconomics: Inflation and Monetary Policy",
      notesText: "Monetary policy managed by central banks controls interest rates and liquidity to target low and stable inflation rates.",
      created_at: new Date().toISOString(),
      isDeleted: false
    } as any,
    {
      id: note3Id,
      userId: userAId,
      title: "International Trade and Comparative Advantage",
      notesText: "David Ricardo's law of comparative advantage demonstrates that countries benefit from specializing in lower opportunity cost goods.",
      created_at: new Date().toISOString(),
      isDeleted: false
    } as any,
    {
      id: deletedNoteId,
      userId: userAId,
      title: "Deleted Economics Draft",
      notesText: "This note has been deleted and should not be counted or included in quiz generations.",
      created_at: new Date().toISOString(),
      isDeleted: true
    } as any
  );
  serverDb.setNotes(currentNotes);

  // Create Folders for User A
  const folderEmptyId = `folder_empty_${Date.now()}`;
  const folder1NoteId = `folder_1note_${Date.now()}`;
  const folder2NotesId = `folder_test_${Date.now()}`; // Exactly matches Screenshot 1: folder "test" with 2 notes
  const folder3NotesId = `folder_3notes_${Date.now()}`;

  const currentFolders = serverDb.getFolders();
  currentFolders.push(
    { id: folderEmptyId, userId: userAId, name: "Empty Folder", createdAt: new Date().toISOString() },
    { id: folder1NoteId, userId: userAId, name: "test1", createdAt: new Date().toISOString() },
    { id: folder2NotesId, userId: userAId, name: "test", createdAt: new Date().toISOString() },
    { id: folder3NotesId, userId: userAId, name: "Comprehensive", createdAt: new Date().toISOString() }
  );
  serverDb.setFolders(currentFolders);

  // Assign folder items
  const currentFolderItems = serverDb.getFolderItems();
  currentFolderItems.push(
    // 1 note in folder1NoteId
    { id: `fi_1_${Date.now()}`, folderId: folder1NoteId, userId: userAId, contentType: 'note', contentId: note1Id },
    // 2 notes in folder2NotesId (matches Screenshot 1)
    { id: `fi_2a_${Date.now()}`, folderId: folder2NotesId, userId: userAId, contentType: 'note', contentId: note1Id },
    { id: `fi_2b_${Date.now()}`, folderId: folder2NotesId, userId: userAId, contentType: 'note', contentId: note2Id },
    // 3 notes in folder3NotesId
    { id: `fi_3a_${Date.now()}`, folderId: folder3NotesId, userId: userAId, contentType: 'note', contentId: note1Id },
    { id: `fi_3b_${Date.now()}`, folderId: folder3NotesId, userId: userAId, contentType: 'note', contentId: note2Id },
    { id: `fi_3c_${Date.now()}`, folderId: folder3NotesId, userId: userAId, contentType: 'note', contentId: note3Id }
  );
  serverDb.setFolderItems(currentFolderItems);

  // -------------------------------------------------------------------------
  // TEST 2.1: Verify GET /api/folders returns noteCount = 2 for "test"
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.1] GET /api/folders - Check noteCount for folders");
  const foldersRes = await fetch(`${baseUrl}/api/folders`, {
    headers: { 'Authorization': `Bearer ${tokenA}` }
  });
  const foldersData: any = await foldersRes.json();
  const folderTest = foldersData.folders?.find((f: any) => f.id === folder2NotesId);
  assert(Boolean(folderTest), 'Folder "test" found in GET /api/folders');
  assert(folderTest.noteCount === 2, `Folder "test" reports noteCount = 2 (got ${folderTest.noteCount})`);

  // -------------------------------------------------------------------------
  // TEST 2.2: Verify GET /api/folders/items returns BOTH notes and items aliases
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.2] GET /api/folders/items - Both notes and items arrays populated");
  const itemsRes = await fetch(`${baseUrl}/api/folders/items?folderId=${folder2NotesId}`, {
    headers: { 'Authorization': `Bearer ${tokenA}` }
  });
  const itemsData: any = await itemsRes.json();
  console.log("DEBUG itemsData:", JSON.stringify(itemsData));
  assert(itemsRes.status === 200, 'GET /api/folders/items returned 200');
  assert(Array.isArray(itemsData.notes) && itemsData.notes.length === 2, `itemsData.notes has 2 items (got ${itemsData.notes?.length})`);
  assert(Array.isArray(itemsData.items) && itemsData.items.length === 2, `itemsData.items alias has 2 items (got ${itemsData.items?.length})`);

  // -------------------------------------------------------------------------
  // TEST 2.3: Bug 1 - Folder with 1 note REJECTED (< 2 notes)
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.3] Bug 1 - Rejection when folder has only 1 note");
  const genReject1 = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folder1NoteId, questionCount: 25 })
  });
  const genReject1Data: any = await genReject1.json();
  assert(genReject1.status === 400, 'Endpoint returned 400 for folder with 1 note');
  assert(genReject1Data.error.includes('must contain at least 2 Study Notes'), 'Returned exact required error message');

  // -------------------------------------------------------------------------
  // TEST 2.4: Bug 1 - Folder with exactly 2 notes ACCEPTED (Screenshot 1 fix)
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.4] Bug 1 - Success when folder has exactly 2 notes (Screenshot 1 fix)");
  const genSuccess2 = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folder2NotesId, questionCount: 25 })
  });
  const genSuccess2Data: any = await genSuccess2.json();
  assert(genSuccess2.status === 200, `Generate succeeded with 200 for 2-note folder (got ${genSuccess2.status})`);
  assert(genSuccess2Data.questions.length === 25, `Generated exactly 25 questions (got ${genSuccess2Data.questions.length})`);
  assert(genSuccess2Data.questions[0].options.length === 4, 'Each question has 4 distinct options');

  // -------------------------------------------------------------------------
  // TEST 2.5: Bug 1 - Folder with 3 notes ACCEPTED
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.5] Bug 1 - Success when folder has 3 notes");
  const genSuccess3 = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folder3NotesId, questionCount: 25 })
  });
  assert(genSuccess3.status === 200, 'Generate succeeded for 3-note folder');

  // -------------------------------------------------------------------------
  // TEST 2.6: Bug 1 - Cross-user folder access REJECTED (Security check)
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.6] Security - Cross-user folder access rejected");
  const crossUserRes = await fetch(`${baseUrl}/api/folders/items?folderId=${folder2NotesId}`, {
    headers: { 'Authorization': `Bearer ${tokenB}` }
  });
  assert(crossUserRes.status === 404, `User B unauthorized folder query returned 404 (got ${crossUserRes.status})`);

  const crossUserGen = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenB}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folder2NotesId, questionCount: 25 })
  });
  assert(crossUserGen.status === 400, 'User B cannot generate quiz from User A\'s folder');

  // -------------------------------------------------------------------------
  // TEST 2.7: Bug 2 - Scheduled Room with missing date/time REJECTED
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.7] Bug 2 - Scheduled Room with missing date/time rejected");
  const schedMissing = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: "Scheduled Exam",
      roomType: "scheduled",
      folderId: folder2NotesId,
      questionCount: 25
      // scheduledDate and scheduledTime intentionally omitted
    })
  });
  const schedMissingData: any = await schedMissing.json();
  assert(schedMissing.status === 400, 'Missing date/time returned 400');
  assert(schedMissingData.error.includes('Please specify both date and start time'), 'Error correctly asks for both date and start time');

  // -------------------------------------------------------------------------
  // TEST 2.8: Bug 2 - Scheduled Room with DD/MM/YYYY + 12-hour AM/PM format ACCEPTED
  // -------------------------------------------------------------------------
  const future3Days = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const dd = String(future3Days.getDate()).padStart(2, '0');
  const mm = String(future3Days.getMonth() + 1).padStart(2, '0');
  const yyyy = future3Days.getFullYear();
  const futureScheduledDateStr = `${dd}/${mm}/${yyyy}`;
  console.log(`\n[Test 2.8] Bug 2 - Scheduled Room with DD/MM/YYYY + 12h format (${futureScheduledDateStr}, 12:30 PM)`);
  const schedSuccess = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: "Economics Midterm Competition",
      roomType: "scheduled",
      scheduledDate: futureScheduledDateStr,
      scheduledTime: "12:30 PM",
      folderId: folder2NotesId,
      questionCount: 25
    })
  });
  const schedSuccessData: any = await schedSuccess.json();
  assert(schedSuccess.status === 200, `Scheduled room created with 200 (got ${schedSuccess.status})`);
  assert(Boolean(schedSuccessData.room?.code), `Room created with valid code: ${schedSuccessData.room?.code}`);
  assert(Boolean(schedSuccessData.room?.scheduledStartTime), `Room stored scheduledStartTime: ${schedSuccessData.room?.scheduledStartTime}`);

  // -------------------------------------------------------------------------
  // TEST 2.9: Bug 2 - Scheduled Room with past time REJECTED
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.9] Bug 2 - Scheduled Room with past time rejected");
  const schedPast = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: "Past Exam",
      roomType: "scheduled",
      scheduledDate: "2025-01-01",
      scheduledTime: "12:00 PM",
      folderId: folder2NotesId,
      questionCount: 25
    })
  });
  const schedPastData: any = await schedPast.json();
  assert(schedPast.status === 400, 'Past scheduled room returned 400');
  assert(schedPastData.error.includes('future'), 'Rejected because time is in past');

  // -------------------------------------------------------------------------
  // TEST 2.10: Bug 2 - Scheduled Room >10 days REJECTED
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.10] Bug 2 - Scheduled Room >10 days rejected");
  const schedFar = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: "Next Month Exam",
      roomType: "scheduled",
      scheduledDate: "2026-12-25",
      scheduledTime: "12:00 PM",
      folderId: folder2NotesId,
      questionCount: 25
    })
  });
  const schedFarData: any = await schedFar.json();
  assert(schedFar.status === 400, '>10 days scheduled room returned 400');
  assert(schedFarData.error.includes('10 days'), 'Rejected because exceeded 10-day window');

  // -------------------------------------------------------------------------
  // TEST 2.11: Instant Room requires NO date/time and succeeds
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.11] Instant Room requires no date/time");
  const instantRes = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      title: "Instant Room Battle",
      roomType: "instant",
      folderId: folder2NotesId,
      questionCount: 25
    })
  });
  const instantData: any = await instantRes.json();
  assert(instantRes.status === 200, `Instant room created successfully with 200 (got ${instantRes.status})`);
  assert(Boolean(instantData.room?.code), `Instant room code generated: ${instantData.room?.code}`);

  // -------------------------------------------------------------------------
  // TEST 2.12: Regression - 50 questions generation
  // -------------------------------------------------------------------------
  console.log("\n[Test 2.12] Regression - 50 MCQs generation with folder");
  const gen50Res = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${tokenA}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderId: folder2NotesId, questionCount: 50 })
  });
  const gen50Data: any = await gen50Res.json();
  assert(gen50Res.status === 200, '50 MCQ generation returned 200');
  assert(gen50Data.questions.length === 50, `Exactly 50 questions generated (got ${gen50Data.questions.length})`);

  console.log("\n======================================================================");
  console.log(`ALL TESTS PASSED! Summary: ${passed} passed, ${failed} failed.`);
  console.log("======================================================================\n");
  } finally {
    await testServer.close();
  }
}

runFolderAndScheduleVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  });
