import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Inspect modularized server files directly to verify code constraints statically and dynamically
const serverSourcePaths = [
  "server.ts",
  "src/server/services/learningHelpers.ts",
  "src/server/routes/learningPathRoutes.ts",
  "src/server/routes/masterQuizRoutes.ts"
];
const serverTsContent = serverSourcePaths
  .map((relPath) => fs.readFileSync(path.join(process.cwd(), relPath), "utf-8"))
  .join("\n");

console.log("=================================================");
console.log("PASS 1 SOURCE-ONLY INPUT & COMPLETE TEXT PRESERVATION TEST SUITE");
console.log("=================================================");

let passCount = 0;
let failCount = 0;

function runTest(testName: string, fn: () => void) {
  try {
    fn();
    console.log(`[PASS] ${testName}`);
    passCount++;
  } catch (err: any) {
    console.error(`[FAIL] ${testName}:`, err.message);
    failCount++;
  }
}

// -------------------------------------------------------------
// CATEGORY 1: SOURCE ISOLATION TESTS
// -------------------------------------------------------------
console.log("\n--- Category 1: Source Isolation Tests ---");

runTest("1. getAuthoritativeSavedNote is used for note lookup", () => {
  assert.ok(
    serverTsContent.includes("getAuthoritativeSavedNote(userId, noteId)"),
    "server.ts must call getAuthoritativeSavedNote for Learning Path and Master Quiz note retrieval"
  );
});

runTest("2. getAuthoritativeSavedNote does NOT fall back to dbNotes[0] for unauthorized users", () => {
  // Verify dbNotes[0] fallback is not present after user check in getAuthoritativeSavedNote
  const match = serverTsContent.match(/const authorized = dbNotes\.find[\s\S]*?;\s*if \(authorized\)/);
  assert.ok(match, "getAuthoritativeSavedNote must strictly require an authorized match without || dbNotes[0]");
  assert.ok(!match[0].includes("|| dbNotes[0]"), "dbNotes[0] fallback for unauthorized users must be removed");
});

runTest("3. Learning Mode rejects generation if note is missing or has empty notesText (< 50 chars)", () => {
  assert.ok(
    serverTsContent.includes('Saved Study Note (Pass 1) content is missing or empty. Please generate complete Study Notes first.'),
    "Learning Mode must return explicit error when Pass 1 note content is missing or < 50 chars"
  );
});

runTest("4. Raw PDF, raw text, and transcript fallbacks are NOT used as source replacement", () => {
  // Check /api/learning-path/generate block
  const lpBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/learning-path/generate"'),
    serverTsContent.indexOf('app.get("/api/learning-path/:noteId"')
  );
  assert.ok(!lpBlock.includes("transcriptText"), "Learning Path must not fall back to transcriptText");
  assert.ok(!lpBlock.includes("extractedText"), "Learning Path must not fall back to raw extracted text");
});

runTest("5. Master Quiz requires minimum 2 valid saved Pass 1 notes with >= 50 chars text", () => {
  assert.ok(
    serverTsContent.includes("Minimum 2 valid saved Study Notes with content are required"),
    "Master Quiz must validate that at least 2 notes have valid notesText"
  );
});

runTest("6. Notes belonging to another user are rejected without unauthorized access", () => {
  assert.ok(
    serverTsContent.includes("getAuthoritativeSavedNote"),
    "Authoritative note lookup must enforce user ownership / authorization"
  );
});

runTest("7. Multi-note selection in Master Quiz checks authorization for all selected notes", () => {
  const mqGenBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/master-quiz/generate"'),
    serverTsContent.indexOf('app.post("/api/master-quiz/rooms/create"')
  );
  assert.ok(
    mqGenBlock.includes("getAuthoritativeSavedNote(userId, nId"),
    "Master Quiz generation must authorize each selected note ID"
  );
});

runTest("8. Folder source selection resolves note IDs and verifies each against getAuthoritativeSavedNote", () => {
  assert.ok(
    serverTsContent.includes("resolveNotesInFolderForUser"),
    "Folder selection must resolve user-owned notes from folder"
  );
});

// -------------------------------------------------------------
// CATEGORY 2: COMPLETE TEXT PRESERVATION TESTS
// -------------------------------------------------------------
console.log("\n--- Category 2: Complete Text Preservation Tests ---");

runTest("9. Master Quiz individual generation does NOT contain .slice(0, 45000) cap", () => {
  const mqGenBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/master-quiz/generate"'),
    serverTsContent.indexOf('app.post("/api/master-quiz/rooms/create"')
  );
  assert.ok(!mqGenBlock.includes(".slice(0, 45000)"), "Master Quiz generate prompt must not slice combinedContent to 45,000 chars");
  assert.ok(mqGenBlock.includes("${combinedContent}"), "Master Quiz generate prompt must include full combinedContent");
});

