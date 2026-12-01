import React, { useState, useEffect } from 'react';
import { HelpCircle, Loader2, ArrowRight, CheckCircle, FileText, RefreshCw, Sparkles, Youtube, Award, AlertCircle, Clock, Volume2, Star, Trophy, RotateCcw, Shuffle, CheckSquare } from 'lucide-react';
import { QuizAttempt, Quiz } from '../types';
import SourceSelector from './SourceSelector';
import { ExtractedSourceData } from '../utils/sourceExtractor';
import XpExplosion from './workspace/XpExplosion';

export default function MyTestsSubView() {
  const [attempts, setAttempts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Creation State
  const [showGenerator, setShowGenerator] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [sourceData, setSourceData] = useState<ExtractedSourceData | null>(null);
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish' | 'Custom'>('English');
  const [customLanguageText, setCustomLanguageText] = useState('');
  const [quizType, setQuizType] = useState('Quick Quiz: 10 MCQs');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');

  // Active Quiz taking State & Shuffling
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [quizStarted, setQuizStarted] = useState(false);
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [submittingTest, setSubmittingTest] = useState(false);
  const [shuffleQuestions, setShuffleQuestions] = useState(false);
  const [showScoreboard, setShowScoreboard] = useState(false);
  const [showAnalysisModal, setShowAnalysisModal] = useState(false);
  const [startTime, setStartTime] = useState<number>(0);
  const [timeTaken, setTimeTaken] = useState<number>(0);
  const [currentQuestions, setCurrentQuestions] = useState<any[]>([]);
  const [testResult, setTestResult] = useState<{
    score: number;
    totalQuestions: number;
    attemptedAnswers: string[];
    questions: any[];
    correctCount?: number;
    incorrectCount?: number;
    timeTakenSeconds?: number;
  } | null>(null);

  const shuffleQuestionAndOptions = (q: any) => {
    const opts = [
      { text: q.optionA },
      { text: q.optionB },
      { text: q.optionC },
      { text: q.optionD }
    ];
    const correctKey = q.correctOption || 'A';
    const correctText = q['option' + correctKey];

    // Shuffle options array independently
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }

    const keys = ['A', 'B', 'C', 'D'];
    let newCorrectKey = 'A';
    const shuffledObj: any = { ...q };

    opts.forEach((opt, idx) => {
      const k = keys[idx];
      shuffledObj['option' + k] = opt.text;
      if (opt.text === correctText) {
        newCorrectKey = k;
      }
    });
    shuffledObj.correctOption = newCorrectKey;
    return shuffledObj;
  };

  const startQuiz = (quiz: Quiz, shuffle?: boolean) => {
    let raw: any[] = [];
    try {
      raw = JSON.parse(quiz.questionsJson || '[]');
    } catch (e) {}

    const shouldShuffle = shuffle !== undefined ? shuffle : shuffleQuestions;
    let processed = raw.map(q => shuffleQuestionAndOptions(q));

    if (shouldShuffle && processed.length > 0) {
      const arr = [...processed];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      processed = arr;
    }

    setActiveQuiz(quiz);
    setCurrentQuestions(processed);
    setUserAnswers({});
    setTestResult(null);
    setShowScoreboard(false);
    setShowAnalysisModal(false);
    setStartTime(Date.now());
    setQuizStarted(true);
  };

  const handleRetest = () => {
    if (!activeQuiz) return;
    startQuiz(activeQuiz, true); // Retest always shuffles both question and option order
  };

  const handleViewAttempt = (att: any) => {
    let qArr = [];
    try {
      qArr = JSON.parse(activeQuiz?.questionsJson || '[]');
    } catch (e) {}

    setTestResult({
      score: att.score ?? 0,
      totalQuestions: att.totalQuestions || qArr.length || 10,
      attemptedAnswers: att.answers || att.attemptedAnswers || [],
      questions: qArr,
      correctCount: att.score ?? 0,
      incorrectCount: (att.totalQuestions || qArr.length || 10) - (att.score ?? 0),
      timeTakenSeconds: att.timeTakenSeconds
    });
    setCurrentQuestions(qArr);
    setShowScoreboard(false);
    setShowAnalysisModal(false);
    setQuizStarted(true);
  };

  const openQuiz = (quiz: Quiz) => {
    let qArr = [];
    try {
      qArr = JSON.parse(quiz.questionsJson || '[]');
    } catch (e) {}

    setActiveQuiz(quiz);
    setCurrentQuestions(qArr);
    setUserAnswers({});
    setTestResult(null);
    setShowScoreboard(false);
    setShowAnalysisModal(false);
    setQuizStarted(false);
  };

  const fetchAttempts = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/quiz/my-tests', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        setAttempts(data.attempts || []);
      } else {
        const errData = await response.json();
        setError(errData.error || 'Could not fetch practice test results.');
      }
    } catch (err) {
      setError('Connection parameters offline.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttempts();
  }, []);

  useEffect(() => {
    const pendingQuizId = localStorage.getItem('pending_view_quiz_id');
    if (pendingQuizId && !loading) {
      localStorage.removeItem('pending_view_quiz_id');
      const fetchSingleQuiz = async () => {
        try {
          const res = await fetch(`/api/quiz/get/${pendingQuizId}`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
          });
          if (res.ok) {
            const data = await res.json();
            if (data.quiz) {
              openQuiz(data.quiz);
            }
          }
        } catch (err) {
          console.error("Failed to load pending quiz", err);
        }
      };
      fetchSingleQuiz();
    }
  }, [loading]);

  const handleCreateQuiz = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceData) {
      setGenError('Please select a study source and provide valid inputs first.');
      return;
    }

    setGenerating(true);
    setGenError('');
    try {
      const finalLanguage = language === 'Custom' ? customLanguageText : language;
      const response = await fetch('/api/quiz/generate-standalone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          youtubeUrl: sourceData.youtubeUrl || 'text-source',
          language: finalLanguage,
          quizType,
          extractedText: sourceData.extractedText || undefined,
          videoTitle: sourceData.title
        })
      });

      if (response.ok) {
        const data = await response.json();
        startQuiz(data.quiz);
        setShowGenerator(false);
        setYoutubeUrl('');
        setSourceData(null);
        if (data.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
        }
      } else {
        const errData = await response.json();
        setGenError(errData.error === "OUT_OF_CREDITS" ? errData.message : (errData.error || 'Transcript could not be extracted for this video.'));
      }
    } catch (err: any) {
      setGenError(err?.message || 'Failed to trigger quiz generation module.');
    } finally {
      setGenerating(false);
    }
  };

  const handleAnswerSelect = (qIdx: number, optionLetter: string) => {
    if (testResult) return; // Prevent change after submit
    setUserAnswers(prev => ({
      ...prev,
      [qIdx]: optionLetter
    }));
  };

  // XP Explosion Animation States
  const [showXpExplosion, setShowXpExplosion] = useState(false);
  const [earnedXpAmount, setEarnedXpAmount] = useState(0);
  const [prevTotalXp, setPrevTotalXp] = useState(0);
  const [newTotalXp, setNewTotalXp] = useState(0);

  const handleSubmitQuiz = async () => {
    if (!activeQuiz) return;
    
    // Verify all answered
    const unansweredCount = currentQuestions.filter((_, idx) => !userAnswers[idx]).length;
    if (unansweredCount > 0 && !window.confirm(`You left ${unansweredCount} questions unanswered. Submit anyway?`)) {
      return;
    }

    setSubmittingTest(true);
    try {
      const elapsed = Math.round((Date.now() - startTime) / 1000);
      setTimeTaken(elapsed);
      const answersArray = currentQuestions.map((_, idx) => userAnswers[idx] || '');
      const response = await fetch('/api/quiz/attempt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          quizId: activeQuiz.id,
          answers: answersArray
        })
      });

      if (response.ok) {
        const data = await response.json();
        const score = data.score;
        const total = data.totalQuestions || currentQuestions.length;
        const earned = typeof data.earnedXp === 'number' ? data.earnedXp : 0;
        const isNewReward = data.isNewReward !== false && earned > 0;
        const authoritativeTotal = typeof data.totalXp === 'number' ? data.totalXp : earned;
        const previousTotal = isNewReward ? Math.max(0, authoritativeTotal - earned) : (authoritativeTotal - earned);

        setPrevTotalXp(previousTotal);
        setEarnedXpAmount(earned);
        setNewTotalXp(authoritativeTotal);

        if (isNewReward) {
          setShowXpExplosion(true);
        }

        window.dispatchEvent(new CustomEvent('user_xp_updated', { detail: { xp: authoritativeTotal } }));

        setTestResult({
          score,
          totalQuestions: total,
          attemptedAnswers: answersArray,
          questions: currentQuestions,
          correctCount: score,
          incorrectCount: total - score,
          timeTakenSeconds: elapsed
        });
        setShowScoreboard(true);
        fetchAttempts(); // Reload list
      } else {
        alert('Server rejected submission.');
      }
    } catch (err) {
      alert('Network disconnect. Failed to save score.');
    } finally {
      setSubmittingTest(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in" id="my-tests-view">
      
      {/* Header section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
            <HelpCircle className="h-8 w-8 text-[#38bdf8]" />
            My Practice Tests
          </h2>
          <p className="text-zinc-400 text-sm mt-1">
            Build bespoke study tests directly from study material sources and practice concepts interactively.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {!activeQuiz && (
            <button 
              onClick={() => {
                setShowGenerator(!showGenerator);
                setActiveQuiz(null);
                setTestResult(null);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 px-4 py-2.5 text-xs font-bold text-white transition-all shadow-lg shadow-sky-900/20 cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              Create Practice Quiz
            </button>
          )}

          <button 
            onClick={fetchAttempts}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 bg-[#121214] px-3.5 py-2.5 text-xs font-bold text-zinc-300 transition-all cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh Stats
          </button>
        </div>
      </div>

      {/* Standalone YouTube Creator Step Form */}
      {showGenerator && (
        <div className="rounded-3xl border border-sky-500/20 bg-gradient-to-br from-[#0c1e2b]/40 to-[#121214] p-6 space-y-6 animate-fade-in relative overflow-hidden">
          <div className="absolute top-0 right-0 h-40 w-40 bg-sky-500/5 rounded-full blur-3xl pointer-events-none" />
          
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-sky-300 flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-400" /> Create Standalone Practice Quiz
            </h3>
            <p className="text-xs text-zinc-400">
              Provide your lecture source, pick your test scope, and let AI build customized MCQs for you instantly.
            </p>
          </div>

          <form onSubmit={handleCreateQuiz} className="space-y-4">
            <div className="space-y-2">
              <SourceSelector 
                token={localStorage.getItem('token') || ''}
                onChange={(data) => {
                  setSourceData(data);
                  if (data && data.sourceType === 'youtube' && data.youtubeUrl) {
                    setYoutubeUrl(data.youtubeUrl);
                  }
                }}
                initialData={sourceData}
                onError={(err) => setGenError(err || '')}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono block">STEP 2: PREFERRED LANGUAGE</label>
                <div className="grid grid-cols-4 gap-1 p-1 bg-[#161619] rounded-xl border border-zinc-850">
                  {['English', 'Hindi', 'Hinglish', 'Custom'].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLanguage(l as any)}
                      className={`text-center py-2 text-[11px] font-bold rounded-lg transition-all cursor-pointer ${language === l ? 'bg-sky-600 text-white shadow-md' : 'text-zinc-400 hover:text-white'}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {language === 'Custom' && (
                  <input
                    type="text"
                    placeholder="Enter custom language (e.g., Spanish, French)"
                    value={customLanguageText}
                    onChange={(e) => setCustomLanguageText(e.target.value)}
                    required={language === 'Custom'}
                    className="w-full bg-[#161619] text-white border border-zinc-850 mt-1 focus:border-sky-500/40 rounded-xl px-3 py-2 text-xs focus:outline-none transition-all animate-fade-in"
                  />
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono block">STEP 3: TEST LEVEL / SIZE</label>
                <select
                  value={quizType}
                  onChange={(e) => setQuizType(e.target.value)}
                  className="w-full bg-[#161619] text-white border border-zinc-850 focus:border-sky-500/40 rounded-xl px-3.5 py-3.5 text-xs focus:outline-none cursor-pointer"
                >
                  <option value="Quick Quiz: 10 MCQs">Quick Quiz: 10 MCQs (2 Easy • 4 Medium • 4 Hard)</option>
                  <option value="Standard Test: 20 MCQs">Standard Test: 20 MCQs (4 Easy • 8 Medium • 8 Hard)</option>
                  <option value="Exam Practice: 30 MCQs">Exam Practice: 30 MCQs (6 Easy • 12 Medium • 12 Hard)</option>
                </select>
                <div className="flex items-center gap-1 text-[11px] text-sky-400/90 font-medium pt-0.5">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-400 mr-1" />
                  Exam-Standard Quality: 20% Easy, 40% Medium, 40% Hard
                </div>
              </div>
            </div>

            <div className="pt-2">
              <label className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer select-none bg-[#161619] border border-zinc-850 p-3.5 rounded-xl hover:border-zinc-700 transition-colors">
                <input 
                  type="checkbox" 
                  checked={shuffleQuestions} 
                  onChange={(e) => setShuffleQuestions(e.target.checked)}
                  className="rounded bg-zinc-900 border-zinc-700 text-sky-600 focus:ring-0 cursor-pointer w-4 h-4"
                />
                <span className="flex items-center gap-1.5 font-semibold text-zinc-200">
                  <Shuffle className="h-4 w-4 text-sky-400" /> Shuffle question order on each new attempt & retests
                </span>
              </label>
            </div>

            {genError && (
              <div className="p-3 text-xs text-rose-300 rounded-xl bg-rose-500/15 border border-rose-500/25 flex items-start gap-2 max-w-2xl">
                <AlertCircle className="h-4 2-4 text-rose-500 shrink-0 mt-0.5" />
                <p>{genError}</p>
              </div>
            )}

            <div className="pt-2 flex justify-end gap-3">
              <button 
                type="button"
                onClick={() => setShowGenerator(false)}
                className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                disabled={generating}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                className="flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg transition-all cursor-pointer disabled:opacity-40"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Extracting Subtitles & Synthesizing Questions...
                  </>
                ) : (
                  <>
                    Build Practice Test <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Active Interactive Quiz Workspace & Landing Summary */}
      {activeQuiz ? (
        !quizStarted ? (
          /* QUIZ LANDING / SUMMARY PAGE */
          <div className="rounded-3xl border border-white/5 bg-[#121214] p-6 space-y-6 animate-fade-in max-w-3xl mx-auto">
            <div className="flex justify-between items-start gap-4 pb-4 border-b border-white/5">
              <div>
                <span className="text-[10px] bg-sky-500/10 border border-sky-500/20 px-2.5 py-0.5 rounded text-sky-400 font-bold uppercase tracking-wider">
                  Practice Assessment
                </span>
                <h3 className="text-xl font-black text-white mt-1">{activeQuiz.title}</h3>
                {activeQuiz.sourceUrl && (
                  <a href={activeQuiz.sourceUrl} target="_blank" rel="noreferrer" className="text-[11px] text-zinc-500 font-mono hover:underline truncate block max-w-lg mt-0.5">
                    Source Link: {activeQuiz.sourceUrl}
                  </a>
                )}
              </div>
              <button
                onClick={() => {
                  setActiveQuiz(null);
                  setTestResult(null);
                  setQuizStarted(false);
                }}
                className="text-xs text-zinc-400 hover:text-white font-bold cursor-pointer transition-colors"
              >
                Back to Tests
              </button>
            </div>

            {/* Landing Action Panel */}
            <div className="rounded-2xl border border-sky-500/20 bg-[#161619] p-6 space-y-4 text-left">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <HelpCircle className="h-4 w-4 text-sky-400" />
                Ready to Start Your Test?
              </h4>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Test your understanding with {currentQuestions.length || 10} questions. Choose below to start with standard or shuffled question order.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => startQuiz(activeQuiz, false)}
                  className="flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white px-6 py-3 transition-all cursor-pointer shadow-lg shadow-emerald-900/20"
                >
                  Start Quiz <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => startQuiz(activeQuiz, true)}
                  className="flex items-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white px-5 py-3 transition-all cursor-pointer shadow-lg shadow-sky-900/20"
                >
                  <RotateCcw className="h-4 w-4" /> Start Quiz (Shuffle Questions)
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ACTIVE QUIZ TAKING, SCOREBOARD, OR REVIEW VIEW */
          <div className="rounded-3xl border border-white/5 bg-[#121214] p-6 space-y-6 animate-fade-in">
            {/* Active Quiz Header / Top controls */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 pb-4 border-b border-white/5">
              <div>
                <span className="text-[10px] bg-sky-500/10 border border-sky-500/20 px-2.5 py-0.5 rounded text-sky-400 font-bold uppercase tracking-wider">
                  Live Interactive Assessment
                </span>
                <h3 className="text-lg font-bold text-white mt-1">{activeQuiz.title}</h3>
                {activeQuiz.sourceUrl && (
                  <a href={activeQuiz.sourceUrl} target="_blank" rel="noreferrer" className="text-[11px] text-zinc-500 font-mono hover:underline truncate block max-w-lg mt-0.5">
                    Source Link: {activeQuiz.sourceUrl}
                  </a>
                )}
              </div>
              <div className="flex items-center gap-2">
                {testResult && !showScoreboard && (
                  <button
                    onClick={() => setShowScoreboard(true)}
                    className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300 px-3.5 py-2 transition-colors cursor-pointer"
                  >
                    View Scoreboard
                  </button>
                )}
                {testResult && showScoreboard && (
                  <button
                    onClick={() => setShowScoreboard(false)}
                    className="rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-300 px-3.5 py-2 transition-colors cursor-pointer"
                  >
                    Review Answers
                  </button>
                )}
                <button
                  onClick={handleRetest}
                  className="flex items-center gap-1.5 rounded-lg bg-sky-600/20 border border-sky-500/30 hover:bg-sky-600/30 text-xs font-bold text-sky-300 px-3.5 py-2 transition-all cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retest
                </button>
                <button 
                  onClick={() => {
                    setQuizStarted(false);
                    setTestResult(null);
                    setShowScoreboard(false);
                  }}
                  className="text-xs text-zinc-400 hover:text-white font-bold cursor-pointer transition-colors px-2 py-1"
                >
                  Back to Quiz Home
                </button>
              </div>
            </div>

            {/* COMPREHENSIVE QUIZ RESULTS SCREEN */}
            {testResult && showScoreboard ? (
              <div className="space-y-6 py-4 max-w-2xl mx-auto animate-fade-in">
                <div className="rounded-3xl border border-sky-500/35 bg-gradient-to-br from-[#0c1e2b]/80 via-[#151518] to-[#121214] p-8 text-center space-y-6 shadow-2xl relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-48 w-48 bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />

                  {/* Header / Badge */}
                  <div className="space-y-2">
                    <span className="text-[10px] bg-sky-500/20 border border-sky-500/40 px-3 py-1 rounded-full text-sky-300 font-bold uppercase tracking-widest font-mono inline-block shadow-sm">
                      QUIZ COMPLETED
                    </span>
                    <h3 className="text-3xl font-black text-white tracking-tight">Comprehensive Quiz Results</h3>
                    <p className="text-xs text-zinc-400 font-mono">
                      {activeQuiz.title}
                    </p>
                  </div>

                  {/* Large Score Card & Secondary Panel */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                    <div className="sm:col-span-2 bg-[#17171c] border border-sky-500/30 rounded-2xl p-6 text-center shadow-lg relative overflow-hidden flex flex-col justify-center items-center">
                      <div className="absolute inset-0 bg-gradient-to-r from-sky-500/5 to-purple-500/5 pointer-events-none" />
                      <span className="text-4xl font-black text-white tracking-tight">
                        {testResult.score} / {testResult.totalQuestions}
                      </span>
                      <span className="text-xs font-bold text-emerald-400 font-mono mt-1.5 uppercase tracking-wide">
                        {Math.round((testResult.score / testResult.totalQuestions) * 100)}% Accuracy Grade
                      </span>
                    </div>

                    <div className="bg-[#17171c] border border-white/5 rounded-2xl p-4 text-center flex flex-col justify-center items-center space-y-1">
                      <span className="text-xs text-zinc-400 font-mono uppercase">Time Taken</span>
                      <span className="text-lg font-black text-sky-400 font-mono">
                        {testResult.timeTakenSeconds !== undefined ? `${Math.floor(testResult.timeTakenSeconds / 60)}m ${testResult.timeTakenSeconds % 60}s` : '—'}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono">
                        Correct: {testResult.correctCount ?? testResult.score} | Incorrect: {testResult.incorrectCount ?? (testResult.totalQuestions - testResult.score)}
                      </span>
                    </div>
                  </div>

                  {/* Two Side-by-Side Outlined Buttons */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowScoreboard(false)}
                      className="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 hover:border-sky-500/60 hover:bg-zinc-900 bg-[#1a1a1f] text-xs font-bold text-zinc-200 px-5 py-3 transition-all cursor-pointer"
                    >
                      <FileText className="h-4 w-4 text-sky-400" /> Review Answers
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAnalysisModal(true)}
                      className="flex items-center justify-center gap-2 rounded-xl border border-zinc-700 hover:border-sky-500/60 hover:bg-zinc-900 bg-[#1a1a1f] text-xs font-bold text-zinc-200 px-5 py-3 transition-all cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4 text-amber-400" /> View Detailed Analysis
                    </button>
                  </div>

                  {/* Full-Width Glowing Blue/Purple Retest Quiz Button */}
                  <div>
                    <button
                      type="button"
                      onClick={handleRetest}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-600 via-blue-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-xs font-bold text-white px-6 py-3.5 transition-all cursor-pointer shadow-xl shadow-sky-900/40"
                    >
                      <RotateCcw className="h-4 w-4" /> Retest Quiz (Shuffle Questions & Options)
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* QUESTION TAKING & REVIEW VIEW */
              <>
                {testResult && (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-4 flex justify-between items-center">
                    <div className="space-y-0.5">
                      <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
                        <Award className="h-4 w-4 text-amber-400" /> Reviewing Completed Attempt ({testResult.score}/{testResult.totalQuestions})
                      </h4>
                      <p className="text-[11px] text-zinc-400">Check correct options and explanations below.</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowScoreboard(true)}
                      className="rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white px-3.5 py-2 transition-colors cursor-pointer"
                    >
                      Back to Scoreboard
                    </button>
                  </div>
                )}

                {/* List of quiz questions */}
                <div className="space-y-8">
                  {currentQuestions.map((q: any, idx: number) => {
                    const selectedOpt = userAnswers[idx];
                    const isCorrect = selectedOpt === q.correctOption;
                    const hasSubmitted = testResult !== null;

                    return (
                      <div 
                        key={idx}
                        className={`p-5 rounded-2xl border ${hasSubmitted ? (isCorrect ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-rose-500/5 border-rose-500/20') : 'bg-[#151518] border-white/5'} space-y-4`}
                      >
                        <div className="flex justify-between items-start gap-4">
                          <h5 className="text-xs font-bold text-zinc-300 flex gap-2">
                            <span className="text-sky-400 font-mono">Q{idx + 1}.</span> {q.question}
                          </h5>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {q.difficulty && (
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                q.difficulty === 'Easy' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' :
                                q.difficulty === 'Hard' ? 'bg-rose-500/10 text-rose-400 border-rose-500/30' :
                                'bg-amber-500/10 text-amber-400 border-amber-500/30'
                              }`}>
                                {q.difficulty}
                              </span>
                            )}
                            {q.timestamp && (
                              <span className="flex items-center gap-1 text-[10px] text-zinc-500 font-mono bg-zinc-800/60 px-2 py-0.5 rounded shrink-0">
                                <Clock className="h-3 w-3" /> Timestamp {q.timestamp}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Options List */}
                        <div className="grid gap-2 sm:grid-cols-2">
                          {[
                            { key: 'A', text: q.optionA },
                            { key: 'B', text: q.optionB },
                            { key: 'C', text: q.optionC },
                            { key: 'D', text: q.optionD }
                          ].map((opt) => {
                            const isSelected = selectedOpt === opt.key;
                            const isTrueCorrect = opt.key === q.correctOption;

                            let optClass = 'border-white/5 bg-[#1a1a1f] hover:bg-[#202026] text-zinc-400';
                            if (isSelected) optClass = 'bg-sky-500/10 border-sky-450 text-white font-medium';
                            if (hasSubmitted) {
                              if (isTrueCorrect) {
                                optClass = 'bg-emerald-500/10 border-emerald-500 text-white font-bold';
                              } else if (isSelected) {
                                optClass = 'bg-rose-500/10 border-rose-500 text-white line-through opacity-80';
                              } else {
                                optClass = 'opacity-50 border-transparent bg-zinc-900/40 text-zinc-500';
                              }
                            }

                            return (
                              <button
                                key={opt.key}
                                type="button"
                                disabled={hasSubmitted}
                                onClick={() => handleAnswerSelect(idx, opt.key)}
                                className={`w-full text-left p-3 rounded-xl border text-xs transition-all flex items-center gap-2.5 cursor-pointer disabled:cursor-default ${optClass}`}
                              >
                                <span className={`h-5 w-5 rounded-md flex items-center justify-center font-mono font-bold text-[10px] uppercase ${isSelected ? 'bg-sky-500 text-white' : hasSubmitted && isTrueCorrect ? 'bg-emerald-500 text-white' : 'bg-zinc-800 text-zinc-500'}`}>
                                  {opt.key}
                                </span>
                                <span className="flex-1">{opt.text}</span>
                              </button>
                            );
                          })}
                        </div>

                        {/* Explanations section once submitted */}
                        {hasSubmitted && (
                          <div className="pt-3 border-t border-white/5 mt-2 text-[11px] leading-relaxed text-zinc-400 space-y-1">
                            <p className="font-semibold text-zinc-300">
                              {isCorrect ? (
                                <span className="text-emerald-400 font-mono flex items-center gap-0.5">✓ Correct Answer ({q.correctOption})</span>
                              ) : (
                                <span className="text-rose-400 font-mono flex items-center gap-0.5">✗ Incorrect ({selectedOpt || 'No selection'}) • Correct: {q.correctOption}</span>
                              )}
                            </p>
                            <p className="text-zinc-450 italic mt-0.5">{q.explanation}</p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-white/5 flex justify-end gap-3">
                  {!testResult && (
                    <button
                      type="button"
                      onClick={handleSubmitQuiz}
                      disabled={submittingTest}
                      className="flex items-center gap-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 px-6 py-2.5 text-xs font-bold text-white shadow-lg transition-all cursor-pointer disabled:opacity-40"
                    >
                      {submittingTest ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Locking Score...
                        </>
                      ) : (
                        <>
                          Finish and Submit Test <CheckCircle className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )
      ) : (
        /* List of user quiz attempts */
        <>
          {loading ? (
            <div className="p-20 text-center space-y-3">
              <div className="flex justify-center">
                <Loader2 className="h-9 w-9 text-[#38bdf8] animate-spin" />
              </div>
              <p className="text-xs text-zinc-400 font-mono uppercase tracking-wide">Compiling quiz performance logs...</p>
            </div>
          ) : error ? (
            <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-2">
              <HelpCircle className="h-8 w-8 text-rose-500 mx-auto" />
              <p className="text-xs font-semibold text-rose-300">{error}</p>
            </div>
          ) : (attempts.length === 0) ? (
            <div className="rounded-3xl border border-white/5 bg-[#151515] p-10 text-center max-w-lg mx-auto space-y-5">
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center mx-auto text-amber-450">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-base font-bold text-zinc-200">
                  No Assessment Tests Completed Yet!
                </h4>
                <p className="text-xs text-zinc-500 leading-relaxed max-w-sm mx-auto">
                  Click the 'Create Practice Quiz' button above, or toggle structural quiz panels inside any saved note.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {attempts
                  .map((attempt) => {
                    const totalQ = attempt.totalQuestions || (attempt.questions ? attempt.questions.length : 0) || 1;
                    const isAttempted = attempt.hasAttempted === true || (attempt.score !== null && attempt.score !== undefined);
                    const scoreVal = attempt.score ?? 0;
                    const pct = Math.round((scoreVal / totalQ) * 100);
                    const scoreColor = pct >= 80 ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/15' : pct >= 50 ? 'text-amber-400 bg-amber-500/10 border-amber-500/15' : 'text-rose-400 bg-rose-500/10 border-rose-500/15';
                    return (
                      <div 
                        key={attempt.id}
                        onClick={() => {
                          const quizObj = {
                            id: attempt.quizId || attempt.id,
                            userId: attempt.userId || attempt.user_id,
                            noteId: attempt.noteId || attempt.note_id || 'standalone',
                            title: attempt.quizTitle || attempt.title,
                            questionsJson: attempt.questionsJson || (typeof attempt.questions_json === 'string' ? attempt.questions_json : JSON.stringify(attempt.questions_json)),
                            createdAt: attempt.completedAt || attempt.created_at
                          };
                          openQuiz(quizObj);
                        }}
                        className="rounded-2xl border border-white/5 bg-[#151515] p-5 space-y-4 flex flex-col justify-between hover:border-sky-500/30 hover:bg-[#1a1a1e] transition-all cursor-pointer group"
                      >
                        <div className="space-y-2">
                          <div className="flex justify-between items-start gap-2">
                            {isAttempted ? (
                              <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border font-mono ${scoreColor}`}>
                                {scoreVal} / {totalQ} ({pct}%)
                              </span>
                            ) : (
                              <span className="px-2.5 py-1 rounded-lg text-xs font-bold border font-mono text-zinc-400 bg-zinc-800/40 border-zinc-700/50">
                                Not Attempted
                              </span>
                            )}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] text-zinc-500 font-mono">
                                {new Date(attempt.completedAt || attempt.created_at || new Date().toISOString()).toLocaleDateString()}
                              </span>
                            </div>
                          </div>

                        <div className="space-y-1 pt-1">
                          <h4 className="text-xs font-bold text-zinc-200 uppercase tracking-wide flex items-center gap-1 truncate max-w-xs group-hover:text-sky-400 transition-colors">
                            <FileText className="h-3.5 w-3.5 text-zinc-500" /> {attempt.quizTitle || 'Topic Practice Test'}
                          </h4>
                          <p className="text-xs text-zinc-450 italic leading-normal font-sans pt-0.5 line-clamp-2">
                            {attempt.noteTitle || 'Standalone Video Curation'}
                          </p>
                        </div>
                      </div>

                      <div className="border-t border-white/5 pt-3 flex justify-between items-center text-[10px] font-mono text-zinc-500">
                        <span>Click to Take Quiz</span>
                        <span className="flex items-center gap-1 text-sky-400 font-bold uppercase tracking-wider group-hover:text-sky-300">
                          Start Test <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Quick learning tip */}
              <div className="rounded-2xl border border-white/5 bg-gradient-to-r from-sky-500/5 to-transparent p-4 flex items-start gap-3 max-w-xl">
                <Sparkles className="h-4.5 w-4.5 text-sky-400 mt-0.5 shrink-0" />
                <p className="text-[11px] text-zinc-400 leading-normal">
                  <strong>Keep the streak going!</strong> Taking a quiz within 10 minutes of watching or reading study notes forces active synthesis, increasing material recall by double!
                </p>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detailed Analysis Modal */}
      {showAnalysisModal && testResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 animate-fade-in">
          <div className="rounded-3xl border border-sky-500/30 bg-[#141418] p-6 space-y-6 max-w-lg w-full shadow-2xl relative">
            <div className="flex justify-between items-center pb-3 border-b border-white/5">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-sky-400" /> Detailed Performance Analysis
              </h3>
              <button
                onClick={() => setShowAnalysisModal(false)}
                className="text-xs text-zinc-400 hover:text-white font-bold cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="space-y-4 text-xs text-zinc-300">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-[#1a1a1f] p-3.5 rounded-2xl border border-white/5 space-y-1">
                  <span className="text-zinc-500 font-mono block">FINAL GRADE</span>
                  <span className="text-xl font-black text-emerald-400">{Math.round((testResult.score / testResult.totalQuestions) * 100)}%</span>
                </div>
                <div className="bg-[#1a1a1f] p-3.5 rounded-2xl border border-white/5 space-y-1">
                  <span className="text-zinc-500 font-mono block">TIME ELAPSED</span>
                  <span className="text-xl font-black text-sky-400">{testResult.timeTakenSeconds ? `${Math.floor(testResult.timeTakenSeconds / 60)}m ${testResult.timeTakenSeconds % 60}s` : '—'}</span>
                </div>
              </div>

              <div className="space-y-2 bg-[#1a1a1f] p-4 rounded-2xl border border-white/5">
                <h5 className="font-bold text-zinc-200">Comprehension Summary</h5>
                <p className="text-zinc-400 leading-relaxed">
                  You successfully answered {testResult.score} out of {testResult.totalQuestions} questions correctly. 
                  {testResult.score / testResult.totalQuestions >= 0.8 ? ' Outstanding mastery of the material!' : testResult.score / testResult.totalQuestions >= 0.5 ? ' Good conceptual understanding. Review explanations for incorrect answers to achieve mastery.' : ' Recommend reviewing the source lecture notes and retesting.'}
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setShowAnalysisModal(false)}
                className="rounded-xl bg-sky-600 hover:bg-sky-500 text-xs font-bold text-white px-5 py-2.5 transition-all cursor-pointer"
              >
                Back to Results
              </button>
            </div>
          </div>
        </div>
      )}

      {showXpExplosion && (
        <XpExplosion
          earnedXp={earnedXpAmount}
          previousTotalXp={prevTotalXp}
          newTotalXp={newTotalXp}
          onComplete={() => setShowXpExplosion(false)}
        />
      )}

    </div>
  );
}
