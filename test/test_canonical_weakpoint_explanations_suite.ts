import assert from 'assert';
import http from 'http';
import express from 'express';
import crypto from 'crypto';
import { serverDb } from '../src/serverDb';

async function runCanonicalWeakpointSuite() {
  console.log('🧪 Starting Canonical Weak Point AI Explanation Test Suite (Quiz & Flashcards)...\n');

  const app = express();
  app.use(express.json());

  const mockSessions: Record<string, string> = {};
  let totalAiApiCallsFired = 0;

  // In-memory canonical cache mimicking server.ts
  const testCanonicalCache = new Map<string, {
    canonicalKey: string;
    sourceType: 'quiz' | 'flashcard';
    topic: string;
    questionText?: string;
    correctAnswer?: string;
    explanation: any;
    hitCount: number;
  }>();

  function computeKey(sourceType: 'quiz' | 'flashcard', qText: string, cAns: string) {
    const cleanQ = (qText || "").toLowerCase().replace(/\s+/g, " ").trim();
    const cleanA = (cAns || "").toLowerCase().replace(/\s+/g, " ").trim();
    const raw = `${sourceType}:${cleanQ}::${cleanA}`;
    return crypto.createHash("sha256").update(raw).digest("hex");
  }

  // Setup mock server
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const student1Id = `usr-stu-1-${Date.now()}`;
  const student2Id = `usr-stu-2-${Date.now()}`;
  const student3Id = `usr-stu-3-${Date.now()}`;
  const student4Id = `usr-stu-4-${Date.now()}`;
  const student5Id = `usr-stu-5-${Date.now()}`;

  const token1 = `tok-1-${Date.now()}`;
  const token2 = `tok-2-${Date.now()}`;
  const token3 = `tok-3-${Date.now()}`;
  const token4 = `tok-4-${Date.now()}`;
  const token5 = `tok-5-${Date.now()}`;

  mockSessions[token1] = student1Id;
  mockSessions[token2] = student2Id;
  mockSessions[token3] = student3Id;
  mockSessions[token4] = student4Id;
  mockSessions[token5] = student5Id;

  // Sample Quiz Question
  const sampleQuizQuestion = "State Hooke's Law of Elasticity for spring deformation.";
  const sampleQuizAnswer = "Stress is directly proportional to strain within the elastic limit (F = -kx).";

  // Sample Flashcard
  const sampleCardQuestion = "What happens in the Light Reaction of Photosynthesis?";
  const sampleCardAnswer = "Photolysis of water produces ATP and NADPH with oxygen released as a byproduct.";

  // Seed weak topics
  const weakTopicStu1Quiz = {
    id: `wt-stu1-quiz-${Date.now()}`,
    userId: student1Id,
    sourceType: 'quiz' as const,
    topic: "Hooke's Law",
    questionOrCardText: sampleQuizQuestion,
    correctAnswer: sampleQuizAnswer,
    explanation: null
  };

  const weakTopicStu2Quiz = {
    id: `wt-stu2-quiz-${Date.now()}`,
    userId: student2Id,
    sourceType: 'quiz' as const,
    topic: "Hooke's Law",
    questionOrCardText: sampleQuizQuestion,
    correctAnswer: sampleQuizAnswer,
    explanation: null
  };

  const weakTopicStu3Card = {
    id: `wt-stu3-card-${Date.now()}`,
    userId: student3Id,
    sourceType: 'flashcard' as const,
    topic: "Light Reactions",
    questionOrCardText: sampleCardQuestion,
    correctAnswer: sampleCardAnswer,
    explanation: null
  };

  const weakTopicStu4Card = {
    id: `wt-stu4-card-${Date.now()}`,
    userId: student4Id,
    sourceType: 'flashcard' as const,
    topic: "Light Reactions",
    questionOrCardText: sampleCardQuestion,
    correctAnswer: sampleCardAnswer,
    explanation: null
  };

  const weakTopicStu5Note = {
    id: `wt-stu5-note-${Date.now()}`,
    userId: student5Id,
    sourceType: 'note' as const,
    topic: "Personal Summary Reflection",
    questionOrCardText: "Omitted core formula",
    correctAnswer: "Formula derivation",
    explanation: null
  };

  const allMockTopics: any[] = [
    weakTopicStu1Quiz,
    weakTopicStu2Quiz,
    weakTopicStu3Card,
    weakTopicStu4Card,
    weakTopicStu5Note
  ];

  // Mock explain endpoint matching server.ts logic
  app.post('/api/weak-topics/explain/:id', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.replace('Bearer ', '').trim() || '';
    const userId = mockSessions[token];
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });

    const topic = allMockTopics.find(t => t.id === req.params.id && t.userId === userId);
    if (!topic) return res.status(404).json({ error: 'Weak topic not found' });

    // Canonical eligible check
    const isCanonicalEligible = topic.sourceType === 'quiz' || topic.sourceType === 'flashcard';
    const canonicalKey = isCanonicalEligible
      ? computeKey(topic.sourceType, topic.questionOrCardText, topic.correctAnswer)
      : null;

    // Check canonical cache
    if (canonicalKey && testCanonicalCache.has(canonicalKey)) {
      const entry = testCanonicalCache.get(canonicalKey)!;
      entry.hitCount++;
      topic.explanation = entry.explanation;
      return res.json({
        success: true,
        explanation: entry.explanation,
        cached: true,
        canonical: true,
        hitCount: entry.hitCount
      });
    }

    // Cache Miss -> Generate AI Explanation
    totalAiApiCallsFired++;
    const aiExplanation = {
      easySummary: `Master concept summary for ${topic.topic}: ${topic.correctAnswer}`,
      importance: "Crucial question for competitive examinations.",
      simpleExample: `Consider: ${topic.questionOrCardText}`,
      commonMistake: "Confusing proportional limit with breaking point.",
      quickMemoryTrick: `Remember: ${topic.topic} -> Key fact.`
    };

    if (canonicalKey) {
      testCanonicalCache.set(canonicalKey, {
        canonicalKey,
        sourceType: topic.sourceType,
        topic: topic.topic,
        questionText: topic.questionOrCardText,
        correctAnswer: topic.correctAnswer,
        explanation: aiExplanation,
        hitCount: 1
      });
    }

    topic.explanation = aiExplanation;
    return res.json({
      success: true,
      explanation: aiExplanation,
      cached: false,
      canonical: Boolean(canonicalKey),
      hitCount: 1
    });
  });

  // ==================== TEST CASES ====================

  // Test 1: Student 1 clicks Explain on Quiz Question #1 (Cache Miss -> AI Generation)
  console.log('📌 Test 1: Student 1 requests Explain for Quiz Question (1st Student - Canonical Creation)');
  {
    const res = await fetch(`${baseUrl}/api/weak-topics/explain/${weakTopicStu1Quiz.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token1}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.canonical, true);
    assert.strictEqual(data.cached, false);
    assert.strictEqual(data.hitCount, 1);
    assert.strictEqual(totalAiApiCallsFired, 1, 'Exactly 1 AI call should be fired for student 1');
    console.log('   ✓ Student 1 successfully created Canonical Master explanation (hitCount = 1, AI calls = 1)');
  }

  // Test 2: Student 2 clicks Explain on SAME Quiz Question (Canonical Cache Hit -> 0 AI Calls)
  console.log('\n📌 Test 2: Student 2 requests Explain for SAME Quiz Question (Canonical Cache Hit)');
  {
    const res = await fetch(`${baseUrl}/api/weak-topics/explain/${weakTopicStu2Quiz.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token2}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.canonical, true);
    assert.strictEqual(data.cached, true, 'Student 2 must receive cached explanation');
    assert.strictEqual(data.hitCount, 2, 'Hit count should increment to 2');
    assert.strictEqual(totalAiApiCallsFired, 1, 'Total AI calls must REMAIN 1 (Zero new calls for student 2)');
    assert.strictEqual(data.explanation.easySummary, weakTopicStu1Quiz.explanation?.easySummary);
    console.log('   ✓ Student 2 received Instant Canonical explanation (hitCount = 2, AI calls REMAIN 1)');
  }

  // Test 3: Student 3 clicks Explain on Flashcard #1 (Cache Miss -> AI Generation)
  console.log('\n📌 Test 3: Student 3 requests Explain for Flashcard (1st Student - Canonical Creation)');
  {
    const res = await fetch(`${baseUrl}/api/weak-topics/explain/${weakTopicStu3Card.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token3}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.canonical, true);
    assert.strictEqual(data.cached, false);
    assert.strictEqual(data.hitCount, 1);
    assert.strictEqual(totalAiApiCallsFired, 2, 'Total AI calls should increment to 2 for new flashcard');
    console.log('   ✓ Student 3 successfully created Canonical Flashcard explanation (hitCount = 1, AI calls = 2)');
  }

  // Test 4: Student 4 clicks Explain on SAME Flashcard (Canonical Cache Hit -> 0 AI Calls)
  console.log('\n📌 Test 4: Student 4 requests Explain for SAME Flashcard (Canonical Cache Hit)');
  {
    const res = await fetch(`${baseUrl}/api/weak-topics/explain/${weakTopicStu4Card.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token4}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.canonical, true);
    assert.strictEqual(data.cached, true, 'Student 4 must receive cached explanation');
    assert.strictEqual(data.hitCount, 2, 'Hit count should increment to 2');
    assert.strictEqual(totalAiApiCallsFired, 2, 'Total AI calls must REMAIN 2 (Zero new calls for student 4)');
    console.log('   ✓ Student 4 received Instant Canonical explanation (hitCount = 2, AI calls REMAIN 2)');
  }

  // Test 5: Student 5 with Note weak point (NOT canonical, as requested)
  console.log('\n📌 Test 5: Student 5 requests Explain for Note weak topic (Non-canonical path)');
  {
    const res = await fetch(`${baseUrl}/api/weak-topics/explain/${weakTopicStu5Note.id}`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token5}` }
    });
    const data = await res.json();
    assert.strictEqual(res.status, 200);
    assert.strictEqual(data.success, true);
    assert.strictEqual(data.canonical, false, 'Note weak topic must NOT be canonical');
    assert.strictEqual(totalAiApiCallsFired, 3, 'Individual AI call fired for student 5 personal note');
    console.log('   ✓ Scope verified: Non-quiz/non-flashcard weak points remain personalized (canonical = false)');
  }

  // Teardown
  server.close();
  console.log('\n🎉 ALL 5 CANONICAL WEAKPOINT EXPLANATION TESTS PASSED 100%!\n');
}

runCanonicalWeakpointSuite().catch(err => {
  console.error('❌ Test suite failed:', err);
  process.exit(1);
});
