import { strict as assert } from 'assert';

interface AssessmentQuestion {
  id: string;
  type: 'mcq' | 'true_false' | 'fill_blank' | 'one_word';
  question: string;
  options?: string[];
  correctAnswer: any;
  explanation: string;
  concept?: string;
}

function isValidAssessmentQuestion(q: any): boolean {
  if (!q || typeof q !== 'object') return false;
  if (!q.id || !q.question || typeof q.question !== 'string' || q.question.trim().length < 5) return false;
  if (q.correctAnswer === undefined || q.correctAnswer === null || String(q.correctAnswer).trim() === '') return false;

  const validTypes = ['mcq', 'true_false', 'fill_blank', 'one_word'];
  if (!validTypes.includes(q.type)) return false;

  if (q.type === 'mcq') {
    if (!Array.isArray(q.options) || q.options.length < 4) return false;
    const cleanOpts = q.options.map((o: any) => String(o).trim()).filter((o: string) => o.length > 0);
    if (cleanOpts.length < 4) return false;
    const cleanAns = String(q.correctAnswer).trim().toLowerCase();
    const hasMatch = cleanOpts.some((o: string) => o.toLowerCase() === cleanAns) ||
                     ['0', '1', '2', '3', 'a', 'b', 'c', 'd'].includes(cleanAns);
    if (!hasMatch) return false;
  }

  return true;
}

function filterAndDeduplicateQuestions(questions: any[]): any[] {
  if (!Array.isArray(questions)) return [];
  const valid: any[] = [];
  const seenTexts = new Set<string>();

  for (const q of questions) {
    if (!isValidAssessmentQuestion(q)) continue;
    const normText = String(q.question).trim().toLowerCase();
    if (seenTexts.has(normText)) continue;
    seenTexts.add(normText);
    valid.push(q);
  }

  return valid;
}

