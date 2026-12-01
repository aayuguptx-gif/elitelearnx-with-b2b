import React from 'react';
import { 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Trophy, 
  Bookmark, 
  ChevronLeft, 
  ChevronRight, 
  Maximize, 
  Minimize, 
  Send, 
  Check, 
  X, 
  ShieldAlert
} from 'lucide-react';
import ThemeToggle from '../ThemeToggle';
import { useStrictExamFullscreen, StrictExamFullscreenModals, isBrowserFullscreen, exitBrowserFullscreen } from '../../utils/fullscreenManager';
import { hexToRgba, getContrastTextColor } from '../../utils/brandTheme';
import { MathText } from '../../utils/mathRenderer';

export interface InstituteExamPageViewProps {
  examSession: {
    examId: string;
    examTitle: string;
    subject?: string;
    attemptId: string;
    deadlineAt: string;
    remainingSeconds: number;
    questions: any[];
    selectedAnswers: Record<string, string>;
    markedForReview?: Record<string, boolean>;
    marksPerQuestion?: number;
    totalMarks?: number;
    submittedResult?: any;
  };
  onSelectOption: (questionId: string, optionKey: string) => void;
  onToggleMarkForReview: (questionId: string) => void;
  activeQuestionIndex: number;
  setActiveQuestionIndex: (index: number | ((prev: number) => number)) => void;
  showSubmitModal: boolean;
  setShowSubmitModal: (show: boolean) => void;
  onSubmit: () => Promise<void>;
  onClose: () => void;
  onViewSolutions: (examId: string) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  studentName?: string;
  studentLoginId?: string;
  instituteName?: string;
  brandTheme?: {
    primaryColor?: string;
    secondaryColor?: string;
    logoUrl?: string;
    instituteName?: string;
  };
}

