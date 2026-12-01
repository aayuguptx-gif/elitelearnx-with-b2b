import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countWords,
  validateDocumentContent,
  validateGeneratedNotesOutput,
  validateStudyMaterial,
  validateTopicInput
} from '../src/utils/validation.js';

function createRealisticParagraph(wordCount: number): string {
  const dictionary = [
    'the', 'economics', 'market', 'analysis', 'system', 'theory', 'demand', 'supply',
    'price', 'equilibrium', 'value', 'production', 'consumption', 'capital', 'resource',
    'allocation', 'structure', 'function', 'process', 'development', 'growth', 'impact'
  ];
  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    words.push(dictionary[i % dictionary.length]);
  }
  return words.join(' ');
}

describe('Pass 1 Note Generation - Word Count Limits & Boundary Tests', () => {

  describe('1. Word Counting Helper (`countWords`)', () => {
    it('returns 0 for empty or whitespace-only inputs', () => {
      assert.equal(countWords(''), 0);
      assert.equal(countWords(null), 0);
      assert.equal(countWords(undefined), 0);
      assert.equal(countWords('   \n\t  '), 0);
    });

    it('accurately counts standard text with spaces, tabs, and newlines', () => {
      const sample = 'The quick brown fox jumps over the lazy dog.';
      assert.equal(countWords(sample), 9);

      const multiline = "Header Line 1\n\nSection 1: Detailed explanation.\n\tSub-bullet point with 5 words.";
      assert.equal(countWords(multiline), 12);
    });

    it('accurately counts mathematical equations and LaTeX expressions', () => {
      const mathText = "The equilibrium equation is $$Q_d = 1000 - 20P$$ where $P^* = 20$.";
      assert.equal(countWords(mathText), 13);
    });

    it('accurately counts large generated blocks of words', () => {
      const thousandWords = Array(1000).fill('academic').join(' ');
      assert.equal(countWords(thousandWords), 1000);
    });
  });

  describe('2. Pass 1 Input Limit (50,000 words hard cap)', () => {
    it('accepts documents with word counts below or equal to 50,000 words', () => {
      // 500 words document
      const doc500 = createRealisticParagraph(500);
      const val500 = validateDocumentContent(doc500);
      assert.equal(val500.isValid, true, `Expected valid but got: ${val500.reason}`);

      // Exactly 50,000 words document
      const doc50k = createRealisticParagraph(50000);
      const val50k = validateDocumentContent(doc50k);
      assert.equal(val50k.isValid, true, `Expected valid but got: ${val50k.reason}`);
    });

    it('rejects documents exceeding 50,000 words with explicit error message', () => {
      // 50,001 words document
      const doc50001 = createRealisticParagraph(50001);
      const result = validateDocumentContent(doc50001);
      assert.equal(result.isValid, false);
      assert.equal(result.reason, 'Source text exceeds maximum limit of 50,000 words per note. Please provide a shorter document or transcript.');
    });

    it('validates study material via `validateStudyMaterial` with 50k word check', () => {
      const doc50001 = createRealisticParagraph(50001);
      const result = validateStudyMaterial({
        sourceType: 'pdf',
        extractedText: doc50001,
        filename: 'large_lecture.pdf'
      });
      assert.equal(result.isValid, false);
      assert.equal(result.reason, 'Source text exceeds maximum limit of 50,000 words per note. Please provide a shorter document or transcript.');
    });
  });

  describe('3. Pass 1 Output Limit (4,000 words hard cap)', () => {
    it('accepts revision notes under or equal to 4,000 words', () => {
      const validNote = '# Macroeconomics Review Notes\n\n' + createRealisticParagraph(1000);
      const result = validateGeneratedNotesOutput(validNote);
      assert.equal(result.isValid, true, `Expected valid note but got: ${result.reason}`);
    });

    it('accepts revision notes up to 4,000 words', () => {
      const validNote4k = '# Exam Review Note\n\n' + createRealisticParagraph(3990);
      assert.equal(countWords(validNote4k) <= 4000, true);
      const result = validateGeneratedNotesOutput(validNote4k);
      assert.equal(result.isValid, true, `Expected valid 4k note but got: ${result.reason}`);
    });

    it('rejects revision notes exceeding 4,000 words with explicit error message', () => {
      const overlimitNote = '# Exam Review Note\n\n' + createRealisticParagraph(4005);
      const result = validateGeneratedNotesOutput(overlimitNote);
      assert.equal(result.isValid, false);
      assert.equal(result.reason, 'The generated notes exceed the maximum output limit of 4,000 words.');
    });

    it('rejects too short / empty revision notes', () => {
      const shortNote = 'Short note';
      const result = validateGeneratedNotesOutput(shortNote);
      assert.equal(result.isValid, false);
      assert.equal(result.reason, 'The generated notes were too short or incomplete.');
    });

    it('rejects INVALID_TOPIC responses', () => {
      const invalidResp = 'INVALID_TOPIC: The provided topic is invalid or gibberish. Please provide a clear academic topic or study text to generate notes.';
      const result = validateGeneratedNotesOutput(invalidResp);
      assert.equal(result.isValid, false);
      assert.equal(result.reason, 'The provided topic was invalid or gibberish. Please provide a clear academic topic or study text.');
    });
  });

  describe('4. Anti-Regression Checks for Legacy Features', () => {
    it('preserves short topic validation for typed topics', () => {
      const validTopic = validateTopicInput('Photosynthesis and Cellular Respiration');
      assert.equal(validTopic.isValid, true);

      const gibberishTopic = validateTopicInput('asdfghjkl zxcvbnm');
      assert.equal(gibberishTopic.isValid, false);
    });
  });
});
