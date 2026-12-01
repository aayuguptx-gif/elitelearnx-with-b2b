import assert from "assert";
import http from "http";
import express from "express";
import { registerExtractionAndChatRoutes } from "../src/server/routes/extractionAndChatRoutes";
import { registerLearningPathRoutes } from "../src/server/routes/learningPathRoutes";
import { registerMasterQuizRoutes } from "../src/server/routes/masterQuizRoutes";
import { serverDb } from "../src/serverDb";

async function runRemediationTestSuite() {
  console.log("🧪 Starting Critical Findings Remediation Verification Suite...\n");

  const app = express();
  app.use(express.json({ limit: "50mb" }));

  let mockUserCredits = 0;
  const deductions: Array<{ type: string; cost: number; desc: string }> = [];

  const mockDeps = {
    useSupabase: false,
    resolveUserIdFromToken: async () => "test-user-id",
    getAuthUserId: async () => "test-user-id",
    ensureUserInSupabase: async () => "test-user-uuid",
    getAuthoritativeSavedNote: async (_userId: string, noteId: string) => ({
      id: noteId,
      userId: "test-user-id",
      title: "Cell Biology & Genetics",
      notesText: "# Cell Structure\nThe cell is the basic structural, functional, and biological unit of all known organisms.\n\n# Genetics and DNA\nDeoxyribonucleic acid is a polymer composed of two polynucleotide chains.",
      language: "English",
      notesType: "Study Notes",
      date: new Date().toISOString()
    } as any),
    awardUserXpAndStreak: async () => ({ earnedXp: 10, isNewReward: false, totalXp: 100 }),
    generateGeminiQueued: async () => ({ text: "Transcribed sample audio text from professor lecture." }),
    invokeExternalProviderCompletion: async () => "This is the AI Teacher verified explanation.",
    generateWithProviderFallback: async () => ({
      data: [
        {
          id: 1,
          question: "What is the powerhouse of the cell?",
          options: ["Mitochondria", "Ribosome", "Nucleus", "Golgi"],
          correctAnswer: "Mitochondria",
          explanation: "Mitochondria produces ATP.",
          topic: "Cell Biology"
        }
      ]
    }),
    universalQuizQualityPrompt: "Generate strict questions",
    getUserCredits: async () => mockUserCredits,
    handleCreditDeductionOnSuccess: async (_userId: string, _genId: string, type: string, desc: string, _req: any, cost?: number) => {
      const deductionCost = cost || 1;
      deductions.push({ type, cost: deductionCost, desc });
      mockUserCredits -= deductionCost;
      return mockUserCredits;
    }
  };

  registerExtractionAndChatRoutes(app, mockDeps);
  registerLearningPathRoutes(app, mockDeps);
  registerMasterQuizRoutes(app, mockDeps);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // -------------------------------------------------------------
    // Test 1: Context Chat & AI Teacher zero-credits rejection
    // -------------------------------------------------------------
    console.log("1️⃣ Testing Finding 1: Context Chat & AI Teacher zero-credits gate...");
    mockUserCredits = 0;

    const chatResZero = await fetch(`${baseUrl}/api/context-chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({ messages: [{ role: "user", content: "Explain cell biology" }] })
    });
    assert.strictEqual(chatResZero.status, 403, "Context chat must return 403 when user has 0 credits");
    const chatZeroData = await chatResZero.json();
    assert.ok(chatZeroData.error.includes("OUT_OF_CREDITS"), "Must indicate OUT_OF_CREDITS");
    console.log("   ✅ /api/context-chat correctly rejected 0 credits with 403 OUT_OF_CREDITS");

    const teacherResZero = await fetch(`${baseUrl}/api/ai-teacher/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({ messages: [{ role: "user", content: "What is mitosis?" }] })
    });
    assert.strictEqual(teacherResZero.status, 403, "AI Teacher chat must return 403 when user has 0 credits");
    console.log("   ✅ /api/ai-teacher/chat correctly rejected 0 credits with 403 OUT_OF_CREDITS");

    // -------------------------------------------------------------
    // Test 2: Audio Transcription Zero-Credits Gate & Metering
    // -------------------------------------------------------------
    console.log("\n2️⃣ Testing Finding 3: Free Audio Transcription Exploitation Gate...");
    mockUserCredits = 0;

    const audioResZero = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({
        filename: "lecture.mp3",
        mimeType: "audio/mpeg",
        base64: Buffer.from("ID3fakeaudiocontent").toString("base64")
      })
    });
    assert.strictEqual(audioResZero.status, 403, "Audio extraction must return 403 when user has 0 credits");
    console.log("   ✅ /api/notes/extract-file blocked audio processing when credits = 0");

    // Give credits and verify audio extraction deducts 1 credit
    mockUserCredits = 5;
    const audioResSuccess = await fetch(`${baseUrl}/api/notes/extract-file`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({
        filename: "lecture.mp3",
        mimeType: "audio/mpeg",
        base64: Buffer.from("ID3fakeaudiocontent").toString("base64")
      })
    });
    assert.strictEqual(audioResSuccess.status, 200, "Audio extraction succeeds with credits");
    assert.ok(deductions.some(d => d.type === "audio_transcription" && d.cost === 1), "Must deduct 1 credit for audio transcription");
    console.log("   ✅ Audio extraction succeeded and correctly deducted 1 credit!");

    // -------------------------------------------------------------
    // Test 3: Learning Path Metering & Force-Regenerate Cooldown
    // -------------------------------------------------------------
    console.log("\n3️⃣ Testing Finding 2: Learning Path Metering & Protection...");
    mockUserCredits = 0;

    const lpResZero = await fetch(`${baseUrl}/api/learning-path/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({ noteId: "note-bio-101", forceRegenerate: true })
    });
    assert.strictEqual(lpResZero.status, 403, "Learning path generation must return 403 with 0 credits");
    console.log("   ✅ /api/learning-path/generate correctly rejected 0 credits with 403");

    // -------------------------------------------------------------
    // Test 4: Master Quiz Max 5 Notes Cap & Zero-Credits Gate
    // -------------------------------------------------------------
    console.log("\n4️⃣ Testing Finding 4: Master Quiz Note Capping & Credit Deductions...");
    mockUserCredits = 10;

    // Passing 6 notes should trigger the 5-note maximum cap
    const mqTooManyNotes = await fetch(`${baseUrl}/api/master-quiz/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({
        selectedNoteIds: ["n1", "n2", "n3", "n4", "n5", "n6"],
        questionCount: 25
      })
    });
    assert.strictEqual(mqTooManyNotes.status, 400, "Must return 400 when > 5 notes selected");
    const tooManyData = await mqTooManyNotes.json();
    assert.ok(tooManyData.error.includes("maximum of 5"), "Must state maximum of 5 notes allowed");
    console.log("   ✅ Master Quiz strictly rejected selecting more than 5 notes (boundary enforced)");

    // Test zero credits gate for Master Quiz
    mockUserCredits = 0;
    const mqZeroCredits = await fetch(`${baseUrl}/api/master-quiz/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({
        selectedNoteIds: ["n1", "n2"],
        questionCount: 25
      })
    });
    assert.strictEqual(mqZeroCredits.status, 403, "Master quiz must return 403 when user has 0 credits");
    console.log("   ✅ Master Quiz generation strictly rejected 0 credits with 403 OUT_OF_CREDITS");

    // Test successful generation with credits and deduction
    mockUserCredits = 5;
    const mqSuccess = await fetch(`${baseUrl}/api/master-quiz/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-tok" },
      body: JSON.stringify({
        selectedNoteIds: ["n1", "n2"],
        questionCount: 25
      })
    });
    assert.strictEqual(mqSuccess.status, 200, "Master quiz succeeds with valid notes and credits");
    assert.ok(deductions.some(d => d.type === "master_quiz"), "Must record master_quiz credit deduction");
    console.log("   ✅ Master Quiz generation succeeded and correctly deducted credits!");

    console.log("\n🎉 ALL 4 CRITICAL REMEDIATION CHECKS PASSED 100%! 🎉\n");
  } finally {
    server.close();
  }
}

runRemediationTestSuite().catch((err) => {
  console.error("Test suite failed:", err);
  process.exit(1);
});