export default function InstituteExamPageView({
  examSession,
  onSelectOption,
  onToggleMarkForReview,
  activeQuestionIndex,
  setActiveQuestionIndex,
  showSubmitModal,
  setShowSubmitModal,
  onSubmit,
  onClose,
  onViewSolutions,
  isFullscreen,
  onToggleFullscreen,
  studentName,
  studentLoginId,
  instituteName,
  brandTheme
}: InstituteExamPageViewProps) {
  const primaryColor = brandTheme?.primaryColor || '#7C4DEF';
  const secondaryColor = brandTheme?.secondaryColor || '#6337D6';
  const contrastText = getContrastTextColor(primaryColor);
  const instituteScopeStyles: React.CSSProperties = {
    '--brand-primary': primaryColor,
    '--brand-secondary': secondaryColor,
    '--brand-primary-15': hexToRgba(primaryColor, 0.15),
    '--brand-violet': primaryColor,
    '--deep-violet': secondaryColor,
    '--soft-lavender': hexToRgba(primaryColor, 0.15),
    '--soft-lavender-text': primaryColor,
  } as React.CSSProperties;

  const scopedThemeCss = `
    .institute-mode-scope,
    .institute-mode-scope *,
    html.dark .institute-mode-scope,
    html.dark .institute-mode-scope * {
      --brand-violet: ${primaryColor} !important;
      --deep-violet: ${secondaryColor} !important;
      --soft-lavender: ${hexToRgba(primaryColor, 0.15)} !important;
      --soft-lavender-text: ${primaryColor} !important;
      --brand-primary: ${primaryColor} !important;
      --brand-secondary: ${secondaryColor} !important;
      --brand-primary-15: ${hexToRgba(primaryColor, 0.15)} !important;
    }

    .institute-mode-scope [class*="bg-[#7C4DEF]"],
    .institute-mode-scope .bg-\\[\\#7C4DEF\\] {
      background-color: ${primaryColor} !important;
      color: ${contrastText} !important;
    }
    .institute-mode-scope [class*="text-[#7C4DEF]"],
    .institute-mode-scope [class*="dark:text-[#C3B1FF]"],
    .dark .institute-mode-scope [class*="dark:text-[#C3B1FF]"],
    .institute-mode-scope .text-\\\\[\\\\#7C4DEF\\\\],
    .institute-mode-scope .dark\\\\:text-\\\\[\\\\#C3B1FF\\\\] {
      color: ${primaryColor} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]"],
    .institute-mode-scope .border-\\\\[\\\\#7C4DEF\\\\] {
      border-color: ${primaryColor} !important;
    }
    .institute-mode-scope [class*="hover:bg-[#6839DC]"]:hover,
    .institute-mode-scope [class*="hover:bg-[#6337D6]"]:hover,
    .institute-mode-scope .hover\\\\:bg-\\\\[\\\\#6839DC\\\\]:hover {
      filter: brightness(0.9) !important;
      background-color: ${primaryColor} !important;
      color: ${contrastText} !important;
    }
    .institute-mode-scope [class*="hover:border-[#7C4DEF]"]:hover,
    .institute-mode-scope .hover\\\\:border-\\\\[\\\\#7C4DEF\\\\]:hover {
      border-color: ${primaryColor} !important;
    }
    .institute-mode-scope [class*="bg-[#E9DFFF]"],
    .institute-mode-scope .bg-\\\\[\\\\#E9DFFF\\\\] {
      background-color: ${hexToRgba(primaryColor, 0.15)} !important;
      color: ${primaryColor} !important;
    }
    .institute-mode-scope [class*="bg-[#F8F5FF]"],
    .institute-mode-scope .bg-\\\\[\\\\#F8F5FF\\\\] {
      background-color: ${hexToRgba(primaryColor, 0.08)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/20"] {
      border-color: ${hexToRgba(primaryColor, 0.2)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/40"] {
      border-color: ${hexToRgba(primaryColor, 0.4)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/60"] {
      border-color: ${hexToRgba(primaryColor, 0.6)} !important;
    }
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/10"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/10"] {
      background-color: ${hexToRgba(primaryColor, 0.12)} !important;
    }
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/20"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/20"] {
      background-color: ${hexToRgba(primaryColor, 0.18)} !important;
    }
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/30"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/30"] {
      background-color: ${hexToRgba(primaryColor, 0.25)} !important;
    }
    .institute-mode-scope [class*="ring-[#7C4DEF]"],
    .institute-mode-scope .ring-\\\\[\\\\#7C4DEF\\\\] {
      --tw-ring-color: ${primaryColor} !important;
    }
    .institute-mode-scope [class*="ring-[#7C4DEF]/40"] {
      --tw-ring-color: ${hexToRgba(primaryColor, 0.4)} !important;
    }
  `;
  const {
    examId,
    examTitle,
    subject,
    remainingSeconds,
    questions = [],
    selectedAnswers = {},
    markedForReview = {},
    marksPerQuestion = 1,
    submittedResult
  } = examSession;

  const answeredCount = Object.keys(selectedAnswers).length;
  const markedCount = Object.values(markedForReview).filter(Boolean).length;
  const unansweredCount = Math.max(0, questions.length - answeredCount);
  const isTimeCritical = remainingSeconds <= 300 && remainingSeconds > 0;

  const currentQ = questions[activeQuestionIndex];
  const selectedOptKey = currentQ ? selectedAnswers[currentQ.questionId] : undefined;
  const isCurrentMarked = currentQ ? Boolean(markedForReview[currentQ.questionId]) : false;

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;
  const formattedTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  // Strict Exam Full-Screen Enforcement
  const {
    isFullscreen: isStrictFs,
    hasActivated,
    violationCount,
    showWarningModal,
    isAutoSubmitted,
    requestFullscreen: enterStrictFullscreen,
    exitFullscreen: exitStrictFullscreen,
    antiCheatingProps
  } = useStrictExamFullscreen({
    examId,
    isActive: !submittedResult,
    isSubmitted: Boolean(submittedResult),
    onAutoSubmit: onSubmit
  });

  // =========================================================================
  // POST-SUBMISSION RESULT VIEW
  // =========================================================================
  if (submittedResult) {
    const marksObtained = submittedResult.marksObtained ?? submittedResult.score ?? 0;
    const totalMarks = submittedResult.totalMarksPossible ?? submittedResult.totalQuestions ?? questions.length;
    const percentage = submittedResult.percentage ?? Math.round((marksObtained / (totalMarks || 1)) * 100);

    return (
      <div
        style={instituteScopeStyles}
        className="institute-mode-scope min-h-screen w-full bg-[#FAF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#E8E4DD] flex flex-col font-sans select-none"
      >
        <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />
        {/* Minimal Header */}
        <header className="h-16 px-6 bg-white dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-3">
            {brandTheme?.logoUrl ? (
              <img src={brandTheme.logoUrl}
                alt={instituteName || 'Institute'}
                className="h-9 w-9 rounded-xl object-contain border border-[#E5DACE] bg-white"
              loading="lazy" decoding="async" />
            ) : (
              <div
                className="h-9 w-9 rounded-xl text-white flex items-center justify-center font-bold text-sm shadow-xs"
                style={{ backgroundColor: primaryColor }}
              >
                {(instituteName || 'E').charAt(0).toUpperCase()}
              </div>
            )}
            <div>
              <span className="text-[10px] font-mono uppercase font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                {instituteName || 'EliteLearnX'} • Exam Scorecard
              </span>
              <h1 className="text-sm font-bold text-[#171613] dark:text-white truncate max-w-md">
                {examTitle}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle variant="icon-only" />
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-semibold cursor-pointer transition-colors shadow-xs"
            >
              Back to Dashboard
            </button>
          </div>
        </header>

        {/* Scorecard Body */}
        <main className="flex-1 max-w-3xl w-full mx-auto p-6 sm:p-10 flex flex-col justify-center space-y-6">
          <div className="p-8 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] shadow-sm text-center space-y-6">
            <div className="w-16 h-16 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center mx-auto shadow-xs">
              <CheckCircle2 className="w-9 h-9" />
            </div>

            <div className="space-y-1">
              <h2 className="text-2xl font-bold text-[#171613] dark:text-white">
                Exam Completed & Submitted!
              </h2>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                Your responses have been securely evaluated and recorded in your institute gradebook.
              </p>
            </div>

            {/* Scorecard Highlights */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="p-4 rounded-2xl bg-[#F8F5FF] dark:bg-[#7C4DEF]/10 border border-[#7C4DEF]/20">
                <span className="text-[10px] uppercase font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">Score</span>
                <p className="text-2xl font-bold text-[#7C4DEF] dark:text-[#C3B1FF] mt-1">
                  {marksObtained} <span className="text-xs text-[#625F58] dark:text-[#A19D95] font-normal">/ {totalMarks}</span>
                </p>
                <span className="text-[11px] font-semibold text-[#625F58] dark:text-[#A19D95]">
                  ({percentage}%)
                </span>
              </div>

              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
                <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Correct</span>
                <p className="text-2xl font-bold text-emerald-800 dark:text-emerald-300 mt-1">
                  {submittedResult.correctCount ?? 0}
                </p>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">Questions</span>
              </div>

              <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
                <span className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">Incorrect</span>
                <p className="text-2xl font-bold text-rose-800 dark:text-rose-300 mt-1">
                  {submittedResult.incorrectCount ?? 0}
                </p>
                <span className="text-[11px] text-rose-700 dark:text-rose-400">Questions</span>
              </div>

              <div className="p-4 rounded-2xl bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">Skipped</span>
                <p className="text-2xl font-bold text-[#171613] dark:text-white mt-1">
                  {submittedResult.unansweredCount ?? 0}
                </p>
                <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">Questions</span>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-[#E5DACE] dark:border-[#2E2E2E]">
              <button
                type="button"
                onClick={() => onViewSolutions(examId)}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2 shadow-xs transition-colors"
              >
                <Trophy className="h-4 w-4" />
                <span>View Solutions, Explanations & Leaderboard</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  if (isBrowserFullscreen()) {
                    exitBrowserFullscreen().catch(() => {});
                  }
                  onClose();
                }}
                className="w-full sm:w-auto px-5 py-3 rounded-xl border border-[#E5DACE] dark:border-[#333333] bg-white dark:bg-[#252525] hover:bg-gray-50 dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer transition-colors"
              >
                Return to Student Dashboard
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // DEDICATED FULL-SCREEN EXAM RUNNER
  // =========================================================================
  return (
    <div 
      style={instituteScopeStyles}
      className="institute-mode-scope min-h-screen w-full bg-[#FAF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#E8E4DD] flex flex-col font-sans select-none"
      {...antiCheatingProps}
    >
      <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />
      <StrictExamFullscreenModals
        examTitle={examTitle}
        hasActivated={hasActivated}
        isFullscreen={isStrictFs}
        violationCount={violationCount}
        showWarningModal={showWarningModal}
        isAutoSubmitted={isAutoSubmitted}
        isSubmitted={Boolean(submittedResult)}
        onRequestFullscreen={enterStrictFullscreen}
        onExitExam={onClose}
      />

      {/* 1. TOP EXAM HEADER BAR */}
      <header className="h-16 px-4 sm:px-6 bg-white dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between shrink-0 z-30 shadow-xs">
        {/* Left: Branding & Title */}
        <div className="flex items-center gap-3 min-w-0">
          {brandTheme?.logoUrl ? (
            <img src={brandTheme.logoUrl}
              alt={instituteName || 'Institute'}
              className="h-9 w-9 rounded-xl object-contain border border-[#E5DACE] bg-white shrink-0"
            loading="lazy" decoding="async" />
          ) : (
            <div
              className="h-9 w-9 rounded-xl text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs"
              style={{ backgroundColor: primaryColor }}
            >
              {(instituteName || 'E').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-mono uppercase font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                {instituteName || 'EliteLearnX'}
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-300">
                LIVE EXAM
              </span>
              {subject && (
                <span className="hidden md:inline-block px-2 py-0.5 rounded text-[10px] bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] font-medium">
                  {subject}
                </span>
              )}
            </div>
            <h1 className="text-xs sm:text-sm font-bold text-[#171613] dark:text-white truncate max-w-xs sm:max-w-md">
              {examTitle}
            </h1>
          </div>
        </div>

        {/* Center: Countdown Timer */}
        <div className="flex items-center gap-3">
          <div
            className={`px-3.5 py-1.5 rounded-xl font-mono font-bold text-xs sm:text-sm flex items-center gap-2 transition-all shadow-xs ${
              isTimeCritical
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800 animate-pulse'
                : 'bg-[#FAF8F5] dark:bg-[#252525] text-[#171613] dark:text-white border border-[#E5DACE] dark:border-[#333333]'
            }`}
          >
            <Clock className={`h-4 w-4 ${isTimeCritical ? 'text-rose-600 dark:text-rose-400' : 'text-[#7C4DEF] dark:text-[#C3B1FF]'}`} />
            <span>{formattedTime}</span>
          </div>

          <div className="hidden lg:flex items-center gap-1.5 text-xs text-[#625F58] dark:text-[#A19D95]">
            <span className="font-semibold text-[#171613] dark:text-white">{answeredCount}</span>
            <span>/ {questions.length} answered</span>
          </div>
        </div>

        {/* Right: Controls & Submit */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={isStrictFs ? exitStrictFullscreen : enterStrictFullscreen}
            className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:border-[#7C4DEF] cursor-pointer transition-colors"
            title={isStrictFs ? 'Full Screen Active (Strict)' : 'Enter Full Screen'}
          >
            {isStrictFs ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
          <ThemeToggle variant="icon-only" />
          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white font-bold text-xs cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Review &</span>
            <span>Submit</span>
          </button>
        </div>
      </header>

      {/* 2. MAIN EXAM CONTAINER (SPLIT SCREEN LAYOUT) */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-0">
        {/* Left Column: Active Question Workspace (8 cols) */}
        <div className="lg:col-span-8 flex flex-col space-y-4 min-h-0">
          {currentQ ? (
            <div className="flex-1 p-6 sm:p-8 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col justify-between shadow-xs space-y-6">
              {/* Question Status Bar */}
              <div className="flex items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-4">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-lg text-xs font-bold uppercase bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF]">
                    Question {activeQuestionIndex + 1} of {questions.length}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg text-xs font-mono font-semibold bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95]">
                    +{currentQ.marks || marksPerQuestion || 1} Marks
                  </span>
                </div>

                {/* Mark for Review Toggle */}
                <button
                  type="button"
                  onClick={() => onToggleMarkForReview(currentQ.questionId)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-all border ${
                    isCurrentMarked
                      ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 shadow-xs'
                      : 'bg-[#FAF8F5] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] border-[#E5DACE] dark:border-[#333333] hover:border-amber-400'
                  }`}
                  title="Flag this question to review before final submission"
                >
                  <Bookmark className={`h-3.5 w-3.5 ${isCurrentMarked ? 'fill-current text-amber-600 dark:text-amber-400' : ''}`} />
                  <span>{isCurrentMarked ? 'Marked for Review' : 'Mark for Review'}</span>
                </button>
              </div>

              {/* Question Text */}
              <div className="space-y-4 py-2 flex-1 overflow-y-auto">
                <h2 className="text-base sm:text-lg font-bold text-[#171613] dark:text-white leading-relaxed">
                  <MathText text={currentQ.question} />
                </h2>
              </div>

              {/* Options Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-2">
                {(currentQ.shuffledOptions || currentQ.options || []).map((opt: any, optIdx: number) => {
                  const selected = selectedOptKey === opt.optionKey;
                  const displayLabel = String(optIdx + 1);

                  return (
                    <button
                      key={opt.optionKey || optIdx}
                      type="button"
                      onClick={() => onSelectOption(currentQ.questionId, opt.optionKey)}
                      className={`text-left p-4 rounded-2xl border text-xs sm:text-sm transition-all cursor-pointer flex items-center gap-3.5 ${
                        selected
                          ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#171613] dark:text-white font-semibold ring-2 ring-[#7C4DEF]/40 shadow-xs'
                          : 'bg-[#FAF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#333333] text-[#4F4B43] dark:text-[#C5C0B6] hover:border-[#7C4DEF]/60 hover:bg-[#F2EEE9] dark:hover:bg-[#2E2E2E]'
                      }`}
                    >
                      <span
                        className={`h-7 w-7 rounded-xl flex items-center justify-center text-xs font-bold shrink-0 transition-colors ${
                          selected
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        {selected ? <Check className="h-4 w-4" /> : displayLabel}
                      </span>
                      <span className="flex-1 leading-snug"><MathText text={opt.text} /></span>
                    </button>
                  );
                })}
              </div>

              {/* Bottom Question Action Bar */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-5 border-t border-[#E5DACE] dark:border-[#2E2E2E]">
                <button
                  type="button"
                  disabled={activeQuestionIndex === 0}
                  onClick={() => setActiveQuestionIndex(prev => Math.max(0, prev - 1))}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-[#E5DACE] dark:border-[#333333] bg-white dark:bg-[#252525] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1.5 transition-colors"
                >
                  <ChevronLeft className="h-4 w-4" />
                  <span>Previous</span>
                </button>

                <div className="flex items-center gap-2 text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Auto-saving answer changes on selection</span>
                </div>

                {activeQuestionIndex < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setActiveQuestionIndex(prev => Math.min(questions.length - 1, prev + 1))}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <span>Next</span>
                    <ChevronRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowSubmitModal(true)}
                    className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 shadow-xs transition-colors"
                  >
                    <span>Finish & Review</span>
                    <Send className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] text-center text-xs text-[#625F58] dark:text-[#A19D95]">
              No questions found for this exam.
            </div>
          )}
        </div>

        {/* Right Column: Question Navigator Palette (4 cols) */}
        <div className="lg:col-span-4 flex flex-col space-y-4">
          <div className="p-5 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] shadow-xs space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-3">
                <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                  Question Palette
                </h3>
                <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  {questions.length} Total
                </span>
              </div>

              {/* Status Legend Pills */}
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                <div className="p-2 rounded-xl bg-[#DCEDE2] dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-[#065F46] dark:text-emerald-300 font-bold">
                  {answeredCount} Answered
                </div>
                <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 font-bold">
                  {markedCount} Marked
                </div>
                <div className="p-2 rounded-xl bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95] font-bold">
                  {unansweredCount} Left
                </div>
              </div>

              {/* Question Buttons Grid */}
              <div className="space-y-1.5">
                <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">
                  Jump to Question
                </span>
                <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-72 overflow-y-auto p-2.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                  {questions.map((q: any, idx: number) => {
                    const isAnswered = Boolean(selectedAnswers[q.questionId]);
                    const isMarked = Boolean(markedForReview[q.questionId]);
                    const isCurrent = activeQuestionIndex === idx;

                    return (
                      <button
                        key={q.questionId || idx}
                        type="button"
                        onClick={() => setActiveQuestionIndex(idx)}
                        className={`h-8 rounded-xl text-xs font-bold cursor-pointer transition-all relative flex items-center justify-center ${
                          isCurrent
                            ? 'ring-2 ring-[#7C4DEF] bg-[#7C4DEF] text-white shadow-xs'
                            : isMarked
                            ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-400 dark:border-amber-700'
                            : isAnswered
                            ? 'bg-[#DCEDE2] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                            : 'bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95] hover:border-[#7C4DEF]'
                        }`}
                      >
                        <span>{idx + 1}</span>
                        {isMarked && (
                          <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white dark:ring-[#1E1E1E]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Anti-Cheating & Safe Autosave Notice */}
            <div className="p-3.5 rounded-2xl bg-[#F8F5FF] dark:bg-[#7C4DEF]/10 border border-[#7C4DEF]/20 space-y-1 text-xs text-[#625F58] dark:text-[#A19D95] mt-4">
              <div className="flex items-center gap-1.5 font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Secure Exam Session</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Shuffled questions with synchronized autosave. Progress is locked to your account.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="w-full mt-4 py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              <Send className="h-4 w-4" />
              <span>Review & Submit Exam</span>
            </button>
          </div>
        </div>
      </main>

      {/* 3. SUBMIT CONFIRMATION MODAL */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E1E1E] rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl border border-[#E5DACE] dark:border-[#2E2E2E] space-y-5 animate-scale-in">
            <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-3">
              <h3 className="text-base font-bold text-[#171613] dark:text-white">
                Submit Exam Confirmation
              </h3>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              Are you sure you want to finalize and submit your test? Once submitted, your answers cannot be altered.
            </p>

            <div className="grid grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center text-xs">
              <div>
                <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-semibold">Answered</span>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 mt-0.5">
                  {answeredCount} / {questions.length}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-semibold">Marked</span>
                <p className="text-base font-bold text-amber-600 dark:text-amber-400 mt-0.5">
                  {markedCount}
                </p>
              </div>
              <div>
                <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-semibold">Time Left</span>
                <p className="text-base font-bold text-[#7C4DEF] dark:text-[#C3B1FF] font-mono mt-0.5">
                  {formattedTime}
                </p>
              </div>
            </div>

            {unansweredCount > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[11px] flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>You still have {unansweredCount} unanswered {unansweredCount === 1 ? 'question' : 'questions'}.</span>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="flex-1 py-2.5 rounded-xl border border-[#E5DACE] dark:border-[#333333] bg-white dark:bg-[#252525] hover:bg-gray-50 dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer transition-colors"
              >
                Return to Exam
              </button>
              <button
                type="button"
                onClick={onSubmit}
                className="flex-1 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
