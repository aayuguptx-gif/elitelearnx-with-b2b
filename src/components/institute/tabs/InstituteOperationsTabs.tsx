import React from 'react';
import {
  Bell,
  Calendar,
  Plus,
  RefreshCw,
  Trash2,
  Eye,
  Send,
  Target,
  ExternalLink,
  XCircle,
  FolderOutput,
  Download,
  Pin,
  BarChart3
} from 'lucide-react';
import { EmptyStateCard } from '../EmptyStateCard';
import { hexToRgba } from '../../../utils/brandTheme';
import { type InstitutePortalContext } from '../portalTypes';


export default function InstituteOperationsTabs({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    dashboardData,
    activeTab,
    setActiveTab,
    batchName,
    setDeletingNoteModalItem,
    setUnassigningAssignment,
    asgMasterId,
    setAsgMasterId,
    asgBatchIds,
    setAsgBatchIds,
    asgInstructions,
    setAsgInstructions,
    selectedReportExamId,
    examReportData,
    noticeTitle,
    setNoticeTitle,
    noticeDesc,
    setNoticeDesc,
    noticeScope,
    setNoticeScope,
    noticeBatchId,
    setNoticeBatchId,
    noticeIsPinned,
    setNoticeIsPinned,
    noticeIsSubmitting,
    isDeletingNoticeId,
    isDeletingTtId,
    ttBatchId,
    setTtBatchId,
    ttDay,
    setTtDay,
    ttStart,
    setTtStart,
    ttEnd,
    setTtEnd,
    ttSubject,
    setTtSubject,
    ttTeacherName,
    setTtTeacherName,
    ttIsSubmitting,
    isDeletingExamId,
    isDeletingAttemptId,
    getBatchStudentCount,
    themePrimary,
    brand3DBtn,
    brand3DBtnSm,
    brandBadge,
    effectiveRole,
    handleOpenWorkspaceNote,
    handleCreateAssignment,
    handleLoadExamReport,
    handleDeleteExam,
    handleDeleteAttempt,
    handleOpenStudentExamReport,
    handlePrintExamOverviewReport,
    handlePostNotice,
    handleDeleteNotice,
    handleAddTimetable,
    handleDeleteTimetable
  } = ctx;

  return (
    <>
        {activeTab === 'assignments' && (
          <div className="space-y-6">
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 shadow-xs"
                style={brandBadge(0.12)}
              >
                <FolderOutput className="h-5 w-5" style={{ color: themePrimary }} />
              </div>
              <div>
                <h2 className="text-xl font-black tracking-tight text-[#171613] dark:text-[#F3F1EC]">
                  Distribute Shared Content to Batches
                </h2>
                <p className="text-xs text-[#625F58] dark:text-[#A19D95] font-medium">
                  Push verified master study material directly to student dashboards with zero duplicate AI generation costs.
                </p>
              </div>
            </div>

            <form
              onSubmit={handleCreateAssignment}
              className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-5 text-xs shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                    Select Saved Master Content *
                  </label>
                  <select
                    required
                    value={asgMasterId}
                    onChange={e => setAsgMasterId(e.target.value)}
                    className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                  >
                    <option value="">-- Choose Master Content --</option>
                    {(dashboardData.masterContents || []).map((mc: any) => (
                      <option key={mc.id} value={mc.id}>
                        [{mc.contentType === 'note' ? 'WORKSPACE' : mc.contentType.toUpperCase()} v{mc.version}] {mc.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                    Target Batches (Select one or more)
                  </label>
                  <div className="flex flex-wrap gap-2 p-3 rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5]/80 dark:bg-[#252525] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]">
                    {(dashboardData.batches || [])
                      .filter((b: any) => b.status === 'active')
                      .map((b: any) => {
                        const checked = asgBatchIds.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            onClick={() =>
                              setAsgBatchIds(prev =>
                                checked ? prev.filter(id => id !== b.id) : [...prev, b.id]
                              )
                            }
                            style={checked ? brand3DBtnSm : {}}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition-all ${
                              checked
                                ? 'text-white shadow-xs'
                                : 'bg-white dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#383838] text-[#625F58] dark:text-[#A19D95] hover:border-[#7C4DEF]/50 hover:bg-white dark:hover:bg-[#252525]'
                            }`}
                          >
                            {checked ? '✓ ' : '+ '}
                            {b.name} ({getBatchStudentCount(b)})
                          </button>
                        );
                      })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                  Teacher Instructions for Students (Optional)
                </label>
                <input
                  type="text"
                  value={asgInstructions}
                  onChange={e => setAsgInstructions(e.target.value)}
                  placeholder="e.g. Read through Sections 1-4 before tomorrow's lecture..."
                  className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold placeholder:text-[#A8A499] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)] outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  style={brand3DBtn}
                  className="px-6 py-3 rounded-2xl text-white font-black text-xs uppercase tracking-wider cursor-pointer active:translate-y-0.5 transition-all flex items-center gap-2 shadow-sm"
                >
                  <Send className="h-4 w-4 opacity-90" />
                  <span>Assign to Selected Batches (0 Duplicate AI Calls)</span>
                </button>
              </div>
            </form>

            <div className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-4 shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]">
              <div className="flex items-center justify-between pb-2 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                <h3 className="text-sm font-extrabold text-[#171613] dark:text-[#F3F1EC]">
                  Active Batch Assignments ({(dashboardData.assignments || []).length})
                </h3>
              </div>

              {(dashboardData.assignments || []).length === 0 ? (
                <p className="text-xs text-[#625F58] dark:text-[#A19D95] py-6 text-center font-medium">
                  No active batch assignments yet. Select your study notes above to distribute to your assigned batches.
                </p>
              ) : (
                <div className="space-y-3">
                  {(dashboardData.assignments || []).map((a: any) => {
                    const matchingMc = (dashboardData.masterContents || []).find(
                      (c: any) => c.id === a.masterContentId || c.id === a.id
                    ) || { id: a.masterContentId, title: a.title };

                    return (
                      <div
                        key={a.id}
                        className="p-4 rounded-2xl bg-white dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#333333] hover:border-[#7C4DEF]/40 shadow-[0_4px_14px_-4px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-extrabold text-[#171613] dark:text-[#F3F1EC] text-sm">{a.title}</span>
                            <span
                              className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-md"
                              style={brandBadge(0.12)}
                            >
                              {a.contentType === 'note' ? 'workspace' : a.contentType} • v{a.masterContentVersion}
                            </span>
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold shadow-xs">
                              Assigned to {a.batchIds.length} batch(es)
                            </span>
                          </div>
                          <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] font-medium">
                            Assigned by <strong className="text-[#171613] dark:text-[#F3F1EC]">{a.assignedByName}</strong> • Created: {a.createdAt ? new Date(a.createdAt).toLocaleDateString() : 'Recent'}
                          </p>
                        </div>

                        {/* Assignment Action Controls: Workspace, Unassign, Delete */}
                        <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenWorkspaceNote(matchingMc)}
                            className="px-3 py-1.5 rounded-xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#1E1E1E] hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] cursor-pointer flex items-center gap-1.5 transition-colors"
                            title="Open note in full study workspace"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-[#7C4DEF]" />
                            <span>Workspace</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setUnassigningAssignment(a)}
                            className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/40 text-xs font-bold text-amber-900 dark:text-amber-300 cursor-pointer flex items-center gap-1.5 transition-colors shadow-2xs"
                            title="Unassign this note from target batches"
                          >
                            <XCircle className="h-3.5 w-3.5 text-amber-600" />
                            <span>Unassign</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingNoteModalItem(matchingMc)}
                            className="p-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-600 dark:text-rose-400 cursor-pointer transition-colors"
                            title="Delete note and all its assignments"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 7: TEST MAKER (3D ELEGANT MODERN EXAM ENGINE WITH DYNAMIC BRANDING) */}

        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-[#171613]">Test Results & Exam Analytics</h2>
                <p className="text-xs text-[#625F58]">
                  Select an exam room to view batch performance, student leaderboard, and question analytics.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {selectedReportExamId && examReportData && (
                  <>
                    <button
                      type="button"
                      onClick={() => handlePrintExamOverviewReport(examReportData)}
                      className="px-3.5 py-2 rounded-xl border border-[#E5DACE] bg-white hover:bg-[#FCF8F5] text-xs font-semibold text-[#171613] cursor-pointer flex items-center gap-1.5 shadow-xs"
                    >
                      <Download className="h-3.5 w-3.5 text-[#7C4DEF]" />
                      <span>Download / Print Report</span>
                    </button>
                    {(effectiveRole === 'platform_admin' ||
                      effectiveRole === 'institute_admin' ||
                      effectiveRole === 'teacher') && (
                      <button
                        type="button"
                        disabled={isDeletingExamId === selectedReportExamId}
                        onClick={() => handleDeleteExam(selectedReportExamId)}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-semibold text-rose-700 cursor-pointer flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>
                          {isDeletingExamId === selectedReportExamId ? 'Deleting...' : 'Delete Test Room'}
                        </span>
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#171613] dark:text-[#F3F1EC]">Select Exam to Inspect</h3>
                <select
                  value={selectedReportExamId}
                  onChange={e => handleLoadExamReport(e.target.value)}
                  className="rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#252525] text-[#171613] dark:text-white px-3 py-2 text-xs outline-none"
                >
                  <option value="">-- Select Scheduled Exam --</option>
                  {(dashboardData.exams || []).map((ex: any) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.title} ({ex.questionCount} MCQs)
                    </option>
                  ))}
                </select>
              </div>

              {!examReportData && (
                <EmptyStateCard
                  icon={BarChart3}
                  title={(dashboardData.exams || []).length === 0 ? 'No Exam Analytics Available Yet' : 'Select an Exam to View Analytics'}
                  description={
                    (dashboardData.exams || []).length === 0
                      ? 'Publish your first exam in Test Maker to unlock batch-wise performance graphs, rank leaderboards, and question insights.'
                      : 'Choose any scheduled exam from the dropdown above to inspect student scores and batch performance.'
                  }
                  actionLabel={(dashboardData.exams || []).length === 0 ? 'Go to Test Maker' : undefined}
                  onAction={(dashboardData.exams || []).length === 0 ? () => setActiveTab('tests') : undefined}
                />
              )}

              {examReportData && (
                <div className="space-y-5 text-xs">
                  {/* SUMMARY CARDS */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                      <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Participation</span>
                      <p className="text-lg font-bold text-[#171613] dark:text-[#F3F1EC]">
                        {examReportData.summary.submittedCount} /{' '}
                        {examReportData.summary.eligibleStudentsCount}
                      </p>
                      <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                        ({examReportData.summary.completionRatePct}% Completed)
                      </span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                      <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Batch Avg %</span>
                      <p className="text-lg font-bold text-[#7C4DEF]">
                        {examReportData.summary.avgPercentage}%
                      </p>
                      <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">Overall Average</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                      <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Average Marks</span>
                      <p className="text-lg font-bold text-[#7C4DEF]">
                        {examReportData.summary.avgMarks} / {examReportData.summary.totalMarksPossible}
                      </p>
                      <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">Mean Marks Awarded</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                      <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">80%+ Toppers</span>
                      <p className="text-lg font-bold text-emerald-700 dark:text-emerald-400">
                        {examReportData.summary.distribution?.excellent_80_100 || 0}
                      </p>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">High Scorers</span>
                    </div>
                    <div className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333]">
                      <span className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] font-bold">Missed / Absent</span>
                      <p className="text-lg font-bold text-rose-700 dark:text-rose-400">
                        {examReportData.summary.absentCount}
                      </p>
                      <span className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold">Zero Attempt</span>
                    </div>
                  </div>

                  {/* BATCH-WISE PERFORMANCE BREAKDOWN */}
                  {(examReportData.batchWisePerformance || []).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-bold text-sm text-[#171613] dark:text-[#F3F1EC]">Batch-Wise Performance</h4>
                      <div className="md:hidden space-y-2">
                        {examReportData.batchWisePerformance.map((b: any) => (
                          <div key={b.batchId} className="p-3 rounded-xl bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] space-y-1.5 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#171613] dark:text-[#F3F1EC] truncate">{b.batchName}</span>
                              <span className="font-mono font-bold text-[#7C4DEF] shrink-0">{b.avgPercentage}% avg</span>
                            </div>
                            <div className="grid grid-cols-3 gap-2 text-[11px] text-[#625F58] dark:text-[#A19D95] pt-1 border-t border-[#F0EAE1] dark:border-[#2E2E2E]">
                              <span>Enrolled: <strong className="text-[#171613] dark:text-[#F3F1EC]">{b.enrolledStudentsCount}</strong></span>
                              <span>Sub: <strong className="text-[#171613] dark:text-[#F3F1EC]">{b.submittedCount}</strong></span>
                              <span>Rate: <strong className="text-emerald-700 dark:text-emerald-400">{b.completionRatePct}%</strong></span>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333333]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-[#FCF8F5] dark:bg-[#2A2A2A] text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] border-b border-[#E5DACE] dark:border-[#333333]">
                              <th className="py-2.5 px-3">Batch</th>
                              <th className="py-2.5 px-3">Enrolled</th>
                              <th className="py-2.5 px-3">Submitted</th>
                              <th className="py-2.5 px-3">Completion Rate</th>
                              <th className="py-2.5 px-3">Avg Percentage</th>
                              <th className="py-2.5 px-3 text-right">Avg Marks</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333333] bg-white dark:bg-[#1E1E1E]">
                            {examReportData.batchWisePerformance.map((b: any) => (
                              <tr key={b.batchId} className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525]">
                                <td className="py-2.5 px-3 font-bold text-[#171613] dark:text-[#F3F1EC]">{b.batchName}</td>
                                <td className="py-2.5 px-3">{b.enrolledStudentsCount}</td>
                                <td className="py-2.5 px-3">{b.submittedCount}</td>
                                <td className="py-2.5 px-3">
                                  <span className="font-bold text-emerald-700 dark:text-emerald-400">{b.completionRatePct}%</span>
                                </td>
                                <td className="py-2.5 px-3 font-mono font-bold text-[#7C4DEF]">{b.avgPercentage}%</td>
                                <td className="py-2.5 px-3 text-right font-mono font-bold">{b.avgMarks}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* STUDENT LEADERBOARD TABLE */}
                  {(examReportData.leaderboard || []).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="font-bold text-sm text-[#171613] dark:text-[#F3F1EC]">Student Results & Rank Leaderboard</h4>
                      <div className="md:hidden space-y-2 max-h-96 overflow-y-auto">
                        {examReportData.leaderboard.map((item: any, idx: number) => (
                          <div key={item.attemptId} className="p-3 rounded-xl bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] space-y-2 text-xs">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-bold text-[#7C4DEF] shrink-0">#{idx + 1}</span>
                                <span className="font-bold text-[#171613] dark:text-[#F3F1EC] truncate">{item.studentName}</span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                                  item.percentage >= 80
                                    ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-300'
                                    : item.percentage >= 50
                                    ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF]'
                                    : 'bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300'
                                }`}
                              >
                                {item.percentage}%
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#625F58] dark:text-[#A19D95]">
                              <span className="font-mono font-bold text-[#171613] dark:text-[#F3F1EC]">
                                {item.marksObtained}/{item.totalMarks}
                              </span>
                              <span className="font-mono">
                                <span className="text-emerald-700 dark:text-emerald-400 font-bold">{item.correctCount}C</span> /{' '}
                                <span className="text-rose-700 dark:text-rose-400">{item.incorrectCount}W</span> /{' '}
                                <span>{item.unansweredCount}U</span>
                              </span>
                              <span className="font-mono">
                                {Math.floor(item.totalTimeSeconds / 60)}m {item.totalTimeSeconds % 60}s
                              </span>
                            </div>
                            <div className="flex items-center justify-between pt-1 border-t border-[#F0EAE1] dark:border-[#2E2E2E]">
                              <span className="capitalize text-[10px] text-[#625F58] dark:text-[#A19D95]">{item.status.replace('_', ' ')}</span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenStudentExamReport(selectedReportExamId, item.studentUserId)}
                                  className="px-2 py-1 rounded-lg bg-[#E9DFFF]/60 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye className="h-3 w-3" /> Report
                                </button>
                                {(effectiveRole === 'platform_admin' ||
                                  effectiveRole === 'institute_admin' ||
                                  effectiveRole === 'teacher') && (
                                  <button
                                    type="button"
                                    disabled={isDeletingAttemptId === item.attemptId}
                                    onClick={() => handleDeleteAttempt(selectedReportExamId, item.attemptId)}
                                    className="p-1 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:opacity-50"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E5DACE] dark:border-[#333333] max-h-72">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="sticky top-0 bg-[#FCF8F5] dark:bg-[#2A2A2A]">
                            <tr className="text-[10px] uppercase text-[#625F58] dark:text-[#A19D95] border-b border-[#E5DACE] dark:border-[#333333]">
                              <th className="py-2.5 px-3">Rank</th>
                              <th className="py-2.5 px-3">Student Name</th>
                              <th className="py-2.5 px-3">Marks Obtained</th>
                              <th className="py-2.5 px-3">Percentage</th>
                              <th className="py-2.5 px-3">Accuracy (C / W / U)</th>
                              <th className="py-2.5 px-3">Status</th>
                              <th className="py-2.5 px-3 text-right">Time Taken</th>
                              <th className="py-2.5 px-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5DACE] dark:divide-[#333333] bg-white dark:bg-[#1E1E1E]">
                            {examReportData.leaderboard.map((item: any, idx: number) => (
                              <tr key={item.attemptId} className="hover:bg-[#FCF8F5] dark:hover:bg-[#252525]">
                                <td className="py-2.5 px-3 font-mono font-bold text-[#7C4DEF]">#{idx + 1}</td>
                                <td className="py-2.5 px-3 font-bold text-[#171613] dark:text-[#F3F1EC]">{item.studentName}</td>
                                <td className="py-2.5 px-3 font-mono font-bold">
                                  {item.marksObtained} / {item.totalMarks}
                                </td>
                                <td className="py-2.5 px-3">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      item.percentage >= 80
                                        ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-300'
                                        : item.percentage >= 50
                                        ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF]'
                                        : 'bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300'
                                    }`}
                                  >
                                    {item.percentage}%
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px]">
                                  <span className="text-emerald-700 font-bold">{item.correctCount}</span> /{' '}
                                  <span className="text-rose-700">{item.incorrectCount}</span> /{' '}
                                  <span className="text-gray-500">{item.unansweredCount}</span>
                                </td>
                                <td className="py-2.5 px-3">
                                  <span className="capitalize text-[10px] text-[#625F58]">
                                    {item.status.replace('_', ' ')}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#625F58]">
                                  {Math.floor(item.totalTimeSeconds / 60)}m {item.totalTimeSeconds % 60}s
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      title="View Detailed Student Report & Explanations"
                                      onClick={() => handleOpenStudentExamReport(selectedReportExamId, item.studentUserId)}
                                      className="p-1.5 rounded-lg text-[#7C4DEF] hover:bg-[#E9DFFF] transition-colors cursor-pointer"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </button>
                                    {(effectiveRole === 'platform_admin' ||
                                      effectiveRole === 'institute_admin' ||
                                      effectiveRole === 'teacher') && (
                                      <button
                                        type="button"
                                        title="Delete Student Attempt Report"
                                        disabled={isDeletingAttemptId === item.attemptId}
                                        onClick={() => handleDeleteAttempt(selectedReportExamId, item.attemptId)}
                                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer disabled:opacity-50"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* QUESTION-LEVEL ANALYTICS */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-sm text-[#171613]">Question-Level Accuracy & Difficulty Breakdown</h4>
                    <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                      {(examReportData.questionAnalytics || []).map((qa: any) => (
                        <div
                          key={qa.questionId}
                          className="p-3 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <span className="text-[10px] font-mono uppercase text-[#7C4DEF] font-bold">
                              {qa.topic} • {qa.marks || 1} Marks
                            </span>
                            <p className="truncate font-semibold text-[#171613]">
                              Q{qa.questionNumber}. {qa.question}
                            </p>
                          </div>
                          <div className="flex items-center gap-3 shrink-0 text-[11px] font-mono">
                            <span className="px-2 py-0.5 rounded bg-white border border-[#E5DACE] font-bold text-[#7C4DEF]">
                              Accuracy: {qa.accuracyPct}%
                            </span>
                            <span className="text-emerald-700 font-semibold">✓ {qa.correctCount}</span>
                            <span className="text-rose-700 font-semibold">✗ {qa.incorrectCount}</span>
                            <span className="text-gray-500">○ {qa.unattemptedCount}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* ABSENTEES LIST */}
                  {(examReportData.absentees || []).length > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#FBE8E6]/40 border border-rose-200 space-y-1.5">
                      <span className="text-[11px] font-bold text-rose-900 block">
                        Absent Students ({examReportData.absentees.length}):
                      </span>
                      <div className="flex flex-wrap gap-2 text-xs">
                        {examReportData.absentees.map((st: any) => (
                          <span
                            key={st.studentUserId}
                            className="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-900 text-[11px]"
                          >
                            {st.name} ({st.rollNo || 'No Roll'})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 9: NOTICES & TIMETABLE (3D ELEGANT MODERN WITH DYNAMIC BRANDING) */}
        {activeTab === 'notices_timetable' && (
          <div className="space-y-6">
            {/* Top Row: Two 3D Creation Forms */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* 1. Notice Creation Form */}
              <form
                onSubmit={handlePostNotice}
                className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-5 text-xs shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                  <h3 className="text-sm font-extrabold flex items-center gap-2 text-[#171613] dark:text-[#F3F1EC]">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center shadow-xs" style={brandBadge(0.12)}>
                      <Bell className="h-4 w-4" style={{ color: themePrimary }} />
                    </div>
                    <span>Publish Institute / Batch Notice</span>
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95]">
                    {noticeScope === 'batch' ? 'Targeted to Batch' : 'All Batches'}
                  </span>
                </div>

                {/* Target Scope Selection */}
                {effectiveRole !== 'teacher' ? (
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">
                      Notice Target Audience *
                    </label>
                    <div className="grid grid-cols-2 gap-2.5">
                      <label
                        style={
                          noticeScope === 'batch'
                            ? {
                                borderColor: themePrimary,
                                backgroundColor: hexToRgba(themePrimary, 0.08),
                                boxShadow: `0 4px 14px ${hexToRgba(themePrimary, 0.15)}`
                              }
                            : {}
                        }
                        className={`p-3 rounded-2xl border cursor-pointer flex items-center gap-2.5 transition-all ${
                          noticeScope === 'batch'
                            ? 'text-[#171613] dark:text-white font-black'
                            : 'border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="notice_scope"
                          checked={noticeScope === 'batch'}
                          onChange={() => setNoticeScope('batch')}
                          style={{ accentColor: themePrimary }}
                          className="cursor-pointer"
                        />
                        <span>Specific Batch</span>
                      </label>

                      <label
                        style={
                          noticeScope === 'institute'
                            ? {
                                borderColor: themePrimary,
                                backgroundColor: hexToRgba(themePrimary, 0.08),
                                boxShadow: `0 4px 14px ${hexToRgba(themePrimary, 0.15)}`
                              }
                            : {}
                        }
                        className={`p-3 rounded-2xl border cursor-pointer flex items-center gap-2.5 transition-all ${
                          noticeScope === 'institute'
                            ? 'text-[#171613] dark:text-white font-black'
                            : 'border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="notice_scope"
                          checked={noticeScope === 'institute'}
                          onChange={() => setNoticeScope('institute')}
                          style={{ accentColor: themePrimary }}
                          className="cursor-pointer"
                        />
                        <span>General (All Batches)</span>
                      </label>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl border text-xs" style={brandBadge(0.1)}>
                    <p className="font-bold" style={{ color: themePrimary }}>Target Audience: Assigned Batches Only</p>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">Faculty notices are broadcast exclusively to students in your assigned batches.</p>
                  </div>
                )}

                {/* Batch Selector (when scope is batch) */}
                {noticeScope === 'batch' && (
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">
                      Select Target Batch *
                    </label>
                    <select
                      required
                      value={noticeBatchId}
                      onChange={e => setNoticeBatchId(e.target.value)}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    >
                      <option value="">-- Select Target Batch * --</option>
                      {(dashboardData.batches || []).map((b: any) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({getBatchStudentCount(b)} {getBatchStudentCount(b) === 1 ? 'student' : 'students'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Important / Pinned Highlight Checkbox */}
                <label className="flex items-start gap-2.5 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-[#FFFBEB] dark:bg-amber-950/20 cursor-pointer hover:border-amber-300 dark:hover:border-amber-700 transition-all select-none shadow-xs">
                  <input
                    type="checkbox"
                    checked={noticeIsPinned}
                    onChange={e => setNoticeIsPinned(e.target.checked)}
                    className="mt-0.5 rounded text-amber-600 cursor-pointer h-4 w-4 shrink-0"
                  />
                  <div className="text-[11px]">
                    <span className="font-bold text-amber-950 dark:text-amber-200 block">
                      📌 Pin as Important Announcement (Highlights at Top for Students)
                    </span>
                    <span className="text-amber-800 dark:text-amber-300/80 text-[10px]">
                      Broadcasts to all students and stays highlighted and pinned at the very top of their notice board.
                    </span>
                  </div>
                </label>

                {/* Title and Description */}
                <div className="space-y-2">
                  <input
                    type="text"
                    required
                    value={noticeTitle}
                    onChange={e => setNoticeTitle(e.target.value)}
                    placeholder="Notice Title (e.g. Mid-term Exam Schedule Announced)"
                    className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold placeholder:text-[#A8A499] outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                  />
                  <textarea
                    rows={3}
                    required
                    value={noticeDesc}
                    onChange={e => setNoticeDesc(e.target.value)}
                    placeholder="Announcement details and instructions..."
                    className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] p-3 text-xs text-[#171613] dark:text-white font-medium outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                  />
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={noticeIsSubmitting}
                    style={brand3DBtn}
                    className="px-6 py-2.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50 flex items-center gap-2 active:translate-y-0.5 transition-all shadow-sm"
                  >
                    {noticeIsSubmitting ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin text-white" />
                        <span>Publishing Notice...</span>
                      </>
                    ) : (
                      <>
                        <Send className="h-4 w-4 opacity-90" />
                        <span>Publish Notice</span>
                      </>
                    )}
                  </button>
                </div>
              </form>

              {/* 2. Timetable Creation Form */}
              <form
                onSubmit={handleAddTimetable}
                className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-5 text-xs shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]"
              >
                <div className="flex items-center justify-between pb-2 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                  <h3 className="text-sm font-extrabold flex items-center gap-2 text-[#171613] dark:text-[#F3F1EC]">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center shadow-xs" style={brandBadge(0.12)}>
                      <Calendar className="h-4 w-4" style={{ color: themePrimary }} />
                    </div>
                    <span>Add Batch Timetable Entry</span>
                  </h3>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95]">Assigned to Selected Batch</span>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">Target Batch *</label>
                    <select
                      required
                      value={ttBatchId}
                      onChange={e => setTtBatchId(e.target.value)}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-semibold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    >
                      <option value="">-- Select Batch * --</option>
                      {(dashboardData.batches || []).map((b: any) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">Day of Week *</label>
                    <select
                      value={ttDay}
                      onChange={e => setTtDay(e.target.value)}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-semibold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    >
                      {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map(
                        d => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        )
                      )}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">Start Time</label>
                    <input
                      type="time"
                      value={ttStart}
                      onChange={e => setTtStart(e.target.value)}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-mono font-bold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">End Time</label>
                    <input
                      type="time"
                      value={ttEnd}
                      onChange={e => setTtEnd(e.target.value)}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-mono font-bold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">Subject *</label>
                    <input
                      type="text"
                      required
                      value={ttSubject}
                      onChange={e => setTtSubject(e.target.value)}
                      placeholder="e.g. Physics - Mechanics"
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-semibold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#171613] dark:text-[#F3F1EC]">Faculty Name</label>
                    <input
                      type="text"
                      value={ttTeacherName}
                      onChange={e => setTtTeacherName(e.target.value)}
                      placeholder="Faculty Name (e.g. Prof. Sharma)"
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-3.5 py-2 text-xs font-semibold text-[#171613] dark:text-white outline-none focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF]"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={ttIsSubmitting}
                    style={brand3DBtn}
                    className="px-6 py-2.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-50 flex items-center gap-2 active:translate-y-0.5 transition-all shadow-sm"
                  >
                    {ttIsSubmitting ? (
                      <>
                        <RefreshCw className="h-4 w-4 animate-spin text-white" />
                        <span>Adding Class Slot...</span>
                      </>
                    ) : (
                      <>
                        <Plus className="h-4 w-4 opacity-90" />
                        <span>Add Class Slot</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>

            {/* Bottom Row: Active Published Notices and Timetable with Delete capabilities */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Published Notices List */}
              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs shadow-xs">
                <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-3">
                  <h3 className="font-bold text-sm text-[#171613] dark:text-[#F3F1EC] flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#7C4DEF]" />
                    <span>Active Published Notices ({(dashboardData.notices || []).length})</span>
                  </h3>
                  <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    Delete to remove from student dashboards
                  </span>
                </div>

                {(dashboardData.notices || []).length === 0 ? (
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] py-4 text-center">No notices published yet.</p>
                ) : (
                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                    {(dashboardData.notices || []).map((n: any) => {
                      const isPinned = Boolean(n.isPinned);
                      const targetBatch = (dashboardData.batches || []).find((b: any) =>
                        (n.batchIds || []).includes(b.id)
                      );

                      return (
                        <div
                          key={n.id}
                          className={`p-3.5 rounded-xl border space-y-2 transition-all ${
                            isPinned
                              ? 'bg-[#FFFBEB] dark:bg-amber-950/20 border-amber-300 dark:border-amber-900/50 ring-1 ring-amber-400/30'
                              : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#333333]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-sm text-[#171613] flex items-center gap-1.5 flex-wrap">
                                {isPinned && <Pin className="h-3.5 w-3.5 text-amber-600 shrink-0" />}
                                <span>{n.title}</span>
                              </p>
                              <div className="flex items-center gap-1.5 flex-wrap pt-1 text-[10px]">
                                {isPinned && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold uppercase">
                                    Important
                                  </span>
                                )}
                                {n.targetScope === 'batch' ? (
                                  <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-semibold">
                                    Batch: {targetBatch?.name || 'Selected Batch'}
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full bg-purple-100 text-[#7C4DEF] font-semibold">
                                    Institute-wide (All Batches)
                                  </span>
                                )}
                                <span className="text-[#A8A499]">
                                  {n.createdAt
                                    ? new Date(n.createdAt).toLocaleDateString('en-US', {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric'
                                      })
                                    : 'Recent'}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteNotice(n.id)}
                              disabled={isDeletingNoticeId === n.id}
                              className="px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-all shrink-0"
                              title="Delete Notice"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                          <p className="text-[#625F58] text-[11px] leading-relaxed whitespace-pre-wrap">
                            {n.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Active Timetable Slots List */}
              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs shadow-xs">
                <div className="flex items-center justify-between border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-3">
                  <h3 className="font-bold text-sm text-[#171613] dark:text-[#F3F1EC] flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[#7C4DEF]" />
                    <span>Scheduled Timetable Slots ({(dashboardData.timetable || []).length})</span>
                  </h3>
                  <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    Delete to update weekly schedule
                  </span>
                </div>

                {(dashboardData.timetable || []).length === 0 ? (
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] py-4 text-center">No timetable slots scheduled yet.</p>
                ) : (
                  <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                    {(dashboardData.timetable || []).map((t: any) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[#171613] dark:text-[#F3F1EC]">{t.subject}</span>
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950/40 text-blue-800 dark:text-blue-300 text-[10px] font-bold">
                              {t.batchName || 'Batch'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-zinc-800 text-gray-700 dark:text-zinc-300 text-[10px] font-medium">
                              {t.dayOfWeek}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                            Faculty: {t.teacherName || 'Faculty'}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono text-xs font-bold text-[#7C4DEF] bg-[#E9DFFF]/40 px-2 py-1 rounded-md">
                            {t.startTime} - {t.endTime}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteTimetable(t.id)}
                            disabled={isDeletingTtId === t.id}
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer transition-all"
                            title="Delete Timetable Slot"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 10: WALLET & BILLING */}
    </>
  );
}
