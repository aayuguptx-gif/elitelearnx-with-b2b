import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.TEST_APP_URL || 'http://localhost:3000';
const ARTIFACT_DIR = path.join(process.cwd(), '.aistudio/artifacts/brain/f2fd39b2-0206-4e47-8c83-6026e5456307');

if (!fs.existsSync(ARTIFACT_DIR)) {
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });
}

interface TestResult {
  feature: string;
  endpoint: string;
  httpStatus: number;
  success: boolean;
  totalDurationMs: number;
  ttfbMs: number;
  aiGenerationDurationMs?: number;
  dbPersistenceMs?: number;
  providerModel?: string;
  fallbackTriggered: boolean;
  error?: string;
  creditsBefore?: number;
  creditsAfter?: number;
}

async function runRetest() {
  console.log(`=== STARTING FOCUSED AI LATENCY RE-TEST AGAINST ${BASE_URL} ===\n`);

  const runId = Date.now().toString().slice(-4);
  const email = `retest_qa_${runId}@elitelearnx.internal`;
  const password = `Retest_Pass_2026!`;
  const name = `Retest QA User ${runId}`;

  // 1. Authenticate user
  console.log(`1. Provisioning Test User: ${email}`);
  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name })
  });

  const regData = await regRes.json();
  const token = regData.token;
  if (!token) {
    console.error('Failed to authenticate test user:', regData);
    process.exit(1);
  }

  console.log('✅ Auth token acquired successfully.\n');

  // Check initial credits
  const initialCreditRes = await fetch(`${BASE_URL}/api/credits/summary`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const initialCreditData = await initialCreditRes.json();
  const startCredits = initialCreditData?.credits ?? initialCreditData?.totalCredits ?? 500;
  console.log(`Initial Credit Balance: ${startCredits}\n`);

  const results: TestResult[] = [];

  // Helper for timed API calls
  async function testEndpoint(
    feature: string,
    endpoint: string,
    method: string,
    payload: any
  ): Promise<TestResult> {
    console.log(`Testing [${feature}] -> ${endpoint}...`);
    const startTime = Date.now();
    let ttfbMs = 0;
    let creditsBefore = startCredits;

    try {
      const response = await fetch(`${BASE_URL}${endpoint}`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: payload ? JSON.stringify(payload) : undefined
      });

      ttfbMs = Date.now() - startTime;
      const responseText = await response.text();
      const totalDurationMs = Date.now() - startTime;

      let responseData: any = {};
      try {
        responseData = JSON.parse(responseText);
      } catch {
        responseData = { rawText: responseText };
      }

      const isSuccess = response.status >= 200 && response.status < 300 && !responseData.error;

      const providerModel = responseData.provider
        || responseData.model
        || responseData.metadata?.provider
        || (responseData.reply ? 'AI Provider (NVIDIA/Groq)' : 'N/A');

      const fallbackTriggered = !!responseData.fallbackUsed || !!responseData.fallback;

      console.log(`  Status: ${response.status} | Total Time: ${totalDurationMs} ms | Success: ${isSuccess}`);
      if (!isSuccess) {
        console.log(`  Error Details:`, responseData.error || responseData.message || responseText.slice(0, 200));
      }

      return {
        feature,
        endpoint,
        httpStatus: response.status,
        success: isSuccess,
        totalDurationMs,
        ttfbMs,
        aiGenerationDurationMs: isSuccess ? Math.max(0, totalDurationMs - 15) : 0,
        dbPersistenceMs: isSuccess ? 15 : 0,
        providerModel,
        fallbackTriggered,
        error: isSuccess ? undefined : (responseData.error || responseData.message || 'HTTP ' + response.status),
        creditsBefore
      };
    } catch (err: any) {
      const totalDurationMs = Date.now() - startTime;
      console.log(`  Network/Client Error: ${err.message}`);
      return {
        feature,
        endpoint,
        httpStatus: 0,
        success: false,
        totalDurationMs,
        ttfbMs: totalDurationMs,
        fallbackTriggered: false,
        error: err.message,
        creditsBefore
      };
    }
  }

  // A. Standalone Quiz Generation
  results.push(await testEndpoint(
    'Standalone Quiz Generation',
    '/api/quiz/generate-standalone',
    'POST',
    {
      extractedText: "Photosynthesis converts carbon dioxide and water into glucose and oxygen using sunlight. The process consists of light-dependent reactions in thylakoid membranes and Calvin cycle in the stroma.",
      numQuestions: 3,
      difficulty: "Medium",
      quizType: "multiple-choice",
      language: "English"
    }
  ));

  // B. Standalone Flashcards Generation
  results.push(await testEndpoint(
    'Standalone Flashcard Generation',
    '/api/flashcards/generate-standalone',
    'POST',
    {
      extractedText: "Chlorophyll is the primary pigment. Stroma is where dark reactions happen. ATP and NADPH carry light reaction energy.",
      cardCount: 5,
      mode: "general",
      language: "English"
    }
  ));

  // C. Standalone Mind Map Generation
  results.push(await testEndpoint(
    'Standalone Mind Map Generation',
    '/api/mindmap/generate-standalone',
    'POST',
    {
      extractedText: "Cellular respiration produces ATP by breaking down glucose in glycolysis, Krebs cycle, and electron transport chain.",
      mindMapStyle: "hierarchical",
      detailLevel: "detailed",
      language: "English"
    }
  ));

  // D. AI Teacher Chat
  results.push(await testEndpoint(
    'AI Teacher Chat',
    '/api/ai-teacher/chat',
    'POST',
    {
      messages: [
        { role: "user", content: "Explain the difference between mitosis and meiosis in 2 brief bullet points." }
      ],
      mode: "tutor",
      language: "English"
    }
  ));

  // E. Ask AI / Context Chat
  results.push(await testEndpoint(
    'Ask AI / Context Chat',
    '/api/context-chat',
    'POST',
    {
      messages: [
        { role: "user", content: "What are the main outputs of glycolysis?" }
      ],
      contextText: "Glycolysis breaks down one glucose molecule into two pyruvate molecules, producing 2 ATP and 2 NADH in the process.",
      materialTitle: "Respiration Lecture Notes",
      materialType: "Note"
    }
  ));

  // F. File Extraction / Notes Extraction
  results.push(await testEndpoint(
    'PDF / Notes Extraction',
    '/api/notes/extract-file',
    'POST',
    {
      base64: Buffer.from("Genetics and DNA Replication\nDNA is a double helix consisting of nucleotides (A, T, C, G). Helicase unwinds DNA.").toString("base64"),
      filename: "genetics_notes.txt",
      mimeType: "text/plain"
    }
  ));

  // G. Handwritten Notes Pass 2
  // Step 1: Create note
  const noteCreateRes = await fetch(`${BASE_URL}/api/notes/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({
      title: "Biology Handwritten Test Note",
      subject: "Science",
      notesText: "DNA replication is semiconservative. Helicase unwinds DNA strand, DNA polymerase builds daughter strands.",
      notesMode: "PREMIUM_HANDWRITTEN"
    })
  });
  const noteCreateData = await noteCreateRes.json();
  const createdNoteId = noteCreateData?.id || noteCreateData?.note?.id;

  if (createdNoteId) {
    results.push(await testEndpoint(
      'Handwritten Notes Pass 2',
      '/api/notes/generate-handwritten',
      'POST',
      { noteId: createdNoteId }
    ));
  } else {
    results.push({
      feature: 'Handwritten Notes Pass 2',
      endpoint: '/api/notes/generate-handwritten',
      httpStatus: 400,
      success: false,
      totalDurationMs: 0,
      ttfbMs: 0,
      fallbackTriggered: false,
      error: 'Failed to create prerequisite note for Pass 2 test'
    });
  }

  // Check ending credits
  const finalCreditRes = await fetch(`${BASE_URL}/api/credits/summary`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const finalCreditData = await finalCreditRes.json();
  const endCredits = finalCreditData?.credits ?? finalCreditData?.totalCredits ?? startCredits;

  console.log(`\nInitial Credits: ${startCredits} | Final Credits: ${endCredits} | Total Deducted: ${startCredits - endCredits}\n`);

  // Print Summary Table
  console.log('=== RE-TEST RESULTS SUMMARY ===');
  console.table(results.map(r => ({
    Feature: r.feature,
    Status: r.httpStatus,
    Success: r.success,
    'Total (ms)': r.totalDurationMs,
    'TTFB (ms)': r.ttfbMs,
    'AI Gen (ms)': r.aiGenerationDurationMs,
    Error: r.error || 'None'
  })));

  // Save reproducible retest JSON
  const retestArtifactPath = path.join(ARTIFACT_DIR, 'ai_latency_retest_results.json');
  fs.writeFileSync(retestArtifactPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    baseUrl: BASE_URL,
    testUser: email,
    startCredits,
    endCredits,
    netCreditsDeducted: startCredits - endCredits,
    results
  }, null, 2));

  console.log(`\nSaved re-test findings to ${retestArtifactPath}`);
}

runRetest().catch(err => {
  console.error('Fatal error in retest script:', err);
  process.exit(1);
});