function processLessonAssessmentQuestions(rawQuestions: any[], topUpGenerator?: () => any[]): {
  rawCount: number;
  filteredCount: number;
  topUpAttempts: number;
  finalCount: number;
  typeDistribution: Record<string, number>;
  questions: AssessmentQuestion[];
  isComplete: boolean;
} {
  const rawCount = Array.isArray(rawQuestions) ? rawQuestions.length : 0;
  let validQs = filterAndDeduplicateQuestions(rawQuestions);
  const filteredCount = validQs.length;
  let topUpAttempts = 0;

  if (validQs.length < 6 && topUpGenerator) {
    topUpAttempts++;
    const extra = topUpGenerator();
    if (Array.isArray(extra)) {
      validQs = filterAndDeduplicateQuestions([...validQs, ...extra]);
    }
  }

  if (validQs.length > 8) {
    validQs = validQs.slice(0, 8);
  }

  const typeDistribution = validQs.reduce((acc, q) => {
    acc[q.type] = (acc[q.type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const isComplete = validQs.length >= 6 && validQs.length <= 8;

  return {
    rawCount,
    filteredCount,
    topUpAttempts,
    finalCount: validQs.length,
    typeDistribution,
    questions: validQs,
    isComplete
  };
}

export function runAssessmentRuntimeVerification() {
  console.log('=== ELITELEARNX FINAL LESSON ASSESSMENT RUNTIME VERIFICATION ===');

  // Case 1: AI returns 1 valid question -> top-up triggers -> final count 7
  console.log('\n--- Case 1: AI returns 1 valid question ---');
  const case1Raw = [{ id: 'q1', type: 'mcq', question: 'What is market equilibrium?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' }];
  const res1 = processLessonAssessmentQuestions(case1Raw, () => [
    { id: 'q2', type: 'mcq', question: 'What is consumer surplus?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' },
    { id: 'q3', type: 'true_false', question: 'Price controls shift supply?', correctAnswer: false, explanation: 'Exp' },
    { id: 'q4', type: 'fill_blank', question: 'In elasticity, demand is ___', correctAnswer: 'inelastic', explanation: 'Exp' },
    { id: 'q5', type: 'one_word', question: 'What term describes inflation?', correctAnswer: 'erosion', explanation: 'Exp' },
    { id: 'q6', type: 'mcq', question: 'Scenario: Central bank raises rates?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' },
    { id: 'q7', type: 'one_word', question: 'Case: What parameter dictates yield?', correctAnswer: 'rate', explanation: 'Exp' }
  ]);
  console.log(`Raw: ${res1.rawCount}, Filtered: ${res1.filteredCount}, TopUp Attempts: ${res1.topUpAttempts}, Final: ${res1.finalCount}`);
  console.log('Type Distribution:', res1.typeDistribution);
  assert.equal(res1.finalCount, 7);
  assert.equal(res1.isComplete, true);

  // Case 2: AI returns 5 valid questions -> top-up triggers -> final count 7
  console.log('\n--- Case 2: AI returns 5 valid questions ---');
  const case2Raw = Array.from({ length: 5 }, (_, i) => ({
    id: `q${i+1}`,
    type: i % 2 === 0 ? 'mcq' : 'true_false',
    question: `Unique question ${i+1} covering topic`,
    options: i % 2 === 0 ? ['A', 'B', 'C', 'D'] : undefined,
    correctAnswer: i % 2 === 0 ? 'A' : true,
    explanation: 'Exp'
  }));
  const res2 = processLessonAssessmentQuestions(case2Raw, () => [
    { id: 'q6', type: 'fill_blank', question: 'Blank question ___', correctAnswer: 'ans', explanation: 'Exp' },
    { id: 'q7', type: 'one_word', question: 'Short word question', correctAnswer: 'term', explanation: 'Exp' }
  ]);
  console.log(`Raw: ${res2.rawCount}, Filtered: ${res2.filteredCount}, TopUp Attempts: ${res2.topUpAttempts}, Final: ${res2.finalCount}`);
  console.log('Type Distribution:', res2.typeDistribution);
  assert.equal(res2.finalCount, 7);
  assert.equal(res2.isComplete, true);

  // Case 3: AI returns exactly 6, 7, 8 questions
  console.log('\n--- Case 3: AI returns exactly 7 valid questions ---');
  const case3Raw = Array.from({ length: 7 }, (_, i) => ({
    id: `q${i+1}`,
    type: i < 2 ? 'mcq' : i === 2 ? 'true_false' : i === 3 ? 'fill_blank' : 'one_word',
    question: `Exact question ${i+1} testing principle`,
    options: i < 2 ? ['A', 'B', 'C', 'D'] : undefined,
    correctAnswer: i < 2 ? 'A' : (i === 2 ? true : 'ans'),
    explanation: 'Exp'
  }));
  const res3 = processLessonAssessmentQuestions(case3Raw);
  console.log(`Raw: ${res3.rawCount}, Filtered: ${res3.filteredCount}, TopUp Attempts: ${res3.topUpAttempts}, Final: ${res3.finalCount}`);
  console.log('Type Distribution:', res3.typeDistribution);
  assert.equal(res3.finalCount, 7);
  assert.equal(res3.isComplete, true);

  // Case 4: AI returns 12 questions (> 8) -> capped at 8
  console.log('\n--- Case 4: AI returns 12 questions (> 8) ---');
  const case4Raw = Array.from({ length: 12 }, (_, i) => ({
    id: `q${i+1}`,
    type: 'mcq',
    question: `Overflow question ${i+1}`,
    options: ['A', 'B', 'C', 'D'],
    correctAnswer: 'A',
    explanation: 'Exp'
  }));
  const res4 = processLessonAssessmentQuestions(case4Raw);
  console.log(`Raw: ${res4.rawCount}, Filtered: ${res4.filteredCount}, TopUp Attempts: ${res4.topUpAttempts}, Final: ${res4.finalCount}`);
  assert.equal(res4.finalCount, 8);
  assert.equal(res4.isComplete, true);

  // Case 5: AI returns malformed, duplicate, or invalid items -> filtered
  console.log('\n--- Case 5: AI returns malformed, duplicates, missing answers ---');
  const case5Raw = [
    { id: 'q1', type: 'mcq', question: 'Valid MCQ question text?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' },
    { id: 'q1', type: 'mcq', question: 'Valid MCQ question text?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' }, // Duplicate text
    { id: 'q2', type: 'mcq', question: 'Short', options: ['A'], correctAnswer: 'A', explanation: 'Exp' }, // Invalid options
    { id: 'q3', type: 'unsupported_type', question: 'Unsupported question?', correctAnswer: 'X', explanation: 'Exp' }, // Unsupported
    { id: 'q4', type: 'one_word', question: 'Missing answer question?', correctAnswer: '', explanation: 'Exp' } // Missing answer
  ];
  const res5 = processLessonAssessmentQuestions(case5Raw);
  console.log(`Raw: ${res5.rawCount}, Valid Filtered: ${res5.filteredCount}`);
  assert.equal(res5.filteredCount, 1);

  // Case 6: Top-up fails -> stays under 6 -> marked incomplete
  console.log('\n--- Case 6: Top-up fails / yields < 6 valid questions ---');
  const res6 = processLessonAssessmentQuestions(case1Raw, () => []); // Top-up returns nothing
  console.log(`Raw: ${res6.rawCount}, Final: ${res6.finalCount}, Is Complete: ${res6.isComplete}`);
  assert.equal(res6.finalCount, 1);
  assert.equal(res6.isComplete, false); // Explicitly incomplete!

  console.log('\nALL RUNTIME ASSESSMENT VERIFICATION CHECKS PASSED SUCCESSFULLY!');
  return {
    success: true,
    case1Final: res1.finalCount,
    case2Final: res2.finalCount,
    case3Final: res3.finalCount,
    case4Final: res4.finalCount,
    case5Filtered: res5.filteredCount,
    case6IncompleteFlag: !res6.isComplete
  };
}
