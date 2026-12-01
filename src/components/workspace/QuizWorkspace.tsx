import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Note, Quiz, User } from '../../types';
import { 
  normalizeQuizQuestion, 
  evaluateQuizAnswer, 
  NormalizedQuizQuestion, 
  QuestionEvaluationResult,
  cleanText,
  stripOptionPrefix
} from '../../utils/quizEvaluator';
import { classifyError } from '../../utils/errorMapper';
import XpCrystalSmash from './XpCrystalSmash';
import { 
  CheckCircle2, 
  XCircle, 
  ArrowRight, 
  RotateCcw, 
  Sparkles, 
  Loader2, 
  Award, 
  HelpCircle, 
  Clock, 
  Check, 
  ChevronLeft, 
  ChevronRight, 
  AlertCircle,
  History,
  Target,
  FileText,
  X,
  TrendingUp,
  Brain,
  Shuffle,
  Maximize,
  Minimize
} from 'lucide-react';
import { EliteQuizIllustration } from '../illustrations/EliteIllustrations';
import { useStrictExamFullscreen, StrictExamFullscreenModals } from '../../utils/fullscreenManager';
import { MathText } from '../../utils/mathRenderer';
import TeacherPendingState from './TeacherPendingState';
import { isInstituteStudentUser } from '../../utils/b2bUtils';
import { useSiteConfig } from '../../context/SiteConfigContext';

interface QuizWorkspaceProps {
  note: Note;
  user: User;
  onAskAI?: (questionContext?: string) => void;
  onPracticeWeakTopics?: () => void;
}

// Option & Question Shuffling Helper with canonical correctOption & correctIndex remapping
const shuffleQuestionAndOptions = (q: NormalizedQuizQuestion): NormalizedQuizQuestion => {
  const opts = (q.options && q.options.length > 0)
    ? [...q.options]
    : [q.optionA, q.optionB, q.optionC, q.optionD].filter(Boolean) as string[];

  const keys = ['A', 'B', 'C', 'D'];
  let correctText = q.correctAnswer;
  if (!correctText && q.correctOption) {
    const idx = keys.indexOf(q.correctOption.toUpperCase());
    if (idx !== -1 && opts[idx]) {
      correctText = opts[idx];
    }
  }

  // Shuffle options array independently with Fisher-Yates
  const shuffledOpts = [...opts];
  for (let i = shuffledOpts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledOpts[i], shuffledOpts[j]] = [shuffledOpts[j], shuffledOpts[i]];
  }

  // If array has >= 2 elements and happened to finish in exact same order, swap first two so it reshuffles
  if (shuffledOpts.length >= 2 && opts.length >= 2 && shuffledOpts.every((item, i) => item === opts[i])) {
    [shuffledOpts[0], shuffledOpts[1]] = [shuffledOpts[1], shuffledOpts[0]];
  }

  let newCorrectKey = 'A';
  let newCorrectIdx = 0;
  if (correctText) {
    const cleanCorrect = cleanText(stripOptionPrefix(correctText));
    const newIdx = shuffledOpts.findIndex(o => cleanText(stripOptionPrefix(o)) === cleanCorrect);
    if (newIdx !== -1) {
      newCorrectIdx = newIdx;
      newCorrectKey = keys[newIdx];
    } else {
      const fallbackIdx = shuffledOpts.indexOf(correctText);
      if (fallbackIdx !== -1) {
        newCorrectIdx = fallbackIdx;
        newCorrectKey = keys[fallbackIdx];
      }
    }
  } else if (q.correctOption) {
    const oldIdx = keys.indexOf(q.correctOption.toUpperCase());
    if (oldIdx !== -1 && opts[oldIdx]) {
      const oldText = opts[oldIdx];
      const newIdx = shuffledOpts.indexOf(oldText);
      if (newIdx !== -1) {
        newCorrectIdx = newIdx;
        newCorrectKey = keys[newIdx];
      }
    }
  }

  return {
    ...q,
    options: shuffledOpts,
    optionA: shuffledOpts[0] || '',
    optionB: shuffledOpts[1] || '',
    optionC: shuffledOpts[2] || '',
    optionD: shuffledOpts[3] || '',
    correctIndex: newCorrectIdx,
    correctOption: newCorrectKey,
    correctAnswer: correctText || shuffledOpts[newCorrectIdx] || q.correctAnswer
  };
};

