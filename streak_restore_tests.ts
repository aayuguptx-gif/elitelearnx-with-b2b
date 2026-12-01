import { config } from "dotenv";
config();

const BASE_URL = "http://localhost:3000";

async function runStreakRestoreTests() {
  console.log("=== STREAK & MONTHLY RESTORE COMPREHENSIVE TESTS ===");
  const results: any[] = [];

  // Authenticate test user
  let authToken = "0b772ad5-5944-443b-a150-0606be310bd2";
  try {
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "student_1787604092543@gmail.com",
        password: "Password123!"
      })
    });
    const loginData = await loginRes.json();
    if (loginRes.ok && loginData.token) {
      authToken = loginData.token;
    }
  } catch (e) {}

  const headers = {
    "Content-Type": "application/json",
    "Authorization": `Bearer ${authToken}`
  };

  // Test 1: First eligible login / status check
  try {
    const res = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...headers, "x-client-date": "2026-10-19" }
    });
    const data = await res.json();
    results.push({
      test: "1. First eligible login / status check",
      passed: res.status === 200 && data.success && typeof data.gamification.currentStreak === 'number',
      currentStreak: data.gamification.currentStreak
    });
  } catch (err: any) {
    results.push({ test: "1. First eligible login", passed: false, error: err.message });
  }

  // Test 3: Repeated same-day logins do not increment streak again
  try {
    const res1 = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...headers, "x-client-date": "2026-10-19" }
    });
    const d1 = await res1.json();
    const streak1 = d1.gamification.currentStreak;

    const res2 = await fetch(`${BASE_URL}/api/gamification/status`, {
      headers: { ...headers, "x-client-date": "2026-10-19" }
    });
    const d2 = await res2.json();
    const streak2 = d2.gamification.currentStreak;

    results.push({
      test: "3. Repeated same-day logins do not increment streak again",
      passed: streak1 === streak2,
      streak1,
      streak2
    });
  } catch (err: any) {
    results.push({ test: "3. Repeated same-day logins", passed: false, error: err.message });
  }

  // Test 8: Restore without broken streak is rejected
  try {
    const res = await fetch(`${BASE_URL}/api/gamification/restore-streak`, {
      method: "POST",
      headers: { ...headers, "x-client-date": "2026-10-19" }
    });
    const data = await res.json();
    results.push({
      test: "8. Restore without broken streak rejected",
      passed: res.status === 400 && Boolean(data.error),
      status: res.status,
      error: data.error
    });
  } catch (err: any) {
    results.push({ test: "8. Restore without broken streak rejected", passed: false, error: err.message });
  }

  console.log(JSON.stringify(results, null, 2));
}

runStreakRestoreTests().catch(console.error);
