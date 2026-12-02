import React from 'react';
import {
  Loader2,
  Download,
  Printer,
  BookOpen,
  Trophy,
  Check,
  Medal,
  Eye,
  Trash2,
  X
} from 'lucide-react';

export interface DetailedReportModalProps {
  studentViewingReportExamId: string | null;
  setStudentViewingReportExamId: (id: string | null) => void;
  studentDetailedReportData: any;
  setStudentDetailedReportData: (data: any) => void;
  loadingStudentReport: boolean;
  isGeneratingPdf: boolean;
  isDeletingAttemptId: string | null;
  studentReportActiveTab: 'solutions' | 'leaderboard';
  setStudentReportActiveTab: (tab: 'solutions' | 'leaderboard') => void;
  effectiveRole: string | null | undefined;
  handleDownloadStudentScorecardPdf: (reportData: any) => void;
  handlePrintStudentScorecard: (reportData: any) => void;
  handleOpenStudentExamReport: (examId: string, studentUserId?: string) => void;
  handleDeleteAttempt: (examId: string, attemptId: string) => void;
}

export default function DetailedReportModal({
  studentViewingReportExamId,
  setStudentViewingReportExamId,
  studentDetailedReportData,
  setStudentDetailedReportData,
  loadingStudentReport,
  isGeneratingPdf,
  isDeletingAttemptId,
  studentReportActiveTab,
  setStudentReportActiveTab,
  effectiveRole,
  handleDownloadStudentScorecardPdf,
  handlePrintStudentScorecard,
  handleOpenStudentExamReport,
  handleDeleteAttempt
}: DetailedReportModalProps) {
    if (!studentViewingReportExamId) return null;

    return (
      <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
        <div className="bg-white dark:bg-[#1E1E1E] text-[#171613] dark:text-[#F3F1EC] rounded-3xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-[#E5DACE] dark:border-[#2E2E2E] overflow-hidden">
          {/* Modal Header */}
          <div className="p-5 border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between gap-4 bg-[#FCF8F5] dark:bg-[#252525]">
            <div className="min-w-0">
              <span className="text-[10px] uppercase font-mono font-bold text-[#7C4DEF] dark:text-[#C3B1FF] block">
                {studentDetailedReportData?.exam?.subject || 'Test'} {studentDetailedReportData?.exam?.topic ? `• ${studentDetailedReportData.exam.topic}` : ''}
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#171613] dark:text-white truncate">
                {studentDetailedReportData?.exam?.title || 'Exam Performance & Solutions'}
              </h3>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {studentDetailedReportData && (
                <>
                  <button
                    type="button"
                    disabled={isGeneratingPdf}
                    onClick={() => handleDownloadStudentScorecardPdf(studentDetailedReportData)}
                    className="px-3.5 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
                    title="Download Scorecard as PDF"
                  >
                    {isGeneratingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    <span>{isGeneratingPdf ? 'Saving PDF...' : 'Download PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePrintStudentScorecard(studentDetailedReportData)}
                    className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#3E3E3E] bg-white dark:bg-[#2A2A2A] hover:bg-gray-50 dark:hover:bg-[#333333] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5 shadow-xs"
                    title="Print Scorecard Dialog"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#C3B1FF]" />
                    <span className="hidden sm:inline">Print</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setStudentViewingReportExamId(null);
                  setStudentDetailedReportData(null);
                }}
                className="p-1.5 rounded-xl hover:bg-gray-200 dark:hover:bg-[#333333] text-[#625F58] dark:text-[#A19D95] cursor-pointer transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {loadingStudentReport ? (
            <div className="p-12 text-center space-y-3">
              <Loader2 className="h-8 w-8 text-[#7C4DEF] animate-spin mx-auto" />
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">Loading solutions, explanations, and batch leaderboard...</p>
            </div>
          ) : studentDetailedReportData ? (
            <>
              {/* Score Summary Banner */}
              {studentDetailedReportData.myAttempt && (
                <div className="p-4 bg-white dark:bg-[#1E1E1E] border-b border-[#E5DACE] dark:border-[#2E2E2E] grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E]">
                    <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Total Score</span>
                    <p className="text-base sm:text-lg font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                      {studentDetailedReportData.myAttempt.marksObtained ?? studentDetailedReportData.myAttempt.score} /{' '}
                      {studentDetailedReportData.myAttempt.totalMarksPossible ?? studentDetailedReportData.myAttempt.totalQuestions}
                    </p>
                    <span className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-semibold">
                      ({studentDetailedReportData.myAttempt.percentage}%)
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E]">
                    <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Batch Rank</span>
                    {(() => {
                      const lb = studentDetailedReportData.leaderboard || [];
                      const myIdx = lb.findIndex((item: any) => item.studentUserId === studentDetailedReportData.myAttempt.studentUserId);
                      const rank = myIdx >= 0 ? myIdx + 1 : '-';
                      return (
                        <>
                          <p className="text-base sm:text-lg font-bold text-[#b45309] dark:text-amber-400">
                            #{rank}
                          </p>
                          <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                            out of {lb.length} students
                          </span>
                        </>
                      );
                    })()}
                  </div>

                  <div className="p-3 rounded-xl bg-[#DCEDE2] dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
                    <span className="text-[10px] uppercase text-emerald-800 dark:text-emerald-400 font-bold">Correct</span>
                    <p className="text-base sm:text-lg font-bold text-emerald-900 dark:text-emerald-300">
                      {studentDetailedReportData.myAttempt.correctCount}
                    </p>
                    <span className="text-[10px] text-emerald-700 dark:text-emerald-400">Answers</span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
                    <span className="text-[10px] uppercase text-rose-800 dark:text-rose-400 font-bold">Incorrect</span>
                    <p className="text-base sm:text-lg font-bold text-rose-900 dark:text-rose-300">
                      {studentDetailedReportData.myAttempt.incorrectCount}
                    </p>
                    <span className="text-[10px] text-rose-700 dark:text-rose-400">Wrong Answers</span>
                  </div>

                  <div className="p-3 rounded-xl bg-[#F0EFEC] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#2E2E2E]">
                    <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Unanswered</span>
                    <p className="text-base sm:text-lg font-bold text-[#171613] dark:text-white">
                      {studentDetailedReportData.myAttempt.unansweredCount}
                    </p>
                    <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">Skipped</span>
                  </div>
                </div>
              )}

              {/* Tab Navigation */}
              <div className="px-5 pt-3 border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center gap-4 text-xs font-semibold bg-[#FFFCF7] dark:bg-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setStudentReportActiveTab('solutions')}
                  className={`pb-2.5 border-b-2 cursor-pointer flex items-center gap-1.5 transition-colors ${
                    studentReportActiveTab === 'solutions'
                      ? 'border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                      : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                  }`}
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Solutions & Explanations ({studentDetailedReportData.studentDetailedQuestions?.length || 0})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudentReportActiveTab('leaderboard')}
                  className={`pb-2.5 border-b-2 cursor-pointer flex items-center gap-1.5 transition-colors ${
                    studentReportActiveTab === 'leaderboard'
                      ? 'border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                      : 'border-transparent text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                  }`}
                >
                  <Trophy className="h-4 w-4" />
                  <span>Batch Leaderboard ({studentDetailedReportData.leaderboard?.length || 0})</span>
                </button>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-5 space-y-4">
                {studentReportActiveTab === 'solutions' && (
                  <div className="space-y-4">
                    {(!studentDetailedReportData.studentDetailedQuestions ||
                      studentDetailedReportData.studentDetailedQuestions.length === 0) ? (
                      <div className="p-8 text-center text-xs text-[#625F58] dark:text-[#A19D95]">
                        No question attempts found for this student. If you are an Admin or Teacher, please select a student attempt from the Leaderboard tab.
                      </div>
                    ) : (
                      studentDetailedReportData.studentDetailedQuestions.map((q: any) => {
                        return (
                          <div
                            key={q.questionId}
                            className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <span className="text-[10px] font-mono uppercase text-[#7C4DEF] dark:text-[#C3B1FF] font-bold block mb-1">
                                  {q.topic} • {q.marksAwarded !== undefined ? `${q.marksAwarded} Marks` : '1 Mark'}
                                </span>
                                <p className="font-bold text-[#171613] dark:text-white text-sm leading-snug">
                                  Q{q.questionNumber}. {q.question}
                                </p>
                              </div>
                              <div className="shrink-0">
                                {q.status === 'correct' ? (
                                  <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center gap-1">
                                    <Check className="h-3.5 w-3.5" />
                                    <span>Correct</span>
                                  </span>
                                ) : q.status === 'incorrect' ? (
                                  <span className="px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 font-bold text-xs flex items-center gap-1">
                                    <X className="h-3.5 w-3.5" />
                                    <span>Incorrect</span>
                                  </span>
                                ) : (
                                  <span className="px-2.5 py-1 rounded-full bg-gray-100 dark:bg-[#333333] text-gray-700 dark:text-gray-300 font-semibold text-xs">
                                    Unanswered
                                  </span>
                                )}
                              </div>
                            </div>

                            {/* Options */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                              {(q.options || []).map((opt: any, optIdx: number) => {
                                const text = typeof opt === 'string' ? opt : (opt.text || opt.title || String(opt));
                                const isSelected = q.selectedText && q.selectedText.trim() === text.trim();
                                const isCorrect = q.correctText && q.correctText.trim() === text.trim();

                                let optClass = 'p-3 rounded-xl border border-[#E5DACE] dark:border-[#3A3A3A] bg-white dark:bg-[#1E1E1E] text-[#4A4740] dark:text-[#D1D5DB] flex items-center gap-2.5';
                                let badgeLabel = null;

                                if (isSelected && isCorrect) {
                                  optClass = 'p-3 rounded-xl border-2 border-emerald-500 bg-emerald-50/80 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-200 font-bold flex items-center gap-2.5';
                                  badgeLabel = 'Your Correct Answer';
                                } else if (isSelected && !isCorrect) {
                                  optClass = 'p-3 rounded-xl border-2 border-rose-500 bg-rose-50/80 dark:bg-rose-950/50 text-rose-950 dark:text-rose-200 font-semibold flex items-center gap-2.5';
                                  badgeLabel = 'Your Answer (Wrong)';
                                } else if (isCorrect) {
                                  optClass = 'p-3 rounded-xl border-2 border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-200 font-semibold flex items-center gap-2.5';
                                  badgeLabel = 'Correct Answer';
                                }

                                return (
                                  <div key={optIdx} className={optClass}>
                                    <span className="h-6 w-6 rounded-full border border-current flex items-center justify-center text-xs font-mono font-bold shrink-0">
                                      {optIdx + 1}
                                    </span>
                                    <span className="flex-1 min-w-0">{text}</span>
                                    {badgeLabel && (
                                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/90 dark:bg-black/60 font-bold shrink-0 shadow-2xs">
                                        {badgeLabel}
                                      </span>
                                    )}
                                  </div>
                                );
                              })}
                            </div>

                            {/* Concept Explanation Box */}
                            <div className="p-3.5 rounded-xl bg-[#F4EFFE] dark:bg-[#7C4DEF]/15 border border-[#D4C3FA] dark:border-[#7C4DEF]/30 space-y-1">
                              <span className="text-[11px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] flex items-center gap-1.5">
                                💡 Concept Explanation:
                              </span>
                              <p className="text-xs text-[#2A2925] dark:text-[#E0D7FE] leading-relaxed whitespace-pre-wrap">
                                {q.explanation || 'Refer to your study notes for full concept explanation.'}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {studentReportActiveTab === 'leaderboard' && (
                  <div className="space-y-3">
                    {(!studentDetailedReportData.leaderboard || studentDetailedReportData.leaderboard.length === 0) ? (
                      <p className="text-xs text-[#625F58] dark:text-[#A19D95]">No students have submitted this exam yet.</p>
                    ) : (
                      <>
                      <div className="md:hidden space-y-2">
                        {studentDetailedReportData.leaderboard.map((item: any, idx: number) => (
                          <div
                            key={item.attemptId}
                            className={`p-3 rounded-xl border border-[#E5DACE] dark:border-[#2E2E2E] space-y-1.5 text-xs ${
                              item.isMe ? 'bg-[#F4EFFE]/60 dark:bg-[#7C4DEF]/20 border-l-4 border-l-[#7C4DEF]' : 'bg-white dark:bg-[#1E1E1E]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono font-bold shrink-0">#{idx + 1}</span>
                                <span className="font-bold text-[#171613] dark:text-white truncate">{item.studentName}</span>
                                {item.isMe && <span className="px-1.5 py-0.5 rounded-full bg-[#7C4DEF] text-white text-[9px] font-bold">You</span>}
                              </div>
                              <span className="font-mono font-bold text-[#7C4DEF] dark:text-[#C3B1FF] shrink-0">{item.percentage}%</span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-[#625F58] dark:text-[#A19D95]">
                              <span className="font-mono">{item.marksObtained}/{item.totalMarks}</span>
                              <span className="font-mono">{item.correctCount}C / {item.incorrectCount}W / {item.unansweredCount}U</span>
                              <span className="font-mono">{Math.floor(item.totalTimeSeconds / 60)}m {item.totalTimeSeconds % 60}s</span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#2E2E2E]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#FCF8F5] dark:bg-[#252525] text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] border-b border-[#E5DACE] dark:border-[#2E2E2E]">
                              <th className="py-2.5 px-3">Rank</th>
                              <th className="py-2.5 px-3">Student Name</th>
                              <th className="py-2.5 px-3">Score</th>
                              <th className="py-2.5 px-3">Percentage</th>
                              <th className="py-2.5 px-3">Accuracy (C / W / U)</th>
                              <th className="py-2.5 px-3 text-right">Time Taken</th>
                              {(effectiveRole === 'platform_admin' ||
                                effectiveRole === 'institute_admin' ||
                                effectiveRole === 'teacher') && (
                                <th className="py-2.5 px-3 text-right">Action</th>
                              )}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5DACE] dark:divide-[#2E2E2E] bg-white dark:bg-[#1E1E1E]">
                            {studentDetailedReportData.leaderboard.map((item: any, idx: number) => {
                              const isTop1 = idx === 0;
                              const isTop2 = idx === 1;
                              const isTop3 = idx === 2;
                              return (
                                <tr
                                  key={item.attemptId}
                                  className={`hover:bg-[#FCF8F5] dark:hover:bg-[#252525] ${
                                    item.isMe ? 'bg-[#F4EFFE]/50 dark:bg-[#7C4DEF]/20 font-bold border-l-4 border-l-[#7C4DEF]' : ''
                                  }`}
                                >
                                  <td className="py-2.5 px-3 font-mono font-bold">
                                    <span className="flex items-center gap-1">
                                      {isTop1 ? <Trophy className="h-3.5 w-3.5 text-amber-500" /> : isTop2 ? <Medal className="h-3.5 w-3.5 text-slate-400" /> : isTop3 ? <Medal className="h-3.5 w-3.5 text-amber-700" /> : null}
                                      <span>#{idx + 1}</span>
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-bold text-[#171613] dark:text-white">
                                    <div className="flex items-center gap-2">
                                      <span>{item.studentName}</span>
                                      {item.isMe && (
                                        <span className="px-2 py-0.5 rounded-full bg-[#7C4DEF] text-white text-[10px] font-bold">
                                          You
                                        </span>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono">
                                    {item.marksObtained} / {item.totalMarks}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                        item.percentage >= 80
                                          ? 'bg-[#DCEDE2] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300'
                                          : item.percentage >= 50
                                          ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF]'
                                          : 'bg-[#FBE8E6] dark:bg-rose-950/60 text-[#B42318] dark:text-rose-300'
                                      }`}
                                    >
                                      {item.percentage}%
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-[11px]">
                                    <span className="text-emerald-700 dark:text-emerald-400 font-bold">{item.correctCount}</span> /{' '}
                                    <span className="text-rose-700 dark:text-rose-400">{item.incorrectCount}</span> /{' '}
                                    <span className="text-gray-500 dark:text-gray-400">{item.unansweredCount}</span>
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#625F58] dark:text-[#A19D95]">
                                    {Math.floor(item.totalTimeSeconds / 60)}m {item.totalTimeSeconds % 60}s
                                  </td>
                                  {(effectiveRole === 'platform_admin' ||
                                    effectiveRole === 'institute_admin' ||
                                    effectiveRole === 'teacher') && (
                                    <td className="py-2.5 px-3 text-right">
                                      <div className="flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          title="View this student's solutions"
                                          onClick={() => handleOpenStudentExamReport(studentViewingReportExamId, item.studentUserId)}
                                          className="p-1 rounded-md text-[#7C4DEF] dark:text-[#C3B1FF] hover:bg-[#E9DFFF] dark:hover:bg-[#7C4DEF]/20 transition-colors cursor-pointer"
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          title="Delete this attempt report"
                                          disabled={isDeletingAttemptId === item.attemptId}
                                          onClick={async () => {
                                            await handleDeleteAttempt(studentViewingReportExamId, item.attemptId);
                                            await handleOpenStudentExamReport(studentViewingReportExamId);
                                          }}
                                          className="p-1 rounded-md text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-50"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </div>
      </div>
    );
}
