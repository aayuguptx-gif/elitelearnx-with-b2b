export const VALID_SHORT_TOPICS = new Set([
  'GDP', 'GNP', 'CPI', 'PPI', 'NPV', 'IRR', 'ROI', 'ROE', 'ROA',
  'DNA', 'RNA', 'ATP', 'PCR', 'CRISPR', 'MRI', 'CT', 'ECG', 'EEG',
  'TAX', 'VAT', 'GST', 'IPO', 'SEC', 'FED', 'ECB', 'RBI',
  'C++', 'C', 'R', 'SQL', 'CSS', 'HTML', 'JS', 'TS', 'PHP', 'AI', 'ML', 'DL', 'NLP', 'CV', 'LLM', 'GPT', 'API', 'SDK', 'REST', 'JSON', 'XML', 'DOM', 'CPU', 'GPU', 'TPU', 'RAM', 'ROM', 'SSD', 'HDD', 'OS', 'IP', 'TCP', 'UDP', 'DNS', 'HTTP', 'URL', 'SSH', 'FTP',
  'PH', 'P', 'N', 'K', 'SI', 'FE', 'CU', 'AG', 'AU', 'MG', 'CA', 'NA', 'CL',
  'LAW', 'WAR', 'ART', 'GAS', 'ICE', 'SUN', 'ATOM', 'HEAT', 'MASS', 'ACID', 'BASE', 'WORK', 'DATA', 'CELL', 'GENE', 'NODE', 'LINK', 'TREE', 'GRAPH', 'MATH', 'PHYS', 'CHEM', 'BIO', 'MKT', 'FIN', 'MGMT', 'SOC', 'GEO', 'HIST', 'POL', 'ENG', 'ECO', 'PSY', 'STAT'
]);

export interface ValidationResult {
  isValid: boolean;
  reason?: string;
  error?: string;
}

export interface StudyInputValidationOptions {
  sourceType?: string | null;      // 'pdf' | 'file' | 'document' | 'txt' | 'youtube' | 'web' | 'web_link' | 'topic' | 'text'
  extractedText?: string | null;   // Extracted document/transcript/web text
  topicOrText?: string | null;     // Optional user-typed topic or accompanying prompt
  filename?: string | null;        // Filename e.g. "- Marginal_Utility 2.pdf"
  youtubeUrl?: string | null;      // YouTube video URL when sourceType === 'youtube'
}

/**
 * Sanitizes a title derived from an uploaded file name.
 * Strips leading/trailing non-alphanumeric punctuation (hyphens, dots, underscores, brackets),
 * replaces internal underscores/hyphens with clean spaces, and removes common file extensions.
 * E.g., "- Marginal_Utility 2.pdf" -> "Marginal Utility 2"
 */
export function cleanTitleFromFilename(filename?: string | null): string {
  if (!filename || !filename.trim()) return "Uploaded Document";
  let clean = filename.trim();
  // Strip common file extension (.pdf, .txt, .docx, .xlsx, .pptx, etc.)
  clean = clean.replace(/\.[a-zA-Z0-9]{1,6}$/i, '');
  // Replace underscores or hyphens with spaces
  clean = clean.replace(/[_-]+/g, ' ');
  // Remove brackets e.g. [2026] or (Notes)
  clean = clean.replace(/[[\]{}()]+/g, ' ');
  // Strip leading/trailing non-alphanumeric characters
  clean = clean.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, '');
  // Collapse whitespace
  clean = clean.replace(/\s+/g, ' ').trim();
  return clean || "Uploaded Document";
}

/**
 * Formats folder display titles for Weak Topics grouping.
 * Requirements:
 * - Displays the actual note title followed by a short readable note ID suffix e.g. "Demand Forecasting · 2271a7de".
 * - Uses fallback "Untitled Note · 2271a7de" if title is missing, generic, or a raw UUID key.
 */
