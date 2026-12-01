import { default as express } from "express";

const BASE_URL = process.env.TEST_BASE_URL || "http://localhost:3000";

async function runHardeningAuditTests() {
  console.log("=================================================");
  console.log("EliteLearnX Streak System Hardening Verification");
  console.log("=================================================");
  console.log(`Target Base URL: ${BASE_URL}`);

  let passedTests = 0;
  let failedTests = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✓ PASS: ${testName}`);
      passedTests++;
    } else {
      console.error(`✗ FAIL: ${testName}`);
      if (detail) console.error(`  Detail: ${detail}`);
      failedTests++;
    }
  }

  const testUserEmail = `streak_audit_test_${Date.now()}@elitelearnx-test.internal`;
  const testPassword = "TestPassword123!";

  console.log(`\n--- Test User Creation: ${testUserEmail} ---`);
  
  // 1. Register new synthetic test account
  let token = "";
  let userId = "";
  try {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testUserEmail,
        password: testPassword,
        name: "Streak Audit User"
      })
    });
    const regData = await regRes.json();
    token = regData.token || "";
    userId = regData.user?.id || "";
    assert(!!token && !!userId, "New user registration succeeds", `User ID: ${userId}`);

    // Upgrade test user credits so credit limits do not block test execution
    await fetch(`${BASE_URL}/api/payment/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify({ planId: "lifetime" })
    });
  } catch (e: any) {
    assert(false, "New user registration succeeds", e.message);
    return;
  }

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${token}`
  };

  // -------------------------------------------------------------
  // Test 1: Unstarted Account Initial Streak Semantics (Read-Only GET)
  // -------------------------------------------------------------
  console.log("\n--- Test 1: Unstarted Account Initial Streak Semantics ---");
  try {
    const statusRes = await fetch(`${BASE_URL}/api/gamification/status`, { headers });
    const statusData = await statusRes.json();
    const gam = statusData.gamification;

    assert(gam.currentStreak === 0, "Unstarted account has currentStreak = 0", `Got: ${gam.currentStreak}`);
    assert(gam.isStreakBroken === false, "Unstarted account has isStreakBroken = false", `Got: ${gam.isStreakBroken}`);
    assert(gam.lastActive === "", "Unstarted account has empty lastActive", `Got: "${gam.lastActive}"`);
  } catch (e: any) {
    assert(false, "Unstarted account initial streak check", e.message);
  }

  // -------------------------------------------------------------
  // Test 2: First Learning Activity & Same-Day Repeated Activity
  // -------------------------------------------------------------
  console.log("\n--- Test 2: First Activity & Same-Day Repeat Protection ---");
  try {
    // Perform checkin first
    const checkinRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers
    });
    const checkinData = await checkinRes.json();
    assert(checkinData.success === true, "First daily check-in succeeds");

    const statusAfterCheckin = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    const gamAfterCheckin = statusAfterCheckin.gamification;
    assert(gamAfterCheckin.hasCheckedInToday === true, "hasCheckedInToday is true after check-in");

    // Repeat checkin on same day -> must be blocked
    const repeatCheckinRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers
    });
    assert(repeatCheckinRes.status === 400, "Repeat daily check-in on same day returns 400", `Status: ${repeatCheckinRes.status}`);

    // Perform learning activity on same day
    const quizRes = await fetch(`${BASE_URL}/api/quiz/generate-standalone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        extractedText: "TypeScript provides strict type safety, interfaces, generics, union types, and compile-time type checks for building reliable high performance web applications and backend systems in Node.js.",
        videoTitle: "TypeScript Fundamentals",
        quizType: "10"
      })
    });
    const quizData = await quizRes.json();
    assert(quizRes.ok, "First learning activity succeeds");

    const statusAfterActivity = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    const gamAfterActivity = statusAfterActivity.gamification;
    assert(gamAfterActivity.currentStreak === 1, "First activity establishes 1-day active streak", `Got: ${gamAfterActivity.currentStreak}`);
    assert(gamAfterActivity.lastActive !== "", "lastActive is populated after first activity");

    // Second learning activity on same day -> streak remains 1 (no double increment)
    const flashcardRes = await fetch(`${BASE_URL}/api/flashcards/generate-standalone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        extractedText: "Promises and async await streamline asynchronous control flow in modern ECMAScript runtimes, allowing developers to write clean readable code for handling HTTP API requests and async IO.",
        videoTitle: "JavaScript Async",
        cardCount: 10
      })
    });
    const flashcardData = await flashcardRes.json();
    assert(flashcardRes.ok, "Second learning activity on same day succeeds", `Status: ${flashcardRes.status}, Body: ${JSON.stringify(flashcardData)}`);

    const statusAfterSecondActivity = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    assert(statusAfterSecondActivity.gamification.currentStreak === 1, "Second activity on same day does NOT double-increment streak", `Got: ${statusAfterSecondActivity.gamification.currentStreak}`);
  } catch (e: any) {
    assert(false, "First activity and same-day repeat tests", e.message);
  }

  // -------------------------------------------------------------
  // Test 3: Timezone & Date Manipulation Protection
  // -------------------------------------------------------------
  console.log("\n--- Test 3: Timezone & Date Manipulation Protection ---");
  try {
    // 3a. Past date manipulation (>1 day past) -> must be rejected/clamped
    const pastHeaders = {
      ...headers,
      "x-client-date": "2020-01-01"
    };
    const pastCheckinRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers: pastHeaders
    });
    // Should be rejected as already checked in today (since date is clamped to server today) or 400
    const pastCheckinData = await pastCheckinRes.json();
    assert(pastCheckinRes.status === 400, "Past date manipulation (>1 day past) is rejected/clamped", `Got status: ${pastCheckinRes.status}`);

    // 3b. Future date manipulation (>1 day future) -> must be rejected/clamped
    const futureHeaders = {
      ...headers,
      "x-client-date": "2030-01-01"
    };
    const futureCheckinRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers: futureHeaders
    });
    assert(futureCheckinRes.status === 400, "Future date manipulation (>1 day future) is rejected/clamped", `Got status: ${futureCheckinRes.status}`);

    // 3c. Valid IANA timezone header
    const tzHeaders = {
      ...headers,
      "x-client-timezone": "America/New_York"
    };
    const tzStatusRes = await fetch(`${BASE_URL}/api/gamification/status`, { headers: tzHeaders });
    assert(tzStatusRes.ok, "Valid IANA timezone header handled correctly");
  } catch (e: any) {
    assert(false, "Timezone and date manipulation protection tests", e.message);
  }

  // -------------------------------------------------------------
  // Test 4: Idempotency & Deduplication Protection
  // -------------------------------------------------------------
  console.log("\n--- Test 4: Idempotency & Deduplication Protection ---");
  try {
    const testIdempotencyKey = `idem_test_${Date.now()}`;
    const statusBefore = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    const xpBefore = statusBefore.gamification.totalXp;

    // Call 1 with idempotency key
    const quiz1Res = await fetch(`${BASE_URL}/api/quiz/generate-standalone`, {
      method: "POST",
      headers: {
        ...headers,
        "idempotency-key": testIdempotencyKey
      },
      body: JSON.stringify({
        extractedText: "Deduplication Test content providing detailed technical information and comprehensive conceptual explanations for automated practice test generation in EliteLearnX.",
        quizType: "10"
      })
    });
    const quiz1Data = await quiz1Res.json();

    const statusAfter1 = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    const xpAfter1 = statusAfter1.gamification.totalXp;
    assert(xpAfter1 > xpBefore, "First request with idempotency key awards XP", `Before: ${xpBefore}, After: ${xpAfter1}, Quiz1Res Status: ${quiz1Res.status}, Body: ${JSON.stringify(quiz1Data)}`);

    // Call 2 with SAME idempotency key (simulated retry)
    const quiz2Res = await fetch(`${BASE_URL}/api/quiz/generate-standalone`, {
      method: "POST",
      headers: {
        ...headers,
        "idempotency-key": testIdempotencyKey
      },
      body: JSON.stringify({
        extractedText: "Deduplication Test content providing detailed technical information and comprehensive conceptual explanations for automated practice test generation in EliteLearnX.",
        quizType: "10"
      })
    });
    const quiz2Data = await quiz2Res.json();

    const statusAfter2 = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    const xpAfter2 = statusAfter2.gamification.totalXp;
    assert(xpAfter2 === xpAfter1, "Retry request with same idempotency key does NOT award duplicate XP", `Call 1 XP: ${xpAfter1}, Call 2 XP: ${xpAfter2}`);
  } catch (e: any) {
    assert(false, "Idempotency and deduplication tests", e.message);
  }

  // -------------------------------------------------------------
  // Test 5: Streak Restore Safety & Allowance Limits
  // -------------------------------------------------------------
  console.log("\n--- Test 5: Streak Restore Safety & Allowance Limits ---");
  try {
    // 5a. Attempt restore when streak is NOT broken -> must fail with 400 without consuming allowance
    const unbrokenRestoreRes = await fetch(`${BASE_URL}/api/gamification/restore-streak`, {
      method: "POST",
      headers
    });
    assert(unbrokenRestoreRes.status === 400, "Attempting restore when streak is NOT broken returns 400", `Got status: ${unbrokenRestoreRes.status}`);

    const statusUnbroken = await (await fetch(`${BASE_URL}/api/gamification/status`, { headers })).json();
    assert(statusUnbroken.gamification.restoresUsedThisMonth === 0, "Failed restore on unbroken streak consumed 0 allowance", `Used: ${statusUnbroken.gamification.restoresUsedThisMonth}`);
  } catch (e: any) {
    assert(false, "Streak restore safety tests", e.message);
  }

  console.log("\n=================================================");
  console.log(`Hardening Audit Test Summary: ${passedTests} Passed, ${failedTests} Failed`);
  console.log("=================================================");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runHardeningAuditTests().catch(err => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
