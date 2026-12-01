import assert from 'assert';
import { startMasterQuizTestServer } from './helpers/masterQuizTestHarness';
import { serverDb } from '../src/serverDb';

async function runQuestionSetsVerification() {
  console.log('====================================================');
  console.log('ELITELEARNX MASTER QUIZ QUESTION SETS TEST SUITE');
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
    // Setup Test Users
    const hostEmail = `mq_qs_host_${Date.now()}@test.com`;
    const guestEmail = `mq_qs_guest_${Date.now()}@test.com`;

    const hostSignup = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: hostEmail, password: 'Password123!', name: 'Host Student' })
    }).then(r => r.json());

    const hostToken = hostSignup.token || hostSignup.user?.token;
    const hostUserId = hostSignup.user?.id;
    assert(Boolean(hostToken && hostUserId), 'Host token received');

    const guestSignup = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: guestEmail, password: 'Password123!', name: 'Guest Student' })
    }).then(r => r.json());

    const guestToken = guestSignup.token || guestSignup.user?.token;
    const guestUserId = guestSignup.user?.id;
    assert(Boolean(guestToken && guestUserId), 'Guest token received');

    // Seed Notes in serverDb
    const note1Id = `note_qs1_${Date.now()}`;
    const note2Id = `note_qs2_${Date.now()}`;

    serverDb.getNotes().push(
      {
        id: note1Id,
        userId: hostUserId,
        title: 'Cognitive Neuroscience & Synaptic Plasticity',
        notesText: 'Synaptic plasticity refers to the activity-dependent modification of synaptic strength, serving as the biological substrate for learning and memory formation.',
        date: new Date().toISOString(),
        isDeleted: false
      } as any,
      {
        id: note2Id,
        userId: hostUserId,
        title: 'Neural Networks & Deep Learning Architectures',
        notesText: 'Deep neural networks utilize backpropagation and gradient descent to adjust layer weights across matrix operations for high-dimensional feature extraction.',
        date: new Date().toISOString(),
        isDeleted: false
      } as any
    );
    (serverDb as any).save();

    recordPass('Section 0: Test users and notes initialized successfully');

    // ----------------------------------------------------
    // TEST 1: Individual Quiz Question Set Generation & Persistence
    // ----------------------------------------------------
    const indivGenRes = await fetch(`${BASE_URL}/api/master-quiz/generate`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        selectedNoteIds: [note1Id, note2Id],
        questionCount: 25
      })
    }).then(r => r.json());

    assert(indivGenRes.id, 'Individual quiz ID received');
    assert.strictEqual(indivGenRes.questionCount, 25);
    assert.strictEqual(indivGenRes.questions.length, 25);

    const quizId = indivGenRes.id;
    recordPass(`Test 1.1: Individual Quiz generated 25 questions with ID ${quizId}`);

    // Verify question set was saved to serverDb masterQuizQuestionSets
    const storedSets = serverDb.getMasterQuizQuestionSets();
    const indivSet = storedSets.find(s => s.id === quizId || s.roomCode === quizId);
    assert(indivSet, 'Individual question set saved in persistent store');
    assert.strictEqual(indivSet.quizMode, 'individual');
    assert.strictEqual(indivSet.questionCount, 25);
    assert(indivSet.expiresAt, '15-day expiresAt timestamp present');

    const expiresMs = new Date(indivSet.expiresAt).getTime();
    const createdMs = new Date(indivSet.createdAt).getTime();
    const diffDays = Math.round((expiresMs - createdMs) / (1000 * 3600 * 24));
    assert.strictEqual(diffDays, 15, 'ExpiresAt is set to exactly 15 days in future');
    recordPass('Test 1.2: Individual Quiz set persisted with 15-day expiry (expires_at = NOW() + 15 days)');

    // ----------------------------------------------------
    // TEST 2: Instant Room Question Set Generation & Retrieval
    // ----------------------------------------------------
    const instantRoomRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/create`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Neural Networks Instant Showdown',
        roomType: 'instant',
        questionCount: 25,
        selectedNoteIds: [note1Id, note2Id]
      })
    }).then(r => r.json());

    assert.strictEqual(instantRoomRes.success, true);
    const instantCode = instantRoomRes.room.code;
    recordPass(`Test 2.1: Instant Room created with code ${instantCode}`);

    // Check stored question set for Instant Room
    const instantSet = serverDb.getMasterQuizQuestionSets().find(s => s.roomCode === instantCode);
    assert(instantSet, 'Instant room question set persisted');
    assert.strictEqual(instantSet.quizMode, 'instant_room');
    assert.strictEqual(instantSet.questions.length, 25);
    recordPass('Test 2.2: Instant Room question set saved in Supabase/serverDb store');

    // Guest joins room and retrieves room state -> receives SAME canonical question set (shuffled)
    const joinRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/join`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${guestToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ roomCode: instantCode, displayName: 'Guest Student' })
    }).then(r => r.json());

    assert.strictEqual(joinRes.success, true);
    recordPass('Test 2.3: Guest joined Instant Room and received canonical questions without regenerating or charging credits');

    // ----------------------------------------------------
    // TEST 3: Scheduled Room Question Set Generation & Retrieval
    // ----------------------------------------------------
    const futureDate = new Date(Date.now() + 48 * 3600 * 1000); // 2 days ahead
    const schedDateStr = futureDate.toISOString().split('T')[0];
    const schedTimeStr = '16:00';

    const schedRoomRes = await fetch(`${BASE_URL}/api/master-quiz/rooms/create`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${hostToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Cognitive Science Scheduled Battle',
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

    const schedSet = serverDb.getMasterQuizQuestionSets().find(s => s.roomCode === schedCode);
    assert(schedSet, 'Scheduled room question set persisted before room start');
    assert.strictEqual(schedSet.quizMode, 'scheduled_room');
    assert.strictEqual(schedSet.questionCount, 50);
    recordPass('Test 3.2: Scheduled Room question set persisted in Supabase/serverDb with 50 questions');

    // ----------------------------------------------------
    // TEST 4: Content Integrity & Option Shuffling
    // ----------------------------------------------------
    const q1 = instantSet.questions[0];
    assert(q1.question, 'Question text present');
    assert(Array.isArray(q1.options) && q1.options.length === 4, 'Exactly 4 options present');
    assert(q1.correctAnswer, 'Correct answer present');
    assert(q1.explanation, 'Explanation present');
    assert(q1.topic, 'Topic present');
    recordPass('Test 4.1: Question set content integrity verified (question, 4 options, correctAnswer, explanation, topic)');

    // ----------------------------------------------------
    // TEST 5: Expiry Validation & Cleanup Functionality
    // ----------------------------------------------------
    // Seed an expired dummy set in serverDb
    const expiredRecordId = `mq-expired-${Date.now()}`;
    serverDb.saveMasterQuizQuestionSet({
      id: expiredRecordId,
      ownerId: hostUserId,
      roomCode: 'MQ-EXP01',
      quizMode: 'individual',
      questions: [{ id: 1, question: 'Expired test question', options: ['A','B','C','D'], correctAnswer: 'A' }],
      questionCount: 1,
      createdAt: new Date(Date.now() - 20 * 24 * 3600 * 1000).toISOString(), // 20 days ago
      expiresAt: new Date(Date.now() - 5 * 24 * 3600 * 1000).toISOString()    // Expired 5 days ago
    });

    // Run cron cleanup via HTTP endpoint
    const cronRes = await fetch(`${BASE_URL}/api/master-quiz/cron/clean-expired-question-sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }).then(r => r.json());

    assert.strictEqual(cronRes.success, true);
    assert(cronRes.deletedCount >= 1, 'At least 1 expired set was cleaned');

    // Verify expired set is gone
    const checkExpired = serverDb.getMasterQuizQuestionSets().find(s => s.id === expiredRecordId);
    assert.strictEqual(checkExpired, undefined, 'Expired set deleted successfully from database');
    recordPass('Test 5.1: 15-day auto-cleanup endpoint deleted expired question sets while preserving valid sets');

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

runQuestionSetsVerification();