const shuffleQuestionsArray = (questionsList: NormalizedQuizQuestion[]): NormalizedQuizQuestion[] => {
  if (questionsList.length <= 1) return [...questionsList];
  const arr = [...questionsList];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  if (arr.length > 1 && arr.every((q, idx) => (q.id && q.id === questionsList[idx].id) || q.question === questionsList[idx].question)) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
};

export default function QuizWorkspace({
  note,
  user,
  onAskAI,
  onPracticeWeakTopics
}: QuizWorkspaceProps) {
  const { cms } = useSiteConfig();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  
  // Generation Options
  const [questionCount, setQuestionCount] = useState<number>(15);
  const [difficulty, setDifficulty] = useState<'Standard' | 'Challenging' | 'Exam-Focused'>('Exam-Focused');

  // Interactive Quiz Taking States
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [isCompleted, setIsCompleted] = useState(false);
  const [quizStarted, setQuizStarted] = useState(false);
  const [score, setScore] = useState(0);
  const [showExplanation, setShowExplanation] = useState<Record<number, boolean>>({});
  const [submittingAttempt, setSubmittingAttempt] = useState(false);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [showDetailedReview, setShowDetailedReview] = useState(false);

  // Reshuffle notification & animation states
  const [isReshuffling, setIsReshuffling] = useState(false);
  const [reshuffleNotice, setReshuffleNotice] = useState<string | null>(null);

  // Active processed questions (shuffled on retest or reshuffle)
  const [customQuestions, setCustomQuestions] = useState<NormalizedQuizQuestion[] | null>(null);

  // Parse and normalize base quiz questions
  const parsedQuestions: NormalizedQuizQuestion[] = useMemo(() => {
    if (!quiz) return [];
    try {
      let rawList: any[] = [];
      if (Array.isArray((quiz as any).questions)) {
        rawList = (quiz as any).questions;
      } else if (typeof quiz.questionsJson === 'string') {
        const parsed = JSON.parse(quiz.questionsJson);
        if (Array.isArray(parsed)) rawList = parsed;
      } else if (Array.isArray(quiz.questionsJson)) {
        rawList = quiz.questionsJson;
      }

      return rawList.map((q: any, idx: number) => normalizeQuizQuestion(q, idx));
    } catch (e) {
      console.error("Error parsing quiz questions:", e);
    }
    return [];
  }, [quiz]);

  const questions = customQuestions || parsedQuestions;

  // Fetch cached quiz on mount / note switch (resetting prior note's quiz state immediately)
  useEffect(() => {
    let isMounted = true;

    setQuiz(null);
    setCustomQuestions(null);
    setSelectedAnswers({});
    setIsCompleted(false);
    setScore(0);
    setCurrentIndex(0);
    setShowExplanation({});
    setShowAnalysisModal(false);
    setShowDetailedReview(false);
    setReshuffleNotice(null);

    const loadData = async () => {
      setLoading(true);
      setError('');
      try {
        const token = localStorage.getItem('token') || '';
        
        // Fetch cached quiz
        const quizRes = await fetch(`/api/quiz/get/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        if (quizRes.ok) {
          const qData = await quizRes.json();
          if (isMounted) {
            setQuiz(qData.quiz || null);
          }
        } else if (isMounted) {
          setQuiz(null);
        }
      } catch (err) {
        console.error("Error loading quiz workspace state:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, [note.id]);

  const isInstituteStudent = isInstituteStudentUser(user, note);

  // Generate Questions via backend
  const handleGenerateNow = async (countOverride?: number) => {
    if (isInstituteStudent) {
      setError('Quizzes must be assigned and published by your institute instructor.');
      return;
    }
    setGenerating(true);
    setError('');
    const targetCount = countOverride || questionCount;
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/quiz/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          title: note.title,
          noteText: note.notesText,
          questionCount: targetCount,
          difficulty
        })
      });

      const data = await res.json();
      if (!res.ok) {
        const classified = classifyError(data || res.statusText, res.status);
        throw new Error(classified.error);
      }

      if (data.quiz) {
        setQuiz(data.quiz);
        setCustomQuestions(null);
        setCurrentIndex(0);
        setSelectedAnswers({});
        setIsCompleted(false);
        setScore(0);
        setShowExplanation({});
      }
    } catch (err: any) {
      console.error(err);
      const classified = classifyError(err);
      setError(classified.error);
    } finally {
      setGenerating(false);
    }
  };

  // Compute canonical evaluation for each question based on user selection
  const evaluations: QuestionEvaluationResult[] = useMemo(() => {
    return questions.map((q, idx) => evaluateQuizAnswer(q, selectedAnswers[idx], idx));
  }, [questions, selectedAnswers]);

  const calculatedScore = useMemo(() => {
    return evaluations.filter(e => e.isCorrect).length;
  }, [evaluations]);

  const currentQ = questions[currentIndex];

  const handleSelectOption = (opt: string) => {
    if (isCompleted) return;
    setSelectedAnswers(prev => ({
      ...prev,
      [currentIndex]: opt
    }));
  };

  const handleNext = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      finishQuiz();
    }
  };

  const handlePrev = () => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  };

  // XP Crystal Smash Animation States
  const [showXpExplosion, setShowXpExplosion] = useState(false);
  const [lastAttemptId, setLastAttemptId] = useState<string>('');
  const [earnedXpAmount, setEarnedXpAmount] = useState(0);
  const [prevTotalXp, setPrevTotalXp] = useState(user.xp || user.totalXp || 0);
  const [newTotalXp, setNewTotalXp] = useState(user.xp || user.totalXp || 0);

  // Strict Exam Fullscreen Setup
  const [attemptSessionKey, setAttemptSessionKey] = useState<number>(() => Date.now());
  const finishQuizRef = useRef<(() => Promise<void>) | undefined>(undefined);

  const finishQuiz = async () => {
    const finalScore = calculatedScore;
    setScore(finalScore);
    setIsCompleted(true);

    try {
      setSubmittingAttempt(true);
      const token = localStorage.getItem('token') || '';
      const answersList = questions.map((_, i) => selectedAnswers[i] || '');
      
      const res = await fetch('/api/quiz/attempt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          quizId: quiz?.id || note.id,
          noteId: note.id,
          quizTitle: quiz?.title || note.title,
          score: finalScore,
          totalQuestions: questions.length,
          answers: answersList,
          attemptedAnswers: answersList,
          questions: questions
        })
      });

      if (res.ok) {
        const data = await res.json();
        const currentXp = user.xp || user.totalXp || 0;
        const earned = typeof data.earnedXp === 'number' ? data.earnedXp : 0;
        const isNewReward = data.isNewReward !== false && earned > 0;
        const authoritativeTotal = typeof data.totalXp === 'number' ? data.totalXp : (currentXp + earned);
        const previousTotal = isNewReward ? Math.max(0, authoritativeTotal - earned) : currentXp;
        const attemptId = data.attempt?.id || `att-${Date.now()}`;

        setLastAttemptId(attemptId);
        setPrevTotalXp(previousTotal);
        setEarnedXpAmount(earned);
        setNewTotalXp(authoritativeTotal);

        if (isNewReward) {
          setShowXpExplosion(true);
        }

        window.dispatchEvent(new CustomEvent('user_xp_updated', { detail: { xp: authoritativeTotal } }));
      }

      window.dispatchEvent(new CustomEvent('weak_topics_updated'));
    } catch (err) {
      console.error("Could not record attempt:", err);
    } finally {
      setSubmittingAttempt(false);
    }
  };

  finishQuizRef.current = finishQuiz;

  const handleStrictAutoSubmit = useCallback(() => {
    if (finishQuizRef.current) {
      finishQuizRef.current();
    }
  }, []);

  const {
    isFullscreen,
    hasActivated,
    violationCount,
    showWarningModal,
    isAutoSubmitted,
    requestFullscreen,
    exitFullscreen,
    antiCheatingProps
  } = useStrictExamFullscreen({
    examId: `workspace-quiz-${quiz?.id || note.id}-${attemptSessionKey}`,
    isActive: Boolean(quiz && questions.length > 0 && !isCompleted),
    isSubmitted: isCompleted,
    onAutoSubmit: handleStrictAutoSubmit
  });

  // Explicit Retest Trigger: Full Shuffling of Questions AND Options
  const handleRetest = () => {
    setAttemptSessionKey(Date.now());
    const base = parsedQuestions.length > 0 ? parsedQuestions : questions;
    let shuffled = base.map(q => shuffleQuestionAndOptions(q));
    shuffled = shuffleQuestionsArray(shuffled);

    setCustomQuestions(shuffled);
    setSelectedAnswers({});
    setCurrentIndex(0);
    setIsCompleted(false);
    setScore(0);
    setShowExplanation({});
    setShowAnalysisModal(false);
    setShowXpExplosion(false);
    setShowDetailedReview(false);
  };

  // Active Reshuffle Handler: Can be invoked repeatedly ("baar baar") to reshuffle both question sequence and options order (A, B, C, D)
  const handleReshuffle = () => {
    setIsReshuffling(true);
    const base = (customQuestions && customQuestions.length > 0) ? customQuestions : (parsedQuestions.length > 0 ? parsedQuestions : questions);
    if (!base || base.length === 0) {
      setIsReshuffling(false);
      return;
    }

    // 1. Reshuffle every question's options independently so letters A, B, C, D change places
    let processed = base.map(q => shuffleQuestionAndOptions(q));

    // 2. Reshuffle the sequence of questions
    processed = shuffleQuestionsArray(processed);

    setCustomQuestions(processed);
    setCurrentIndex(0);
    setSelectedAnswers({});
    setShowExplanation({});
    setReshuffleNotice("Reshuffled! Questions & Options re-ordered");

    setTimeout(() => {
      setIsReshuffling(false);
    }, 450);

    setTimeout(() => {
      setReshuffleNotice(null);
    }, 2500);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-[#625F58] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#7C4DEF]" />
        <p className="text-sm">Loading quiz data...</p>
      </div>
    );
  }

  // State 1: No Quiz Available -> Clean Zero-Friction Generator Screen
  if (!quiz || questions.length === 0) {
    if (isInstituteStudent) {
      return (
        <TeacherPendingState
          featureName="Quiz"
          title="Quiz Not Assigned"
          description="Your institute teacher has not published or assigned a quiz for this topic yet. It will appear here once assigned by your instructor."
          mascotSrc={cms.quizMascotImageUrl || "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32__1__7f4ab5ff.png"}
          noteTitle={note.title}
        />
      );
    }
    return (
      <div className="w-full max-w-2xl mx-auto py-12 px-4 sm:px-6 text-center animate-fade-in space-y-8">
        {/* Mascot Quiz Illustration with Round #7C4DEF Glow */}
        <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in">
          {/* Round Glow Effect in #7C4DEF */}
          <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/35 blur-xl pointer-events-none" />
          
          <img src={cms.quizMascotImageUrl || "/assets/aistudio/WhatsApp_Image_2026-10-24_at_18.04.32__1__7f4ab5ff.png"}
            alt={`${cms.siteName || 'EliteLearnX'} Quiz Mascot`}
            draggable={false}
            data-protected-image="true"
            onContextMenu={(e) => e.preventDefault()}
            className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.7)] select-none pointer-events-none"
            loading="lazy" decoding="async" />
        </div>

        {/* Header */}
        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
            <HelpCircle className="h-4 w-4 text-[#7C4DEF]" />
            <span>Interactive Assessment</span>
          </div>
          <h2 className="text-3xl font-extrabold text-[#171613] tracking-tight">
            Comprehensive Quiz
          </h2>
          <p className="text-sm text-[#625F58] max-w-md mx-auto">
            Test your grasp of <span className="text-[#171613] font-semibold">{note.title}</span> with exam-standard questions.
          </p>
        </div>

        {/* Options & Action Box */}
        <div className="p-6 sm:p-8 rounded-3xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm space-y-6 text-left">
          
          <div className="space-y-3">
            <label className="text-xs font-semibold text-[#625F58] uppercase tracking-wider block">
              Number of Questions
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[10, 15, 20].map(count => (
                <button
                  key={count}
                  type="button"
                  onClick={() => setQuestionCount(count)}
                  className={`min-h-[44px] py-3 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer text-center ${
                    questionCount === count
                      ? 'bg-[#7C4DEF] text-white shadow-[0_2px_8px_rgba(124,77,239,0.25)] border border-transparent'
                      : 'bg-[#F0EFEC] dark:bg-[#222222] text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c] border border-[#E5DACE] dark:border-[#333333] hover:border-[#7C4DEF]/50'
                  }`}
                >
                  {count} Questions
                  {count === 15 && (
                    <span className="block text-[10px] text-[#E9DFFF] font-normal mt-0.5">Recommended</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <label className="text-xs font-semibold text-[#625F58] dark:text-[#A8A29E] uppercase tracking-wider block">
              Question Style
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(['Standard', 'Challenging', 'Exam-Focused'] as const).map(diff => (
                <button
                  key={diff}
                  type="button"
                  onClick={() => setDifficulty(diff)}
                  className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    difficulty === diff
                      ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF] shadow-xs font-bold'
                      : 'bg-[#F0EFEC] dark:bg-[#222222] text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2c2c2c] border border-[#E5DACE] dark:border-[#333333] hover:border-[#7C4DEF]/50'
                  }`}
                >
                  {diff}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FBE8E6] border border-[#FBE8E6] text-[#B42318] text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleGenerateNow()}
            disabled={generating}
            className="w-full py-3.5 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Synthesizing Questions with AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#E9DFFF]" />
                <span>Generate Now ({questionCount} Qs)</span>
              </>
            )}
          </button>
        </div>

      </div>
    );
  }

  // State 2: Quiz Completed Results Screen (Exact Reference UI)
  if (isCompleted) {
    const finalDisplayScore = score || calculatedScore;
    const percentage = Math.round((finalDisplayScore / (questions.length || 1)) * 100);
    const passed = percentage >= 60;

    return (
      <div className="w-full max-w-3xl mx-auto py-8 px-4 sm:px-6 text-left animate-fade-in space-y-8">
        
        {/* Comprehensive Results Card */}
        <div className="p-6 sm:p-8 rounded-3xl bg-[#FFFFFF] border border-[#E5DACE] text-center space-y-6 shadow-sm relative overflow-hidden">
          {/* Badge & Headings */}
          <div className="space-y-2">
            <span className="px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30 font-mono inline-block">
              QUIZ COMPLETED
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#171613] tracking-tight">
              Comprehensive Quiz Results
            </h2>
            <p className="text-xs text-[#625F58] font-mono">
              {quiz.title || note.title}
            </p>
          </div>

          {/* Large Score Card & Secondary Panel */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-left">
            <div className="sm:col-span-2 bg-[#F0EFEC] border border-[#E5DACE] rounded-2xl p-6 text-center shadow-sm relative overflow-hidden flex flex-col justify-center items-center">
              <div className="flex items-center justify-center gap-2 font-mono text-4xl sm:text-5xl font-black text-[#171613]">
                <span className="text-[#7C4DEF]">{finalDisplayScore}</span>
                <span className="text-[#8A867D] text-3xl">/</span>
                <span className="text-[#625F58] text-3xl">{questions.length}</span>
              </div>
              <span className={`text-xs font-bold font-mono mt-2 uppercase tracking-wide ${passed ? "text-[#065F46]" : "text-amber-700"}`}>
                {percentage}% Accuracy Grade
              </span>
            </div>

            <div className="bg-[#F0EFEC] border border-[#E5DACE] rounded-2xl p-4 text-center flex flex-col justify-center items-center space-y-1">
              <span className="text-xs text-[#625F58] font-mono uppercase">Performance</span>
              <span className="text-lg font-black text-[#7C4DEF] font-mono">
                {passed ? 'Passed' : 'Needs Review'}
              </span>
              <span className="text-[10px] text-[#8A867D] font-mono">
                Correct: {finalDisplayScore} | Incorrect: {questions.length - finalDisplayScore}
              </span>
            </div>
          </div>

          {/* Two Side-by-Side Outlined Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowDetailedReview(prev => {
                  const next = !prev;
                  if (next) {
                    setTimeout(() => {
                      const reviewElem = document.getElementById('detailed-review-section');
                      if (reviewElem) reviewElem.scrollIntoView({ behavior: 'smooth' });
                    }, 50);
                  }
                  return next;
                });
              }}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] bg-[#FFFFFF] text-xs font-bold text-[#171613] px-5 py-3 transition-all cursor-pointer shadow-sm"
            >
              <FileText className="h-4 w-4 text-[#7C4DEF]" />
              <span>{showDetailedReview ? 'Hide Answer Review' : 'Review Answers'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowAnalysisModal(true)}
              className="flex items-center justify-center gap-2 rounded-xl border border-[#E5DACE] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] bg-[#FFFFFF] text-xs font-bold text-[#171613] px-5 py-3 transition-all cursor-pointer shadow-sm"
            >
              <Sparkles className="h-4 w-4 text-amber-500" />
              <span>View Detailed Analysis</span>
            </button>
          </div>

          {/* Full-Width Retest Button */}
          <div>
            <button
              type="button"
              onClick={handleRetest}
              className="w-full py-3.5 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-extrabold text-sm transition-all shadow-[0_2px_8px_rgba(124,77,239,0.25)] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Retest Quiz (Shuffle Questions & Options)</span>
            </button>
          </div>

        </div>

        {showDetailedReview && (
          <div id="detailed-review-section" className="space-y-4 pt-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#625F58] flex items-center gap-2">
              <FileText className="h-4 w-4 text-[#7C4DEF]" />
              Detailed Answer Key Review
            </h3>
            <div className="space-y-4">
              {evaluations.map((ev, idx) => {
                const q = questions[idx];
                const isRight = ev.isCorrect;

                return (
                  <div 
                    key={idx}
                    className={`p-5 rounded-2xl border transition-all text-left space-y-3 ${
                      isRight ? 'bg-[#FFFFFF] border-[#DCEDE2] shadow-sm' : 'bg-[#FFFFFF] border-[#FBE8E6] shadow-sm'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-bold text-[#171613] flex-1">
                        {idx + 1}. <MathText text={q.question} />
                      </div>
                      {isRight ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-[#065F46] shrink-0">
                          <CheckCircle2 className="h-4 w-4" /> Correct
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-xs font-bold text-[#B42318] shrink-0">
                          <XCircle className="h-4 w-4" /> Incorrect
                        </span>
                      )}
                    </div>

                    <div className="space-y-1 text-xs">
                      <div className="text-[#625F58]">
                        Your answer: <span className={isRight ? "text-[#065F46] font-semibold" : "text-[#B42318] font-semibold"}>
                          {ev.userOption ? `Option ${ev.userOption} — ` : ''}<MathText text={ev.userAnswer || 'Not answered'} />
                        </span>
                      </div>
                      {!isRight && (
                        <div className="text-[#065F46] font-semibold">
                          Correct answer: Option {ev.correctOption} — <MathText text={ev.correctAnswer} />
                        </div>
                      )}
                    </div>

                    {q.explanation && (
                      <div className="p-3 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] text-xs text-[#625F58] leading-relaxed">
                        <span className="font-semibold text-[#171613]">Explanation:</span> <MathText text={q.explanation} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Detailed Analysis Modal */}
        {showAnalysisModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 animate-fade-in">
            <div className="bg-[#FFFFFF] border border-[#E5DACE] rounded-3xl max-w-lg w-full p-6 space-y-6 shadow-xl relative text-left">
              <button
                type="button"
                onClick={() => setShowAnalysisModal(false)}
                className="absolute top-4 right-4 p-2 text-[#625F58] hover:text-[#171613] rounded-xl hover:bg-[#F0EFEC] transition-colors"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="space-y-1.5">
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-700 border border-amber-500/30">
                  AI Performance Analytics
                </span>
                <h3 className="text-xl font-extrabold text-[#171613]">Quiz Diagnostic Breakdown</h3>
                <p className="text-xs text-[#625F58]">{quiz.title || note.title}</p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-4 rounded-2xl bg-[#F0EFEC] border border-[#E5DACE] flex items-center justify-between">
                  <span className="text-[#625F58] font-medium">Overall Accuracy Score</span>
                  <span className="font-bold text-[#065F46] font-mono text-sm">{percentage}%</span>
                </div>

                <div className="p-4 rounded-2xl bg-[#F0EFEC] border border-[#E5DACE] space-y-2">
                  <span className="text-[#171613] font-bold block flex items-center gap-1.5">
                    <Brain className="h-4 w-4 text-[#7C4DEF]" /> Topic Mastery Feedback
                  </span>
                  <p className="text-[#625F58] leading-relaxed">
                    {passed
                      ? "Great job! You have demonstrated strong recall of key definitions, core concepts, and analytical structures in this note."
                      : "You have several concept gaps in this unit. We recommend practicing weak topics and reviewing incorrect answer explanations."}
                  </p>
                </div>

                {onPracticeWeakTopics && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAnalysisModal(false);
                      onPracticeWeakTopics();
                    }}
                    className="w-full py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Target className="h-4 w-4" />
                    <span>Practice Identified Weak Topics</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {showXpExplosion && (
          <XpCrystalSmash
            earnedXp={earnedXpAmount}
            previousTotalXp={prevTotalXp}
            newTotalXp={newTotalXp}
            attemptId={lastAttemptId}
            sourceTitle={quiz?.title || note.title}
            onComplete={() => setShowXpExplosion(false)}
          />
        )}

      </div>
    );
  }

  // State 3: Active Question Taking View
  const options: string[] = (currentQ?.options && currentQ.options.length > 0)
    ? currentQ.options
    : [currentQ?.optionA, currentQ?.optionB, currentQ?.optionC, currentQ?.optionD].filter(Boolean) as string[];
  const currentPick = selectedAnswers[currentIndex];
  const isLast = currentIndex === questions.length - 1;

  return (
    <div 
      className="w-full max-w-2xl mx-auto py-6 sm:py-10 px-4 sm:px-6 text-left animate-fade-in space-y-6 select-none"
      {...antiCheatingProps}
    >
      <StrictExamFullscreenModals
        examTitle={quiz?.title || note.title || 'Quiz Assessment'}
        hasActivated={hasActivated}
        isFullscreen={isFullscreen}
        violationCount={violationCount}
        showWarningModal={showWarningModal}
        isAutoSubmitted={isAutoSubmitted}
        isSubmitted={isCompleted}
        onRequestFullscreen={requestFullscreen}
      />
      
      {/* Quiz Top Status Bar */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5DACE] dark:border-zinc-800">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#171613] dark:text-[#F7F2E9]">
            Quiz
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C4B5FD] border border-[#7C4DEF]/30">
            {questions.length} Questions
          </span>

          {/* Top Bar Reshuffle Button */}
          <button
            type="button"
            onClick={handleReshuffle}
            disabled={isReshuffling || questions.length === 0}
            title="Reshuffle question sequence and options order"
            className="group inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-zinc-800 text-[#625F58] dark:text-[#F7F2E9] hover:text-[#7C4DEF] dark:hover:text-[#C4B5FD] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC] dark:hover:bg-zinc-800 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-50"
          >
            <Shuffle className={`h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#A78BFA] transition-transform duration-500 ${isReshuffling ? 'rotate-180 scale-110' : 'group-hover:rotate-45'}`} />
            <span>Reshuffle</span>
          </button>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={isFullscreen ? exitFullscreen : requestFullscreen}
            title={isFullscreen ? 'Full Screen Active (Strict)' : 'Enter Full Screen'}
            className="group inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-zinc-800 text-[#625F58] dark:text-[#F7F2E9] hover:text-[#7C4DEF] cursor-pointer shadow-sm"
          >
            {isFullscreen ? <Minimize className="h-3 w-3" /> : <Maximize className="h-3 w-3" />}
          </button>

          {reshuffleNotice && (
            <span className="text-[11px] font-bold text-[#7C4DEF] dark:text-[#C4B5FD] animate-pulse">
              {reshuffleNotice}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-xs text-[#625F58] dark:text-zinc-400 font-mono font-medium">
          <Clock className="h-3.5 w-3.5 text-[#625F58] dark:text-zinc-400" />
          <span>Question {currentIndex + 1} of {questions.length}</span>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-1.5 rounded-full bg-[#F0EFEC] dark:bg-zinc-800 border border-[#E5DACE] dark:border-zinc-700 overflow-hidden">
        <div 
          className="h-full bg-[#7C4DEF] transition-all duration-300"
          style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
        />
      </div>

      {/* Question Card */}
      <div className="space-y-6 pt-2">
        <h3 className="text-lg sm:text-xl font-bold text-[#171613] dark:text-[#F7F2E9] tracking-tight leading-relaxed">
          <MathText text={currentQ.question} />
        </h3>

        {/* Options List */}
        <div className="space-y-3">
          {options.map((opt, oIdx) => {
            const isSelected = currentPick === opt;
            const letter = String.fromCharCode(65 + oIdx);

            return (
              <button
                key={oIdx}
                type="button"
                onClick={() => handleSelectOption(opt)}
                className={`w-full p-4 rounded-2xl text-left text-sm transition-all cursor-pointer flex items-center gap-3.5 group ${
                  isSelected
                    ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#F7F2E9] shadow-sm font-semibold'
                    : 'bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-zinc-800 text-[#625F58] dark:text-[#F7F2E9] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-zinc-800/60 hover:border-[#7C4DEF]/30'
                }`}
              >
                <div 
                  className={`h-7 w-7 rounded-xl flex items-center justify-center font-bold text-xs shrink-0 transition-colors ${
                    isSelected
                      ? 'bg-[#7C4DEF] text-white shadow-sm'
                      : 'bg-[#F0EFEC] dark:bg-zinc-800 text-[#625F58] dark:text-zinc-300 group-hover:text-[#171613] dark:group-hover:text-white'
                  }`}
                >
                  {isSelected ? <Check className="h-3.5 w-3.5" /> : letter}
                </div>
                <span className="leading-relaxed font-medium flex-1">
                  <MathText text={opt} />
                </span>
              </button>
            );
          })}
        </div>

        {/* Contextual Ask AI Helper */}
        {onAskAI && (
          <div className="pt-2 flex justify-end">
            <button
              type="button"
              onClick={() => onAskAI(`Can you give me a hint or explain this quiz question without giving away the direct answer? Question: "${currentQ.question}"`)}
              className="text-xs text-[#7C4DEF] dark:text-[#A78BFA] hover:underline flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Ask AI for a Hint</span>
            </button>
          </div>
        )}
      </div>

      {/* Navigation Footer */}
      <div className="pt-4 border-t border-[#E5DACE] dark:border-zinc-800 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            disabled={currentIndex === 0}
            className="min-h-[44px] flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-zinc-800 text-xs font-semibold text-[#625F58] dark:text-[#F7F2E9] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none shadow-sm"
          >
            <ChevronLeft className="h-4 w-4" />
            <span>Previous</span>
          </button>

          {/* Bottom Reshuffle Button */}
          <button
            type="button"
            onClick={handleReshuffle}
            disabled={isReshuffling || questions.length === 0}
            title="Reshuffle question sequence and options order"
            className="min-h-[44px] flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-zinc-800 text-xs font-semibold text-[#625F58] dark:text-[#F7F2E9] hover:text-[#7C4DEF] dark:hover:text-[#C4B5FD] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC] dark:hover:bg-zinc-800 transition-all cursor-pointer shadow-sm active:scale-95 disabled:opacity-40"
          >
            <Shuffle className={`h-4 w-4 text-[#7C4DEF] dark:text-[#A78BFA] transition-transform duration-500 ${isReshuffling ? 'rotate-180 scale-110' : ''}`} />
            <span>Reshuffle</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleNext}
          disabled={!currentPick}
          className={`min-h-[44px] flex items-center justify-center gap-2 px-6 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer shadow-[0_2px_8px_rgba(124,77,239,0.25)] active:scale-95 ${
            currentPick
              ? 'bg-[#7C4DEF] text-white hover:bg-[#6337D6]'
              : 'bg-[#F0EFEC] dark:bg-zinc-800 text-[#8A867D] dark:text-zinc-500 border border-[#E5DACE] dark:border-zinc-700 cursor-not-allowed opacity-60'
          }`}
        >
          {isLast ? (
            <>
              {submittingAttempt ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}
              <span>Submit & View Score</span>
            </>
          ) : (
            <>
              <span>Next Question</span>
              <ChevronRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>

      {showXpExplosion && (
        <XpCrystalSmash
          earnedXp={earnedXpAmount}
          previousTotalXp={prevTotalXp}
          newTotalXp={newTotalXp}
          attemptId={lastAttemptId}
          sourceTitle={quiz?.title || note.title}
          onComplete={() => setShowXpExplosion(false)}
        />
      )}

    </div>
  );
}
