import { config } from "dotenv";
config();

const BASE_URL = "http://localhost:3000";

async function runSummaryAuditRegressionTests() {
  console.log("=== SUMMARY AUDIT END-TO-END REGRESSION TEST ===");
  const results: any[] = [];

  // 1. Login / Authenticate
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

  // 2. Create a test note
  let noteId = "";
  try {
    const noteRes = await fetch(`${BASE_URL}/api/notes/create`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        videoTitle: "Cellular Respiration and ATP Production",
        extractedText: "Cellular respiration is a set of metabolic reactions that take place in cells to convert biochemical energy from nutrients into adenosine triphosphate (ATP), releasing waste products. Key stages include glycolysis, the Krebs cycle, and oxidative phosphorylation.",
        studySource: "text",
        source_type: "text",
        language: "English",
        notesMode: "FAST_HTML"
      })
    });
    const noteData = await noteRes.json();
    noteId = noteData.noteId || noteData.note?.id || noteData.id;
    results.push({
      test: "1. Create Test Note",
      passed: Boolean(noteId),
      noteId
    });
  } catch (err: any) {
    results.push({ test: "1. Create Test Note", passed: false, error: err.message });
  }

  if (!noteId) {
    console.error("Failed to create note:", results);
    return;
  }

  // 3. Test Summary Audit Analysis & Idempotency
  const summaryText = "Cellular respiration is a metabolic process occurring in cells that converts energy from nutrients into ATP. The main stages are glycolysis, the Krebs cycle, and oxidative phosphorylation.";
  const fixedIdempotencyKey = "fixed-test-idempotency-key-999";

  let firstAuditId = "";
  try {
    const res1 = await fetch(`${BASE_URL}/api/summary-audits/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        noteId,
        summaryText,
        inputMethod: "text",
        idempotencyKey: fixedIdempotencyKey
      })
    });
    const data1 = await res1.json();
    firstAuditId = data1.audit?.id;
    results.push({
      test: "2. First Summary Audit Submission",
      passed: res1.status === 200 && data1.success && Boolean(firstAuditId),
      status: res1.status,
      auditId: firstAuditId,
      score: data1.audit?.overallScore,
      aiUnavailable: data1.audit?.aiUnavailable
    });
  } catch (err: any) {
    results.push({ test: "2. First Summary Audit Submission", passed: false, error: err.message });
  }

  // 4. Test Duplicate Submission with Same Idempotency Key (Idempotency / XP Duplication Prevention)
  try {
    const res2 = await fetch(`${BASE_URL}/api/summary-audits/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        noteId,
        summaryText,
        inputMethod: "text",
        idempotencyKey: fixedIdempotencyKey
      })
    });
    const data2 = await res2.json();
    results.push({
      test: "3. Duplicate Submission (Idempotency Check)",
      passed: res2.status === 200 && data2.success && data2.alreadyProcessed === true && data2.audit?.id === firstAuditId,
      status: res2.status,
      alreadyProcessed: data2.alreadyProcessed,
      returnedAuditId: data2.audit?.id
    });
  } catch (err: any) {
    results.push({ test: "3. Duplicate Submission", passed: false, error: err.message });
  }

  // 5. Test Invalid Summary Rejection
  try {
    const res3 = await fetch(`${BASE_URL}/api/summary-audits/analyze`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        noteId,
        summaryText: "too short",
        inputMethod: "text"
      })
    });
    const data3 = await res3.json();
    results.push({
      test: "4. Invalid Summary Rejection",
      passed: res3.status === 400 && Boolean(data3.error),
      status: res3.status,
      error: data3.error
    });
  } catch (err: any) {
    results.push({ test: "4. Invalid Summary Rejection", passed: false, error: err.message });
  }

  // Wait a moment for persistence sync
  await new Promise(r => setTimeout(r, 1500));

  // 6. Test Audit History List
  try {
    const res4 = await fetch(`${BASE_URL}/api/summary-audits/list?noteId=${noteId}`, {
      method: "GET",
      headers
    });
    const data4 = await res4.json();
    results.push({
      test: "5. Audit History Retrieval",
      passed: res4.status === 200 && data4.success && Array.isArray(data4.audits) && data4.audits.length > 0,
      count: data4.audits?.length
    });
  } catch (err: any) {
    results.push({ test: "5. Audit History Retrieval", passed: false, error: err.message });
  }

  console.log(JSON.stringify(results, null, 2));
}

runSummaryAuditRegressionTests().catch(console.error);