export function formatFolderDisplayTitle(
  noteTitle?: string | null,
  noteId?: string | null,
  parentConcept?: string | null
): string {
  let title = (noteTitle || '').trim();

  const isRawKey = (str: string): boolean => {
    if (!str) return true;
    const clean = str.trim();
    return (
      /^note-[0-9a-f]{8}-[0-9a-f]{4}/i.test(clean) ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(clean) ||
      /^n-[0-9a-z]{8,}/i.test(clean) ||
      clean === "Note Study Material" ||
      clean === "Study Source" ||
      clean === "Quiz Topic"
    );
  };

  if (isRawKey(title)) {
    const parent = (parentConcept || '').trim();
    if (!isRawKey(parent)) {
      title = parent;
    } else {
      title = "Untitled Note";
    }
  }

  if (noteId) {
    const cleanNoteId = String(noteId).replace(/^note-/i, '').replace(/^n-/i, '');
    const shortSuffix = cleanNoteId.split('-')[0].substring(0, 8);
    if (shortSuffix && shortSuffix.length >= 4) {
      return `${title} · ${shortSuffix}`;
    }
  }

  return title || "Untitled Note";
}

/**
 * Strict validator for short, typed academic topics and prompts.
 * Enforces meta-instruction, placeholder, and vowel/consonant distribution rules for short text queries.
 */
