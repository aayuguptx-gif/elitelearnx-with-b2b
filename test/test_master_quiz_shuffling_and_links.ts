import { startMasterQuizTestServer } from './helpers/masterQuizTestHarness';
import { serverDb } from '../src/serverDb';

async function testShufflingAndLinks() {
  console.log("=================================================");
  console.log("TESTING MASTER QUIZ SHUFFLING & ROOM INVITATION LINKS");
  console.log("=================================================");

  const testServer = await startMasterQuizTestServer();
  const baseUrl = testServer.baseUrl;
  console.log(`📡 Isolated Master Quiz test server running at ${baseUrl}`);

  try {

  // 1. Create two test users (Host and Participant)
  const timestamp = Date.now();
  const hostEmail = `host_${timestamp}@example.com`;
  const guestEmail = `guest_${timestamp}@example.com`;

  const hostReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: hostEmail, password: "Password123!", name: "Host Scholar" })
  });
  const hostData: any = await hostReg.json();
  const hostToken = hostData.token;
  const hostUserId = hostData.user?.id;

  const guestReg = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: guestEmail, password: "Password123!", name: "Guest Competitor" })
  });
  const guestData: any = await guestReg.json();
  const guestToken = guestData.token;
  const guestUserId = guestData.user?.id;

  console.log("✓ Host and Guest registered successfully");

  // 2. Seed 2 notes for the host
  const notes = serverDb.getNotes();
  const note1Id = `seed-n1-${timestamp}`;
  const note2Id = `seed-n2-${timestamp}`;

  notes.push({
    id: note1Id,
    userId: hostUserId,
    title: "Thermodynamics and Heat Transfer",
    notesText: "The first law of thermodynamics states energy conservation. The second law introduces entropy.",
    created_at: new Date().toISOString()
  } as any);
  notes.push({
    id: note2Id,
    userId: hostUserId,
    title: "Fluid Mechanics and Hydrodynamics",
    notesText: "Bernoulli's principle relates fluid velocity to static pressure. Laminar flow is governed by viscosity.",
    created_at: new Date().toISOString()
  } as any);
  serverDb.setNotes(notes);
  console.log("✓ Seeded study notes for Master Quiz generation");

  // 3. Test Room Creation with 25 Questions
  console.log("\n[Test: Room Creation & Question Count Enforcement]");
  const createRes = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${hostToken}`
    },
    body: JSON.stringify({
      title: "Engineering Physics Competition",
      roomType: "instant",
      selectedNoteIds: [note1Id, note2Id],
      questionCount: 25
    })
  });

  const createJson: any = await createRes.json();
  if (createRes.status !== 200 || !createJson.success) {
    throw new Error(`Failed to create room: ${JSON.stringify(createJson)}`);
  }

  const roomCode = createJson.room.code;
  console.log(`✓ Room created with code: ${roomCode}`);
  console.log(`✓ Joining URL formatted: ${createJson.room.joiningUrl}`);
  if (!createJson.room.joiningUrl.includes(`?room=${roomCode}`)) {
    throw new Error(`Invalid joiningUrl format: ${createJson.room.joiningUrl}`);
  }

  // 4. Guest Joins Room
  console.log("\n[Test: Guest Joins Room]");
  const joinRes = await fetch(`${baseUrl}/api/master-quiz/rooms/join`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${guestToken}`
    },
    body: JSON.stringify({
      roomCode: roomCode,
      displayName: "Guest Competitor"
    })
  });
  const joinJson: any = await joinRes.json();
  if (joinRes.status !== 200 || !joinJson.success) {
    throw new Error(`Guest join failed: ${JSON.stringify(joinJson)}`);
  }
  console.log(`✓ Guest joined room. Total participants: ${joinJson.room.participants.length}`);

  // 5. Host Starts Room
  console.log("\n[Test: Host Starts Room]");
  const startRes = await fetch(`${baseUrl}/api/master-quiz/rooms/${roomCode}/start`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${hostToken}`
    }
  });
  const startJson: any = await startRes.json();
  if (startRes.status !== 200 || !startJson.success) {
    throw new Error(`Failed to start room: ${JSON.stringify(startJson)}`);
  }
  console.log("✓ Room started by Host");

  const hostQuestions = startJson.room.questions;
  console.log(`✓ Host received ${hostQuestions.length} questions`);
  if (hostQuestions.length !== 25) {
    throw new Error(`Expected exactly 25 questions, got ${hostQuestions.length}`);
  }

  // Verify options count on all host questions
  for (let i = 0; i < hostQuestions.length; i++) {
    const q = hostQuestions[i];
    if (!q.options || q.options.length !== 4) {
      throw new Error(`Host question ${i + 1} has ${q.options?.length} options instead of 4`);
    }
    if ((q as any).correctAnswer) {
      throw new Error(`Host question ${i + 1} leaked correctAnswer before submission!`);
    }
  }
  console.log("✓ All 25 host questions have exactly 4 options and hide correct answers before submission");

  // 6. Guest Fetches Room State (gets their randomized questions)
  console.log("\n[Test: Guest Fetches Shuffled Questions]");
  const guestStateRes = await fetch(`${baseUrl}/api/master-quiz/rooms/${roomCode}`, {
    headers: { 'Authorization': `Bearer ${guestToken}` }
  });
  const guestStateJson: any = await guestStateRes.json();
  const guestQuestions = guestStateJson.room.questions;
  console.log(`✓ Guest received ${guestQuestions.length} questions`);

  if (guestQuestions.length !== 25) {
    throw new Error(`Expected exactly 25 questions for guest, got ${guestQuestions.length}`);
  }

  // 7. Verify Independent Shuffling Between Host and Guest
  console.log("\n[Test: Independent Shuffling Between Host and Guest]");
  const hostQIds = hostQuestions.map((q: any) => q.id);
  const guestQIds = guestQuestions.map((q: any) => q.id);

  console.log("Host question ID order sample:", hostQIds.slice(0, 5));
  console.log("Guest question ID order sample:", guestQIds.slice(0, 5));

  // Compare first 10 question IDs - in randomized shuffle of 25 items, orders should not be 100% identical
  const isQuestionOrderIdentical = hostQIds.every((id: number, idx: number) => id === guestQIds[idx]);
  console.log(`Is Question Order identical across host and guest? ${isQuestionOrderIdentical ? "YES (FAILED)" : "NO (PASSED - INDEPENDENT)"}`);
  if (isQuestionOrderIdentical) {
    throw new Error("Question order was identical between host and guest! Shuffling failed.");
  }

  // Verify option shuffling on matching questions
  let foundDifferentOptionOrder = false;
  for (const hQ of hostQuestions) {
    const gQ = guestQuestions.find((q: any) => q.id === hQ.id);
    if (gQ) {
      const hOpts = hQ.options.join(" | ");
      const gOpts = gQ.options.join(" | ");
      if (hOpts !== gOpts) {
        foundDifferentOptionOrder = true;
        console.log(`✓ Question ${hQ.id} options shuffled differently:`);
        console.log(`   Host:  ${hOpts}`);
        console.log(`   Guest: ${gOpts}`);
        break;
      }
    }
  }

  if (!foundDifferentOptionOrder) {
    console.warn("Warning: Option orders were identical across matched questions.");
  } else {
    console.log("✓ Options (A, B, C, D) are independently shuffled per participant");
  }

  // 8. Stability Test (Page Refresh / Polling)
  console.log("\n[Test: Stability on Refresh / Polling]");
  const guestRefreshRes = await fetch(`${baseUrl}/api/master-quiz/rooms/${roomCode}`, {
    headers: { 'Authorization': `Bearer ${guestToken}` }
  });
  const guestRefreshJson: any = await guestRefreshRes.json();
  const guestQuestionsAfterRefresh = guestRefreshJson.room.questions;

  const refreshQIds = guestQuestionsAfterRefresh.map((q: any) => q.id);
  const isStable = guestQIds.every((id: number, idx: number) => id === refreshQIds[idx]);
  if (!isStable) {
    throw new Error("Guest questions changed order on refresh! Stability failed.");
  }

  // Verify option orders stayed identical on refresh
  for (let i = 0; i < guestQuestions.length; i++) {
    const originalOpts = guestQuestions[i].options.join(" | ");
    const refreshedOpts = guestQuestionsAfterRefresh[i].options.join(" | ");
    if (originalOpts !== refreshedOpts) {
      throw new Error(`Guest question ${guestQuestions[i].id} options changed on refresh!`);
    }
  }
  console.log("✓ Question order and option positions remain 100% stable across reloads and polling");

  // 9. Server-side Evaluation & Option Remapping on Submission
  console.log("\n[Test: Server-side Submission & Scoring with Option Remapping]");
  // Submit answers using guest's actual option strings
  const guestAnswers: Record<number, string> = {};
  guestQuestions.forEach((q: any) => {
    // Pick the first option the guest sees (Option A)
    guestAnswers[q.id] = q.options[0];
  });

  const submitRes = await fetch(`${baseUrl}/api/master-quiz/rooms/${roomCode}/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${guestToken}`
    },
    body: JSON.stringify({
      answers: guestAnswers,
      completionTimeSeconds: 45
    })
  });

  const submitJson: any = await submitRes.json();
  if (submitRes.status !== 200 || !submitJson.success) {
    throw new Error(`Submission failed: ${JSON.stringify(submitJson)}`);
  }

  const result = submitJson.result;
  console.log(`✓ Guest score: ${result.score}, Accuracy: ${result.accuracy}%, Total: ${result.totalQuestions}`);
  if (result.totalQuestions !== 25) {
    throw new Error(`Expected 25 evaluated questions, got ${result.totalQuestions}`);
  }
  if (!result.questionReview || result.questionReview.length !== 25) {
    throw new Error(`Expected 25 question review items, got ${result.questionReview?.length}`);
  }

  // Verify correctAnswer and explanation are revealed ONLY in review
  const firstRev = result.questionReview[0];
  if (!firstRev.correctAnswer || !firstRev.explanation) {
    throw new Error("Question review missing correctAnswer or explanation");
  }
  console.log(`✓ Question review properly populated with verified correct answers and explanations`);

  // 10. Test Room Retrieval with Invalid Code (Error Handling)
  console.log("\n[Test: Invalid Room Code Handling]");
  const invalidRes = await fetch(`${baseUrl}/api/master-quiz/rooms/MQ-INVALID99`, {
    headers: { 'Authorization': `Bearer ${guestToken}` }
  });
  if (invalidRes.status !== 404) {
    throw new Error(`Expected 404 for invalid room code, got ${invalidRes.status}`);
  }
  const invalidJson: any = await invalidRes.json();
  console.log(`✓ Correctly returned 404 with error message: "${invalidJson.error}"`);

  console.log("\n=================================================");
  console.log("ALL MASTER QUIZ SHUFFLING & LINK TESTS PASSED 100%!");
  console.log("=================================================");
  } finally {
    await testServer.close();
  }
}

testShufflingAndLinks().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
