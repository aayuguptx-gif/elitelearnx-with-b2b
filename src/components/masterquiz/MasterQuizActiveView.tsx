import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  Send, 
  ChevronLeft, 
  ChevronRight, 
  HelpCircle,
  Sparkles,
  Maximize,
  Minimize
} from 'lucide-react';
import { MasterQuizQuestion } from './MasterQuizTypes';
import { useStrictExamFullscreen, StrictExamFullscreenModals } from '../../utils/fullscreenManager';
import { MathText } from '../../utils/mathRenderer';

interface MasterQuizActiveViewProps {
  quizTitle: string;
  questions: MasterQuizQuestion[];
  onSubmit: (answers: Record<number, string>, completionTimeSeconds: number) => void;
  isSubmitting: boolean;
}

export default function MasterQuizActiveView({
  quizTitle,
  questions,
  onSubmit,
  isSubmitting
}: MasterQuizActiveViewProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [showSubmitModal, setShowSubmitModal] = useState(false);

  // Timer effect
  useEffect(() => {
    const timer = setInterval(() => {
      setElapsedSeconds(prev => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const currentQ = questions[currentIndex];
  const totalQuestions = questions.length;
  const answeredCount = Object.keys(userAnswers).length;

  const handleSelectOption = (qId: number, option: string) => {
    setUserAnswers(prev => ({
      ...prev,
      [qId]: option
    }));
  };

  const userAnswersRef = useRef(userAnswers);
  userAnswersRef.current = userAnswers;
  const elapsedSecondsRef = useRef(elapsedSeconds);
  elapsedSecondsRef.current = elapsedSeconds;

  const handleAutoSubmit = useCallback(() => {
    onSubmit(userAnswersRef.current, elapsedSecondsRef.current);
  }, [onSubmit]);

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
    examId: `master-quiz-${quizTitle || 'active'}`,
    isActive: !isSubmitting,
    isSubmitted: isSubmitting,
    onAutoSubmit: handleAutoSubmit
  });

  const handleConfirmSubmit = () => {
    setShowSubmitModal(false);
    onSubmit(userAnswers, elapsedSeconds);
  };

  const formatTimer = (totalSecs: number) => {
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!questions || questions.length === 0) {
    return (
      <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-8 flex flex-col items-center justify-center">
        <AlertCircle className="w-12 h-12 text-rose-500 mb-2" />
        <p className="text-sm font-bold">No questions found for this quiz.</p>
      </div>
    );
  }

  return (
    <div 
      className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in flex flex-col justify-between select-none"
      {...antiCheatingProps}
    >
      <StrictExamFullscreenModals
        examTitle={quizTitle || 'Master Quiz'}
        hasActivated={hasActivated}
        isFullscreen={isFullscreen}
        violationCount={violationCount}
        showWarningModal={showWarningModal}
        isAutoSubmitted={isAutoSubmitted}
        isSubmitted={isSubmitting}
        onRequestFullscreen={requestFullscreen}
      />

      <div className="max-w-4xl mx-auto w-full space-y-6">
        
        {/* Header Bar */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4 text-left">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#7C4DEF] block">
              Master Quiz Assessment
            </span>
            <h1 className="text-base sm:text-lg font-bold text-[#171613] dark:text-[#F7F2E9] truncate max-w-md">
              {quizTitle || 'Master Quiz'}
            </h1>
          </div>

          <div className="flex items-center gap-3">
            {/* Answer Progress */}
            <div className="px-3 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-xs font-bold text-[#171613] dark:text-[#F7F2E9]">
              <span>{answeredCount} / {totalQuestions} Answered</span>
            </div>

            {/* Timer */}
            <div className="px-3 py-1.5 rounded-xl bg-[#E9DFFF] dark:bg-[#38285C] border border-[#7C4DEF]/30 text-xs font-mono font-bold text-[#7C4DEF] dark:text-[#C3B1FF] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>{formatTimer(elapsedSeconds)}</span>
            </div>

            {/* Strict Fullscreen Toggle Button */}
            <button
              type="button"
              onClick={isFullscreen ? exitFullscreen : requestFullscreen}
              className="p-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#222222] text-[#625F58] dark:text-[#D8D2C5] hover:text-[#7C4DEF] cursor-pointer transition-colors"
              title={isFullscreen ? 'Full Screen Active (Strict)' : 'Enter Full Screen'}
            >
              {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Question Navigation Grid (1..25 or 1..50) */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-4 shadow-xs text-left">
          <span className="text-[11px] font-bold uppercase text-[#625F58] dark:text-[#D8D2C5] block mb-2">
            Question Navigator
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto custom-scrollbar p-1">
            {questions.map((q, idx) => {
              const isAnswered = !!userAnswers[q.id];
              const isCurrent = idx === currentIndex;
              return (
                <button
                  key={q.id || idx}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  className={`w-7 h-7 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center ${
                    isCurrent
                      ? 'bg-[#7C4DEF] text-white shadow-xs scale-105'
                      : isAnswered
                      ? 'bg-[#DCEDE2] dark:bg-[#1B3B2B] border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100'
                      : 'bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#D8D2C5] hover:bg-[#F0EFEC] dark:hover:bg-[#333333]'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Question Card */}
        {currentQ && (
          <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 sm:p-8 shadow-xs text-left space-y-6">
            
            <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#383838] pb-3">
              <span className="text-xs font-bold text-[#7C4DEF] uppercase tracking-wider">
                Question {currentIndex + 1} of {totalQuestions}
              </span>
              {currentQ.topic && (
                <span className="text-[11px] font-semibold text-[#625F58] dark:text-[#D8D2C5] bg-[#FCF8F5] dark:bg-[#222222] px-2.5 py-1 rounded-md border border-[#E5DACE] dark:border-[#383838]">
                  {currentQ.topic}
                </span>
              )}
            </div>

            {/* Question Text */}
            <h2 className="text-base sm:text-lg font-bold text-[#171613] dark:text-[#F7F2E9] leading-relaxed">
              <MathText text={currentQ.question} />
            </h2>

            {/* Options List */}
            <div className="space-y-3">
              {currentQ.options?.map((opt, optIdx) => {
                const isSelected = userAnswers[currentQ.id] === opt;
                const optionLabel = String.fromCharCode(65 + optIdx); // A, B, C, D

                return (
                  <button
                    key={optIdx}
                    type="button"
                    onClick={() => handleSelectOption(currentQ.id, opt)}
                    className={`w-full p-4 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-3.5 ${
                      isSelected
                        ? 'bg-[#E9DFFF]/50 dark:bg-[#38285C] border-[#7C4DEF] ring-1 ring-[#7C4DEF] text-[#171613] dark:text-[#F7F2E9]'
                        : 'bg-[#FCF8F5] dark:bg-[#222222] border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF]/50 text-[#171613] dark:text-[#F7F2E9]'
                    }`}
                  >
                    <div className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center shrink-0 border ${
                      isSelected
                        ? 'bg-[#7C4DEF] text-white border-[#7C4DEF]'
                        : 'bg-[#FFFFFF] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#D8D2C5] border-[#E5DACE] dark:border-[#383838]'
                    }`}>
                      {optionLabel}
                    </div>

                    <span className="text-xs sm:text-sm font-medium flex-1 leading-snug">
                      <MathText text={opt} />
                    </span>

                    {isSelected && <CheckCircle2 className="w-5 h-5 text-[#7C4DEF] shrink-0" />}
                  </button>
                );
              })}
            </div>

          </div>
        )}

        {/* Footer Navigation Actions */}
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={currentIndex === 0}
            onClick={() => setCurrentIndex(prev => prev - 1)}
            className="px-4 py-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-xs font-bold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Previous</span>
          </button>

          {currentIndex < totalQuestions - 1 ? (
            <button
              type="button"
              onClick={() => setCurrentIndex(prev => prev + 1)}
              className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <span>Next Question</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setShowSubmitModal(true)}
              className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
            >
              <Send className="w-4 h-4" />
              <span>Submit Master Quiz</span>
            </button>
          )}
        </div>

      </div>

      {/* Confirmation Modal before Submit */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4 animate-fade-in">
          <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 max-w-md w-full text-left space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#171613] dark:text-[#F7F2E9]">Submit Master Quiz?</h3>
            <p className="text-xs text-[#625F58] dark:text-[#D8D2C5]">
              You have answered <strong className="text-[#171613] dark:text-[#F7F2E9]">{answeredCount} of {totalQuestions}</strong> questions.
              {answeredCount < totalQuestions && (
                <span className="block text-amber-700 dark:text-amber-400 font-bold mt-1">
                  ⚠️ Note: You have {totalQuestions - answeredCount} unanswered questions.
                </span>
              )}
            </p>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 rounded-xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] text-xs font-bold text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]"
              >
                Continue Answering
              </button>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmSubmit}
                className="px-5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-xs font-bold text-white shadow-xs"
              >
                {isSubmitting ? 'Evaluating...' : 'Confirm Submission'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
