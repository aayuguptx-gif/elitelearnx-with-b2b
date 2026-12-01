import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  countQuizWords,
  countFlashcardWords,
  countMindMapWords,
  validateQuizOutputWords,
  validateFlashcardOutputWords,
  validateMindMapOutputWords,
  countWords
} from '../src/utils/validation.js';

describe('Downstream Features - Source Isolation & Word Cap Enforcement', () => {

  describe('1. Quiz User-Visible Word Counting & 12,000-Word Cap', () => {
    it('accurately counts user-visible text in Quiz question objects', () => {
      const questions = [
        {
          question: 'What is supply and demand?',
          optionA: 'Economic market model',
          optionB: 'Political philosophy',
          optionC: 'Chemical process',
          optionD: 'Physical law',
          explanation: 'Supply and demand describes price determination in competitive markets.'
        }
      ];
      // Question: 5 words
      // OptionA: 3 words
      // OptionB: 2 words
      // OptionC: 2 words
      // OptionD: 2 words
      // Explanation: 9 words
      // Total = 23 user-visible words
      const count = countQuizWords(questions);
      assert.equal(count, 23);
    });

    it('accepts quizzes within 12,000 user-visible words', () => {
      const q = {
        question: 'Standard question text for testing quiz cap',
        optionA: 'Option A description',
        optionB: 'Option B description',
        optionC: 'Option C description',
        optionD: 'Option D description',
        explanation: 'Detailed explanation for why option A is correct.'
      };
      // ~25 words per question * 20 questions = ~500 words
      const questions = Array(20).fill(q);
      const res = validateQuizOutputWords(questions);
      assert.equal(res.isValid, true);
    });

    it('rejects quizzes exceeding 12,000 user-visible words', () => {
      const hugeQuestion = {
        question: Array(200).fill('word').join(' '),
        optionA: Array(100).fill('option').join(' '),
        optionB: Array(100).fill('option').join(' '),
        optionC: Array(100).fill('option').join(' '),
        optionD: Array(100).fill('option').join(' '),
        explanation: Array(200).fill('explanation').join(' ')
      };
      // 800 words per question * 20 questions = 16,000 words
      const hugeQuiz = Array(20).fill(hugeQuestion);
      assert.equal(countQuizWords(hugeQuiz), 16000);

      const res = validateQuizOutputWords(hugeQuiz);
      assert.equal(res.isValid, false);
      assert.equal(res.reason?.includes('12,000 user-visible words'), true);
    });
  });

  describe('2. Flashcards User-Visible Word Counting & 8,000-Word Cap', () => {
    it('accurately counts user-visible text in Flashcard objects', () => {
      const cards = [
        {
          front: 'Define Opportunity Cost',
          back: 'The loss of potential gain from other alternatives when one alternative is chosen.',
          explanation: 'It is a key concept in microeconomics when allocating scarce resources.'
        }
      ];
      // Front: 3 words
      // Back: 13 words
      // Explanation: 11 words
      // Total = 27 user-visible words
      const count = countFlashcardWords(cards);
      assert.equal(count, 27);
    });

    it('accepts flashcard decks within 8,000 user-visible words', () => {
      const card = {
        front: 'Term to recall',
        back: 'Definition and detailed explanation of the term.',
        explanation: 'Background context.'
      };
      // 12 words * 50 cards = 600 words
      const deck = Array(50).fill(card);
      const res = validateFlashcardOutputWords(deck);
      assert.equal(res.isValid, true);
    });

    it('rejects flashcard decks exceeding 8,000 user-visible words', () => {
      const hugeCard = {
        front: Array(50).fill('front').join(' '),
        back: Array(100).fill('back').join(' '),
        explanation: Array(100).fill('explanation').join(' ')
      };
      // 250 words per card * 40 cards = 10,000 words
      const hugeDeck = Array(40).fill(hugeCard);
      assert.equal(countFlashcardWords(hugeDeck), 10000);

      const res = validateFlashcardOutputWords(hugeDeck);
      assert.equal(res.isValid, false);
      assert.equal(res.reason?.includes('8,000 user-visible words'), true);
    });
  });

  describe('3. Mind Map User-Visible Word Counting & 8,000-Word Cap', () => {
    it('accurately counts user-visible text recursively in Mind Map trees', () => {
      const mindmap = {
        title: 'Central Economics Map',
        children: [
          {
            title: 'Microeconomics Branch',
            children: [
              { title: 'Elasticity of Demand' },
              { title: 'Consumer Surplus' }
            ]
          },
          {
            title: 'Macroeconomics Branch',
            children: [
              { title: 'Gross Domestic Product' },
              { title: 'Inflation Rate' }
            ]
          }
        ]
      };
      // Central: 3 words
      // Branch 1: 2 words -> Sub 1: 3 words, Sub 2: 2 words
      // Branch 2: 2 words -> Sub 1: 3 words, Sub 2: 2 words
      // Total = 17 user-visible words
      const count = countMindMapWords(mindmap);
      assert.equal(count, 17);
    });

    it('accepts mind maps within 8,000 user-visible words', () => {
      const mindmap = {
        title: 'Macroeconomics Overview',
        children: Array(10).fill(0).map((_, i) => ({
          title: `Major Chapter Section ${i + 1}`,
          children: [
            { title: 'Key Definition and Principle' },
            { title: 'Formula and Applications' }
          ]
        }))
      };
      const res = validateMindMapOutputWords(mindmap);
      assert.equal(res.isValid, true);
    });

    it('rejects mind maps exceeding 8,000 user-visible words', () => {
      const hugeNode = {
        title: Array(50).fill('topic').join(' '),
        description: Array(150).fill('details').join(' ')
      };
      // 200 words per node * 50 nodes = 10,000 words
      const hugeMap = {
        title: 'Huge Map',
        children: Array(50).fill(hugeNode)
      };
      assert.equal(countMindMapWords(hugeMap) > 8000, true);

      const res = validateMindMapOutputWords(hugeMap);
      assert.equal(res.isValid, false);
      assert.equal(res.reason?.includes('8,000 user-visible words'), true);
    });
  });
});
