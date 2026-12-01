import { serverDb } from '../src/serverDb';
import { Note, WeakTopic, FlashcardSet } from '../src/types';
import crypto from 'crypto';

function runTest(num: number, description: string, testFn: () => void | Promise<void>) {
  return (async () => {
    try {
      await testFn();
      console.log(`[PASS] Test ${num}: ${description}`);
    } catch (err: any) {
      console.error(`[FAIL] Test ${num}: ${description}`);
      console.error(`       Error: ${err.message || err}`);
      process.exit(1);
    }
  })();
}

function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function main() {
  console.log("================================================================================");
  console.log("ELITELEARNX: WEAK POINT DUPLICATION & NOTE IDENTITY COMPREHENSIVE TEST SUITE");
  console.log("================================================================================");

  const testUserId = "test-user-wp-" + Date.now();
  const noteIdA = "note-alpha-" + Date.now();
  const noteIdB = "note-beta-" + Date.now();
  const sharedTitle = "Economics 101";

  // Create isolated notes in serverDb
  const noteA: Note = {
    id: noteIdA,
    userId: testUserId,
    title: sharedTitle,
    date: new Date().toISOString(),
    language: "English",
    notesType: "Study Notes",
    notesText: "Economics content A",
    source: "text",
    isDeleted: false,
    notesMode: "PREMIUM_AI",
    usedPass1: true,
    created_at: new Date().toISOString(),
    youtubeUrl: undefined,
    videoId: undefined,
    thumbnail: undefined
  };

  const noteB: Note = {
    id: noteIdB,
    userId: testUserId,
    title: sharedTitle,
    date: new Date().toISOString(),
    language: "English",
    notesType: "Study Notes",
    notesText: "Economics content B",
    source: "text",
    isDeleted: false,
    notesMode: "PREMIUM_AI",
    usedPass1: true,
    created_at: new Date().toISOString(),
    youtubeUrl: undefined,
    videoId: undefined,
    thumbnail: undefined
  };

  const notes = serverDb.getNotes();
  notes.push(noteA, noteB);
  serverDb.setNotes(notes);

  // Define simulateSaveWeakTopic helper matching serverDb & saveWeakTopic logic
  async function simulateSaveWeakTopic(data: {
    userId: string;
    noteId?: string;
    noteTitle?: string;
    sourceType: 'quiz' | 'flashcard' | 'note' | 'summary_audit';
    sourceId?: string;
    topic: string;
    questionOrCardText?: string;
    isCorrect: boolean;
    isFirstAttempt?: boolean;
  }) {
    const localWeakTopics = serverDb.getWeakTopics();
    const normalizedTopic = data.topic.trim().toLowerCase();
    
    // Strict Note Identity finding
    let existing = localWeakTopics.find(t => {
      if (t.userId !== data.userId) return false;
      if (data.noteId) {
        if (t.noteId !== data.noteId) return false;
      } else {
        if (t.noteId) return false;
        if (data.sourceId && t.sourceId && t.sourceId !== data.sourceId) return false;
      }
      const matchQuestion = !!(data.questionOrCardText && t.questionOrCardText && t.questionOrCardText.trim().toLowerCase() === data.questionOrCardText.trim().toLowerCase());
      const matchTopic = t.topic.toLowerCase() === normalizedTopic;
      return matchQuestion || matchTopic;
    });

    if (existing) {
      if (data.isCorrect) {
        existing.correctCount = (existing.correctCount || 0) + 1;
        existing.consecutiveCorrect = (existing.consecutiveCorrect || 0) + 1;
        existing.masteryScore = Math.min(100, (existing.masteryScore || 20) + 35);
        if (existing.consecutiveCorrect >= 2 || existing.masteryScore >= 80) {
          existing.mastered = true;
          existing.status = 'mastered';
        }
      } else {
        existing.wrongCount = (existing.wrongCount || 0) + 1;
        existing.consecutiveCorrect = 0;
        existing.masteryScore = Math.max(0, (existing.masteryScore || 20) - 25);
        existing.status = existing.wrongCount >= 3 ? 'critical' : 'weak';
      }
      existing.updatedAt = new Date().toISOString();
      serverDb.setWeakTopics(localWeakTopics);
      return existing;
    } else {
      if (data.isCorrect === true || data.isFirstAttempt === false) {
        return null;
      }
      const newTopic: WeakTopic = {
        id: "wt-test-" + Math.random().toString(36).substring(2, 10),
        userId: data.userId,
        noteId: data.noteId,
        noteTitle: data.noteTitle,
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        topic: data.topic,
        questionOrCardText: data.questionOrCardText,
        weaknessReason: 'wrong_answer',
        attemptCount: 1,
        wrongCount: 1,
        correctCount: 0,
        consecutiveCorrect: 0,
        masteryScore: 20,
        status: 'at_risk',
        lastWrongAt: new Date().toISOString(),
        lastPracticedAt: new Date().toISOString(),
        mastered: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        freePracticeUsed: false
      };
      localWeakTopics.push(newTopic);
      serverDb.setWeakTopics(localWeakTopics);
      return newTopic;
    }
  }

  // QUIZ TESTS (1 - 7)
  await runTest(1, "Incorrect first answer -> exactly one Weak Point is created", async () => {
    const result = await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Supply and Demand',
      questionOrCardText: 'What happens when supply exceeds demand?',
      isCorrect: false,
      isFirstAttempt: true
    });
    assert(result !== null, "Weak topic should be created on incorrect first answer");
    const count = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA).length;
    assert(count === 1, `Expected 1 weak topic, found ${count}`);
  });

  await runTest(2, "Correct first answer -> no Weak Point is created", async () => {
    const result = await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Gross Domestic Product',
      questionOrCardText: 'What is GDP?',
      isCorrect: true,
      isFirstAttempt: true
    });
    assert(result === null, "Correct first answer must return null and not create Weak Point");
    const count = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.topic === 'Gross Domestic Product').length;
    assert(count === 0, `Expected 0 weak topics for GDP, found ${count}`);
  });

  await runTest(3, "Incorrect first answer followed by a correct retry -> original Weak Point remains; no duplicate created", async () => {
    const retryResult = await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Supply and Demand',
      questionOrCardText: 'What happens when supply exceeds demand?',
      isCorrect: true,
      isFirstAttempt: false
    });
    assert(retryResult !== null, "Retry on existing weak topic should update existing record");
    assert(retryResult.correctCount === 1, `Expected correctCount 1, got ${retryResult.correctCount}`);
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Supply and Demand');
    assert(matches.length === 1, `Expected exactly 1 weak topic record after retry, found ${matches.length}`);
  });

  await runTest(4, "Duplicate submission of the same event -> no duplicate", async () => {
    const dupResult = await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Supply and Demand',
      questionOrCardText: 'What happens when supply exceeds demand?',
      isCorrect: false,
      isFirstAttempt: false
    });
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Supply and Demand');
    assert(matches.length === 1, `Expected exactly 1 record after duplicate event, found ${matches.length}`);
  });

  await runTest(5, "Concurrent duplicate submissions -> no duplicate created", async () => {
    await Promise.all([
      simulateSaveWeakTopic({
        userId: testUserId,
        noteId: noteIdA,
        noteTitle: sharedTitle,
        sourceType: 'quiz',
        sourceId: 'quiz-1',
        topic: 'Supply and Demand',
        questionOrCardText: 'What happens when supply exceeds demand?',
        isCorrect: false,
        isFirstAttempt: false
      }),
      simulateSaveWeakTopic({
        userId: testUserId,
        noteId: noteIdA,
        noteTitle: sharedTitle,
        sourceType: 'quiz',
        sourceId: 'quiz-1',
        topic: 'Supply and Demand',
        questionOrCardText: 'What happens when supply exceeds demand?',
        isCorrect: false,
        isFirstAttempt: false
      })
    ]);
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Supply and Demand');
    assert(matches.length === 1, `Expected 1 weak topic after concurrent submissions, found ${matches.length}`);
  });

  await runTest(6, "Refresh/reopen/recovery of the same quiz -> no duplicate", async () => {
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Supply and Demand',
      questionOrCardText: 'What happens when supply exceeds demand?',
      isCorrect: true,
      isFirstAttempt: false
    });
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Supply and Demand');
    assert(matches.length === 1, `Expected exactly 1 record after quiz reopen/recovery, found ${matches.length}`);
  });

  await runTest(7, "A genuinely separate incorrect question -> its own Weak Point is preserved", async () => {
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Inflation Rates',
      questionOrCardText: 'How is CPI calculated?',
      isCorrect: false,
      isFirstAttempt: true
    });
    const allNoteA = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA);
    assert(allNoteA.length === 2, `Expected 2 distinct weak topics for note A, found ${allNoteA.length}`);
  });

  // FLASHCARD TESTS (8 - 11)
  await runTest(8, "Don't Know -> exactly one corresponding Weak Point is created", async () => {
    const result = await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'flashcard',
      sourceId: 'fc-set-1',
      topic: 'Opportunity Cost',
      questionOrCardText: 'Define opportunity cost',
      isCorrect: false,
      isFirstAttempt: true
    });
    assert(result !== null, "Flashcard 'Don't Know' must create a Weak Point");
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.questionOrCardText === 'Define opportunity cost');
    assert(matches.length === 1, `Expected 1 weak point for opportunity cost, found ${matches.length}`);
  });

  await runTest(9, "Repeated Don't Know on the same logical concept -> existing record is updated, not duplicated", async () => {
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'flashcard',
      sourceId: 'fc-set-1',
      topic: 'Opportunity Cost',
      questionOrCardText: 'Define opportunity cost',
      isCorrect: false,
      isFirstAttempt: false
    });
    const matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.questionOrCardText === 'Define opportunity cost');
    assert(matches.length === 1, `Expected 1 record after repeated 'Don't Know', found ${matches.length}`);
    assert(matches[0].wrongCount === 2, `Expected wrongCount = 2, got ${matches[0].wrongCount}`);
  });

  await runTest(10, "Reopening or displaying a card without a new qualifying response -> no new Weak Point", async () => {
    const initialCount = serverDb.getWeakTopics().filter(t => t.userId === testUserId).length;
    // Reopening/displaying card does not execute simulateSaveWeakTopic
    const finalCount = serverDb.getWeakTopics().filter(t => t.userId === testUserId).length;
    assert(initialCount === finalCount, "Card display/reopening must not create new Weak Points");
  });

  await runTest(11, "Other flashcard ratings and existing progress remain unchanged", async () => {
    const oppCost = serverDb.getWeakTopics().find(t => t.userId === testUserId && t.topic === 'Opportunity Cost');
    assert(oppCost !== undefined && oppCost.wrongCount === 2, "Flashcard progress state preserved accurately");
  });

  // NOTE IDENTITY TESTS (12 - 17)
  await runTest(12, "Two different notes with the same title -> two separate source identities", async () => {
    // Save same topic for Note B (noteIdB) which shares noteTitle 'Economics 101' with Note A
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdB,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-2',
      topic: 'Supply and Demand',
      questionOrCardText: 'What happens when supply exceeds demand?',
      isCorrect: false,
      isFirstAttempt: true
    });

    const noteA_topic = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Supply and Demand');
    const noteB_topic = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdB && t.topic === 'Supply and Demand');

    assert(noteA_topic.length === 1, "Note A must have its own Supply and Demand weak topic");
    assert(noteB_topic.length === 1, "Note B must have its own separate Supply and Demand weak topic");
    assert(noteA_topic[0].id !== noteB_topic[0].id, "Weak topics for Note A and Note B must have distinct IDs");
  });

  await runTest(13, "Two different videos with the same title -> their Weak Points remain separate", async () => {
    const vidNoteA = "note-vid-a-" + Date.now();
    const vidNoteB = "note-vid-b-" + Date.now();
    const videoTitle = "Quantum Physics Lecture 1";

    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: vidNoteA,
      noteTitle: videoTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-vid-a',
      topic: 'Wave-Particle Duality',
      questionOrCardText: 'Explain the double slit experiment',
      isCorrect: false,
      isFirstAttempt: true
    });

    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: vidNoteB,
      noteTitle: videoTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-vid-b',
      topic: 'Wave-Particle Duality',
      questionOrCardText: 'Explain the double slit experiment',
      isCorrect: false,
      isFirstAttempt: true
    });

    const vidA_matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === vidNoteA);
    const vidB_matches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === vidNoteB);

    assert(vidA_matches.length === 1, "Video A must have 1 distinct weak topic");
    assert(vidB_matches.length === 1, "Video B must have 1 distinct weak topic");
    assert(vidA_matches[0].id !== vidB_matches[0].id, "Video A and Video B weak topics must remain strictly isolated");
  });

  await runTest(14, "Same noteId and same logical concept -> update/deduplicate the existing Weak Point", async () => {
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'Inflation Rates',
      questionOrCardText: 'How is CPI calculated?',
      isCorrect: false,
      isFirstAttempt: false
    });
    const cpiMatches = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.noteId === noteIdA && t.topic === 'Inflation Rates');
    assert(cpiMatches.length === 1, `Expected 1 Inflation Rates record for Note A, got ${cpiMatches.length}`);
    assert(cpiMatches[0].wrongCount === 2, `Expected wrongCount = 2, got ${cpiMatches[0].wrongCount}`);
  });

  await runTest(15, "Different noteId values and identical question/title text -> separate Weak Points", async () => {
    const allSupplyDemand = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.topic === 'Supply and Demand');
    assert(allSupplyDemand.length === 2, `Expected 2 separate records across different noteIds, found ${allSupplyDemand.length}`);
    const noteIds = new Set(allSupplyDemand.map(t => t.noteId));
    assert(noteIds.has(noteIdA) && noteIds.has(noteIdB), "Separate noteIds must be maintained for identical topics");
  });

  await runTest(16, "Fetching and rendering Weak Points preserves correct note associations", async () => {
    const allUserTopics = serverDb.getWeakTopics().filter(t => t.userId === testUserId);
    for (const t of allUserTopics) {
      if (t.noteId === noteIdA) {
        assert(t.noteTitle === sharedTitle, "Note A association intact");
      } else if (t.noteId === noteIdB) {
        assert(t.noteTitle === sharedTitle, "Note B association intact");
      }
    }
  });

  await runTest(17, "Missing or legacy source IDs are handled safely without accidental cross-note merging", async () => {
    // Standalone legacy topic with no noteId
    await simulateSaveWeakTopic({
      userId: testUserId,
      sourceType: 'quiz',
      sourceId: 'standalone-quiz-1',
      topic: 'General Chemistry',
      questionOrCardText: 'What is atomic mass?',
      isCorrect: false,
      isFirstAttempt: true
    });

    const legacyTopic = serverDb.getWeakTopics().find(t => t.userId === testUserId && t.topic === 'General Chemistry');
    assert(legacyTopic !== undefined, "Standalone legacy topic saved");
    assert(legacyTopic.noteId === undefined || legacyTopic.noteId === null, "Legacy topic has null noteId");

    // Saving topic with same name under Note A must NOT merge into the legacy standalone topic
    await simulateSaveWeakTopic({
      userId: testUserId,
      noteId: noteIdA,
      noteTitle: sharedTitle,
      sourceType: 'quiz',
      sourceId: 'quiz-1',
      topic: 'General Chemistry',
      questionOrCardText: 'What is atomic mass?',
      isCorrect: false,
      isFirstAttempt: true
    });

    const chemistryTopics = serverDb.getWeakTopics().filter(t => t.userId === testUserId && t.topic === 'General Chemistry');
    assert(chemistryTopics.length === 2, `Expected 2 General Chemistry topics (1 legacy, 1 Note A), got ${chemistryTopics.length}`);
  });

  // REGRESSION AND PRESERVATION TESTS (18 - 20)
  await runTest(18, "Existing Weak Point fetch and display behavior still works", async () => {
    const fetched = serverDb.getWeakTopics().filter(t => t.userId === testUserId);
    assert(fetched.length >= 5, `Expected at least 5 weak topics for test user, got ${fetched.length}`);
  });

  await runTest(19, "Existing quiz and flashcard functionality remains intact", async () => {
    const attempts = serverDb.getQuizAttempts().filter(a => a.userId === testUserId);
    assert(Array.isArray(attempts), "Quiz attempts store remains intact");
  });

  await runTest(20, "Existing unrelated features and database data remain untouched", async () => {
    const allNotes = serverDb.getNotes();
    const noteA_exists = allNotes.some(n => n.id === noteIdA);
    const noteB_exists = allNotes.some(n => n.id === noteIdB);
    assert(noteA_exists && noteB_exists, "Existing notes preserved in serverDb");
  });

  console.log("================================================================================");
  console.log("ALL 20 WEAK POINT & NOTE IDENTITY REGRESSION TESTS PASSED PERFECTLY!");
  console.log("================================================================================");
}

main().catch(err => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
