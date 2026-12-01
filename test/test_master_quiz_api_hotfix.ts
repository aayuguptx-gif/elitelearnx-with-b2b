import { startMasterQuizTestServer } from './helpers/masterQuizTestHarness';
import { serverDb } from '../src/serverDb';

async function testMasterQuizApiHotfix() {
  console.log("=================================================");
  console.log("RUNNING MASTER QUIZ API HOTFIX REAL HTTP TEST");
  console.log("=================================================");

  const testServer = await startMasterQuizTestServer();
  const baseUrl = testServer.baseUrl;
  console.log(`📡 Isolated Master Quiz test server running at ${baseUrl}`);

  try {

  // Test 1: Missing Authentication
  console.log("\n[Test 1] POST /api/master-quiz/rooms/create - Missing Auth");
  const resNoAuth = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ selectedNoteIds: ["note-1", "note-2"] })
  });
  console.log(`Status: ${resNoAuth.status}`);
  if (resNoAuth.status !== 401) {
    throw new Error(`Expected 401 Unauthorized for missing token, got ${resNoAuth.status}`);
  }
  console.log("✓ Correctly returned 401 Unauthorized for missing auth");

  // Register or create a test session
  console.log("\n[Auth] Creating authenticated test user session...");
  const userEmail = `testmasterquiz_${Date.now()}@example.com`;
  const authRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: userEmail,
      password: "TestPassword123!",
      name: "Hotfix Test Student"
    })
  });
  const authData: any = await authRes.json();
  const token = authData.token || authData.user?.token;
  const userId = authData.user?.id;
  if (!token || !userId) {
    throw new Error("Failed to authenticate test user: " + JSON.stringify(authData));
  }
  console.log(`✓ User registered (ID: ${userId}) and authenticated successfully with token`);

  // Seed 2 valid saved study notes into serverDb for this user
  const notes = serverDb.getNotes();
  notes.push({
    id: `hotfix-note-1-${Date.now()}`,
    userId: userId,
    title: "Cellular Biology Fundamentals",
    notesText: "Mitochondria are the powerhouses of the cell. They generate ATP through cellular respiration.",
    created_at: new Date().toISOString()
  } as any);
  notes.push({
    id: `hotfix-note-2-${Date.now()}`,
    userId: userId,
    title: "Genetics and DNA Structure",
    notesText: "DNA is composed of double-stranded nucleotide chains containing adenine, thymine, cytosine, and guanine.",
    created_at: new Date().toISOString()
  } as any);
  serverDb.setNotes(notes);

  const noteId1 = notes[notes.length - 2].id;
  const noteId2 = notes[notes.length - 1].id;

  // Test 2: Insufficient Source Notes (< 2 notes)
  console.log("\n[Test 2] POST /api/master-quiz/rooms/create - Insufficient Notes (< 2)");
  const resFewNotes = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ selectedNoteIds: [noteId1] })
  });
  console.log(`Status: ${resFewNotes.status}`);
  const jsonFewNotes: any = await resFewNotes.json();
  console.log(`Error Message: ${jsonFewNotes.error}`);
  if (resFewNotes.status !== 400 || !jsonFewNotes.error?.includes("At least 2")) {
    throw new Error(`Expected 400 Bad Request for <2 notes, got ${resFewNotes.status}`);
  }
  console.log("✓ Correctly returned 400 Bad Request for <2 notes");

  // Test 3: Invalid Scheduled Start Time (In the past)
  console.log("\n[Test 3] POST /api/master-quiz/rooms/create - Scheduled Start Time in Past");
  const resPastTime = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ 
      selectedNoteIds: [noteId1, noteId2],
      roomType: "scheduled",
      scheduledStartTime: new Date(Date.now() - 3600000).toISOString()
    })
  });
  console.log(`Status: ${resPastTime.status}`);
  const jsonPastTime: any = await resPastTime.json();
  console.log(`Error Message: ${jsonPastTime.error}`);
  if (resPastTime.status !== 400) {
    throw new Error(`Expected 400 Bad Request for past scheduledStartTime, got ${resPastTime.status}`);
  }
  console.log("✓ Correctly returned 400 Bad Request for past schedule time");

  // Test 4: Valid Instant Room Creation
  console.log("\n[Test 4] POST /api/master-quiz/rooms/create - Valid Instant Room");
  const resInstant = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ 
      title: "Biology Finals Challenge",
      roomType: "instant",
      selectedNoteIds: [noteId1, noteId2],
      questionCount: 25
    })
  });
  console.log(`Status: ${resInstant.status}`);
  const jsonInstant: any = await resInstant.json();
  console.log("Room Created:", jsonInstant.success, jsonInstant.room?.code);
  if (resInstant.status !== 200 || !jsonInstant.success || !jsonInstant.room?.code?.startsWith("MQ-")) {
    throw new Error(`Failed to create instant room: ${JSON.stringify(jsonInstant)}`);
  }
  console.log(`✓ Instant room created successfully with code: ${jsonInstant.room.code}`);

  // Test 5: Valid Scheduled Room Creation
  console.log("\n[Test 5] POST /api/master-quiz/rooms/create - Valid Scheduled Room");
  const scheduledTime = new Date(Date.now() + 86400000).toISOString(); // 24h in future
  const resScheduled = await fetch(`${baseUrl}/api/master-quiz/rooms/create`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ 
      title: "Tomorrow Physics Tournament",
      roomType: "scheduled",
      scheduledStartTime: scheduledTime,
      selectedNoteIds: [noteId1, noteId2],
      questionCount: 50
    })
  });
  console.log(`Status: ${resScheduled.status}`);
  const jsonScheduled: any = await resScheduled.json();
  console.log("Scheduled Room Created:", jsonScheduled.success, jsonScheduled.room?.code);
  if (resScheduled.status !== 200 || !jsonScheduled.success || !jsonScheduled.room?.code?.startsWith("MQ-")) {
    throw new Error(`Failed to create scheduled room: ${JSON.stringify(jsonScheduled)}`);
  }
  console.log(`✓ Scheduled room created successfully with code: ${jsonScheduled.room.code}`);

  // Test 6: Retest Existing Endpoint POST /api/master-quiz/generate
  console.log("\n[Test 6] Retesting POST /api/master-quiz/generate");
  const resGen = await fetch(`${baseUrl}/api/master-quiz/generate`, {
    method: 'POST',
    headers: { 
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}` 
    },
    body: JSON.stringify({ 
      selectedNoteIds: [noteId1, noteId2],
      questionCount: 25
    })
  });
  console.log(`Status: ${resGen.status}`);
  const jsonGen: any = await resGen.json();
  if (resGen.status !== 200 || !jsonGen.questions || jsonGen.questions.length !== 25) {
    throw new Error(`Failed to generate individual master quiz: ${JSON.stringify(jsonGen)}`);
  }
  console.log(`✓ Individual Master Quiz generation verified: ${jsonGen.questions.length} questions returned`);

  console.log("\n=================================================");
  console.log("ALL REAL HTTP ENDPOINT HOTFIX TESTS PASSED 100%");
  console.log("=================================================");
  } finally {
    await testServer.close();
  }
}

testMasterQuizApiHotfix().catch(err => {
  console.error("Hotfix test error:", err);
  process.exit(1);
});
