import React, { useState } from 'react';
import { 
  Trophy, 
  Download, 
  CheckCircle2, 
  XCircle, 
  Clock, 
  Target, 
  ArrowLeft, 
  Sparkles, 
  Award, 
  BarChart2, 
  FileText,
  RotateCcw
} from 'lucide-react';
import { MasterQuizResult, LeaderboardEntry } from './MasterQuizTypes';
import { downloadPersonalReportPdf, downloadOverallRankingReportPdf } from './MasterQuizReportExporter';
import { MathText } from '../../utils/mathRenderer';

interface MasterQuizResultsViewProps {
  result: MasterQuizResult;
  leaderboard?: LeaderboardEntry[];
  roomTitle?: string;
  roomCode?: string;
  onDone: () => void;
  isHost?: boolean;
}

export default function MasterQuizResultsView({
  result,
  leaderboard = [],
  roomTitle,
  roomCode,
  onDone,
  isHost = false
}: MasterQuizResultsViewProps) {
  const [activeTab, setActiveTab] = useState<'overview' | 'leaderboard' | 'review'>('overview');
  const [isDownloadingPersonal, setIsDownloadingPersonal] = useState(false);
  const [isDownloadingOverall, setIsDownloadingOverall] = useState(false);

  const handleDownloadPersonal = async () => {
    setIsDownloadingPersonal(true);
    try {
      await downloadPersonalReportPdf(result, roomTitle);
    } catch (err) {
      console.error('Error downloading personal report:', err);
    } finally {
      setIsDownloadingPersonal(false);
    }
  };

  const handleDownloadOverall = async () => {
    if (!leaderboard || leaderboard.length === 0) return;
    setIsDownloadingOverall(true);
    try {
      await downloadOverallRankingReportPdf(leaderboard, roomTitle || 'Master Quiz Competition', roomCode || 'ROOM');
    } catch (err) {
      console.error('Error downloading overall leaderboard report:', err);
    } finally {
      setIsDownloadingOverall(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F2E9] text-[#222222] dark:bg-[#222222] dark:text-[#F7F2E9] p-4 sm:p-6 md:p-8 animate-fade-in">
      <div className="max-w-4xl mx-auto space-y-6">
        
        {/* Top bar */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onDone}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] text-xs font-semibold text-[#171613] dark:text-[#F7F2E9] transition-all cursor-pointer shadow-2xs"
          >
            <ArrowLeft className="w-4 h-4 text-[#7C4DEF]" />
            <span>Return to Master Quiz</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isDownloadingPersonal}
              onClick={handleDownloadPersonal}
              className="px-3.5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all cursor-pointer shadow-2xs flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              <span>{isDownloadingPersonal ? 'Generating PDF...' : 'Download Personal Report (PDF)'}</span>
            </button>

            {leaderboard && leaderboard.length > 0 && (
              <button
                type="button"
                disabled={isDownloadingOverall}
                onClick={handleDownloadOverall}
                className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] hover:bg-[#E9DFFF] dark:hover:bg-[#38285C] text-xs font-bold transition-all cursor-pointer shadow-2xs flex items-center gap-1.5"
              >
                <Award className="w-4 h-4" />
                <span>{isDownloadingOverall ? 'Exporting...' : 'Download Leaderboard PDF'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Results Overview Hero Banner */}
        <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 sm:p-8 shadow-xs text-left space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 border-b border-[#E5DACE] dark:border-[#383838] pb-6">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-[#7C4DEF] block mb-1">
                Assessment Complete · {result.displayName}
              </span>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-[#171613] dark:text-[#F7F2E9]">
                Master Quiz Performance Summary
              </h1>
              {roomTitle && (
                <p className="text-xs text-[#625F58] dark:text-[#D8D2C5] mt-1 font-medium">
                  Competition: <strong className="text-[#171613] dark:text-[#F7F2E9]">{roomTitle}</strong>
                </p>
              )}
            </div>

            {/* Score Ring */}
            <div className="p-4 bg-[#E9DFFF]/40 dark:bg-[#38285C] border border-[#7C4DEF]/30 rounded-2xl text-center shrink-0 min-w-[180px]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#D8D2C5] block mb-0.5">Total Score</span>
              <span className="text-3xl font-black text-[#7C4DEF] dark:text-[#C3B1FF] block">
                {result.score} <span className="text-xs font-bold text-[#625F58] dark:text-[#D8D2C5]">/ {result.totalQuestions * 10}</span>
              </span>
            </div>
          </div>

          {/* 4 Stat Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#DCEDE2] dark:bg-[#1B3B2B] border border-emerald-300 dark:border-emerald-800 text-center">
              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 uppercase block mb-1">Correct</span>
              <span className="text-xl font-bold text-emerald-950 dark:text-emerald-100">{result.correctCount} / {result.totalQuestions}</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FBE8E6] dark:bg-[#421D1B] border border-rose-200 dark:border-rose-800 text-center">
              <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 uppercase block mb-1">Incorrect</span>
              <span className="text-xl font-bold text-rose-950 dark:text-rose-100">{result.incorrectCount}</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#E9DFFF] dark:bg-[#38285C] border border-[#7C4DEF]/30 dark:border-[#7C4DEF]/50 text-center">
              <span className="text-[10px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] uppercase block mb-1">Accuracy</span>
              <span className="text-xl font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">{result.accuracy}%</span>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#333333] border border-[#E5DACE] dark:border-[#383838] text-center">
              <span className="text-[10px] font-bold text-[#625F58] dark:text-[#D8D2C5] uppercase block mb-1">Completion Time</span>
              <span className="text-xl font-bold text-[#171613] dark:text-[#F7F2E9]">
                {Math.floor(result.completionTimeSeconds / 60)}m {result.completionTimeSeconds % 60}s
              </span>
            </div>
          </div>
        </div>

        {/* View Switch Tabs */}
        <div className="flex items-center gap-2 p-1 bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'overview'
                ? 'bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-2xs'
                : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
            }`}
          >
            <BarChart2 className="w-4 h-4" />
            <span>Topic Performance</span>
          </button>

          {leaderboard && leaderboard.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveTab('leaderboard')}
              className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
                activeTab === 'leaderboard'
                  ? 'bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-2xs'
                  : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
              }`}
            >
              <Trophy className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Room Leaderboard ({leaderboard.length})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setActiveTab('review')}
            className={`flex-1 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-2 ${
              activeTab === 'review'
                ? 'bg-[#E9DFFF] dark:bg-[#38285C] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-2xs'
                : 'text-[#625F58] dark:text-[#D8D2C5] hover:text-[#171613] dark:hover:text-[#F7F2E9]'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Question Review ({result.questionReview?.length || 0})</span>
          </button>
        </div>

        {/* TAB 1: OVERVIEW & TOPIC PERFORMANCE */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            
            {/* Topic Breakdown */}
            {result.topicPerformance && result.topicPerformance.length > 0 && (
              <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
                <h3 className="text-sm font-bold text-[#171613] dark:text-[#F7F2E9] border-b border-[#E5DACE] dark:border-[#383838] pb-3">
                  Topic Comprehension Breakdown
                </h3>

                <div className="space-y-3">
                  {result.topicPerformance.map((tp, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <span className="text-[#171613] dark:text-[#F7F2E9]">{tp.topic}</span>
                        <span className="text-[#7C4DEF] dark:text-[#C3B1FF] font-bold">{tp.correct}/{tp.total} ({tp.percentage}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#383838] overflow-hidden">
                        <div
                          className="h-full bg-[#7C4DEF] rounded-full transition-all"
                          style={{ width: `${tp.percentage}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Weak Topics */}
            {result.weakTopics && result.weakTopics.length > 0 && (
              <div className="bg-[#FFFBEB] dark:bg-[#3D3000] border border-[#FCD34D] dark:border-[#854D0E] rounded-2xl p-5 text-left space-y-2">
                <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-bold text-xs uppercase">
                  <Target className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Recommended Focus Areas</span>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {result.weakTopics.map((wt, idx) => (
                    <span key={idx} className="px-3 py-1 rounded-lg bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#FCD34D] dark:border-[#854D0E] text-xs font-semibold text-amber-950 dark:text-amber-100 shadow-2xs">
                      ⚠️ {wt}
                    </span>
                  ))}
                </div>
              </div>
            )}

          </div>
        )}

        {/* TAB 2: ROOM LEADERBOARD */}
        {activeTab === 'leaderboard' && leaderboard && (
          <div className="bg-[#FFFFFF] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] rounded-2xl p-6 shadow-xs text-left space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#383838] pb-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                <h3 className="text-sm font-bold text-[#171613] dark:text-[#F7F2E9]">
                  Official Room Leaderboard
                </h3>
              </div>

              <button
                type="button"
                onClick={handleDownloadOverall}
                className="text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export PDF
              </button>
            </div>

            <div className="divide-y divide-[#E5DACE] dark:divide-[#383838]">
              {leaderboard.map((entry) => {
                const isSelf = Boolean(entry.isCurrentUser || (entry.userId && entry.userId === result.userId));
                return (
                <div
                  key={`${entry.rank}-${entry.displayName}`}
                  className={`p-3.5 flex items-center justify-between transition-colors ${
                    isSelf ? 'bg-[#E9DFFF]/40 dark:bg-[#38285C] font-bold' : ''
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className={`w-7 h-7 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0 ${
                      entry.rank === 1 ? 'bg-amber-100 text-amber-800 border border-amber-300' :
                      entry.rank === 2 ? 'bg-slate-100 text-slate-800 border border-slate-300' :
                      entry.rank === 3 ? 'bg-orange-100 text-orange-800 border border-orange-300' :
                      'bg-[#FCF8F5] dark:bg-[#333333] text-[#625F58] dark:text-[#D8D2C5]'
                    }`}>
                      {entry.rank === 1 ? '🥇' : entry.rank === 2 ? '🥈' : entry.rank === 3 ? '🥉' : `#${entry.rank}`}
                    </span>

                    <div>
                      <strong className="text-xs text-[#171613] dark:text-[#F7F2E9] block">
                        {entry.displayName} {isSelf && '(You)'}
                      </strong>
                      <span className="text-[11px] text-[#625F58] dark:text-[#D8D2C5] font-mono">
                        {Math.floor(entry.completionTimeSeconds / 60)}m {entry.completionTimeSeconds % 60}s · {entry.accuracy}% Accuracy
                      </span>
                    </div>
                  </div>

                  <span className="text-sm font-black text-[#7C4DEF] dark:text-[#C3B1FF]">
                    {entry.score} pts
                  </span>
                </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: QUESTION REVIEW */}
        {activeTab === 'review' && result.questionReview && (
          <div className="space-y-4 text-left">
            {result.questionReview.map((q, idx) => (
              <div
                key={q.questionId || idx}
                className={`p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#2A2A2A] border text-left space-y-3 shadow-xs ${
                  q.isCorrect ? 'border-emerald-300 dark:border-emerald-800 border-l-4 border-l-emerald-600 dark:border-l-emerald-500' : 'border-rose-200 dark:border-rose-800 border-l-4 border-l-rose-600 dark:border-l-rose-500'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className={`text-xs font-bold flex items-center gap-1.5 ${
                    q.isCorrect ? 'text-emerald-800 dark:text-emerald-300' : 'text-rose-800 dark:text-rose-300'
                  }`}>
                    {q.isCorrect ? <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> : <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
                    <span>Question {idx + 1} ({q.isCorrect ? 'Correct +10' : 'Incorrect'})</span>
                  </span>

                  {q.topic && (
                    <span className="text-[10px] font-semibold text-[#625F58] dark:text-[#D8D2C5] bg-[#FCF8F5] dark:bg-[#333333] px-2 py-0.5 rounded border border-[#E5DACE] dark:border-[#383838]">
                      {q.topic}
                    </span>
                  )}
                </div>

                <div className="text-xs sm:text-sm font-bold text-[#171613] dark:text-[#F7F2E9]">
                  <MathText text={q.question} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs font-medium">
                  <div className={`p-2.5 rounded-xl border ${
                    q.isCorrect ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100' : 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                  }`}>
                    <span className="text-[10px] uppercase font-bold block opacity-75">Your Answer</span>
                    <span><MathText text={q.userAnswer || 'Unanswered'} /></span>
                  </div>

                  {!q.isCorrect && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100">
                      <span className="text-[10px] uppercase font-bold block opacity-75">Correct Answer</span>
                      <span><MathText text={q.correctAnswer} /></span>
                    </div>
                  )}
                </div>

                {q.explanation && (
                  <div className="text-xs text-[#625F58] dark:text-[#D8D2C5] bg-[#FCF8F5] dark:bg-[#222222] p-3 rounded-xl border border-[#E5DACE] dark:border-[#383838] leading-relaxed">
                    <strong className="text-[#171613] dark:text-[#F7F2E9]">Explanation:</strong> <MathText text={q.explanation} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

      </div>
    </div>
  );
}
