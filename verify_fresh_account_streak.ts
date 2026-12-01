import fetch from 'node-fetch';

const BASE_URL = 'http://localhost:3000';

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`✓ PASS: ${testName}`);
  } else {
    console.error(`✗ FAIL: ${testName}${detail ? `\n  Detail: ${detail}` : ''}`);
    process.exitCode = 1;
  }
}

async function runFreshAccountVerification() {
  console.log('=================================================');
  console.log('EliteLearnX Fresh Account Streak Verification');
  console.log('=================================================\n');

  const testEmail = `fresh_streak_test_${Date.now()}@elitelearnx-test.internal`;
  const testPassword = 'Password123!';
  const testName = 'Fresh Account Tester';

  // 1. Register a brand new account
  console.log(`--- Test Account Registration: ${testEmail} ---`);
  let regToken = '';
  let userId = '';
  try {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword,
        name: testName
      })
    });
    const regData: any = await regRes.json();
    regToken = regData.token || '';
    userId = regData.user?.id || '';
    assert(regRes.ok && !!regToken, 'Fresh user registration succeeds');
    assert(regData.user?.currentStreak === 0, 'Registered user object has currentStreak = 0', `Got: ${regData.user?.currentStreak}`);
    assert(!regData.user?.lastActive, 'Registered user object has empty lastActive', `Got: "${regData.user?.lastActive}"`);
  } catch (e: any) {
    assert(false, 'Fresh user registration succeeds', e.message);
    return;
  }

  const authHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${regToken}`
  };

  // 2. Check status API before any learning activity
  console.log('\n--- 1. Status API Check for Unstarted Account ---');
  try {
    const statusRes = await fetch(`${BASE_URL}/api/gamification/status`, {
      method: 'GET',
      headers: authHeaders
    });
    const statusData: any = await statusRes.json();
    assert(statusRes.ok, 'GET /api/gamification/status returns 200 OK');
    const gam = statusData.gamification;
    assert(gam.currentStreak === 0, 'API returns currentStreak = 0 for unstarted account', `Got: ${gam.currentStreak}`);
    assert(gam.streak === 0, 'API returns streak = 0 for unstarted account', `Got: ${gam.streak}`);
    assert(!gam.lastActive, 'API returns empty lastActive for unstarted account', `Got: "${gam.lastActive}"`);
    assert(gam.isStreakBroken === false, 'API returns isStreakBroken = false for unstarted account');
  } catch (e: any) {
    assert(false, 'Status API check for unstarted account', e.message);
  }

  // 3. Verify refreshing session (/api/auth/me) still returns streak = 0
  console.log('\n--- 2. Session Refresh (/api/auth/me) Verification ---');
  try {
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      method: 'GET',
      headers: authHeaders
    });
    const meData: any = await meRes.json();
    assert(meRes.ok, 'GET /api/auth/me succeeds');
    assert(meData.user?.currentStreak === 0, 'Refreshed user currentStreak remains 0', `Got: ${meData.user?.currentStreak}`);
    assert(!meData.user?.lastActive, 'Refreshed user lastActive remains empty', `Got: "${meData.user?.lastActive}"`);
  } catch (e: any) {
    assert(false, 'Session refresh check', e.message);
  }

  // 4. Verify Logout and Login back in still returns streak = 0
  console.log('\n--- 3. Relogin Verification ---');
  try {
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: testEmail,
        password: testPassword
      })
    });
    const loginData: any = await loginRes.json();
    assert(loginRes.ok, 'Relogin succeeds');
    assert(loginData.user?.currentStreak === 0, 'Relogged-in user currentStreak remains 0', `Got: ${loginData.user?.currentStreak}`);
    assert(!loginData.user?.lastActive, 'Relogged-in user lastActive remains empty', `Got: "${loginData.user?.lastActive}"`);
  } catch (e: any) {
    assert(false, 'Relogin check', e.message);
  }

  // 5. Perform First Qualifying Learning Activity
  console.log('\n--- 4. First Qualifying Learning Activity ---');
  try {
    const quizRes = await fetch(`${BASE_URL}/api/quiz/generate-standalone`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        extractedText: "TypeScript provides strict type safety, interfaces, generics, union types, and compile-time type checks for building reliable high performance web applications and backend systems in Node.js.",
        videoTitle: "TypeScript Fundamentals",
        quizType: "10"
      })
    });
    const quizData: any = await quizRes.json();
    assert(quizRes.ok, 'First learning activity succeeds', `Status: ${quizRes.status}, Error: ${JSON.stringify(quizData)}`);

    const statusAfterActivityRes = await fetch(`${BASE_URL}/api/gamification/status`, {
      method: 'GET',
      headers: authHeaders
    });
    const statusAfterData: any = await statusAfterActivityRes.json();
    const gamAfter = statusAfterData.gamification;
    assert(gamAfter.currentStreak === 1, 'First learning activity establishes a 1-day streak', `Got: ${gamAfter.currentStreak}`);
    assert(!!gamAfter.lastActive, 'lastActive is populated after first learning activity', `Got: "${gamAfter.lastActive}"`);
  } catch (e: any) {
    assert(false, 'First qualifying learning activity check', e.message);
  }

  // 6. Perform Second Qualifying Learning Activity on Same Day
  console.log('\n--- 5. Same-Day Repeat Activity Verification ---');
  try {
    const flashRes = await fetch(`${BASE_URL}/api/flashcards/generate-standalone`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        extractedText: "Promises and async await streamline asynchronous control flow in modern ECMAScript runtimes, allowing developers to write clean readable code for handling HTTP API requests and async IO.",
        videoTitle: "JavaScript Async",
        cardCount: 10
      })
    });
    assert(flashRes.ok, 'Second learning activity on same day succeeds');

    const statusAfter2Res = await fetch(`${BASE_URL}/api/gamification/status`, {
      method: 'GET',
      headers: authHeaders
    });
    const statusAfter2Data: any = await statusAfter2Res.json();
    assert(statusAfter2Data.gamification.currentStreak === 1, 'Same-day second activity does NOT double-increment streak', `Got: ${statusAfter2Data.gamification.currentStreak}`);
  } catch (e: any) {
    assert(false, 'Same-day repeat activity check', e.message);
  }

  console.log('\n=================================================');
  console.log('Fresh Account Streak Verification Completed');
  console.log('=================================================\n');
}

runFreshAccountVerification();