export function validateTopicInput(inputText?: string | null): ValidationResult {
  if (!inputText || !inputText.trim()) {
    return {
      isValid: false,
      reason: "Please enter a topic, text, or study material before generating notes."
    };
  }

  const clean = inputText.trim();

  // Explicit placeholder patterns like [Insert topic], <topic placeholder>, {enter topic}
  if (/^(\[|<|\{)?\s*(insert|enter|your|topic|title|placeholder|subject)\s*(\]|>|\})?$/i.test(clean) ||
      /^(\[|<|\{)?\s*(insert\s+topic|topic\s+placeholder|enter\s+topic\s+here)\s*(\]|>|\})?$/i.test(clean)) {
    return {
      isValid: false,
      reason: "Please replace the placeholder with a specific study topic or content."
    };
  }

  // Meta-instructions without topic/subject (e.g., "Make notes", "Generate notes", "Create notes")
  if (/^(make|generate|create|write|give\s+me|prepare|build|provide)\s*(some\s*)?(study\s*)?(notes?|summary|flashcards?)?$/i.test(clean)) {
    return {
      isValid: false,
      reason: "Please specify what topic or subject you would like notes on (e.g. 'Photosynthesis' or 'Demand and Supply')."
    };
  }

  // 4 or more identical characters in a row (e.g. "aaaa", "zzzz", "hhhh")
  if (/(.)\1{3,}/i.test(clean)) {
    return {
      isValid: false,
      reason: "The provided topic appears to be invalid or gibberish. Please enter a valid study topic."
    };
  }

  // Check if whole clean input is a known short topic or acronym
  const upper = clean.toUpperCase();
  if (VALID_SHORT_TOPICS.has(upper) || /^(C\+\+|C#|R&D|P=NP|E=MC\^?2)$/i.test(clean)) {
    return { isValid: true };
  }

  // Split into clean words ignoring punctuation (Unicode-aware for Hindi/regional/global scripts)
  const rawWords = clean.split(/\s+/).filter(Boolean);
  const words = rawWords.map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);

  if (words.length === 0) {
    return {
      isValid: false,
      reason: "Please enter a valid study topic, concept, or paste lecture notes."
    };
  }

  let totalCharsInNonWhitelistedWords = 0;
  let totalVowelsInNonWhitelistedWords = 0;
  let consecutiveShortTokens = 0;

  for (const word of words) {
    const wordUpper = word.toUpperCase();
    
    // Skip words present in our valid acronym/topic whitelist
    if (VALID_SHORT_TOPICS.has(wordUpper) || /^(C\+\+|C#|R&D|P=NP|E=MC\^?2)$/i.test(word)) {
      consecutiveShortTokens = 0;
      continue;
    }

    // Skip non-ASCII Unicode words (e.g. Hindi Devanagari, Tamil, Bengali, Arabic, CJK) from English vowel rules
    if (/[^\u0000-\u007F]/.test(word) && /\p{L}/u.test(word)) {
      consecutiveShortTokens = 0;
      continue;
    }

    // Skip numeric or alphanumeric tokens (e.g. "1857", "2026", "10th", "12th", "B2B", "H2O", "CO2", "G20")
    if (/\d/.test(word)) {
      consecutiveShortTokens = 0;
      continue;
    }

    const len = word.length;
    
    // Check for sequence of 3 or more 1-2 character meaningless non-whitelisted tokens (e.g. "a b c d e")
    if (len <= 2) {
      consecutiveShortTokens++;
      if (consecutiveShortTokens >= 3) {
        return {
          isValid: false,
          reason: "The provided topic appears to be invalid or gibberish. Please enter a clear study topic."
        };
      }
    } else {
      consecutiveShortTokens = 0;
    }

    const vowels = word.match(/[aeiouy]/gi) || [];

    // Rule A: Word length >= 4 with 0 vowels (e.g. "hjhh", "sdfgh", "dfghjkl", "zxcv")
    if (len >= 4 && vowels.length === 0) {
      return {
        isValid: false,
        reason: "The provided topic appears to be invalid or gibberish. Please enter a valid study topic, concept, or paste lecture notes."
      };
    }

    // Rule B: Word length >= 5 with consonant ratio > 85% (e.g. "asdfghjkl")
    if (len >= 5) {
      const consonantRatio = (len - vowels.length) / len;
      if (consonantRatio > 0.85) {
        return {
          isValid: false,
          reason: "The provided topic appears to be invalid or gibberish. Please enter a valid study topic or concept."
        };
      }
    }

    totalCharsInNonWhitelistedWords += len;
    totalVowelsInNonWhitelistedWords += vowels.length;
  }

  // Rule C: Multi-word text where total non-whitelisted character count >= 6 and 0 total vowels
  if (totalCharsInNonWhitelistedWords >= 6 && totalVowelsInNonWhitelistedWords === 0) {
    return {
      isValid: false,
      reason: "The provided study material appears to be invalid or gibberish. Please enter valid educational text."
    };
  }

  // Rule D: Multi-word text where total non-whitelisted character count >= 10 and consonant ratio > 82%
  if (totalCharsInNonWhitelistedWords >= 10) {
    const overallConsonantRatio = (totalCharsInNonWhitelistedWords - totalVowelsInNonWhitelistedWords) / totalCharsInNonWhitelistedWords;
    if (overallConsonantRatio > 0.82) {
      return {
        isValid: false,
        reason: "The provided study material appears to be invalid or gibberish. Please enter valid educational text."
      };
    }
  }

  return { isValid: true };
}

/**
 * Shared word counter helper.
 * Handles whitespace, line breaks, punctuation, numbers, and multilingual text consistently.
 */
export function countWords(text?: string | null): number {
  if (!text || !text.trim()) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Validates document content extracted from uploaded files (PDFs, TXT, DOCX, etc.),
 * YouTube transcripts, or extracted web articles.
 * Evaluates macro-document substance rather than penalizing isolated table cells, formulas,
 * equation tokens, abbreviations, formatting dividers, or non-Latin scripts (Hindi, Tamil, etc.).
 */
export function validateDocumentContent(documentText?: string | null): ValidationResult {
  if (!documentText || !documentText.trim()) {
    return {
      isValid: false,
      reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
    };
  }

  const clean = documentText.trim();

  // Enforce 50,000-word input hard cap
  if (countWords(clean) > 50000) {
    return {
      isValid: false,
      reason: "Source text exceeds maximum limit of 50,000 words per note. Please provide a shorter document or transcript."
    };
  }

  // Document must have a minimum content threshold (at least 50 chars)
  if (clean.length < 50) {
    return {
      isValid: false,
      reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
    };
  }

  // Check for excessive single alphabetic character repetition (e.g. "aaaaa..." 30+ chars)
  if (/([a-zA-Z])\1{29,}/.test(clean)) {
    return {
      isValid: false,
      reason: "The uploaded file content appears to be invalid or unreadable text. Please provide a document with readable study material."
    };
  }

  // Extract Unicode alphabetic characters (supports English, Hindi/Devanagari, regional & global scripts)
  const unicodeLetters = clean.replace(/[^\p{L}]/gu, '');
  const asciiAlphaChars = clean.replace(/[^a-zA-Z]/g, '');

  if (unicodeLetters.length < 30) {
    return {
      isValid: false,
      reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
    };
  }

  // Extract words with Unicode alphabetic characters
  const allWords = clean
    .split(/\s+/)
    .map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
    .filter(w => /\p{L}/u.test(w));

  if (allWords.length < 8) {
    return {
      isValid: false,
      reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
    };
  }

  // Apply English/Latin vowel distribution checks only when document is predominantly Basic Latin (>70% ASCII letters)
  const isPredominantlyLatin = asciiAlphaChars.length >= 30 && (asciiAlphaChars.length / unicodeLetters.length) > 0.7;

  if (isPredominantlyLatin) {
    const vowels = asciiAlphaChars.match(/[aeiouyAEIOUY]/g) || [];
    const vowelRatio = vowels.length / asciiAlphaChars.length;
    // Natural human language (English, Spanish, French, transliterated Hindi, etc.) has >= 20% vowels.
    // Severe consonant mash (e.g. "bcdfghjklmnpqrstvwxyz") has < 12% vowels.
    if (vowelRatio < 0.14) {
      return {
        isValid: false,
        reason: "The uploaded file content appears to be invalid or unreadable text. Please provide a document with readable study material."
      };
    }

    const latinWords = clean
      .split(/\s+/)
      .map(w => w.replace(/^[^a-zA-Z0-9]+|[^a-zA-Z0-9]+$/g, ''))
      .filter(w => /^[a-zA-Z]+$/.test(w));

    // Check for dominant gibberish words (> 50% words with len >= 6 and virtually 0 vowels)
    let suspiciousWords = 0;
    let evaluatedWords = 0;
    for (const w of latinWords) {
      if (w.length >= 6) {
        evaluatedWords++;
        const v = (w.match(/[aeiouy]/gi) || []).length;
        if (v / w.length < 0.12) {
          suspiciousWords++;
        }
      }
    }

    if (evaluatedWords >= 8 && (suspiciousWords / evaluatedWords) > 0.50) {
      return {
        isValid: false,
        reason: "The uploaded file content appears to be invalid or unreadable text. Please provide a document with readable study material."
      };
    }
  }

  return { isValid: true };
}

/**
 * Authoritative input validator separated by source type:
 * - YouTube input: valid before transcript extraction if youtubeUrl/sourceType is youtube; validates transcript once extracted.
 * - Web/Audio input: validates extracted article/transcript content as document content.
 * - PDF/file input: validate extracted document text, not just the filename or optional text field.
 * - PDF + optional text: accept the request when either the extracted document or accompanying text provides meaningful educational content.
 * - Text-only input: retain existing topic/gibberish validation.
 */
export function validateStudyMaterial(options: StudyInputValidationOptions): ValidationResult {
  const sourceType = (options.sourceType || '').toLowerCase();
  const isFileSource = sourceType === 'pdf' || sourceType === 'file' || sourceType === 'document' || sourceType === 'txt' || sourceType === 'spreadsheet' || sourceType === 'notes';
  const isYoutubeSource = sourceType === 'youtube' || Boolean(options.youtubeUrl && options.youtubeUrl !== 'text-source' && String(options.youtubeUrl).trim());
  const isWebOrAudioSource = sourceType === 'web' || sourceType === 'web_link' || sourceType === 'audio' || sourceType === 'recording' || sourceType === 'record';
  const extracted = (options.extractedText || '').trim();
  const topic = (options.topicOrText || '').trim();

  // 0. YOUTUBE INPUT
  if (isYoutubeSource && !isFileSource) {
    // Pre-transcript stage: transcript will be fetched by the backend pipeline
    if (!extracted) {
      return { isValid: true };
    }
    return validateDocumentContent(extracted);
  }

  // 0.5 WEB LINK / AUDIO TRANSCRIPT INPUT
  if (isWebOrAudioSource && !isFileSource) {
    if (!extracted || extracted.length < 50) {
      return {
        isValid: false,
        reason: sourceType.startsWith('web')
          ? "We couldn't extract enough readable article text from this URL. Please extract the webpage content or paste the article text directly."
          : "Could not transcribe audio. Please ensure the audio recording is clear and contains speech, or paste notes manually."
      };
    }
    return validateDocumentContent(extracted);
  }

  // 1. FILE INPUT (PDF, TXT, Document)
  if (isFileSource) {
    // If neither extracted document nor optional topic is present
    if (!extracted && !topic) {
      return {
        isValid: false,
        reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
      };
    }

    const docValidation = extracted ? validateDocumentContent(extracted) : { isValid: false, reason: "No extracted text" };
    const topicValidation = topic ? validateTopicInput(topic) : { isValid: false, reason: "No topic provided" };

    // Accept if EITHER the extracted document OR accompanying text provides meaningful educational content
    if (docValidation.isValid) {
      return { isValid: true };
    }

    if (topicValidation.isValid) {
      return { isValid: true };
    }

    // If both failed: show specific file reading error if extracted text is too short or missing
    if (!extracted || extracted.length < 50) {
      return {
        isValid: false,
        reason: "We couldn't extract enough readable text from this file. Please ensure the file contains readable text or paste text directly."
      };
    }

    // If document was provided but failed (e.g., gibberish contents), return document validation reason
    return docValidation;
  }

  // 2. TEXT-ONLY INPUT (Topic, pasted text without file)
  const inputToValidate = topic || extracted;
  
  // If it's a large multi-line pasted document (> 400 chars with multiple paragraphs/lines)
  if (inputToValidate && inputToValidate.length > 400 && (inputToValidate.includes('\n') || (inputToValidate.match(/\s+/g) || []).length > 50)) {
    return validateDocumentContent(inputToValidate);
  }

  // Standard short topic validation
  return validateTopicInput(inputToValidate);
}

/**
 * Backwards-compatible validator for note input.
 * Supports legacy single-argument calls as well as new StudyInputValidationOptions.
 */
export function validateNoteInput(
  inputText?: string | null,
  options?: StudyInputValidationOptions
): ValidationResult {
  if (options) {
    return validateStudyMaterial({
      ...options,
      topicOrText: options.topicOrText || inputText
    });
  }

  // Large multi-line pasted study materials should use document content validation
  if (inputText && inputText.length > 400 && (inputText.includes('\n') || (inputText.match(/\s+/g) || []).length > 50)) {
    return validateDocumentContent(inputText);
  }

  return validateTopicInput(inputText);
}

export function validateGeneratedNotesOutput(notesOutput?: string | null): ValidationResult {
  if (!notesOutput || notesOutput.trim().length < 100) {
    return {
      isValid: false,
      reason: "The generated notes were too short or incomplete."
    };
  }

  const clean = notesOutput.trim();

  // Enforce 4,000-word output hard cap
  if (countWords(clean) > 4000) {
    return {
      isValid: false,
      reason: "The generated notes exceed the maximum output limit of 4,000 words."
    };
  }

  if (clean.startsWith("INVALID_TOPIC:")) {
    return {
      isValid: false,
      reason: "The provided topic was invalid or gibberish. Please provide a clear academic topic or study text."
    };
  }

  // Check for unresolved placeholders in generated output
  if (/\[(?:Insert|Concept Name|Key Formula|Topic Placeholder|Title Placeholder)[^\]]*\]/i.test(clean)) {
    return {
      isValid: false,
      reason: "The generated notes contained unresolved placeholder templates."
    };
  }

  return { isValid: true };
}

/**
 * Calculates user-visible word count for Quiz generated content.
 * Counts question text, option texts, and explanations (excludes JSON keys and metadata).
 */
export function countQuizWords(questions: any[]): number {
  if (!Array.isArray(questions)) return 0;
  let total = 0;
  for (const q of questions) {
    if (!q || typeof q !== 'object') continue;
    if (q.question) total += countWords(q.question);
    if (q.optionA) total += countWords(q.optionA);
    if (q.optionB) total += countWords(q.optionB);
    if (q.optionC) total += countWords(q.optionC);
    if (q.optionD) total += countWords(q.optionD);
    if (Array.isArray(q.options)) {
      for (const opt of q.options) {
        if (typeof opt === 'string') total += countWords(opt);
      }
    }
    if (q.explanation) total += countWords(q.explanation);
  }
  return total;
}

/**
 * Validates Quiz user-visible output word count against the 12,000-word HARD MAXIMUM cap.
 */
export function validateQuizOutputWords(questions: any[]): ValidationResult {
  const words = countQuizWords(questions);
  if (words > 12000) {
    return {
      isValid: false,
      reason: `Generated quiz output (${words} words) exceeds the maximum limit of 12,000 user-visible words.`
    };
  }
  return { isValid: true };
}

/**
 * Calculates user-visible word count for Flashcard generated sets.
 * Counts card fronts, backs, explanations, details, and hints (excludes JSON keys and metadata).
 */
export function countFlashcardWords(cards: any[]): number {
  if (!Array.isArray(cards)) return 0;
  let total = 0;
  for (const card of cards) {
    if (!card || typeof card !== 'object') continue;
    if (card.front) total += countWords(card.front);
    else if (card.term) total += countWords(card.term);
    else if (card.question) total += countWords(card.question);

    if (card.back) total += countWords(card.back);
    else if (card.definition) total += countWords(card.definition);
    else if (card.answer) total += countWords(card.answer);

    if (card.explanation) total += countWords(card.explanation);
    if (card.details) total += countWords(card.details);
    if (card.hint) total += countWords(card.hint);
  }
  return total;
}

/**
 * Validates Flashcard user-visible output word count against the 8,000-word HARD MAXIMUM cap.
 */
export function validateFlashcardOutputWords(cards: any[]): ValidationResult {
  const words = countFlashcardWords(cards);
  if (words > 8000) {
    return {
      isValid: false,
      reason: `Generated flashcard set output (${words} words) exceeds the maximum limit of 8,000 user-visible words.`
    };
  }
  return { isValid: true };
}

/**
 * Calculates user-visible word count for Mind Map generated trees/structures.
 * Recursively counts titles, labels, topics, and descriptions (excludes JSON keys and metadata).
 */
export function countMindMapWords(mindmapObj: any): number {
  if (!mindmapObj || typeof mindmapObj !== 'object') return 0;
  let total = 0;

  if (typeof mindmapObj.title === 'string') total += countWords(mindmapObj.title);
  if (typeof mindmapObj.label === 'string') total += countWords(mindmapObj.label);
  if (typeof mindmapObj.topicA === 'string') total += countWords(mindmapObj.topicA);
  if (typeof mindmapObj.topicB === 'string') total += countWords(mindmapObj.topicB);
  if (typeof mindmapObj.description === 'string') total += countWords(mindmapObj.description);
  if (typeof mindmapObj.details === 'string') total += countWords(mindmapObj.details);

  if (Array.isArray(mindmapObj.similarities)) {
    for (const item of mindmapObj.similarities) {
      if (typeof item === 'string') total += countWords(item);
    }
  }
  if (Array.isArray(mindmapObj.differencesA)) {
    for (const item of mindmapObj.differencesA) {
      if (typeof item === 'string') total += countWords(item);
    }
  }
  if (Array.isArray(mindmapObj.differencesB)) {
    for (const item of mindmapObj.differencesB) {
      if (typeof item === 'string') total += countWords(item);
    }
  }

  if (Array.isArray(mindmapObj.children)) {
    for (const child of mindmapObj.children) {
      total += countMindMapWords(child);
    }
  }
  if (Array.isArray(mindmapObj.nodes)) {
    for (const node of mindmapObj.nodes) {
      total += countMindMapWords(node);
    }
  }

  return total;
}

/**
 * Validates Mind Map user-visible output word count against the 8,000-word HARD MAXIMUM cap.
 */
export function validateMindMapOutputWords(mindmapObj: any): ValidationResult {
  const words = countMindMapWords(mindmapObj);
  if (words > 8000) {
    return {
      isValid: false,
      reason: `Generated mind map output (${words} words) exceeds the maximum limit of 8,000 user-visible words.`
    };
  }
  return { isValid: true };
}

/**
 * Strict Password Validation for Enterprise & Production MVP
 * Requirements:
 * 1. Minimum 8 characters
 * 2. At least one uppercase letter (A-Z)
 * 3. At least one numeric digit (0-9)
 * 4. At least one special character (!@#$%^&*...)
 */
export function validateStrongPassword(password: string): ValidationResult {
  const fail = (msg: string): ValidationResult => ({ isValid: false, reason: msg, error: msg });
  if (!password || typeof password !== 'string') {
    return fail('Password is required.');
  }
  if (password.length < 8) {
    return fail('Password must be at least 8 characters long.');
  }
  if (!/[A-Z]/.test(password)) {
    return fail('Password must contain at least one uppercase letter (A-Z).');
  }
  if (!/[0-9]/.test(password)) {
    return fail('Password must contain at least one number (0-9).');
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return fail('Password must contain at least one special character (!@#$%^&*...).');
  }
  return { isValid: true };
}

export const STRONG_PASSWORD_HINT = 'Must be at least 8 characters, include 1 uppercase letter, 1 number, and 1 special character.';

