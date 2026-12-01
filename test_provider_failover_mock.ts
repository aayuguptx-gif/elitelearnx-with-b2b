import { generateContentWithAllFallbacks, tryRepairAndParseJSON } from "./server";

async function runMockFailoverTest() {
  console.log("=================================================");
  console.log("   DETERMINISTIC PROVIDER FAILOVER MOCK TEST     ");
  console.log("=================================================");

  let passed = 0;
  let total = 0;

  // Global fetch mock helper
  const originalFetch = globalThis.fetch;

  // Test 1: NVIDIA fails with 500, Groq succeeds
  total++;
  try {
    console.log("\n[Test 1] Simulating NVIDIA failure (500) -> Groq success...");
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.includes("nvidia.com")) {
        return new Response(JSON.stringify({ error: "NVIDIA service unavailable" }), {
          status: 500,
          headers: { "Content-Type": "application/json" }
        });
      }
      if (urlStr.includes("groq.com")) {
        return new Response(JSON.stringify({
          choices: [{ message: { content: "Mock Groq Response Success - Detailed generated notes content meeting length requirements." } }]
        }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return originalFetch(url, init);
    }) as typeof fetch;

    // We can test generateContentWithAllFallbacks when Gemini fails (or we let Gemini fail by using invalid key/prompt)
    // To ensure Gemini fails and forces NVIDIA->Groq cascade, we mock Gemini or pass contents:
    const res = await generateContentWithAllFallbacks({
      model: "invalid-gemini-model-to-trigger-fallback",
      contents: "Hello world"
    });

    if (res.provider === "Groq" && res.text.includes("Mock Groq Response Success")) {
      console.log("✅ PASS Test 1: NVIDIA failure correctly advanced to Groq provider.");
      passed++;
    } else {
      console.error(`❌ FAIL Test 1: Expected Groq provider, got provider=${res.provider}`);
    }
  } catch (err: any) {
    console.error("❌ FAIL Test 1 exception:", err.message);
  }

  // Test 2: Dual Provider Failure (Both NVIDIA & Groq return 500)
  total++;
  try {
    console.log("\n[Test 2] Simulating dual provider failure (NVIDIA 500, Groq 500)...");
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const urlStr = url.toString();
      if (urlStr.includes("nvidia.com") || urlStr.includes("groq.com")) {
        return new Response(JSON.stringify({ error: "Provider outage" }), {
          status: 500,
          headers: { "Content-Type": "application/json" }
        });
      }
      return originalFetch(url, init);
    }) as typeof fetch;

    await generateContentWithAllFallbacks({
      model: "invalid-gemini-model-to-trigger-fallback",
      contents: "Hello world"
    });

    console.error("❌ FAIL Test 2: Expected exception was not thrown.");
  } catch (err: any) {
    if (err.code === "AI_ALL_PROVIDERS_FAILED" || err.message?.includes("AI servers are busy")) {
      console.log("✅ PASS Test 2: Dual provider failure correctly threw AI_ALL_PROVIDERS_FAILED with clear user error message.");
      passed++;
    } else {
      console.error("❌ FAIL Test 2: Unexpected error format:", err.message);
    }
  }

  // Test 3: JSON Repair Helper
  total++;
  try {
    console.log("\n[Test 3] Testing tryRepairAndParseJSON with markdown & trailing commas...");
    const rawInput = "```json\n{\n  \"questions\": [{\"id\": 1, \"text\": \"Q1\"},]\n}\n```";
    const parsed = tryRepairAndParseJSON(rawInput);
    if (parsed && Array.isArray(parsed.questions) && parsed.questions.length === 1) {
      console.log("✅ PASS Test 3: tryRepairAndParseJSON successfully parsed malformed AI output.");
      passed++;
    } else {
      console.error("❌ FAIL Test 3: Unexpected JSON output:", parsed);
    }
  } catch (err: any) {
    console.error("❌ FAIL Test 3 exception:", err.message);
  }

  // Restore fetch
  globalThis.fetch = originalFetch;

  console.log(`\n=================================================`);
  console.log(`   FAILOVER MOCK TEST RESULTS: ${passed}/${total} PASSED`);
  console.log(`=================================================`);

  if (passed === total) {
    process.exit(0);
  } else {
    process.exit(1);
  }
}

runMockFailoverTest();
