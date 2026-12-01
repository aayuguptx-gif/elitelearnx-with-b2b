import { strict as assert } from 'assert';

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

export function runAssessmentCountAndVarietyTest() {
  console.log('=== RUNNING ASSESSMENT COUNT & VARIETY TEST ===');

  // Test Case 1: AI returns 1 question -> filtered, then top-up fills to 7
  const input1 = [
    { id: 'q1', type: 'mcq', question: 'What is resource allocation in economics?', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' }
  ];
  let valid1 = filterAndDeduplicateQuestions(input1);
  console.log('Test Case 1 - Input 1 Q, Valid count:', valid1.length);
  assert.equal(valid1.length, 1);

  // Simulate top-up
  const topUpQs = [
    { id: 'q2', type: 'mcq', question: 'Second question on equilibrium', options: ['W', 'X', 'Y', 'Z'], correctAnswer: 'W', explanation: 'Exp' },
    { id: 'q3', type: 'true_false', question: 'Is MPC less than 1?', correctAnswer: true, explanation: 'Exp' },
    { id: 'q4', type: 'fill_blank', question: 'The rate of change is ___', correctAnswer: 'slope', explanation: 'Exp' },
    { id: 'q5', type: 'one_word', question: 'Define equilibrium term', correctAnswer: 'stasis', explanation: 'Exp' },
    { id: 'q6', type: 'mcq', question: 'Application of tax policy', options: ['A', 'B', 'C', 'D'], correctAnswer: 'A', explanation: 'Exp' },
    { id: 'q7', type: 'one_word', question: 'Reasoning key parameter', correctAnswer: 'yield', explanation: 'Exp' }
  ];
  valid1 = filterAndDeduplicateQuestions([...valid1, ...topUpQs]);
  console.log('Test Case 1 - After Top-Up Valid Count:', valid1.length);
  assert.equal(valid1.length, 7);

  // Test Case 2: AI returns 10 questions -> capped at 8
  const input2 = Array.from({ length: 10 }, (_, i) => ({
    id: `q${i}`,
    type: i % 2 === 0 ? 'mcq' : 'true_false',
    question: `Question ${i} unique text for testing limits`,
    options: i % 2 === 0 ? ['A', 'B', 'C', 'D'] : undefined,
    correctAnswer: i % 2 === 0 ? 'A' : true,
    explanation: 'Exp'
  }));
  let valid2 = filterAndDeduplicateQuestions(input2);
  if (valid2.length > 8) valid2 = valid2.slice(0, 8);
  console.log('Test Case 2 - Input 10 Qs, Capped count:', valid2.length);
  assert.equal(valid2.length, 8);

  // Test Case 3: Verify question type distribution
  const typeCounts = valid1.reduce((acc: any, q: any) => {
    acc[q.type] = (acc[q.type] || 0) + 1;
    return acc;
  }, {});
  console.log('Test Case 3 - Question Type Variety Distribution:', typeCounts);
  assert(Object.keys(typeCounts).length >= 4, 'Should contain at least 4 distinct question types');

  console.log('=== ALL ASSESSMENT COUNT & VARIETY TESTS PASSED SUCCESSFULLY ===');
}
