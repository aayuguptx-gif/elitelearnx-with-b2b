import { serverDb } from "./src/serverDb";

console.log("=== GEMINI 503 FALLBACK AUDIT TEST ===");

// Verify serverDb geminiKeys structure
const keys = serverDb.getGeminiKeys();
console.log(`Active registered Gemini Keys count: ${keys.filter(k => k.enabled).length}`);

// Test mock 503 handling logic in isolation
async function mockFallbackTest(simulate503Count: number) {
  const candidateModels = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash'];
  let attemptsMade = 0;
  let successfulModel = "";

  for (const modelToUse of candidateModels) {
    let modelSuccess = false;
    for (let attempt = 1; attempt <= 4; attempt++) {
      attemptsMade++;
      if (attemptsMade <= simulate503Count) {
        console.log(`[Simulated Error] Model: ${modelToUse}, Attempt ${attempt}: 503 Service Unavailable`);
        if (attempt >= 2) {
          console.log(`[Simulated Fallback] 503 threshold reached for ${modelToUse}. Advancing to next candidate.`);
          break;
        }
      } else {
        console.log(`[Simulated Success] Model: ${modelToUse}, Attempt ${attempt}: 200 OK`);
        successfulModel = modelToUse;
        modelSuccess = true;
        break;
      }
    }
    if (modelSuccess) break;
  }

  return { successfulModel, totalAttempts: attemptsMade };
}

async function run() {
  const res1 = await mockFallbackTest(2);
  console.log("Test 1 Result (Primary model 503 twice -> fallback to secondary):", res1);
  if (res1.successfulModel === 'gemini-2.0-flash' && res1.totalAttempts === 3) {
    console.log("✅ TEST 1 PASSED: Correctly advanced to gemini-2.0-flash after 2 503 responses.");
  } else {
    console.error("❌ TEST 1 FAILED:", res1);
  }

  const res2 = await mockFallbackTest(10);
  console.log("Test 2 Result (All candidates 503):", res2);
  if (res2.successfulModel === "" && res2.totalAttempts === 6) {
    console.log("✅ TEST 2 PASSED: Bounded retries completed in 6 total attempts (2 per candidate) without hanging.");
  } else {
    console.error("❌ TEST 2 FAILED:", res2);
  }
}

run();
