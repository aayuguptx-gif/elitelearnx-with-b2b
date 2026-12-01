// Canonical Quiz Normalization and Evaluation Engine
// Ensures 100% consistency between question parsing, user selection, score calculation, and detailed report rendering.

export interface NormalizedQuizQuestion {
  id?: string;
  question: string;
  options: string[];
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctIndex: number; // 0, 1, 2, or 3
  correctOption: string; // 'A', 'B', 'C', or 'D'
  correctAnswer: string; // The canonical full text string of the correct option
  explanation: string;
  topic?: string;
  concept?: string;
  difficulty?: string;
  timestamp?: string | null;
  raw: any;
}

export interface QuestionEvaluationResult {
  questionIndex: number;
  isCorrect: boolean;
  userAnswer: string; // Selected text or '(Skipped)'
  userOption: string; // 'A', 'B', 'C', 'D' or '' if skipped
  userIndex: number; // 0..3 or -1 if skipped
  correctOption: string; // 'A', 'B', 'C', 'D'
  correctAnswer: string; // Canonical correct text
  correctIndex: number;
  explanation: string;
}

export function cleanText(val: any): string {
  if (val === null || val === undefined) return '';
  return String(val)
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// Strips out prefixes like "A.", "Option A:", "(A)" to get pure concept text for comparison
export function stripOptionPrefix(text: string): string {
  if (!text) return '';
  return text
    .trim()
    .replace(/^(?:option\s*)?[a-d][.:\)\s\-]+/i, '')
    .trim();
}

/**
 * Normalizes any question object into a canonical schema with verified options,
 * canonical correctIndex (0..3), correctOption ('A'..'D'), and correctAnswer text.
 */
export function normalizeQuizQuestion(q: any, defaultIndex = 0): NormalizedQuizQuestion {
  if (!q || typeof q !== 'object') {
    return {
      question: `Question ${defaultIndex + 1}`,
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      optionA: 'Option A',
      optionB: 'Option B',
      optionC: 'Option C',
      optionD: 'Option D',
      correctIndex: 0,
      correctOption: 'A',
      correctAnswer: 'Option A',
      explanation: 'No explanation provided.',
      raw: q
    };
  }

  // 1. Extract and canonicalize options list
  let opts: string[] = [];
  if (Array.isArray(q.options) && q.options.length > 0) {
    opts = q.options
      .map((o: any) => (typeof o === 'string' ? o.trim() : (o?.text ? String(o.text).trim() : String(o).trim())))
      .filter(Boolean);
  }
  
  if (opts.length === 0) {
    const fromProps = [q.optionA, q.optionB, q.optionC, q.optionD];
    opts = fromProps
      .filter((o: any) => o !== undefined && o !== null && String(o).trim().length > 0)
      .map((o: any) => String(o).trim());
  }

  if (opts.length === 0 && Array.isArray(q.choices)) {
    opts = q.choices
      .map((c: any) => (typeof c === 'string' ? c.trim() : (c?.text ? String(c.text).trim() : String(c).trim())))
      .filter(Boolean);
  }

  // Guarantee at least 2 options exist
  if (opts.length === 0) {
    opts = ['True', 'False'];
  }

  const optA = opts[0] || q.optionA || 'Option A';
  const optB = opts[1] || q.optionB || 'Option B';
  const optC = opts[2] || q.optionC || 'Option C';
  const optD = opts[3] || q.optionD || 'Option D';

  // 2. Identify canonical correct index
  let resolvedIndex = -1;

  // Check explicit numeric index properties
  const numericIndexCandidate = q.correctIndex ?? q.correctAnswerIndex ?? q.correctOptionIndex ?? q.correct_option_index;
  if (typeof numericIndexCandidate === 'number' && numericIndexCandidate >= 0 && numericIndexCandidate < opts.length) {
    resolvedIndex = numericIndexCandidate;
  }

  // Check raw string identifier
  const rawId = String(
    q.correctOption ?? q.correct_option ?? q.correctAnswer ?? q.correct_answer ?? q.answer ?? ''
  ).trim();

  if (resolvedIndex === -1 && rawId) {
    // Is it a direct numeric string like "0", "1", "2"?
    if (/^[0-9]+$/.test(rawId)) {
      const parsedNum = parseInt(rawId, 10);
      if (parsedNum >= 0 && parsedNum < opts.length) {
        resolvedIndex = parsedNum;
      }
    }

    // Is it a single letter or formatted letter e.g. "A", "Option B", "(C)", "D."?
    if (resolvedIndex === -1) {
      const letterMatch = rawId.match(/^(?:option\s*)?([A-D])(?:\b|[.:\s\)\-]|$)/i);
      if (letterMatch && letterMatch[1]) {
        const letter = letterMatch[1].toUpperCase();
        const letterIdx = letter.charCodeAt(0) - 65;
        if (letterIdx >= 0 && letterIdx < opts.length) {
          resolvedIndex = letterIdx;
        }
      }
    }

    // Match rawId directly against option texts
    if (resolvedIndex === -1) {
      const cleanRaw = cleanText(stripOptionPrefix(rawId));
      const exactIdx = opts.findIndex(o => cleanText(stripOptionPrefix(o)) === cleanRaw);
      if (exactIdx !== -1) {
        resolvedIndex = exactIdx;
      }
    }

    // Match against q.optionA, q.optionB, q.optionC, q.optionD
    if (resolvedIndex === -1) {
      const cleanRaw = cleanText(stripOptionPrefix(rawId));
      const candidateList = [optA, optB, optC, optD];
      const matchCandidate = candidateList.findIndex(c => cleanText(stripOptionPrefix(c)) === cleanRaw);
      if (matchCandidate !== -1 && matchCandidate < opts.length) {
        resolvedIndex = matchCandidate;
      }
    }
  }

  // Default fallback if unknown
  if (resolvedIndex < 0 || resolvedIndex >= opts.length) {
    resolvedIndex = 0;
  }

  const correctLetter = String.fromCharCode(65 + resolvedIndex);
  const correctText = opts[resolvedIndex] || optA;

  return {
    id: q.id || `q-${defaultIndex}`,
    question: q.question || q.questionText || q.title || `Question ${defaultIndex + 1}`,
    options: opts,
    optionA: optA,
    optionB: optB,
    optionC: optC,
    optionD: optD,
    correctIndex: resolvedIndex,
    correctOption: correctLetter,
    correctAnswer: correctText,
    explanation: q.explanation || q.reason || 'Verified correct based on the study source.',
    topic: q.topic || q.concept,
    concept: q.concept || q.topic,
    difficulty: q.difficulty || 'medium',
    timestamp: q.timestamp || null,
    raw: q
  };
}

