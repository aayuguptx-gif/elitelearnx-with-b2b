import { strict as assert } from 'assert';

export async function runSummaryAuditRegressionSuite() {
  console.log('===============================================================');
  console.log('STARTING SUMMARY AUDIT & IDEMPOTENCY REGRESSION TEST SUITE');
  console.log('===============================================================');

  const baseUrl = 'http://localhost:3000';
  const token = 'admin-id';

  // 1. Fetch available notes
  const notesRes = await fetch(`${baseUrl}/api/notes/list`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const notesData = await notesRes.json();
  const notes = notesData.notes || [];
  assert(notes.length >= 1, 'Regression tests require at least 1 note');
  const note1 = notes[0];
  const note2 = notes[1] || notes[0];

  console.log(`[TEST SETUP] Using Note 1: ID = ${note1.id}, Title = "${note1.title}"`);

  // -------------------------------------------------------------
  // SUITE 1: Validation Boundaries
  // -------------------------------------------------------------
  console.log('\n--- SUITE 1: Validation Boundaries ---');

  // 1.1: Short summary (< 20 words)
  const shortRes = await fetch(`${baseUrl}/api/summary-audits/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({ noteId: note1.id, summaryText: 'This is too short.' })
  });
  assert.equal(shortRes.status, 400, 'Summary under 20 words must return 400');
  console.log('✓ 1.1 Short summary (< 20 words) rejected with 400');

  // 1.2: Irrelevant summary (0 domain keyword overlap)
  const irrelevantRes = await fetch(`${baseUrl}/api/summary-audits/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      noteId: note1.id,
      summaryText: 'Yesterday I went fishing at the lake and caught five salmon before cooking them with olive oil and garlic bread for dinner with friends.'
    })
  });
  assert.equal(irrelevantRes.status, 400, 'Irrelevant summary without domain overlap must return 400');
  console.log('✓ 1.2 Irrelevant off-topic summary rejected with 400');

  // -------------------------------------------------------------
  // SUITE 2: Real Analysis & Scoring Integrity
  // -------------------------------------------------------------
  console.log('\n--- SUITE 2: Real Analysis & Scoring Integrity ---');

  const uniqueSummaryId = Date.now().toString(36);
  const validSummary = `In this comprehensive lecture regarding ${note1.title}, we investigated the fundamental mechanisms, technical parameters, and experimental findings. We explored how primary variables interact during steady state conditions, mathematical formulations governing system rates, and core optimization constraints.`;

  const validRes = await fetch(`${baseUrl}/api/summary-audits/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      noteId: note1.id,
      summaryText: validSummary,
      inputMethod: 'text',
      idempotencyKey: `reg-test-${uniqueSummaryId}`
    })
  });
  assert.equal(validRes.status, 200, 'Valid summary analysis should return 200');
  const validData = await validRes.json();
  assert(validData.success, 'Result must be success: true');
  assert(validData.audit, 'Result must return audit object');
  assert(validData.audit.overallScore >= 0 && validData.audit.overallScore <= 100, 'Score must be in [0, 100]');
  assert(validData.audit.conceptAccuracy >= 0 && validData.audit.conceptAccuracy <= 100, 'conceptAccuracy must be in [0, 100]');
  assert(validData.audit.coverage >= 0 && validData.audit.coverage <= 100, 'coverage must be in [0, 100]');
  assert(validData.audit.terminologyUsage >= 0 && validData.audit.terminologyUsage <= 100, 'terminologyUsage must be in [0, 100]');
  console.log(`✓ 2.1 Valid summary analyzed: overallScore=${validData.audit.overallScore}%, readiness=${validData.audit.examReadiness}`);

  // -------------------------------------------------------------
  // SUITE 3: Authoritative Concurrency & XP Idempotency
  // -------------------------------------------------------------
  console.log('\n--- SUITE 3: Concurrency & XP Idempotency ---');

  // 3.1: Resubmitting identical summary returns reused: true without duplicate audit insertion
  const retryRes = await fetch(`${baseUrl}/api/summary-audits/analyze`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
    body: JSON.stringify({
      noteId: note1.id,
      summaryText: validSummary,
      inputMethod: 'text',
      idempotencyKey: `reg-retry-${uniqueSummaryId}`
    })
  });
  const retryData = await retryRes.json();
  assert.equal(retryRes.status, 200);
  assert.equal(retryData.reused, true, 'Submitting identical summary must return reused: true');
  assert.equal(retryData.audit.id, validData.audit.id, 'Reused audit must preserve original audit ID');
  console.log('✓ 3.1 Idempotent resubmission successfully reused existing audit without duplicate execution');

  // 3.2: Concurrent simultaneous requests test
  const concurrentText = `In this active session on ${note1.title}, we examined the core principles, key definitions, process diagrams, and step by step derivations to ensure thorough active recall mastery. Unique timestamp: ${Date.now()}`;
  
  const [resA, resB] = await Promise.all([
    fetch(`${baseUrl}/api/summary-audits/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ noteId: note1.id, summaryText: concurrentText, inputMethod: 'text' })
    }),
    fetch(`${baseUrl}/api/summary-audits/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
      body: JSON.stringify({ noteId: note1.id, summaryText: concurrentText, inputMethod: 'text' })
    })
  ]);

  const [dataA, dataB] = await Promise.all([resA.json(), resB.json()]);
  assert.equal(resA.status, 200);
  assert.equal(resB.status, 200);
  // Both requests must resolve to the identical logical audit
  assert.equal(dataA.audit.id, dataB.audit.id, 'Concurrent requests must resolve to the exact same audit ID');
  console.log('✓ 3.2 Concurrent duplicate requests locked and resolved to identical single audit');

  // -------------------------------------------------------------
  // SUITE 4: Persistence, Deduplication & Note Isolation
  // -------------------------------------------------------------
  console.log('\n--- SUITE 4: Persistence, Deduplication & Isolation ---');

  // 4.1 History retrieval filters by noteId
  const histRes = await fetch(`${baseUrl}/api/summary-audits/list?noteId=${note1.id}`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const histData = await histRes.json();
  assert(histData.audits.length >= 1, 'Audits list must contain saved audits');
  assert(histData.audits.every((a: any) => a.noteId === note1.id), 'Audits list must only belong to note 1');
  console.log(`✓ 4.1 History retrieval verified: ${histData.audits.length} audits isolated to Note 1`);

  // 4.2 Weak topics deduplication check
  const weakRes = await fetch(`${baseUrl}/api/weak-topics/list`, {
    headers: { 'Authorization': `Bearer ${token}` }
  });
  const weakData = await weakRes.json();
  const topics = weakData.weakTopics || weakData.topics || [];
  const topicKeys = new Set();
  let duplicates = 0;
  for (const t of topics) {
    const key = `${t.noteId || 'global'}:${(t.topic || '').toLowerCase()}`;
    if (topicKeys.has(key)) duplicates++;
    else topicKeys.add(key);
  }
  assert.equal(duplicates, 0, 'No duplicate weak topic records should exist for the same note and topic');
  console.log(`✓ 4.2 Weak topics verified: ${topics.length} topics checked, 0 duplicates`);

  console.log('\n===============================================================');
  console.log('ALL REGRESSION TESTS PASSED CLEANLY (100% SUCCESS)');
  console.log('===============================================================');
}
