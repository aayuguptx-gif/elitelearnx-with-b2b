import assert from 'assert';
import { startMasterQuizTestServer } from './helpers/masterQuizTestHarness';
import { serverDb } from '../src/serverDb';

async function runTests() {
  console.log('====================================================');
  console.log('ELITELEARNX MASTER QUIZ ROOM HISTORY TEST SUITE');
  console.log('====================================================\n');

  const testServer = await startMasterQuizTestServer();
  const BASE_URL = testServer.baseUrl;
  console.log(`📡 Isolated Master Quiz test server running at ${BASE_URL}`);

  let passed = 0;
  let failed = 0;

  function recordPass(msg: string) {
    console.log(`✔ [PASS] ${msg}`);
    passed++;
  }

  function recordFail(msg: string, err: any) {
    console.error(`✖ [FAIL] ${msg}:`, err?.message || err);
    failed++;
  }

  try {
    // 1. Setup Test Users
    const hostEmail = `mq_host_${Date.now()}@test.com`;
    const guestEmail = `mq_guest_${Date.now()}@test.com`;
    const bystanderEmail = `mq_bystander_${Date.now()}@test.com`;

    const hostSignup = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: hostEmail, password: 'Password123!', name: 'Host Student' })
    }).then(r => r.json());

    const hostToken = hostSignup.token || hostSignup.user?.token;
    const hostUserId = hostSignup.user?.id;
    assert(Boolean(hostToken && hostUserId), 'Host token and user ID received');

    const guestSignup = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: guestEmail, password: 'Password123!', name: 'Guest Student' })
    }).then(r => r.json());

    const guestToken = guestSignup.token || guestSignup.user?.token;
    const guestUserId = guestSignup.user?.id;
    assert(Boolean(guestToken && guestUserId), 'Guest token and user ID received');

    const bystanderSignup = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: bystanderEmail, password: 'Password123!', name: 'Bystander Student' })
    }).then(r => r.json());

    const bystanderToken = bystanderSignup.token || bystanderSignup.user?.token;
    assert(Boolean(bystanderToken), 'Bystander token received');

    recordPass('Section 0: Test users registered successfully');

    // 2. Setup notes for Host in serverDb
    const note1Id = `note_h1_${Date.now()}`;
    const note2Id = `note_h2_${Date.now()}`;

    const notesList = serverDb.getNotes();
    notesList.push(
      {
        id: note1Id,
        userId: hostUserId,
        title: 'Macroeconomics & Fiscal Policy',
        notesText: 'Fiscal policy involves government taxation and expenditure adjustments to stimulate or cool macroeconomic aggregate demand across fiscal quarters.',
        date: new Date().toISOString(),
        isDeleted: false
      } as any,
      {
        id: note2Id,
        userId: hostUserId,
        title: 'Monetary Policy & Central Banking',
        notesText: 'Central banks control money supply through reserve requirements, repo rate adjustments, and quantitative easing programs to ensure price stability.',
        date: new Date().toISOString(),
        isDeleted: false
      } as any
    );
    (serverDb as any).save();

    recordPass('Section 0: Host notes seeded successfully');

    // ----------------------------------------------------
    // TEST 1: Initial Empty States
    // ----------------------------------------------------
    const initCreated = await fetch(`${BASE_URL}/api/master-quiz/rooms/created`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());

    console.log("initCreated response:", initCreated);
    assert.strictEqual(initCreated.success, true);
    assert.strictEqual(initCreated.rooms.length, 0);
    recordPass('Test 1.1: Host initial Created Rooms is empty array');

    const initJoined = await fetch(`${BASE_URL}/api/master-quiz/rooms/joined`, {
      headers: { 'Authorization': `Bearer ${guestToken}` }
    }).then(r => r.json());

    assert.strictEqual(initJoined.success, true);
    assert.strictEqual(initJoined.rooms.length, 0);
    recordPass('Test 1.2: Guest initial Joined Rooms is empty array');

    // ----------------------------------------------------
    // TEST 2: Create Instant Room
    // ----------------------------------------------------
    const instantRoomRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/create`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Economics Finals Live Challenge',
        roomType: 'instant',
        questionCount: 25,
        selectedNoteIds: [note1Id, note2Id]
      })
    }).then(r => r.json());

    console.log("instantRoomRes response:", instantRoomRes);
    assert.strictEqual(instantRoomRes.success, true);
    const instantCode = instantRoomRes.room.code;
    assert(instantCode.startsWith('MQ-'), 'Instant room code starts with MQ-');
    recordPass(`Test 2.1: Instant Room created with code ${instantCode}`);

    // Verify it appears in Host Created Rooms
    const hostCreated1 = await fetch(`${BASE_URL}/api/master-quiz/rooms/created`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());

    assert.strictEqual(hostCreated1.success, true);
    assert.strictEqual(hostCreated1.rooms.length, 1);
    assert.strictEqual(hostCreated1.rooms[0].code, instantCode);
    assert.strictEqual(hostCreated1.rooms[0].title, 'Economics Finals Live Challenge');
    assert.strictEqual(hostCreated1.rooms[0].computedStatus, 'Live');
    assert.strictEqual(hostCreated1.rooms[0].participantCount, 1);
    assert.strictEqual(hostCreated1.rooms[0].questionCount, 25);
    recordPass('Test 2.2: Instant Room appears with correct metadata and computedStatus: Live in Host Created Rooms');

    // Verify it does NOT appear in Host Joined Rooms (no self-duplication)
    const hostJoined1 = await fetch(`${BASE_URL}/api/master-quiz/rooms/joined`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());
    assert.strictEqual(hostJoined1.rooms.length, 0, 'Host room must not duplicate into host joined rooms');
    recordPass('Test 2.3: Host own room does NOT appear in Host Joined Rooms (zero duplication)');

    // ----------------------------------------------------
    // TEST 3: Create Scheduled Room
    // ----------------------------------------------------
    const futureDate = new Date(Date.now() + 48 * 3600 * 1000); // 2 days ahead
    const schedDateStr = futureDate.toISOString().split('T')[0];
    const schedTimeStr = '14:30';

    const schedRoomRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/create`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Macro & Monetary Midterm Prep',
        roomType: 'scheduled',
        scheduledDate: schedDateStr,
        scheduledTime: schedTimeStr,
        questionCount: 50,
        selectedNoteIds: [note1Id, note2Id]
      })
    }).then(r => r.json());

    assert.strictEqual(schedRoomRes.success, true);
    const schedCode = schedRoomRes.room.code;
    recordPass(`Test 3.1: Scheduled Room created with code ${schedCode}`);

    // Verify Host Created Rooms now has 2 rooms, sorted newest first
    const hostCreated2 = await fetch(`${BASE_URL}/api/master-quiz/rooms/created`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());

    assert.strictEqual(hostCreated2.rooms.length, 2);
    assert.strictEqual(hostCreated2.rooms[0].code, schedCode, 'Newest room appears first');
    assert.strictEqual(hostCreated2.rooms[0].computedStatus, 'Upcoming');
    assert.strictEqual(hostCreated2.rooms[0].questionCount, 50);
    assert(hostCreated2.rooms[0].scheduledStartTime, 'Scheduled start time is present');
    recordPass('Test 3.2: Scheduled room displays computedStatus: Upcoming and scheduledStartTime correctly');

    // ----------------------------------------------------
    // TEST 4: Guest Joins Room -> Appears in Guest Joined Rooms
    // ----------------------------------------------------
    const joinRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/join`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${guestToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: instantCode, displayName: 'Guest Student' })
    }).then(r => r.json());

    assert.strictEqual(joinRes.success, true);
    recordPass(`Test 4.1: Guest joined room ${instantCode}`);

    // Verify it appears in Guest Joined Rooms
    const guestJoined2 = await fetch(`${BASE_URL}/api/master-quiz/rooms/joined`, {
      headers: { 'Authorization': `Bearer ${guestToken}` }
    }).then(r => r.json());

    assert.strictEqual(guestJoined2.success, true);
    assert.strictEqual(guestJoined2.rooms.length, 1);
    assert.strictEqual(guestJoined2.rooms[0].code, instantCode);
    assert.strictEqual(guestJoined2.rooms[0].title, 'Economics Finals Live Challenge');
    assert(Boolean(guestJoined2.rooms[0].hostName), 'Host name is present');
    assert.strictEqual(guestJoined2.rooms[0].participantCount, 2);
    recordPass('Test 4.2: Room appears in Guest Joined Rooms with host info and updated participant count');

    // Verify Bystander who never joined sees 0 rooms in Joined Rooms
    const bystanderJoined = await fetch(`${BASE_URL}/api/master-quiz/rooms/joined`, {
      headers: { 'Authorization': `Bearer ${bystanderToken}` }
    }).then(r => r.json());
    assert.strictEqual(bystanderJoined.rooms.length, 0);
    recordPass('Test 4.3: Bystander who never joined sees 0 joined rooms (tenant isolation)');

    // Verify Bystander sees 0 created rooms
    const bystanderCreated = await fetch(`${BASE_URL}/api/master-quiz/rooms/created`, {
      headers: { 'Authorization': `Bearer ${bystanderToken}` }
    }).then(r => r.json());
    assert.strictEqual(bystanderCreated.rooms.length, 0);
    recordPass('Test 4.4: Bystander sees 0 created rooms (tenant isolation)');

    // ----------------------------------------------------
    // TEST 5: Search & Status Filtering
    // ----------------------------------------------------
    // Search by code
    const searchCodeRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?search=${instantCode}`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());
    assert.strictEqual(searchCodeRes.rooms.length, 1);
    assert.strictEqual(searchCodeRes.rooms[0].code, instantCode);
    recordPass('Test 5.1: Search by exact room code returns matched room');

    // Search by title substring
    const searchTitleRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?search=Midterm`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());
    assert.strictEqual(searchTitleRes.rooms.length, 1);
    assert.strictEqual(searchTitleRes.rooms[0].code, schedCode);
    recordPass('Test 5.2: Search by title substring returns matched room');

    // Filter by status 'Upcoming'
    const filterUpcomingRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?status=Upcoming`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());
    assert.strictEqual(filterUpcomingRes.rooms.length, 1);
    assert.strictEqual(filterUpcomingRes.rooms[0].code, schedCode);
    recordPass('Test 5.3: Filter status=Upcoming returns only upcoming rooms');

    // Filter by status 'Live'
    const filterLiveRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?status=Live`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());
    assert.strictEqual(filterLiveRes.rooms.length, 1);
    assert.strictEqual(filterLiveRes.rooms[0].code, instantCode);
    recordPass('Test 5.4: Filter status=Live returns only live rooms');

    // ----------------------------------------------------
    // TEST 6: Room Details Endpoint & Privacy Verification
    // ----------------------------------------------------
    const detailsRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/${instantCode}/details`, {
      headers: { 'Authorization': `Bearer ${guestToken}` }
    }).then(r => r.json());

    assert.strictEqual(detailsRes.success, true);
    assert.strictEqual(detailsRes.room.code, instantCode);
    assert.strictEqual(detailsRes.participants.length, 2);

    // CRITICAL PRIVACY ASSERTIONS:
    // Ensure NO answers, scores, or question responses are exposed in history endpoints
    const stringifiedDetails = JSON.stringify(detailsRes);
    assert(!stringifiedDetails.includes('correctAnswer'), 'PRIVACY: correctAnswer must NOT be in details');
    assert(!stringifiedDetails.includes('canonicalCorrectText'), 'PRIVACY: canonicalCorrectText must NOT be in details');
    assert(!stringifiedDetails.includes('userAnswer'), 'PRIVACY: userAnswer must NOT be in details');
    assert(!stringifiedDetails.includes('evaluationMap'), 'PRIVACY: evaluationMap must NOT be in details');
    recordPass('Test 6.1: Room Details strictly enforces Privacy requirement (zero answers or questions exposed)');

    // Cross-user access check: Bystander cannot access details of unjoined room
    const bystanderDetailsRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/${instantCode}/details`, {
      headers: { 'Authorization': `Bearer ${bystanderToken}` }
    });
    assert.strictEqual(bystanderDetailsRes.status, 403, 'Bystander must be rejected with 403 Forbidden');
    recordPass('Test 6.2: Bystander access to unjoined room details rejected with HTTP 403 Forbidden');

    // ----------------------------------------------------
    // TEST 7: Persistence Verification
    // ----------------------------------------------------
    // Query local ServerStore directly to prove disk/json persistence
    const persistentRooms = serverDb.getMasterQuizRooms();
    const persistentParticipants = serverDb.getMasterQuizParticipants();

    const storedInstantRoom = persistentRooms.find(r => r.roomCode === instantCode);
    assert(storedInstantRoom, 'Instant room persisted in serverDb');
    assert.strictEqual(storedInstantRoom.title, 'Economics Finals Live Challenge');

    const storedGuestPart = persistentParticipants.find(p => p.roomCode === instantCode && p.userId === guestUserId);
    assert(storedGuestPart, 'Guest participant persisted in serverDb');
    assert.strictEqual(storedGuestPart.displayName, 'Guest Student');

    recordPass('Test 7.1: Room metadata and participant memberships persisted permanently in serverDb');

    // ----------------------------------------------------
    // TEST 8: Pagination Verification
    // ----------------------------------------------------
    const page1Res = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?page=1&limit=1`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());

    assert.strictEqual(page1Res.rooms.length, 1);
    assert.strictEqual(page1Res.totalCount, 2);
    assert.strictEqual(page1Res.page, 1);
    assert.strictEqual(page1Res.limit, 1);

    const page2Res = await fetch(`${BASE_URL}/api/master-quiz/rooms/created?page=2&limit=1`, {
      headers: { 'Authorization': `Bearer ${hostToken}` }
    }).then(r => r.json());

    assert.strictEqual(page2Res.rooms.length, 1);
    assert.notStrictEqual(page2Res.rooms[0].code, page1Res.rooms[0].code, 'Page 2 returns different room than Page 1');
    recordPass('Test 8.1: Pagination works cleanly across multi-room history');

    console.log('\n====================================================');
    console.log(`ALL TESTS PASSED: ${passed} / ${passed + failed}`);
    console.log('====================================================');
  } catch (err: any) {
    recordFail('Execution failed with uncaught exception', err);
    console.error(err);
    process.exitCode = 1;
  } finally {
    await testServer.close();
  }
}

runTests();