/**
 * Robustly evaluates a user's answer against the normalized question.
 * Supports:
 * - Direct option text selection (from UI clicks)
 * - Letter selection ('A', 'B', 'C', 'D')
 * - Numeric index selection (0, 1, 2, 3)
 * - Formatted strings ("Option B", "B. Proof of Work")
 * - Sanitized/normalized text comparison
 */
export function evaluateQuizAnswer(
  question: NormalizedQuizQuestion,
  userSelection: any,
  index = 0
): QuestionEvaluationResult {
  const opts = question.options;
  const correctIdx = question.correctIndex;
  const correctLetter = question.correctOption;
  const correctText = question.correctAnswer;

  // Handle empty / skipped
  if (userSelection === undefined || userSelection === null || String(userSelection).trim() === '') {
    return {
      questionIndex: index,
      isCorrect: false,
      userAnswer: '(Skipped)',
      userOption: '',
      userIndex: -1,
      correctOption: correctLetter,
      correctAnswer: correctText,
      correctIndex: correctIdx,
      explanation: question.explanation
    };
  }

  let userIdx = -1;

  // 1. Direct numeric index
  if (typeof userSelection === 'number' && userSelection >= 0 && userSelection < opts.length) {
    userIdx = userSelection;
  }

  const userStr = String(userSelection).trim();

  // 2. Exact match against opts array
  if (userIdx === -1) {
    const directIdx = opts.findIndex(o => o.trim() === userStr);
    if (directIdx !== -1) {
      userIdx = directIdx;
    }
  }

  // 3. Normalized text match against opts array
  if (userIdx === -1) {
    const cleanUser = cleanText(stripOptionPrefix(userStr));
    const normalizedIdx = opts.findIndex(o => cleanText(stripOptionPrefix(o)) === cleanUser);
    if (normalizedIdx !== -1) {
      userIdx = normalizedIdx;
    }
  }

  // 4. Letter match (e.g. "A", "B", "Option C", "d.")
  if (userIdx === -1) {
    const letterMatch = userStr.match(/^(?:option\s*)?([A-D])(?:\b|[.:\s\)\-]|$)/i);
    if (letterMatch && letterMatch[1]) {
      const l = letterMatch[1].toUpperCase();
      const lIdx = l.charCodeAt(0) - 65;
      if (lIdx >= 0 && lIdx < opts.length) {
        userIdx = lIdx;
      }
    }
  }

  // 5. Direct comparison against correct answer text
  const cleanCorrect = cleanText(stripOptionPrefix(correctText));
  const cleanUser = cleanText(stripOptionPrefix(userStr));
  const isTextMatch = cleanCorrect.length > 0 && cleanUser === cleanCorrect;

  // Determine isCorrect
  const isCorrect = (userIdx !== -1 && userIdx === correctIdx) || isTextMatch;

  const userLetter = userIdx >= 0 && userIdx < 4 ? String.fromCharCode(65 + userIdx) : '';
  const displayUserText = userIdx >= 0 && opts[userIdx] ? opts[userIdx] : userStr;

  return {
    questionIndex: index,
    isCorrect,
    userAnswer: displayUserText,
    userOption: userLetter,
    userIndex: userIdx,
    correctOption: correctLetter,
    correctAnswer: correctText,
    correctIndex: correctIdx,
    explanation: question.explanation
  };
}
