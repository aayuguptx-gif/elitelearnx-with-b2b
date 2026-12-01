import React, { useState, useEffect, useRef } from 'react';
import { 
  Crown,
  AlertCircle,
  Lightbulb,
  BookOpen, 
  CheckCircle2, 
  Lock, 
  Award, 
  Sparkles, 
  ChevronRight, 
  ArrowLeft, 
  Check, 
  X, 
  HelpCircle, 
  RefreshCw,
  Trophy,
  GraduationCap,
  PlayCircle,
  FileText,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { Note, User, LearningPathCourse, UserLearningProgress, LearningPathLesson, AssessmentQuestion } from '../../types';
import { EliteLearningPathIllustration } from '../illustrations/EliteIllustrations';
import LearningPathJourneyView, { JourneyAnimationConfig } from './LearningPathJourneyView';
import XpCrystalSmash from './XpCrystalSmash';
import TeacherPendingState from './TeacherPendingState';
import { isInstituteStudentUser } from '../../utils/b2bUtils';
import { useSiteConfig } from '../../context/SiteConfigContext';

interface LearningPathWorkspaceProps {
  note: Note;
  user: User;
  onAskAI?: (prompt?: string) => void;
}

export default function LearningPathWorkspace({ note, user, onAskAI }: LearningPathWorkspaceProps) {
  const { cms } = useSiteConfig();
  const isInstituteStudent = isInstituteStudentUser(user, note);
  const [course, setCourse] = useState<LearningPathCourse | null>(null);
  const [progress, setProgress] = useState<UserLearningProgress | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Active view: 'overview' | 'lesson' | 'masterTest' | 'revision'
  const [activeView, setActiveView] = useState<'overview' | 'lesson' | 'masterTest' | 'revision'>('overview');
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);

  // Progressive lesson explanation part index (0 to 6) and whether assessment is shown
  const [lessonPartIndex, setLessonPartIndex] = useState<number>(0);
  const [showLessonAssessment, setShowLessonAssessment] = useState<boolean>(false);

  // Assessment pagination state (One question at a time)
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);

  // Quiz / Assessment state
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [assessmentResult, setAssessmentResult] = useState<{
    score: number;
    passed: boolean;
    xpEarned: number;
    evaluationResults: Record<string, { correct: boolean; correctAnswer: any; explanation: string }>;
  } | null>(null);

  // Expandable revision sections
  const [expandedRevisionLessons, setExpandedRevisionLessons] = useState<Record<string, boolean>>({});

  // Learning Path Journey Animation Configuration
  const [pendingAnimation, setPendingAnimation] = useState<JourneyAnimationConfig | null>(null);
  const celebratedLessonIds = useRef<Set<string>>(new Set());

  // XP Crystal Smash Award State
  const [xpAwardData, setXpAwardData] = useState<{
    earnedXp: number;
    previousTotalXp: number;
    newTotalXp: number;
    attemptId: string;
    sourceTitle: string;
  } | null>(null);

  const fetchExistingCourse = async () => {
    setCourse(null);
    setProgress(null);
    setActiveView('overview');
    setActiveLessonId(null);
    setLessonPartIndex(0);
    setShowLessonAssessment(false);
    setCurrentQuestionIndex(0);
    setAnswers({});
    setAssessmentResult(null);
    setPendingAnimation(null);
    setXpAwardData(null);
    setExpandedRevisionLessons({});
    celebratedLessonIds.current.clear();

    try {
      setLoading(true);
      setError(null);
      const token = localStorage.getItem('token') || '';
      const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

      const res = await fetch(`/api/learning-path/${note.id}`, { headers });
      const data = await res.json();

      if (data.success && data.course) {
        setCourse(data.course);
        setProgress(data.progress);
        if (data.progress?.completedLessonIds) {
          // Initialize existing completed lessons so page load/refresh doesn't replay animation
          data.progress.completedLessonIds.forEach((id: string) => celebratedLessonIds.current.add(id));
        }
        try {
          const stored = sessionStorage.getItem(`elitelearnx_celebrated_${data.course.id}`);
          if (stored) {
            const arr = JSON.parse(stored);
            if (Array.isArray(arr)) arr.forEach(id => celebratedLessonIds.current.add(id));
          }
        } catch (e) {}

        if (data.progress?.submittedAnswers) {
          setAnswers(data.progress.submittedAnswers);
        }
        if (data.progress?.currentActiveLessonId) {
          setActiveLessonId(data.progress.currentActiveLessonId);
          setActiveView('lesson');
        }
      } else {
        setCourse(null);
        setProgress(null);
      }
    } catch (err: any) {
      console.error(err);
      setCourse(null);
      setProgress(null);
    } finally {
      setLoading(false);
      setGenerating(false);
    }
  };

  const saveProgressState = async (activeId?: string | null, updatedAnswers?: Record<string, any>) => {
    if (!course) return;
    try {
      const token = localStorage.getItem('token') || '';
      await fetch('/api/learning-path/progress/save', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          currentActiveLessonId: activeId !== undefined ? activeId : activeLessonId,
          answers: updatedAnswers || answers,
          noteId: note.id
        })
      });
    } catch (e) {
      console.warn('Auto save progress error:', e);
    }
  };

  const handleGenerateCourse = async (forceParam?: any) => {
    if (isInstituteStudent) {
      setError('Interactive learning modules must be assigned and published by your institute instructor.');
      return;
    }
    try {
      setGenerating(true);
      setError(null);
      const token = localStorage.getItem('token') || '';
      const headers = { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' };

      // Strictly ensure forceRegenerate is a primitive boolean, never an event or cyclic object
      const forceRegenerate = forceParam === false ? false : true;

      const genRes = await fetch('/api/learning-path/generate', {
        method: 'POST',
        headers,
        body: JSON.stringify({ 
          noteId: String(note.id), 
          forceRegenerate 
        })
      });
      const genData = await genRes.json();
      if (genData.success && genData.course) {
        setCourse(genData.course);
        setProgress(genData.progress);
        if (genData.progress?.submittedAnswers) {
          setAnswers(genData.progress.submittedAnswers);
        }
      } else {
        throw new Error(genData.error || 'Failed to generate learning path');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Failed to generate learning path');
    } finally {
      setGenerating(false);
    }
  };

  useEffect(() => {
    fetchExistingCourse();
  }, [note.id]);

  const handleSelectLesson = (lessonId: string) => {
    if (!progress) return;
    const isUnlocked = progress.unlockedLessonIds.includes(lessonId) || lessonId === course?.lessons[0]?.id;
    if (!isUnlocked) {
      alert('This lesson is locked. Complete preceding lessons first.');
      return;
    }
    setActiveLessonId(lessonId);
    setActiveView('lesson');
    setLessonPartIndex(0);
    setShowLessonAssessment(false);
    const existingAnswers = progress.submittedAnswers || answers || {};
    setAnswers(existingAnswers);
    setAssessmentResult(null);
    setCurrentQuestionIndex(0);

    saveProgressState(lessonId, existingAnswers);
  };

  const handleSubmitLessonAssessment = async () => {
    if (!course || !activeLessonId) return;
    try {
      setSubmitting(true);
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/learning-path/lesson/submit', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          lessonId: activeLessonId,
          answers,
          noteId: note.id
        })
      });
      const data = await res.json();
      if (data.success) {
        setAssessmentResult({
          score: data.score,
          passed: data.passed,
          xpEarned: data.xpEarned,
          evaluationResults: data.evaluationResults
        });
        const progRes = await fetch(`/api/learning-path/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const progData = await progRes.json();
        if (progData.success) {
          setProgress(progData.progress);
        }

        // Trigger Journey Animation when a lesson is successfully completed
        if (data.passed) {
          const currentIndex = course.lessons.findIndex(l => l.id === activeLessonId);
          let nextTargetId = '';
          if (currentIndex !== -1 && currentIndex + 1 < course.lessons.length) {
            nextTargetId = course.lessons[currentIndex + 1].id;
          } else {
            nextTargetId = 'master-test';
          }

          // Idempotency check: trigger only if not already celebrated in this session
          if (!celebratedLessonIds.current.has(activeLessonId)) {
            celebratedLessonIds.current.add(activeLessonId);
            try {
              sessionStorage.setItem(
                `elitelearnx_celebrated_${course.id}`,
                JSON.stringify(Array.from(celebratedLessonIds.current))
              );
            } catch (e) {}

            setPendingAnimation({
              fromLessonId: activeLessonId,
              toId: nextTargetId,
              completedScore: data.score,
              xpEarned: data.xpEarned
            });

            if (data.xpEarned > 0) {
              const currentXp = user.xp || user.totalXp || 0;
              setXpAwardData({
                earnedXp: data.xpEarned,
                previousTotalXp: currentXp,
                newTotalXp: currentXp + data.xpEarned,
                attemptId: `lesson-${activeLessonId}-${Date.now()}`,
                sourceTitle: 'Lesson Assessment'
              });
              window.dispatchEvent(new CustomEvent('user_xp_updated', {
                detail: { xp: currentXp + data.xpEarned }
              }));
            }
          }
        }
      } else {
        alert(data.error || 'Failed to submit assessment');
      }
    } catch (err: any) {
      alert(err.message || 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitMasterTest = async () => {
    if (!course) return;
    try {
      setSubmitting(true);
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/learning-path/master-test/submit', {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          courseId: course.id,
          answers,
          noteId: note.id
        })
      });
      const data = await res.json();
      if (data.success) {
        setAssessmentResult({
          score: data.score,
          passed: data.passed,
          xpEarned: data.xpEarned,
          evaluationResults: data.evaluationResults
        });
        const progRes = await fetch(`/api/learning-path/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        const progData = await progRes.json();
        if (progData.success) {
          setProgress(progData.progress);
        }

        if (data.passed && data.xpEarned > 0) {
          const currentXp = user.xp || user.totalXp || 0;
          setXpAwardData({
            earnedXp: data.xpEarned,
            previousTotalXp: currentXp,
            newTotalXp: currentXp + data.xpEarned,
            attemptId: `master-test-${course.id}-${Date.now()}`,
            sourceTitle: `${course.title || 'Course'} Master Test`
          });
          window.dispatchEvent(new CustomEvent('user_xp_updated', {
            detail: { xp: currentXp + data.xpEarned }
          }));
        }
      } else {
        alert(data.error || 'Failed to submit Master Test');
      }
    } catch (err: any) {
      alert(err.message || 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading || generating) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
        <div className="relative mb-6">
          <RefreshCw className="h-12 w-12 text-[#C3B1FF] animate-spin relative z-10" />
        </div>
        <h3 className="text-xl font-bold text-[#F4F0E8] mb-2">
          {generating ? 'Crafting Your Interactive Learning Path...' : 'Loading Learning Path...'}
        </h3>
        <p className="text-sm text-[#B7AE9E] max-w-md">
          Our AI Master Curriculum Designer is structuring your Pass 1 notes into progressive micro-lessons, core concepts, rigorous reasoning, and multi-format assessments.
        </p>
      </div>
    );
  }

  if (!course && !loading && !generating) {
    if (isInstituteStudent) {
      return (
        <TeacherPendingState
          featureName="Interactive Learning Path"
          title="Interactive Learning Module Pending"
          description="Your institute teacher has not configured or assigned the interactive learning module for this lesson yet. Please check back later or contact your instructor."
          mascotSrc={cms.learningPathMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_10.16.23_PM_ae6261f0.png"}
          noteTitle={note.title}
        />
      );
    }
    return (
      <div className="max-w-4xl mx-auto px-4 py-12">
        <div className="bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] p-8 sm:p-12 rounded-3xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] relative overflow-hidden text-center space-y-6">
          {/* Mascot Learning Path Illustration with Round #7C4DEF Glow */}
          <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in z-10">
            {/* Round Glow Effect in #7C4DEF */}
            <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/20 blur-xl pointer-events-none" />
            
            <img src={cms.learningPathMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_10.16.23_PM_ae6261f0.png"}
              alt={`${cms.siteName || 'EliteLearnX'} Learning Path Mascot`}
              className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.4)] select-none"
            loading="lazy" decoding="async" />
          </div>

          <div className="space-y-2 max-w-xl mx-auto relative z-10">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">Interactive Curriculum Studio</span>
            <h2 className="text-3xl font-bold text-[#171613] dark:text-white tracking-tight">Craft Your Learning Path</h2>
            <p className="text-sm text-[#625F58] dark:text-[#A8A29E]">
              Transform your saved note source "<strong className="text-[#171613] dark:text-white">{note.title}</strong>" into a structured interactive tutoring course with progressive micro-lessons, concepts, reasoning exercises, and assessments.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#FAF7F2] dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] max-w-lg mx-auto text-left space-y-3 relative z-10">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#625F58] dark:text-[#A8A29E]">Selected Source Overview</h4>
            <p className="text-xs text-[#171613] dark:text-[#D8D2C5] line-clamp-3 bg-white dark:bg-[#1E1D1A] p-3 rounded-xl border border-[#E5DACE] dark:border-[#333]">
              {note.notesText || "No notes content available."}
            </p>
            <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A8A29E] pt-1">
              <span>Source: Main Study Material</span>
              <span className="text-[#7C4DEF] dark:text-[#C3B1FF] font-medium">Dynamic Lesson Coverage</span>
            </div>
          </div>

          {error && (
            <p className="text-sm text-red-400 font-medium relative z-10">{error}</p>
          )}

          <div className="pt-2 relative z-10">
            <button
              type="button"
              onClick={() => handleGenerateCourse(true)}
              className="px-8 py-4 rounded-2xl bg-[#7C4DEF] hover:bg-[#6A3DE8] text-white font-bold text-sm uppercase tracking-wider shadow-[0_2px_8px_rgba(124,77,239,0.3)] transition-all cursor-pointer flex items-center justify-center gap-2 mx-auto active:scale-[0.99]"
            >
              <Sparkles className="h-4 w-4" /> Generate Interactive Learning Path
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!course || !progress) {
    return (
      <div className="p-8 text-center max-w-lg mx-auto bg-white dark:bg-[#1E1D1A] rounded-3xl border border-rose-200 dark:border-rose-900/40 my-12 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
        <p className="text-rose-600 dark:text-rose-400 font-medium mb-4">{error || 'Could not load learning path.'}</p>
        <button
          type="button"
          onClick={fetchExistingCourse}
          className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white font-medium text-sm transition-all cursor-pointer shadow-xs active:translate-y-px"
        >
          Reload Learning Path
        </button>
      </div>
    );
  }

  const completedCount = progress.completedLessonIds.length;
  const totalLessons = course.lessons.length;
  const progressPercent = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
  const allLessonsCompleted = completedCount === totalLessons;

  const updateAnswersAndSave = (questionId: string, val: any) => {
    const updated = { ...answers, [questionId]: val };
    setAnswers(updated);
    saveProgressState(activeLessonId, updated);
  };

  // Render Question Input Helper with multi-blank & normalization support
  const renderQuestionInput = (q: AssessmentQuestion, isTest: boolean = false) => {
    const userAnswer = answers[q.id];
    const evalRes = assessmentResult?.evaluationResults?.[q.id];

    return (
      <div key={q.id} className="p-7 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] space-y-5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] text-left transition-colors duration-200">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF] flex items-center gap-1.5">
            <HelpCircle className="h-3.5 w-3.5" /> Practice Question
          </span>
          {evalRes && (
            <span className={`flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full ${evalRes.correct ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800' : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'}`}>
              {evalRes.correct ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
              {evalRes.correct ? 'Correct' : 'Incorrect'}
            </span>
          )}
        </div>

        <p className="text-base sm:text-lg font-bold text-[#171613] dark:text-white leading-relaxed">{q.question}</p>

        {/* MCQ */}
        {q.type === 'mcq' && q.options && (
          <div className="grid grid-cols-1 gap-3 pt-1">
            {q.options.map((opt, idx) => {
              const isSelected = userAnswer === opt || userAnswer === String(idx);
              const optionLetter = String.fromCharCode(65 + idx);
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!!assessmentResult}
                  onClick={() => updateAnswersAndSave(q.id, opt)}
                  className={`w-full text-left p-4 rounded-2xl text-xs sm:text-sm font-medium transition-all cursor-pointer border flex items-center gap-3.5 ${
                    isSelected
                      ? 'bg-[#E9DFFF]/60 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF] text-[#171613] dark:text-white shadow-xs font-semibold'
                      : 'bg-[#FCF8F5] dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-[#E0DDD5] hover:border-[#7C4DEF]/50 hover:bg-white dark:hover:bg-[#2A2926]'
                  }`}
                >
                  <div className={`w-7 h-7 rounded-xl text-xs font-bold flex items-center justify-center shrink-0 border transition-colors ${
                    isSelected
                      ? 'bg-[#7C4DEF] text-white border-[#7C4DEF]'
                      : 'bg-white dark:bg-[#1C1B18] text-[#625F58] dark:text-[#A19D95] border-[#E5DACE] dark:border-[#333]'
                  }`}>
                    {optionLetter}
                  </div>
                  <span className="flex-1 leading-snug">{opt}</span>
                  {isSelected && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF] shrink-0" />}
                </button>
              );
            })}
          </div>
        )}

        {/* True / False */}
        {q.type === 'true_false' && (
          <div className="grid grid-cols-2 gap-4 pt-1">
            {[true, false].map((val) => {
              const isSelected = userAnswer === val;
              return (
                <button
                  key={String(val)}
                  type="button"
                  disabled={!!assessmentResult}
                  onClick={() => updateAnswersAndSave(q.id, val)}
                  className={`py-4 rounded-2xl text-xs sm:text-sm font-bold uppercase tracking-wider transition-all cursor-pointer border text-center ${
                    isSelected
                      ? 'bg-[#E9DFFF]/60 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF] text-[#171613] dark:text-white shadow-xs'
                      : 'bg-[#FCF8F5] dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-[#E0DDD5] hover:border-[#7C4DEF]/50 hover:bg-white dark:hover:bg-[#2A2926]'
                  }`}
                >
                  {val ? 'True' : 'False'}
                </button>
              );
            })}
          </div>
        )}

        {/* Fill in the blank / Multi-blank */}
        {q.type === 'fill_blank' && (
          <div className="space-y-3 pt-1">
            {Array.isArray(q.correctAnswer) || (q.question.match(/___/g) || []).length > 1 ? (
              <div className="space-y-2.5">
                {Array.from({ length: Array.isArray(q.correctAnswer) ? q.correctAnswer.length : (q.question.match(/___/g) || []).length || 1 }).map((_, bIdx) => {
                  const currentAnswers = Array.isArray(userAnswer) ? userAnswer : [];
                  return (
                    <div key={bIdx} className="flex items-center gap-3">
                      <span className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF] shrink-0">Blank {bIdx + 1}:</span>
                      <input
                        type="text"
                        disabled={!!assessmentResult}
                        placeholder={`Blank ${bIdx + 1} answer...`}
                        value={currentAnswers[bIdx] || ''}
                        onChange={(e) => {
                          const updated = [...currentAnswers];
                          updated[bIdx] = e.target.value;
                          updateAnswersAndSave(q.id, updated);
                        }}
                        className="flex-1 bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] rounded-xl px-4 py-3 text-sm text-[#171613] dark:text-white placeholder:text-[#8A867D] focus:outline-none focus:border-[#7C4DEF]"
                      />
                    </div>
                  );
                })}
              </div>
            ) : (
              <input
                type="text"
                disabled={!!assessmentResult}
                placeholder="Type your answer here..."
                value={userAnswer || ''}
                onChange={(e) => updateAnswersAndSave(q.id, e.target.value)}
                className="w-full bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] rounded-xl px-4 py-3 text-sm text-[#171613] dark:text-white placeholder:text-[#8A867D] focus:outline-none focus:border-[#7C4DEF]"
              />
            )}
          </div>
        )}

        {/* One word answers */}
        {q.type === 'one_word' && (
          <div className="pt-1">
            <input
              type="text"
              disabled={!!assessmentResult}
              placeholder="Type single word answer..."
              value={userAnswer || ''}
              onChange={(e) => updateAnswersAndSave(q.id, e.target.value)}
              className="w-full bg-[#FCF8F5] dark:bg-[#1C1B18] border border-[#E5DACE] dark:border-[#333] rounded-xl px-4 py-3 text-sm text-[#171613] dark:text-white placeholder:text-[#8A867D] focus:outline-none focus:border-[#7C4DEF]"
            />
          </div>
        )}

        {/* Detailed Explanation on result view */}
        {assessmentResult && evalRes && (
          <div className="mt-4 p-4 rounded-2xl bg-[#E9DFFF]/40 dark:bg-[#7C4DEF]/15 border border-[#7C4DEF]/30 text-xs text-[#171613] dark:text-[#C3B1FF] space-y-2">
            <div><strong className="text-[#7C4DEF] dark:text-[#C3B1FF] font-semibold">Correct Answer:</strong> <span className="text-[#171613] dark:text-white font-medium ml-1">{Array.isArray(evalRes.correctAnswer) ? evalRes.correctAnswer.join(', ') : String(evalRes.correctAnswer)}</span></div>
            <div><strong className="text-[#7C4DEF] dark:text-[#C3B1FF] font-semibold">Concept Explanation:</strong> <p className="text-[#625F58] dark:text-[#D8D2C5] mt-0.5 leading-relaxed">{evalRes.explanation}</p></div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-8">
      
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] p-6 rounded-3xl shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] relative overflow-hidden transition-colors duration-200">
        <div className="space-y-2 relative z-10 text-left">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] text-xs font-bold">
              <GraduationCap className="h-3.5 w-3.5" /> Interactive Study Guide
            </span>
            <span className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">{note.title}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#171613] dark:text-white tracking-tight">{course.title}</h1>
          <p className="text-sm text-[#625F58] dark:text-[#A8A29E] max-w-2xl">
            {course.description || "Master key concepts step-by-step with interactive lessons and practice quizzes."}
          </p>
        </div>

        <div className="flex items-center gap-3 relative z-10 shrink-0">
          <div className="bg-[#FAF7F2] dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333333] px-5 py-3 rounded-2xl text-center shadow-xs">
            <div className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">Progress</div>
            <div className="text-xl font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">{progressPercent}%</div>
          </div>
          <div className="bg-[#FAF7F2] dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333333] px-5 py-3 rounded-2xl text-center shadow-xs">
            <div className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">Total XP</div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400">+{progress.totalXpEarned} XP</div>
          </div>
        </div>
      </div>

      {/* View Switcher / Navigation Breadcrumb */}
      {activeView !== 'overview' && (
        <button
          type="button"
          onClick={() => { setActiveView('overview'); setActiveLessonId(null); setAssessmentResult(null); setCurrentQuestionIndex(0); setShowLessonAssessment(false); }}
          className="flex items-center gap-2 text-xs font-semibold text-[#625F58] dark:text-[#A8A29E] hover:text-[#7C4DEF] dark:hover:text-white transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" /> Return to Study Guide Overview
        </button>
      )}

      {/* 1. OVERVIEW VIEW */}
      {activeView === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 text-left">
          
          {/* Left: Interactive Curved Learning Path Journey */}
          <div className="lg:col-span-2">
            <LearningPathJourneyView
              course={course}
              progress={progress}
              onSelectLesson={handleSelectLesson}
              onStartMasterTest={() => { setActiveView('masterTest'); setAnswers({}); setAssessmentResult(null); setCurrentQuestionIndex(0); }}
              onOpenRevision={() => setActiveView('revision')}
              pendingAnimation={pendingAnimation}
              onClearAnimation={() => setPendingAnimation(null)}
            />
          </div>

          {/* Right: Master Test & Objectives Card */}
          <div className="space-y-6">
            
            {/* Quick Status / Motivation Card */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] space-y-3 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">
                  Learning Progress
                </span>
                <span className="text-xs font-bold text-[#171613] dark:text-white">
                  {completedCount} of {totalLessons} Lessons Done
                </span>
              </div>

              {/* Smooth Progress Bar */}
              <div className="w-full bg-[#E5DACE]/60 dark:bg-[#242320] h-2.5 rounded-full overflow-hidden">
                <div 
                  className="bg-[#7C4DEF] h-full transition-all duration-700 ease-out rounded-full shadow-xs"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              <p className="text-xs text-[#625F58] dark:text-[#A8A29E] leading-relaxed">
                {allLessonsCompleted 
                  ? 'Great job! All core lessons completed. The Final Master Quiz is now unlocked.' 
                  : 'Study each lesson and solve its practice questions to unlock the next lesson.'}
              </p>
            </div>

            {/* Core Learning Objectives Card */}
            <div className="p-6 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] space-y-3.5 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">
                Core Learning Objectives
              </h4>
              <ul className="space-y-2.5">
                {course.learningObjectives.map((obj, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-xs text-[#766C78] dark:text-[#A8A29E]">
                    <CheckCircle2 className="h-4 w-4 text-[#7C4DEF] dark:text-[#C3B1FF] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">{obj}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Master Revision Quick Access */}
            {progress.masterTestCompleted && (
              <div className="p-5 rounded-3xl bg-[#F2EDFF] dark:bg-[#7C4DEF]/15 border border-[#D8C9FF] dark:border-[#7C4DEF]/30 space-y-2.5 shadow-xs">
                <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF] block">
                  Quick Review Ready
                </span>
                <h5 className="text-sm font-extrabold text-[#302A36] dark:text-white">
                  Course Quick Revision Notes
                </h5>
                <p className="text-xs text-[#766C78] dark:text-[#A8A29E]">
                  Refresh definitions, reasoning models, and test takeaways anytime.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveView('revision')}
                  className="w-full mt-2 py-2.5 px-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" /> Open Course Revision
                </button>
              </div>
            )}

          </div>

        </div>
      )}

      {/* 2. LESSON PLAYER VIEW (Progressive parts + Assessment) */}
      {activeView === 'lesson' && activeLessonId && (() => {
        const lesson = course.lessons.find(l => l.id === activeLessonId);
        if (!lesson) return null;

        const lessonParts = [
          { title: '1. Core Concept', content: lesson.concept?.definition ? `${lesson.concept.title}: ${lesson.concept.definition}` : lesson.concept?.title },
          { title: '2. In-Depth Explanation', content: lesson.explanation },
          { title: '3. Grounded Example', content: lesson.example },
          { title: '4. Practical Application', content: lesson.application },
          { title: '5. Logical Reasoning', content: lesson.reasoning },
          { title: '6. Key Takeaways', content: `Essential takeaway for ${lesson.title}: Master the underlying definitions, distinctions, and applications.` },
          { title: '7. Quick Check', content: lesson.quickCheck?.question ? `${lesson.quickCheck.question}\n\nAnswer Key: ${String(lesson.quickCheck.correctAnswer)} — ${lesson.quickCheck.explanation}` : 'Quick verification check completed.' }
        ];

        return (
          <div className="space-y-8 max-w-3xl mx-auto">
            
            {/* Lesson Header */}
            <div className="bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] p-6 rounded-3xl space-y-2 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] text-left">
              <span className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]">Lesson {lesson.order} of {totalLessons}</span>
              <h2 className="text-2xl font-bold text-[#171613] dark:text-white">{lesson.title}</h2>
              <p className="text-sm text-[#625F58] dark:text-[#A8A29E]">{lesson.subtitle}</p>
            </div>

            {!showLessonAssessment ? (
              /* Progressive Explanation Parts View */
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]">
                    Part {lessonPartIndex + 1} of {lessonParts.length}: {lessonParts[lessonPartIndex].title}
                  </span>
                  <span className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">
                    {Math.round(((lessonPartIndex + 1) / lessonParts.length) * 100)}% Explored
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-[#E5DACE]/60 dark:bg-[#242320] h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-[#7C4DEF] h-full transition-all duration-300 rounded-full"
                    style={{ width: `${((lessonPartIndex + 1) / lessonParts.length) * 100}%` }}
                  ></div>
                </div>

                {/* Current Part Card */}
                <div className="p-8 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] space-y-4 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] min-h-[240px] text-left">
                  <h3 className="text-lg font-bold text-[#171613] dark:text-white">{lessonParts[lessonPartIndex].title}</h3>
                  <p className="text-sm text-[#302A36] dark:text-[#D8D2C5] leading-relaxed whitespace-pre-line">{lessonParts[lessonPartIndex].content}</p>
                </div>

                {/* Part Navigation Buttons */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={lessonPartIndex === 0}
                    onClick={() => setLessonPartIndex(prev => Math.max(0, prev - 1))}
                    className={`px-5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      lessonPartIndex === 0
                        ? 'bg-[#FAF7F2] dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#8A867D]/60 cursor-not-allowed'
                        : 'bg-white dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926]'
                    }`}
                  >
                    ← Previous Part
                  </button>

                  {lessonPartIndex < lessonParts.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setLessonPartIndex(prev => Math.min(lessonParts.length - 1, prev + 1))}
                      className="px-6 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-semibold cursor-pointer shadow-xs transition-all active:translate-y-px"
                    >
                      Next Part →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => { setShowLessonAssessment(true); setCurrentQuestionIndex(0); }}
                      className="px-7 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs flex items-center gap-2 transition-all active:translate-y-px"
                    >
                      Proceed to Lesson Quiz <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* Assessment Section (One Question at a Time) */
              <div className="space-y-6 pt-2">
                {(() => {
                  let questions = (lesson.assessmentQuestions && lesson.assessmentQuestions.length > 0)
                    ? lesson.assessmentQuestions
                    : [];

                  if (questions.length === 0 && lesson.quickCheck && lesson.quickCheck.question) {
                    questions = [{
                      id: `q-quick-${lesson.id || '1'}`,
                      type: 'mcq',
                      question: lesson.quickCheck.question,
                      options: lesson.quickCheck.options || ["True", "False"],
                      correctAnswer: lesson.quickCheck.correctAnswer || "True",
                      explanation: lesson.quickCheck.explanation || "Review the lesson material to verify.",
                      concept: lesson.title || "Core Concepts"
                    }];
                  }

                  if (questions.length === 0) {
                    return (
                      <div className="p-8 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#EBE8E0] dark:border-[#2C2B28] text-center space-y-4 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                        <div className="h-12 w-12 rounded-2xl bg-[#7C4DEF]/10 text-[#7C4DEF] flex items-center justify-center mx-auto">
                          <CheckCircle2 className="h-6 w-6" />
                        </div>
                        <h4 className="text-lg font-bold text-[#171613] dark:text-white">Lesson Review Ready</h4>
                        <p className="text-xs text-[#625F58] dark:text-[#A8A29E] max-w-md mx-auto">
                          You have reviewed all parts of this lesson. Click below to complete this section and unlock the next lesson.
                        </p>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleSubmitLessonAssessment()}
                          className="px-6 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-semibold cursor-pointer shadow-xs inline-flex items-center gap-2 transition-all active:translate-y-px"
                        >
                          {submitting ? 'Completing Lesson...' : 'Complete Lesson & Continue →'}
                        </button>
                      </div>
                    );
                  }

                  const safeIndex = Math.min(Math.max(0, currentQuestionIndex), questions.length - 1);
                  const currentQ = questions[safeIndex];
                  if (!currentQ) return null;

                  return (
                    <div className="space-y-6">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() => setShowLessonAssessment(false)}
                            className="text-xs text-[#7C4DEF] dark:text-[#C3B1FF] hover:underline font-semibold cursor-pointer transition-colors"
                          >
                            ← Back to Lesson
                          </button>
                          <span className="text-xs font-semibold text-[#171613] dark:text-[#F3F1EC]">
                            Question {safeIndex + 1} of {questions.length}
                          </span>
                        </div>
                        <span className="text-xs font-medium text-[#625F58] dark:text-[#A8A29E]">
                          {Math.round(((safeIndex + 1) / questions.length) * 100)}% Complete
                        </span>
                      </div>

                      {/* Progress Bar */}
                      <div className="w-full bg-[#E5DACE]/60 dark:bg-[#242320] h-2 rounded-full overflow-hidden">
                        <div 
                          className="bg-[#7C4DEF] h-full transition-all duration-300 rounded-full"
                          style={{ width: `${((safeIndex + 1) / questions.length) * 100}%` }}
                        ></div>
                      </div>

                      {/* Current Question Card */}
                      {renderQuestionInput(currentQ)}

                      {/* Navigation Buttons */}
                      <div className="flex items-center justify-between pt-2">
                        <button
                          type="button"
                          disabled={safeIndex === 0}
                          onClick={() => setCurrentQuestionIndex(Math.max(0, safeIndex - 1))}
                          className={`px-5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                            safeIndex === 0
                              ? 'bg-[#FAF7F2] dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#8A867D]/60 cursor-not-allowed'
                              : 'bg-white dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926]'
                          }`}
                        >
                          ← Previous Question
                        </button>

                        {safeIndex < questions.length - 1 ? (
                          <button
                            type="button"
                            onClick={() => setCurrentQuestionIndex(Math.min(questions.length - 1, safeIndex + 1))}
                            className="px-6 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-semibold cursor-pointer shadow-xs transition-all active:translate-y-px"
                          >
                            Next Question →
                          </button>
                        ) : (
                          !assessmentResult && (
                            <button
                              type="button"
                              disabled={submitting}
                              onClick={handleSubmitLessonAssessment}
                              className="px-8 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs transition-all active:translate-y-px"
                            >
                              {submitting ? 'Submitting & Grading...' : 'Submit Answers'}
                            </button>
                          )
                        )}
                      </div>

                      {/* Result Banner if submitted */}
                      {assessmentResult && (
                        <div className="p-6 rounded-3xl border border-emerald-300 dark:border-emerald-800/60 space-y-4 text-center mt-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] bg-white dark:bg-[#1E1D1A]">
                          <h4 className="text-xl font-bold text-[#171613] dark:text-white flex items-center justify-center gap-2">
                            <Trophy className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                            <span>Lesson Completed! Next Lesson Unlocked</span>
                          </h4>
                          <p className="text-sm text-[#625F58] dark:text-[#A8A29E]">
                            Your Score: <strong className="text-[#171613] dark:text-white font-bold">{assessmentResult.score}%</strong>
                            {assessmentResult.xpEarned > 0 && <span className="block text-amber-600 dark:text-amber-400 font-bold mt-1">+{assessmentResult.xpEarned} XP Earned!</span>}
                          </p>

                          <div className="flex gap-3 justify-center pt-2">
                            <button
                              type="button"
                              onClick={() => { setAssessmentResult(null); setAnswers({}); setCurrentQuestionIndex(0); }}
                              className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926] text-[#171613] dark:text-white text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Review / Retry Quiz
                            </button>
                            <button
                              type="button"
                              onClick={() => { setActiveView('overview'); setActiveLessonId(null); setAssessmentResult(null); setShowLessonAssessment(false); }}
                              className="px-6 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-bold cursor-pointer shadow-xs transition-all flex items-center gap-1.5 active:translate-y-px"
                            >
                              <Sparkles className="h-4 w-4" /> Next Lesson on Map →
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

          </div>
        );
      })()}

      {/* 3. MASTER TEST VIEW (One question at a time) */}
      {activeView === 'masterTest' && (
        <div className="space-y-8 max-w-3xl mx-auto">
          
          <div className="bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] p-6 rounded-3xl space-y-2 text-center shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center justify-center gap-1.5">
              <Crown className="h-4 w-4" /> Final Comprehensive Test
            </span>
            <h2 className="text-2xl font-bold text-[#171613] dark:text-white">{course.masterTest.title}</h2>
            <p className="text-sm text-[#625F58] dark:text-[#A8A29E]">{course.masterTest.description || 'Comprehensive cumulative assessment covering all lessons'} (Score 70% to pass & achieve course mastery)</p>
          </div>

          {(() => {
            const questions = course.masterTest?.questions || [];
            const currentQ = questions[currentQuestionIndex];
            if (!currentQ) return null;

            return (
              <div className="space-y-6">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                    Question {currentQuestionIndex + 1} of {questions.length}
                  </span>
                  <span className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">
                    {Math.round(((currentQuestionIndex + 1) / questions.length) * 100)}% Complete
                  </span>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-[#E5DACE]/60 dark:bg-[#242320] h-2 rounded-full overflow-hidden">
                  <div 
                    className="bg-amber-500 h-full transition-all duration-300 rounded-full"
                    style={{ width: `${((currentQuestionIndex + 1) / questions.length) * 100}%` }}
                  ></div>
                </div>

                {/* Current Question Card */}
                {renderQuestionInput(currentQ, true)}

                {/* Navigation Buttons */}
                <div className="flex items-center justify-between pt-2">
                  <button
                    type="button"
                    disabled={currentQuestionIndex === 0}
                    onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
                    className={`px-5 py-2.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                      currentQuestionIndex === 0
                        ? 'bg-[#FAF7F2] dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#8A867D]/60 cursor-not-allowed'
                        : 'bg-white dark:bg-[#242320] border-[#E5DACE] dark:border-[#333] text-[#171613] dark:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926]'
                    }`}
                  >
                    ← Previous
                  </button>

                  {currentQuestionIndex < questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => setCurrentQuestionIndex(prev => Math.min(questions.length - 1, prev + 1))}
                      className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer shadow-xs transition-all active:translate-y-px"
                    >
                      Next Question →
                    </button>
                  ) : (
                    !assessmentResult && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={handleSubmitMasterTest}
                        className="px-8 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6838df] text-white text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs transition-all active:translate-y-px"
                      >
                        {submitting ? 'Grading Test...' : 'Submit Test'}
                      </button>
                    )
                  )}
                </div>

                {/* Result Banner if submitted */}
                {assessmentResult && (
                  <div className={`p-8 rounded-3xl border space-y-4 text-center mt-6 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)] bg-white dark:bg-[#1E1D1A] ${
                    assessmentResult.passed
                      ? 'border-emerald-300 dark:border-emerald-800/60'
                      : 'border-rose-300 dark:border-rose-800/60'
                  }`}>
                    <h3 className="text-2xl font-bold text-[#171613] dark:text-white flex items-center justify-center gap-2">
                      {assessmentResult.passed ? (
                        <>
                          <Crown className="h-6 w-6 text-amber-500" />
                          <span>Course Mastered Successfully!</span>
                        </>
                      ) : (
                        <>
                          <AlertCircle className="h-6 w-6 text-rose-500" />
                          <span>Master Quiz Incomplete (Need 70% to Pass)</span>
                        </>
                      )}
                    </h3>
                    <p className="text-sm text-[#625F58] dark:text-[#A8A29E]">
                      Final Score: <strong className="text-[#171613] dark:text-white font-bold">{assessmentResult.score}%</strong>
                      {assessmentResult.passed && assessmentResult.xpEarned > 0 && (
                        <span className="block text-amber-600 dark:text-amber-400 font-bold text-base mt-2">
                          +{assessmentResult.xpEarned} Course Mastery Bonus XP Awarded!
                        </span>
                      )}
                      {!assessmentResult.passed && (
                        <span className="block text-rose-600 dark:text-rose-400 font-medium text-xs mt-1">
                          You scored {assessmentResult.score}%. A minimum score of 70% is required to pass the Master Quiz.
                        </span>
                      )}
                    </p>

                    <div className="flex gap-3 justify-center pt-3">
                      {!assessmentResult.passed && (
                        <button
                          type="button"
                          onClick={() => { setAssessmentResult(null); setAnswers({}); setCurrentQuestionIndex(0); }}
                          className="px-6 py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs cursor-pointer shadow-xs transition-all active:translate-y-px"
                        >
                          Retry Master Quiz
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setActiveView('revision')}
                        className="px-6 py-3 rounded-2xl bg-[#7C4DEF] hover:bg-[#6838df] text-white font-semibold text-xs cursor-pointer shadow-xs transition-all active:translate-y-px"
                      >
                        View Course Revision →
                      </button>
                      <button
                        type="button"
                        onClick={() => { setActiveView('overview'); setAssessmentResult(null); }}
                        className="px-6 py-3 rounded-2xl bg-white dark:bg-[#242320] border border-[#E5DACE] dark:border-[#333] hover:bg-[#F0EFEC] dark:hover:bg-[#2A2926] text-[#171613] dark:text-white font-semibold text-xs cursor-pointer transition-colors"
                      >
                        Return to Overview
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

        </div>
      )}

      {/* 4. COURSE QUICK REVISION VIEW */}
      {activeView === 'revision' && (
        <div className="space-y-8 max-w-4xl mx-auto">
          
          <div className="bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] p-8 rounded-3xl space-y-3 relative overflow-hidden shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
            <div className="flex items-center justify-between relative z-10">
              <span className="text-xs font-semibold text-amber-700 dark:text-amber-400 px-3 py-1 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-center gap-1.5">
                <BookOpen className="h-3.5 w-3.5" /> Course Quick Revision & Summary
              </span>
              <button
                type="button"
                onClick={() => setActiveView('overview')}
                className="text-xs font-semibold text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-white cursor-pointer transition-colors"
              >
                ← Back to Roadmap
              </button>
            </div>
            <h2 className="text-2xl font-bold text-[#171613] dark:text-white relative z-10">Comprehensive Revision: {course.title}</h2>
            <p className="text-sm text-[#625F58] dark:text-[#A8A29E] relative z-10">
              Complete review of all core concepts, definitions, formulas, examples, common pitfalls, and exam memory cues across all lessons.
            </p>
            {progress.masterTestCompleted && (
              <div className="p-4 rounded-2xl bg-[#FAF7F2] dark:bg-[#242320] border border-amber-300 dark:border-amber-500/30 text-xs text-[#171613] dark:text-amber-200 flex items-center justify-between relative z-10">
                <span>Master Test Status: <strong className="text-emerald-700 dark:text-emerald-400 font-bold">Passed ({progress.masterTestScore}%)</strong> — Expert Status Achieved!</span>
                <span className="font-bold text-amber-600 dark:text-amber-400">+{progress.totalXpEarned} Total XP Earned</span>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#625F58] dark:text-[#A8A29E]">Lesson-by-Lesson Summary</h3>
            
            {course.lessons.map((lesson, idx) => {
              const isExpanded = expandedRevisionLessons[lesson.id] !== false; // default expanded

              return (
                <div key={lesson.id} className="bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] rounded-3xl overflow-hidden shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
                  <button
                    type="button"
                    onClick={() => setExpandedRevisionLessons({ ...expandedRevisionLessons, [lesson.id]: !isExpanded })}
                    className="w-full p-6 text-left flex items-center justify-between gap-4 bg-white dark:bg-[#1E1D1A] hover:bg-[#FCF8F5] dark:hover:bg-[#242320] transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <span className="h-8 w-8 rounded-xl bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30 flex items-center justify-center font-bold text-xs">
                        {idx + 1}
                      </span>
                      <div>
                        <h4 className="text-base font-bold text-[#171613] dark:text-white">{lesson.title}</h4>
                        <p className="text-xs text-[#625F58] dark:text-[#A8A29E]">{lesson.subtitle}</p>
                      </div>
                    </div>
                    {isExpanded ? <ChevronUp className="h-5 w-5 text-[#625F58] dark:text-[#A8A29E]" /> : <ChevronDown className="h-5 w-5 text-[#625F58] dark:text-[#A8A29E]" />}
                  </button>

                  {isExpanded && (
                    <div className="p-6 space-y-6 border-t border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#242320]">
                      
                      {/* Concept & Definition */}
                      <div className="space-y-2">
                        <h5 className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]">1. Core Concept & Definition</h5>
                        <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#333] text-sm text-[#171613] dark:text-white">
                          <strong className="text-[#171613] dark:text-white block mb-1">{lesson.concept?.title}</strong>
                          <span className="text-[#625F58] dark:text-[#A8A29E]">{lesson.concept?.definition}</span>
                        </div>
                      </div>

                      {/* Explanation */}
                      <div className="space-y-2">
                        <h5 className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]">2. In-Depth Explanation</h5>
                        <p className="text-sm text-[#302A36] dark:text-[#D8D2C5] leading-relaxed">{lesson.explanation}</p>
                      </div>

                      {/* Example & Application */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#333] space-y-2">
                          <h6 className="text-xs font-semibold text-amber-700 dark:text-amber-400">Example</h6>
                          <p className="text-xs text-[#625F58] dark:text-[#A8A29E] leading-relaxed">{lesson.example}</p>
                        </div>
                        <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#333] space-y-2">
                          <h6 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">Application</h6>
                          <p className="text-xs text-[#625F58] dark:text-[#A8A29E] leading-relaxed">{lesson.application}</p>
                        </div>
                      </div>

                      {/* Reasoning & Takeaways */}
                      <div className="space-y-2">
                        <h5 className="text-xs font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]">3. Logical Reasoning & Memory Cues</h5>
                        <p className="text-sm text-[#302A36] dark:text-[#D8D2C5] leading-relaxed">{lesson.reasoning}</p>
                        <div className="p-3.5 rounded-xl bg-white dark:bg-[#1E1D1A] border border-[#7C4DEF]/30 text-xs text-[#7C4DEF] dark:text-[#C3B1FF] mt-2 flex items-center gap-2">
                          <Lightbulb className="h-4 w-4 text-amber-500 shrink-0" />
                          <div><strong className="text-[#171613] dark:text-white">Exam Key Cue:</strong> Focus on core definitions and step-by-step distinctions for {lesson.title}.</div>
                        </div>
                      </div>

                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Consolidated Course Final Revision Banner */}
          <div className="p-8 rounded-3xl bg-white dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] space-y-4 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.06)] dark:shadow-[0_4px_20px_-4px_rgba(0,0,0,0.6)]">
            <h3 className="text-lg font-bold text-[#171613] dark:text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-[#7C4DEF]" />
              <span>Consolidated Course Final Revision</span>
            </h3>
            <p className="text-xs text-[#625F58] dark:text-[#A8A29E] leading-relaxed">
              This course successfully integrates all core themes from <strong className="text-[#171613] dark:text-white">{note.title}</strong>. Ensure you understand the progressive relationships between all {totalLessons} lessons before tackling advanced exam applications.
            </p>
          </div>

        </div>
      )}

      {xpAwardData && (
        <XpCrystalSmash
          earnedXp={xpAwardData.earnedXp}
          previousTotalXp={xpAwardData.previousTotalXp}
          newTotalXp={xpAwardData.newTotalXp}
          attemptId={xpAwardData.attemptId}
          sourceTitle={xpAwardData.sourceTitle}
          onComplete={() => setXpAwardData(null)}
        />
      )}

    </div>
  );
}
