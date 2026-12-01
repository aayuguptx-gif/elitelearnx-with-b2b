import { config } from "dotenv";
config();

const BASE_URL = "http://localhost:3000";

async function runHistoryAcceptanceTests() {
  console.log("=== HISTORY MODULE RUNTIME ACCEPTANCE TESTS ===");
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

  // 1. Category 1: Notes
  let noteId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/notes/create`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        videoTitle: "History Test Note: Cellular Biology",
        extractedText: "Cellular biology studies cell structure, function, and behavior. Mitochondria generate chemical energy.",
        studySource: "text",
        source_type: "text",
        language: "English",
        notesMode: "FAST_HTML"
      })
    });
    const data = await res.json();
    noteId = data.noteId || data.note?.id || data.id;
    results.push({ category: "Notes", persisted: Boolean(noteId), noteId });
  } catch (err: any) {
    results.push({ category: "Notes", persisted: false, error: err.message });
  }

  // 2. Category 2: Quizzes
  let quizId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/quiz/generate-standalone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        extractedText: "Cellular biology studies cell structure, function, and behavior. Mitochondria generate chemical energy.",
        videoTitle: "Cellular Biology Quiz",
        language: "English"
      })
    });
    const data = await res.json();
    quizId = data.quiz?.id || data.id;
    results.push({ category: "Quizzes", persisted: Boolean(quizId), quizId });
  } catch (err: any) {
    results.push({ category: "Quizzes", persisted: false, error: err.message });
  }

  // 3. Category 3: Flashcards
  let fcId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/flashcards/generate-standalone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        extractedText: "Cellular biology studies cell structure, function, and behavior. Mitochondria generate chemical energy.",
        videoTitle: "Cellular Biology Flashcards",
        language: "English"
      })
    });
    const data = await res.json();
    fcId = data.setId || data.set?.id || data.id;
    results.push({ category: "Flashcards", persisted: Boolean(fcId), fcId });
  } catch (err: any) {
    results.push({ category: "Flashcards", persisted: false, error: err.message });
  }

  // 4. Category 4: Mind Maps
  let mmId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/mindmap/generate-standalone`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        extractedText: "Cellular biology studies cell structure, function, and behavior. Mitochondria generate chemical energy.",
        videoTitle: "Cellular Biology Mind Map",
        language: "English"
      })
    });
    const data = await res.json();
    mmId = data.mindMap?.id || data.id;
    results.push({ category: "Mind Maps", persisted: Boolean(mmId), mmId });
  } catch (err: any) {
    results.push({ category: "Mind Maps", persisted: false, error: err.message });
  }

  // 5. Category 5: Summary Audits
  let auditId = "";
  if (noteId) {
    try {
      const res = await fetch(`${BASE_URL}/api/summary-audits/analyze`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          noteId,
          summaryText: "Cellular biology is the study of cells, highlighting mitochondria as energy generators.",
          inputMethod: "text",
          idempotencyKey: "history-accept-" + Date.now()
        })
      });
      const data = await res.json();
      auditId = data.audit?.id;
      results.push({ category: "Summary Audits", persisted: Boolean(auditId), auditId });
    } catch (err: any) {
      results.push({ category: "Summary Audits", persisted: false, error: err.message });
    }
  } else {
    results.push({ category: "Summary Audits", persisted: false, error: "Skipped due to missing noteId" });
  }

  // 6. Category 6: Oral Tests
  let oralId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/oral-test/save`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        noteIds: noteId ? [noteId] : [],
        difficulty: "Medium",
        language: "English",
        score: 85,
        totalQuestions: 5,
        accuracy: 85,
        report: { summary: "Good oral examination performance." }
      })
    });
    const data = await res.json();
    oralId = data.id;
    results.push({ category: "Oral Tests", persisted: Boolean(oralId), oralId });
  } catch (err: any) {
    results.push({ category: "Oral Tests", persisted: false, error: err.message });
  }

  // 7. Category 7: AI Teacher Chats
  let chatSessionId = "";
  try {
    const res = await fetch(`${BASE_URL}/api/ai-teacher/history/save`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        sessionId: "chat-accept-" + Date.now(),
        title: "Cellular Biology Tutoring Session",
        mode: "general",
        language: "English",
        messages: [{ role: "user", text: "Explain mitochondria." }, { role: "assistant", text: "Mitochondria produce ATP." }]
      })
    });
    const data = await res.json();
    chatSessionId = data.id;
    results.push({ category: "AI Teacher Chats", persisted: Boolean(chatSessionId), chatSessionId });
  } catch (err: any) {
    results.push({ category: "AI Teacher Chats", persisted: false, error: err.message });
  }

  // Verify retrieval across all history list endpoints
  console.log("\nVerifying retrieval from backend list endpoints...");
  let retrievalVerification = {
    notes: false,
    quizzes: false,
    flashcards: false,
    mindmaps: false,
    audits: false,
    oralTests: false,
    aiTeacher: false
  };

  try {
    const r1 = await fetch(`${BASE_URL}/api/notes/list`, { headers });
    const d1 = await r1.json();
    retrievalVerification.notes = (d1.notes || []).some((n: any) => n.id === noteId);

    const r2 = await fetch(`${BASE_URL}/api/quiz/my-quizzes`, { headers });
    const d2 = await r2.json();
    retrievalVerification.quizzes = (d2.quizzes || []).some((q: any) => q.id === quizId);

    const r3 = await fetch(`${BASE_URL}/api/flashcards/my-sets`, { headers });
    const d3 = await r3.json();
    retrievalVerification.flashcards = (d3.sets || d3.flashcardSets || []).some((f: any) => f.id === fcId);

    const r4 = await fetch(`${BASE_URL}/api/mindmap/my-maps`, { headers });
    const d4 = await r4.json();
    retrievalVerification.mindmaps = (d4.mindMaps || []).some((m: any) => m.id === mmId);

    const r5 = await fetch(`${BASE_URL}/api/summary-audits/list`, { headers });
    const d5 = await r5.json();
    retrievalVerification.audits = (d5.audits || []).some((a: any) => a.id === auditId);

    const r6 = await fetch(`${BASE_URL}/api/oral-test/history`, { headers });
    const d6 = await r6.json();
    retrievalVerification.oralTests = (d6.tests || []).some((o: any) => o.id === oralId);

    const r7 = await fetch(`${BASE_URL}/api/ai-teacher/history`, { headers });
    const d7 = await r7.json();
    retrievalVerification.aiTeacher = (d7.history || []).some((c: any) => c.id === chatSessionId);
  } catch (e) {
    console.error("Retrieval verification error:", e);
  }

  console.log(JSON.stringify({ creationResults: results, retrievalVerification }, null, 2));
}

runHistoryAcceptanceTests().catch(console.error);
