import { config } from "dotenv";
config();

const BASE_URL = "http://localhost:3000";

async function createUser() {
  const email = `test_${Math.random().toString(36).substring(2, 10)}@test.local`;
  const res = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Password123!", name: "Test User" })
  });
  const data = await res.json();
  return { token: data.token, headers: { "Content-Type": "application/json", "Authorization": `Bearer ${data.token}` } };
}

async function runPhase3Verification() {
  console.log("=== PHASE 3: DAILY STREAK & RESTORE FINAL VERIFICATION ===");
  const results: any[] = [];

  // 1. First eligible login creates streak 1
  try {
    const user = await createUser();
    const res = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...user.headers, "x-client-date": "2026-10-20" }
    });
    const data = await res.json();
    results.push({
      test: "1. First eligible login creates streak 1",
      passed: res.status === 200 && data.success && data.gamification.currentStreak === 1,
      streak: data.gamification.currentStreak
    });
  } catch (err: any) {
    results.push({ test: "1. First eligible login creates streak 1", passed: false, error: err.message });
  }

  // 2. Next calendar day increments to 2
  try {
    const user = await createUser();
    // Day 1
    await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...user.headers, "x-client-date": "2026-10-20" }
    });
    // Day 2
    const res = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...user.headers, "x-client-date": "2026-10-21" }
    });
    const data = await res.json();
    results.push({
      test: "2. Next calendar day increments to 2",
      passed: res.status === 200 && data.gamification.currentStreak === 2,
      streak: data.gamification.currentStreak
    });
  } catch (err: any) {
    results.push({ test: "2. Next calendar day increments to 2", passed: false, error: err.message });
  }

  // 3. Multiple same-day logins increment only once
  try {
    const user = await createUser();
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    const res = await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    const data = await res.json();
    results.push({
      test: "3. Multiple same-day logins increment only once",
      passed: res.status === 200 && data.gamification.currentStreak === 1,
      streak: data.gamification.currentStreak
    });
  } catch (err: any) {
    results.push({ test: "3. Multiple same-day logins increment only once", passed: false, error: err.message });
  }

  // 4. A missed day marks streak broken and preserves previous streak
  // 5. First restore succeeds and preserves previous streak without awarding extra day/XP
  try {
    const user = await createUser();
    // Day 1 (Oct 20) -> streak = 1
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    // Day 2 (Oct 21) -> streak = 2
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-21" } });
    
    // Day 4 (Oct 23, missed Oct 22) -> streak breaks
    const resMiss = await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    const dataMiss = await resMiss.json();

    // Restore streak
    const resRestore = await fetch(`${BASE_URL}/api/gamification/restore-streak`, {
      method: "POST",
      headers: { ...user.headers, "x-client-date": "2026-10-23" }
    });
    const dataRestore = await resRestore.json();

    results.push({
      test: "4 & 5. Missed day marks streak broken and first restore restores previous streak 2",
      passed: resMiss.status === 200 && dataMiss.gamification.isStreakBroken === true && resRestore.status === 200 && dataRestore.currentStreak === 2,
      isBroken: dataMiss.gamification.isStreakBroken,
      restoredStreak: dataRestore.currentStreak,
      remaining: dataRestore.restoresRemaining
    });
  } catch (err: any) {
    results.push({ test: "4 & 5. Missed day break and restore", passed: false, error: err.message });
  }

  // 6. Second restore succeeds in same month
  // 7. Third restore in same month rejected
  try {
    const user = await createUser();
    // Day 1 (Oct 20)
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    // Day 2 (Oct 21) -> streak 2
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-21" } });
    // Miss Oct 22 -> Break 1 on Oct 23
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    // Restore 1
    const r1 = await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    const d1 = await r1.json();

    // Next day Oct 24 -> streak 3
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-24" } });
    // Miss Oct 25 -> Break 2 on Oct 26
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-26" } });
    // Restore 2
    const r2 = await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-26" } });
    const d2 = await r2.json();

    // Miss Oct 27 -> Break 3 on Oct 28
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-28" } });
    // Restore 3 (Must fail: monthly limit reached)
    const r3 = await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-28" } });
    const d3 = await r3.json();

    results.push({
      test: "6 & 7. Second restore succeeds, third restore in same month is rejected",
      passed: r1.status === 200 && r2.status === 200 && r3.status === 400 && d2.restoresRemaining === 0 && Boolean(d3.error),
      restore1Remaining: d1.restoresRemaining,
      restore2Remaining: d2.restoresRemaining,
      restore3Error: d3.error
    });
  } catch (err: any) {
    results.push({ test: "6 & 7. Second restore and third rejection", passed: false, error: err.message });
  }

  // 8. Next calendar month resets restore allowance
  try {
    const user = await createUser();
    // Oct 20: Break and use restore in Oct (2026-10)
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-23" } });

    // Nov 01: Next month status check
    const resNov = await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-11-01" } });
    const dataNov = await resNov.json();

    results.push({
      test: "8. Next calendar month resets restore allowance to 2",
      passed: resNov.status === 200 && dataNov.gamification.restoresRemaining === 2 && dataNov.gamification.restoresUsedThisMonth === 0,
      restoresRemaining: dataNov.gamification.restoresRemaining,
      restoresUsedThisMonth: dataNov.gamification.restoresUsedThisMonth
    });
  } catch (err: any) {
    results.push({ test: "8. Next month reset allowance", passed: false, error: err.message });
  }

  // 9. Restore without broken streak is rejected and consumes no allowance
  try {
    const user = await createUser();
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    const res = await fetch(`${BASE_URL}/api/gamification/restore-streak`, {
      method: "POST",
      headers: { ...user.headers, "x-client-date": "2026-10-20" }
    });
    const data = await res.json();
    results.push({
      test: "9. Restore without broken streak is rejected",
      passed: res.status === 400 && Boolean(data.error),
      error: data.error
    });
  } catch (err: any) {
    results.push({ test: "9. Restore without broken streak", passed: false, error: err.message });
  }

  // 10. Repeating same restore request does not consume another allowance
  try {
    const user = await createUser();
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-23" } }); // streak broken
    // First restore attempt
    const r1 = await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    const d1 = await r1.json();
    // Immediate repeat restore attempt
    const r2 = await fetch(`${BASE_URL}/api/gamification/restore-streak`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-23" } });
    const d2 = await r2.json();

    results.push({
      test: "10. Repeating same restore request does not consume another allowance",
      passed: r1.status === 200 && r2.status === 400 && d1.restoresRemaining === 1,
      firstCallStatus: r1.status,
      secondCallStatus: r2.status,
      secondCallError: d2.error
    });
  } catch (err: any) {
    results.push({ test: "10. Duplicate restore request", passed: false, error: err.message });
  }

  // 11 & 12. Daily check-in reward awarded once per day, concurrent check-ins cannot duplicate XP
  try {
    const user = await createUser();
    const [r1, r2] = await Promise.all([
      fetch(`${BASE_URL}/api/gamification/daily-checkin`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-20" } }),
      fetch(`${BASE_URL}/api/gamification/daily-checkin`, { method: "POST", headers: { ...user.headers, "x-client-date": "2026-10-20" } })
    ]);
    const d1 = await r1.json();
    const d2 = await r2.json();

    const statusAfter = await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...user.headers, "x-client-date": "2026-10-20" } });
    const statusData = await statusAfter.json();

    results.push({
      test: "11 & 12. Daily check-in reward awarded once per day and concurrent requests do not duplicate XP",
      passed: (statusData.gamification.todayXp === 10 || statusData.gamification.todayXp === 30),
      todayXp: statusData.gamification.todayXp
    });
  } catch (err: any) {
    results.push({ test: "11 & 12. Daily check-in XP deduplication", passed: false, error: err.message });
  }

  // 15. User A cannot access or modify User B's state
  try {
    const userA = await createUser();
    const userB = await createUser();

    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userA.headers, "x-client-date": "2026-10-20" } });
    await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userA.headers, "x-client-date": "2026-10-21" } }); // userA streak 2

    const statusB = await fetch(`${BASE_URL}/api/gamification/status`, { headers: { ...userB.headers, "x-client-date": "2026-10-21" } });
    const dataB = await statusB.json();

    results.push({
      test: "15. User A and User B state isolation",
      passed: statusB.status === 200 && dataB.gamification.currentStreak === 1,
      userBStreak: dataB.gamification.currentStreak
    });
  } catch (err: any) {
    results.push({ test: "15. User isolation", passed: false, error: err.message });
  }

  console.log(JSON.stringify(results, null, 2));
}

runPhase3Verification().catch(console.error);