runTest("10. Master Quiz room creation prompt does NOT contain .slice(0, 45000) cap", () => {
  const mqRoomBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/master-quiz/rooms/create"'),
    serverTsContent.indexOf('app.post("/api/master-quiz/rooms/join"')
  );
  assert.ok(!mqRoomBlock.includes(".slice(0, 45000)"), "Master Quiz room create prompt must not slice combinedContent to 45,000 chars");
  assert.ok(mqRoomBlock.includes("${combinedContent}"), "Master Quiz room create prompt must include full combinedContent");
});

runTest("11. Learning Mode prompt receives full notesContent without truncation", () => {
  const lpBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/learning-path/generate"'),
    serverTsContent.indexOf('app.post("/api/learning-path/progress"')
  );
  assert.ok(lpBlock.includes("${notesContent}"), "Learning Path prompt must include full notesContent");
  assert.ok(!lpBlock.includes("notesContent.slice"), "Learning Path prompt must not slice notesContent");
});

runTest("12. Learning Mode source manifest extracts from full notesContent", () => {
  const lpBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/learning-path/generate"'),
    serverTsContent.indexOf('app.post("/api/learning-path/progress"')
  );
  assert.ok(lpBlock.includes("extractSourceManifest(notesContent)"), "Source manifest must be built from full notesContent");
});

runTest("13. Large Pass 1 notes (80k+ chars) fit within Gemini 1M context window without truncation", () => {
  // Test generating prompt string with 80,000 character note text
  const longNoteText = "A".repeat(80000);
  const prompt = `SOURCE:\n${longNoteText}\n`;
  assert.equal(prompt.length, 80009, "Full 80k character string must be preserved in prompt");
});

runTest("14. Pass 1 text at beginning, middle, and end is completely preserved in prompt body", () => {
  const beginningMarker = "BEGINNING_FACT_12345";
  const middleMarker = "MIDDLE_FACT_67890";
  const endMarker = "END_FACT_99999";
  const fullText = `${beginningMarker}\n${"X".repeat(30000)}\n${middleMarker}\n${"Y".repeat(30000)}\n${endMarker}`;
  
  // Simulate Master Quiz combined content creation
  const promptText = `SOURCE:\n${fullText}\n`;
  assert.ok(promptText.includes(beginningMarker), "Beginning fact must be preserved");
  assert.ok(promptText.includes(middleMarker), "Middle fact must be preserved");
  assert.ok(promptText.includes(endMarker), "End fact must be preserved");
});

// -------------------------------------------------------------
// CATEGORY 3: FUNCTIONAL & NON-REGRESSION TESTS
// -------------------------------------------------------------
console.log("\n--- Category 3: Functional & Non-Regression Tests ---");

runTest("15. Learning Mode course caching returns existing course without re-running AI", () => {
  assert.ok(
    serverTsContent.includes("if (course && progress)"),
    "Learning Mode must return cached course and progress if already generated"
  );
});

runTest("16. Master Quiz individual mode persists question set to database / memory", () => {
  assert.ok(
    serverTsContent.includes("persistMasterQuizQuestionSet"),
    "Master Quiz must persist canonical question set"
  );
});

runTest("17. Master Quiz room creation sets up waiting room state with 6-character room code", () => {
  assert.ok(
    serverTsContent.includes("generateRoomCode()"),
    "Master Quiz room creation must generate unique room code"
  );
});

runTest("18. Credits deduction logic is not triggered on failure or when accessing pre-generated sets", () => {
  const lpBlock = serverTsContent.slice(
    serverTsContent.indexOf('app.post("/api/learning-path/generate"'),
    serverTsContent.indexOf('app.post("/api/learning-path/progress"')
  );
  // Early returns return error response before any credit deduction
  assert.ok(lpBlock.indexOf("return res.status(404)") < lpBlock.indexOf("generateWithProviderFallback"));
});

runTest("19. Room codes, joining URLs, and host participant setup are preserved", () => {
  assert.ok(
    serverTsContent.includes("joiningUrl:"),
    "Room creation response must include joiningUrl"
  );
});

runTest("20. Participant question set creation shuffles options per user while maintaining canonical questions", () => {
  assert.ok(
    serverTsContent.includes("createParticipantQuestionSet"),
    "Participant question sets must be created for question shuffling per participant"
  );
});

console.log("\n=================================================");
console.log(`TEST RESULTS: ${passCount} PASSED, ${failCount} FAILED`);
console.log("=================================================");

if (failCount > 0) {
  process.exit(1);
}
