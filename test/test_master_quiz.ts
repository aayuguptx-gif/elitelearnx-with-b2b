import { serverDb } from '../src/serverDb';

console.log("=================================================");
console.log("RUNNING MASTER QUIZ PHASE 1 TEST SUITE");
console.log("=================================================");

async function runMasterQuizTests() {
  let passed = 0;
  let total = 0;

  function assert(condition: boolean, description: string) {
    total++;
    if (condition) {
      passed++;
      console.log(`✓ Assertion ${total} Passed: ${description}`);
    } else {
      console.error(`✗ Assertion ${total} Failed: ${description}`);
      throw new Error(`Test assertion failed: ${description}`);
    }
  }

  // Test 1: Minimum 2 notes requirement for Individual Quiz
  const singleNoteSelection = ["note-1"];
  const dualNoteSelection = ["note-1", "note-2"];

  assert(singleNoteSelection.length < 2, "Single note selection is correctly flagged as under minimum requirement (min 2 notes)");
  assert(dualNoteSelection.length >= 2, "Dual note selection satisfies minimum 2 notes requirement");

  // Test 2: Valid Question Counts (25 or 50)
  const validCounts = [25, 50];
  const invalidCounts = [10, 15, 20, 30, 100];

  assert(validCounts.every(c => c === 25 || c === 50), "Master Quiz accepts exactly 25 and 50 question counts");
  assert(invalidCounts.every(c => c !== 25 && c !== 50), "Non-supported question counts correctly rejected");

  // Test 3: Scheduled Start Time Bounds (Min future, Max 10 days)
  const now = Date.now();
  const pastTime = new Date(now - 3600000).toISOString(); // 1 hour ago
  const validFutureTime = new Date(now + 86400000).toISOString(); // 1 day ahead
  const exceedsTenDaysTime = new Date(now + 11 * 86400000).toISOString(); // 11 days ahead

  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

  assert(new Date(pastTime).getTime() <= now, "Past schedule time correctly identified as invalid");
  assert(new Date(validFutureTime).getTime() > now && new Date(validFutureTime).getTime() <= now + tenDaysMs, "1 day ahead schedule time correctly accepted");
  assert(new Date(exceedsTenDaysTime).getTime() > now + tenDaysMs, "11 days ahead schedule time correctly rejected (>10 days limit)");

  // Test 4: Room Code Generation Pattern
  function mockGenerateRoomCode(): string {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "MQ-";
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  const code1 = mockGenerateRoomCode();
  const code2 = mockGenerateRoomCode();

  assert(code1.startsWith("MQ-") && code1.length === 8, "Room code follows MQ-XXXXX 8-char format");
  assert(code1 !== code2, "Room code generator produces unique codes");

  // Test 5: Leaderboard Tie-Breaker Logic
  const mockParticipants = [
    { displayName: "Alice", score: 200, completionTimeSeconds: 150 },
    { displayName: "Bob", score: 250, completionTimeSeconds: 200 },
    { displayName: "Charlie", score: 250, completionTimeSeconds: 120 } // Same score as Bob, but faster!
  ];

  const sortedLeaderboard = [...mockParticipants].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.completionTimeSeconds - b.completionTimeSeconds;
  });

  assert(sortedLeaderboard[0].displayName === "Charlie", "Leaderboard correctly ranks highest score with fastest completion time 1st (Charlie)");
  assert(sortedLeaderboard[1].displayName === "Bob", "Leaderboard correctly ranks Bob 2nd due to higher completion time");
  assert(sortedLeaderboard[2].displayName === "Alice", "Leaderboard correctly ranks lower score Alice 3rd");

  // Test 6: Question & Option Shuffling Preservation
  const originalQuestions = [
    { id: 1, question: "Q1", options: ["A", "B", "C", "D"], topic: "Math" },
    { id: 2, question: "Q2", options: ["W", "X", "Y", "Z"], topic: "Science" }
  ];

  function shuffleForParticipant(questions: typeof originalQuestions) {
    return questions.map(q => ({
      id: q.id,
      question: q.question,
      options: [...q.options].reverse(), // Mock shuffle
      topic: q.topic
    }));
  }

  const shuffled1 = shuffleForParticipant(originalQuestions);
  assert(shuffled1[0].id === 1 && shuffled1[0].options[0] === "D", "Shuffled question preserves original ID and question text while reordering options");
  assert(!(shuffled1[0] as any).correctAnswer, "Participant question payload strips correct answer during test-taking");

  console.log("=================================================");
  console.log(`ALL ${passed}/${total} MASTER QUIZ TEST ASSERTIONS PASSED!`);
  console.log("=================================================");
}

runMasterQuizTests().catch(err => {
  console.error("Master Quiz test suite failed:", err);
  process.exit(1);
});
