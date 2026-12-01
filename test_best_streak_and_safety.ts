import { config } from "dotenv";
config();

const BASE_URL = "http://localhost:3000";

async function createUser(name = "Test Student") {
  const email = `test_${Math.random().toString(36).substring(2, 10)}@test.local`;
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password123!", name })
  });
  const data = await res.json();
  return { 
    id: data.user?.id,
    token: data.token, 
    headers: { 
      "Content-Type": "application/json", 
      "Authorization": `Bearer ${data.token}` 
    } 
  };
}

async function runTests() {
  console.log("=== VERIFYING BEST STREAK, DAILY CHECK-IN LOCK & CONCURRENCY SAFETY ===");
  const results: any[] = [];

  // TEST 1: Best Streak Leaderboard Query & Accuracy
  try {
    const userLeader = await createUser("Aarav Sharma");
    const userFollower = await createUser("Zara Khan");

    // Establish active streak 3 for Aarav on 2026-10-22
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userLeader.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userLeader.headers, "x-client-date": "2026-10-21" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userLeader.headers, "x-client-date": "2026-10-22" } });

    // Establish active streak 1 for Zara on 2026-10-22
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userFollower.headers, "x-client-date": "2026-10-22" } });

    // Query Best Streak on 2026-10-22
    const resBest = await fetch(`${BASE_URL}/api/gamification/best-streak`, {
      headers: { ...userFollower.headers, "x-client-date": "2026-10-22" }
    });
    const bestData = await resBest.json();

    const passed = resBest.status === 200 && 
      bestData.success && 
      bestData.bestStreak.hasBestStreak === true &&
      bestData.bestStreak.displayName === "Aarav Sharma" &&
      bestData.bestStreak.streak >= 3 &&
      !JSON.stringify(bestData).includes("@test.local") && // No email leaked
      !JSON.stringify(bestData).includes("password"); // No private info leaked

    results.push({
      test: "1. Best Streak reflects authoritative highest active streak without leaking sensitive data",
      passed,
      bestStreak: bestData.bestStreak
    });
  } catch (err: any) {
    results.push({ test: "1. Best Streak", passed: false, error: err.message });
  }

  // TEST 2: Stale/Broken Streaks Excluded from Best Streak
  try {
    const userBroken = await createUser("Stale Student");
    // Active on Oct 10 (12 days stale relative to Oct 22)
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userBroken.headers, "x-client-date": "2026-10-10" } });

    const resBest = await fetch(`${BASE_URL}/api/gamification/best-streak`, {
      headers: { ...userBroken.headers, "x-client-date": "2026-10-22" }
    });
    const bestData = await resBest.json();

    const passed = bestData.bestStreak.displayName !== "Stale Student";
    results.push({
      test: "2. Stale/broken streaks excluded from Best Streak leaderboard",
      passed,
      winner: bestData.bestStreak.displayName
    });
  } catch (err: any) {
    results.push({ test: "2. Stale streak exclusion", passed: false, error: err.message });
  }

  // TEST 3: Lock daily check-in after successful claim
  try {
    const student = await createUser("Checkin Student");
    const testDate = "2026-10-22";

    // 1. Initial status shows hasCheckedInToday === false
    const statusBefore = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...student.headers, "x-client-date": testDate }
    });
    const dataBefore = await statusBefore.json();
    const beforeCheckedIn = dataBefore.gamification.hasCheckedInToday;

    // 2. Perform daily check-in
    const claimRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers: { ...student.headers, "x-client-date": testDate },
      body: JSON.stringify({ clientDate: testDate })
    });
    const claimData = await claimRes.json();

    // 3. Status endpoint now authoritatively reflects hasCheckedInToday === true
    const statusAfter = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...student.headers, "x-client-date": testDate }
    });
    const dataAfter = await statusAfter.json();
    const afterCheckedIn = dataAfter.gamification.hasCheckedInToday;

    // 4. Repeated check-in attempts return error and do not duplicate
    const repeatRes = await fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
      method: "POST",
      headers: { ...student.headers, "x-client-date": testDate },
      body: JSON.stringify({ clientDate: testDate })
    });
    const repeatData = await repeatRes.json();

    const passed = beforeCheckedIn === false &&
      claimRes.status === 200 &&
      claimData.hasCheckedInToday === true &&
      afterCheckedIn === true &&
      repeatRes.status === 400 &&
      repeatData.alreadyCheckedIn === true;

    results.push({
      test: "3. Daily check-in locks button after claim and returns authoritative status",
      passed,
      beforeCheckedIn,
      afterCheckedIn,
      repeatStatus: repeatRes.status,
      repeatError: repeatData.error
    });
  } catch (err: any) {
    results.push({ test: "3. Daily check-in lock", passed: false, error: err.message });
  }

  // TEST 4: Concurrency Safety on Daily Check-in (10 simultaneous requests)
  try {
    const student = await createUser("Concurrent Student");
    const testDate = "2026-10-22";

    // Launch 10 simultaneous check-in requests
    const promises = Array.from({ length: 10 }).map((_, i) =>
      fetch(`${BASE_URL}/api/gamification/daily-checkin`, {
        method: "POST",
        headers: { 
          ...student.headers, 
          "x-client-date": testDate,
          "idempotency-key": `concurrent_req_${i}`
        },
        body: JSON.stringify({ clientDate: testDate })
      })
    );

    const responses = await Promise.all(promises);
    const statuses = responses.map(r => r.status);
    const successCount = statuses.filter(s => s === 200).length;
    const rejectedCount = statuses.filter(s => s === 400).length;

    // Check final XP state
    const statusFinal = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...student.headers, "x-client-date": testDate }
    });
    const dataFinal = await statusFinal.json();

    const passed = successCount === 1 && rejectedCount === 9 && dataFinal.gamification.todayXp === 10;
    results.push({
      test: "4. 10 simultaneous concurrent daily check-in requests award exactly 1 reward (+10 XP) and reject duplicates",
      passed,
      successCount,
      rejectedCount,
      finalTodayXp: dataFinal.gamification.todayXp
    });
  } catch (err: any) {
    results.push({ test: "4. Concurrent daily checkin", passed: false, error: err.message });
  }

  // TEST 5: Concurrency Safety on Streak Restore (5 simultaneous requests)
  try {
    const student = await createUser("Restore Concurrency");
    // Create broken streak
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...student.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...student.headers, "x-client-date": "2026-10-23" } }); // broken

    // Launch 5 simultaneous restore requests
    const restorePromises = Array.from({ length: 5 }).map((_, i) =>
      fetch(`${BASE_URL}/api/gamification/restore-streak`, {
        method: "POST",
        headers: { 
          ...student.headers, 
          "x-client-date": "2026-10-23",
          "idempotency-key": `concurrent_restore_${i}`
        },
        body: JSON.stringify({ incidentId: "inc_1" })
      })
    );

    const restoreResponses = await Promise.all(restorePromises);
    const statuses = restoreResponses.map(r => r.status);
    const successCount = statuses.filter(s => s === 200).length;

    const statusAfter = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...student.headers, "x-client-date": "2026-10-23" }
    });
    const dataAfter = await statusAfter.json();

    // Exactly 1 restore must be consumed
    const passed = successCount === 1 && dataAfter.gamification.restoresUsedThisMonth === 1 && dataAfter.gamification.restoresRemaining === 1;
    results.push({
      test: "5. Concurrent streak restore requests consume exactly 1 monthly allowance",
      passed,
      successCount,
      restoresUsed: dataAfter.gamification.restoresUsedThisMonth,
      restoresRemaining: dataAfter.gamification.restoresRemaining
    });
  } catch (err: any) {
    results.push({ test: "5. Concurrent restore", passed: false, error: err.message });
  }

  // TEST 6: Preservation of unrelated gamification features (XP, Level, Badges)
  try {
    const student = await createUser("Gamer Student");
    const testDate = "2026-10-22";

    const statusRes = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...student.headers, "x-client-date": testDate }
    });
    const data = await statusRes.json();
    const g = data.gamification;

    const passed = typeof g.level === "number" &&
      typeof g.xp === "number" &&
      Array.isArray(g.badges) &&
      Array.isArray(g.weeklyDaysActive) &&
      Array.isArray(g.achievementHistory);

    results.push({
      test: "6. Preserves existing levels, ranks, badges, achievement history, and XP metrics",
      passed,
      level: g.level,
      hasBadges: Array.isArray(g.badges)
    });
  } catch (err: any) {
    results.push({ test: "6. Unrelated gamification preservation", passed: false, error: err.message });
  }

  console.log("\nFINAL RESULTS:");
  console.log(JSON.stringify(results, null, 2));

  const allPassed = results.every(r => r.passed);
  console.log(`\nOVERALL: ${allPassed ? "ALL TESTS PASSED" : "SOME TESTS FAILED"}`);
  if (!allPassed) process.exit(1);
}

runTests().catch(err => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
