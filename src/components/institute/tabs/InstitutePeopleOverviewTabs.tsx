import React from 'react';
import {
  Layers,
  FolderKanban,
  FileText,
  Wallet,
  Sparkles,
  Target,
  Folder as FolderIcon,
  Users,
  ClipboardList,
  Trash2
} from 'lucide-react';
import { type InstitutePortalContext } from '../portalTypes';
import { EmptyStateCard } from '../EmptyStateCard';


export default function InstitutePeopleOverviewTabs({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    user,
    metrics,
    currentStudentRate,
    setErrorMsg,
    dashboardData,
    activeTab,
    setActiveTab,
    stuName,
    setStuName,
    stuEnrollmentRef,
    setStuEnrollmentRef,
    stuBatchId,
    setStuBatchId,
    stuPlanMonths,
    setStuPlanMonths,
    lastIssuedCredentials,
    bulkCsvText,
    setBulkCsvText,
    bulkPreviewResult,
    tchName,
    setTchName,
    tchEmail,
    setTchEmail,
    tchBatchIds,
    setTchBatchIds,
    tchFolderIds,
    setTchFolderIds,
    lastTeacherCredentials,
    setAssignTeacherModal,
    batchName,
    setBatchName,
    batchSubject,
    setBatchSubject,
    setLibrarySubTab,
    setLibraryFolderFilter,
    setExamFolderId,
    defaultStudentPass,
    defaultTeacherPass,
    setResetPasswordModal,
    activeInstitute,
    effectiveRole,
    handleAddStudent,
    handleBulkPreview,
    handleBulkCommit,
    handleStudentLifecycle,
    handleDeleteStudent,
    handleAddTeacher,
    handleDeleteTeacher,
    handleCreateBatch,
    handleToggleBatchStatus,
    handleLoadExamReport
  } = ctx;

  return (
    <>
        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && effectiveRole === 'teacher' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[#171613] dark:text-white">
                  Faculty Command Center — Welcome, {dashboardData.member?.name || 'Instructor'}
                </h1>
                <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                  Faculty Login ID: <span className="font-mono font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">{dashboardData.member?.loginId}</span> • Tenant: {activeInstitute?.name}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setLibrarySubTab('create_new');
                    setActiveTab('library');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 transition-colors shadow-2xs"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Create Note in Assigned Folder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('test_maker')}
                  className="px-4 py-2 rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#3B372F] hover:border-[#7C4DEF] text-xs font-semibold cursor-pointer transition-colors shadow-2xs text-[#171613] dark:text-white"
                >
                  Create Test Room
                </button>
              </div>
            </div>

            {/* 4 Top Metric Cards for Teacher */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58] dark:text-[#A19D95]">
                  Assigned Batches
                </span>
                <p className="text-2xl font-bold mt-1 text-[#171613] dark:text-white">
                  {(dashboardData.batches || []).length}
                </p>
                <p className="text-[11px] text-[#7C4DEF] dark:text-[#C3B1FF] truncate mt-0.5">
                  {(dashboardData.batches || []).map((b: any) => b.name).join(', ') || 'No batches assigned'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58] dark:text-[#A19D95]">
                  Assigned Folders
                </span>
                <p className="text-2xl font-bold mt-1 text-[#171613] dark:text-white">
                  {(dashboardData.folders || []).length}
                </p>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                  Admin-authorized folders
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58] dark:text-[#A19D95]">
                  Study Notes Available
                </span>
                <p className="text-2xl font-bold mt-1 text-[#7C4DEF]">
                  {(dashboardData.masterContents || []).length}
                </p>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                  In assigned folders & created by you
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58] dark:text-[#A19D95]">
                  Tests Created
                </span>
                <p className="text-2xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">
                  {metrics.teacherCreatedTestsCount ?? (dashboardData.exams || []).filter((e: any) => e.createdByUserId === user?.id || e.createdByUserId === dashboardData.member?.userId || e.createdByName === dashboardData.member?.name).length}
                </p>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                  Across your assigned batches
                </p>
              </div>
            </div>

            {/* Section: Academic Folders & Content Breakdown (Konse folder mai kitne note, kitne test) */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#171613] dark:text-white flex items-center gap-2">
                  <FolderKanban className="h-4 w-4 text-[#7C4DEF]" />
                  <span>Assigned Folders & Content Breakdown</span>
                </h3>
                <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                  Overview of Study Notes and Tests across your authorized academic folders
                </p>
              </div>

              {(dashboardData.folders || []).length === 0 ? (
                <div className="p-6 rounded-xl bg-[#FAF8F5] dark:bg-[#252525] border border-dashed border-[#E5DACE] dark:border-[#33312B] text-center space-y-1">
                  <p className="text-xs font-semibold text-[#171613] dark:text-white">No academic folders assigned yet.</p>
                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">Please ask your Institute Administrator to assign folders in Faculty Management.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(dashboardData.folders || []).map((f: any) => {
                    const folderNotes = (dashboardData.masterContents || []).filter((c: any) => c.folderId === f.id && c.status !== 'archived');
                    const noteIds = new Set(folderNotes.map((n: any) => n.id));
                    const folderTests = (dashboardData.exams || []).filter((e: any) => e.folderId === f.id || (e.selectedNoteIds && e.selectedNoteIds.some((id: string) => noteIds.has(id))));

                    return (
                      <div
                        key={f.id}
                        className="p-4 rounded-xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] space-y-3 flex flex-col justify-between"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF]">
                              {f.subject || 'General'}
                            </span>
                            <span className="text-[11px] text-[#625F58] dark:text-[#A19D95] font-mono font-semibold">
                              {folderNotes.length} Note{folderNotes.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          <h4 className="font-bold text-sm text-[#171613] dark:text-white flex items-center gap-1.5">
                            <FolderIcon className="h-4 w-4 text-[#7C4DEF]" />
                            <span>{f.name}</span>
                          </h4>
                          {f.description && (
                            <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] line-clamp-1">
                              {f.description}
                            </p>
                          )}

                          {/* Notes preview list */}
                          <div className="pt-1 space-y-1">
                            {folderNotes.slice(0, 3).map((n: any) => (
                              <div key={n.id} className="text-[11px] text-[#625F58] dark:text-[#A19D95] flex items-center gap-1.5 truncate">
                                <FileText className="h-3 w-3 shrink-0 text-[#7C4DEF]" />
                                <span className="truncate">{n.title}</span>
                              </div>
                            ))}
                            {folderNotes.length > 3 && (
                              <p className="text-[10px] text-[#7C4DEF] font-medium">+ {folderNotes.length - 3} more notes</p>
                            )}
                            {folderNotes.length === 0 && (
                              <p className="text-[11px] text-[#A8A499] italic">No notes created in this folder yet.</p>
                            )}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-[#E5DACE] dark:border-[#33312B] flex items-center justify-between text-xs">
                          <span className="font-semibold text-[11px] text-emerald-700 dark:text-emerald-400">
                            {folderTests.length} Test{folderTests.length === 1 ? '' : 's'} Created
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setLibraryFolderFilter(f.id);
                                setActiveTab('library');
                              }}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#3B372F] text-[11px] font-semibold text-[#171613] dark:text-white hover:border-[#7C4DEF] cursor-pointer"
                            >
                              View Notes
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setExamFolderId(f.id);
                                setActiveTab('test_maker');
                              }}
                              className="px-2 py-1 rounded-lg bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-[11px] font-bold cursor-pointer"
                            >
                              + Make Test
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section: Recent Tests & Student Attempts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <h3 className="text-sm font-bold text-[#171613] dark:text-white">Recent Tests in Your Batches</h3>
                {(dashboardData.exams || []).length === 0 ? (
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95]">No tests scheduled or active yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(dashboardData.exams || []).slice(0, 5).map((ex: any) => (
                      <div
                        key={ex.id}
                        className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#171613] dark:text-white">{ex.title}</p>
                          <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                            {ex.subject || 'General'} • {ex.questionCount || ex.requestedQuestionCount || 25} MCQs • {ex.durationMinutes}m
                          </p>
                        </div>
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] font-bold">
                          {ex.roomCode}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <h3 className="text-sm font-bold text-[#171613] dark:text-white">Recent Student Submissions</h3>
                {(dashboardData.recentAttempts || []).length === 0 ? (
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95]">No exam submissions recorded for your batches yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(dashboardData.recentAttempts || []).slice(0, 5).map((att: any) => (
                      <div
                        key={att.id}
                        className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#171613] dark:text-white">{att.studentName}</p>
                          <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                            Score: {att.score}/{att.totalQuestions} • {att.percentage}%
                          </p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          att.percentage >= 60 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {att.percentage}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: OVERVIEW (ADMIN) */}
        {activeTab === 'overview' && effectiveRole !== 'teacher' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-xl font-bold tracking-tight">
                  {activeInstitute?.branding?.instituteName || activeInstitute?.name} — Command Overview
                </h1>
                <p className="text-xs text-[#625F58]">
                  {activeInstitute?.branding?.tagline ||
                    'Shared AI Content Engine • Tenant-Isolated Institute Workspace'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Generate / Share Content</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('test_maker')}
                  className="px-4 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] text-xs font-semibold text-[#171613] dark:text-white cursor-pointer"
                >
                  Schedule Exam
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58]">
                  Active / Total Students
                </span>
                <p className="text-2xl font-bold mt-1">
                  {metrics.activeStudents || 0}{' '}
                  <span className="text-sm font-normal text-[#625F58]">
                    / {metrics.totalStudents || 0}
                  </span>
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58]">
                  Batches & Teachers
                </span>
                <p className="text-2xl font-bold mt-1">
                  {metrics.activeBatches || 0} Batches{' '}
                  <span className="text-sm font-normal text-[#625F58]">
                    • {metrics.totalTeachers || 0} Faculty
                  </span>
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58]">
                  Shared Master Content
                </span>
                <p className="text-2xl font-bold mt-1 text-[#7C4DEF]">
                  {metrics.masterContentCount || 0}{' '}
                  <span className="text-xs font-normal text-[#625F58]">
                    ({metrics.assignmentsCount || 0} assignments)
                  </span>
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                <span className="text-[10px] font-mono uppercase text-[#625F58]">
                  Institute Wallet
                </span>
                <p className="text-2xl font-bold mt-1">
                  ₹{Number(metrics.walletBalanceInr || 0).toLocaleString('en-IN')}
                </p>
                <span className="text-[10px] text-[#625F58]">
                  Est. Monthly: ₹{Number(metrics.projectedMonthlyChargeInr || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {(dashboardData.batches || []).length === 0 && (dashboardData.students || []).length === 0 && (
              <EmptyStateCard
                icon={Sparkles}
                title="Welcome! Set Up Your Institute in 2 Quick Steps"
                description="Your institute workspace is ready. Start by creating your first batch, then enroll students and publish AI-powered tests or study material."
                actionLabel="Create First Batch"
                onAction={() => setActiveTab('batches')}
              />
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <h3 className="text-sm font-bold">Recent Student Exam Submissions</h3>
                {(dashboardData.recentAttempts || []).length === 0 ? (
                  <EmptyStateCard
                    compact
                    icon={ClipboardList}
                    title="No Exam Submissions Yet"
                    description="Once students complete a scheduled exam, live scores and accuracy metrics will appear here."
                  />
                ) : (
                  <div className="space-y-2">
                    {dashboardData.recentAttempts.slice(0, 6).map((att: any) => (
                      <div
                        key={att.id}
                        className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold">{att.studentName}</p>
                          <p className="text-[10px] text-[#625F58]">
                            Correct: {att.correctCount} • Incorrect: {att.incorrectCount} • Time:{' '}
                            {att.totalTimeSeconds}s
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-lg bg-[#E9DFFF] text-[#7C4DEF] font-mono font-bold">
                          {att.score}/{att.totalQuestions} ({att.percentage}%)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <h3 className="text-sm font-bold">Upcoming & Active Scheduled Exams</h3>
                {(dashboardData.exams || []).length === 0 ? (
                  <EmptyStateCard
                    compact
                    icon={Target}
                    title="No Scheduled Exams Yet"
                    description="Create your first exam room in Test Maker to test student mastery."
                    actionLabel="Open Test Maker"
                    onAction={() => setActiveTab('tests')}
                  />
                ) : (
                  <div className="space-y-2">
                    {dashboardData.exams.slice(0, 6).map((ex: any) => (
                      <div
                        key={ex.id}
                        className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold">{ex.title}</p>
                          <p className="text-[10px] text-[#625F58]">
                            {new Date(ex.scheduledStartAt).toLocaleString()} • {ex.questionCount} MCQs •{' '}
                            {ex.entryWindowMinutes}m entry window
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTab('reports');
                            handleLoadExamReport(ex.id);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] font-semibold cursor-pointer"
                        >
                          View Report
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: STUDENTS */}
        {activeTab === 'students' && (
          <div className="space-y-6">
            <h2 className="text-lg font-bold">
              {effectiveRole === 'teacher'
                ? 'Enrolled Students in Assigned Batches'
                : 'Student Enrollment & Lifecycle Management'}
            </h2>

            {effectiveRole !== 'teacher' && lastIssuedCredentials && (
              <div className="p-4 rounded-2xl bg-[#E9DFFF] border border-[#7C4DEF]/40 text-xs space-y-1">
                <p className="font-bold text-[#7C4DEF]">
                  New Student Onboarding Credentials (Share securely with student — must reset on first login):
                </p>
                <p className="font-mono">
                  Login ID: <strong>{lastIssuedCredentials.loginId}</strong> | Temporary Password:{' '}
                  <strong>{lastIssuedCredentials.temporaryPassword}</strong>
                </p>
              </div>
            )}

            {effectiveRole !== 'teacher' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Single Student Form */}
                <form
                  onSubmit={handleAddStudent}
                  className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4 text-xs"
                >
                  <h3 className="text-sm font-bold">Enroll Individual Student</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold uppercase text-[10px] mb-1">
                        Student Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={stuName}
                        onChange={e => setStuName(e.target.value)}
                        placeholder="Aarav Sharma"
                        className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3 py-2 outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold uppercase text-[10px] mb-1 flex items-center justify-between">
                        <span>Batch Assignment *</span>
                        <span className="text-[10px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] lowercase">(compulsory)</span>
                      </label>
                      <select
                        required
                        value={stuBatchId}
                        onChange={e => setStuBatchId(e.target.value)}
                        className={`w-full rounded-xl border ${!stuBatchId ? 'border-amber-400 dark:border-amber-600 bg-amber-50/20 dark:bg-amber-950/20' : 'border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222]'} px-3 py-2 outline-none font-medium`}
                      >
                        <option value="">-- Select Batch (Compulsory) --</option>
                        {(dashboardData.batches || [])
                          .filter((b: any) => b.status === 'active' || b.status === 'forming')
                          .map((b: any) => (
                            <option key={b.id} value={b.id}>
                              {b.name} ({b.courseOrSubject}) — {b.status === 'active' ? 'Active' : `Forming (${(b.studentIds || []).length}/${b.effectiveMinStudents || 20} students)`}
                            </option>
                          ))}
                      </select>
                      {(dashboardData.batches || []).filter((b: any) => b.status === 'active' || b.status === 'forming').length === 0 && (
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold mt-1">
                          ⚠️ No batches available. Please create a batch first in Batches tab before enrolling students.
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold uppercase text-[10px] mb-1">
                        Plan Duration (₹{currentStudentRate}/mo)
                      </label>
                      <select
                        value={stuPlanMonths}
                        onChange={e => setStuPlanMonths(Number(e.target.value) as any)}
                        className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3 py-2 outline-none"
                      >
                        <option value={3}>3 Months (₹{currentStudentRate * 3})</option>
                        <option value={6}>6 Months (₹{currentStudentRate * 6})</option>
                        <option value={9}>9 Months (₹{currentStudentRate * 9})</option>
                        <option value={12}>12 Months (₹{currentStudentRate * 12})</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold uppercase text-[10px] mb-1">
                        Enrollment / Roll Ref (Optional)
                      </label>
                      <input
                        type="text"
                        value={stuEnrollmentRef}
                        onChange={e => setStuEnrollmentRef(e.target.value)}
                        placeholder="ROLL-2026-01"
                        className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3 py-2 outline-none"
                      />
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={!stuBatchId}
                      className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Generate Student ID & Allocate Plan
                    </button>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                      Temporary Password: <strong className="text-[#7C4DEF] dark:text-[#C3B1FF] font-mono">{defaultStudentPass || 'Auto-generated secure random password'}</strong> (must change on 1st login)
                    </p>
                  </div>
                </form>

                {/* Bulk Student Import with Preview */}
                <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs">
                  <h3 className="text-sm font-bold">Bulk Student Import (Validate & Preview First)</h3>
                  <div className="p-2.5 rounded-xl bg-[#FAF8F5] dark:bg-[#202020] border border-[#E5DACE] dark:border-[#383838] flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#625F58] dark:text-[#A19D95]">
                      Target Batch for Import:
                    </span>
                    {stuBatchId ? (
                      <span className="text-[11px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                        {dashboardData.batches?.find((b: any) => b.id === stuBatchId)?.name || 'Selected Batch'}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                        ⚠️ Select a batch in Batch Assignment first (Compulsory)
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#625F58]">
                    Format per line: <code>Name, RollRef, Email(optional), Phone(optional), Months(3/6/9/12)</code>
                  </p>
                  <textarea
                    rows={4}
                    value={bulkCsvText}
                    onChange={e => setBulkCsvText(e.target.value)}
                    placeholder={'Priya Patel, ROLL-101, , 9876543210, 6\nRohan Verma, ROLL-102, , 9876543211, 3'}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white p-3 font-mono text-[11px] outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleBulkPreview}
                      className="px-4 py-2 rounded-xl bg-[#F0EFEC] hover:bg-[#E5DACE] font-semibold cursor-pointer"
                    >
                      Validate & Preview Import
                    </button>
                    {bulkPreviewResult && bulkPreviewResult.validCount > 0 && (
                      <button
                        type="button"
                        onClick={handleBulkCommit}
                        className="px-4 py-2 rounded-xl bg-[#7C4DEF] text-white font-bold cursor-pointer"
                      >
                        Commit {bulkPreviewResult.validCount} Valid Students (₹
                        {bulkPreviewResult.totalCostInr})
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Student Roster Table */}
            <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
              <h3 className="text-sm font-bold">
                {effectiveRole === 'teacher'
                  ? `Assigned Batch Students (${(dashboardData.students || []).length})`
                  : `Enrolled Students (${(dashboardData.students || []).length})`}
              </h3>
              {(dashboardData.students || []).length === 0 ? (
                <EmptyStateCard
                  icon={Users}
                  title="No Students Enrolled Yet"
                  description={
                    (dashboardData.batches || []).length === 0
                      ? 'Create a batch first, then enroll individual students or import a CSV roster.'
                      : 'Use the enrollment form or Bulk CSV Import above to add your first students.'
                  }
                  actionLabel={(dashboardData.batches || []).length === 0 ? 'Create a Batch First' : undefined}
                  onAction={(dashboardData.batches || []).length === 0 ? () => setActiveTab('batches') : undefined}
                />
              ) : (
              <>
              {/* Mobile Card View (< md) */}
              <div className="md:hidden space-y-2.5">
                {(dashboardData.students || []).map((s: any) => {
                  const studentBatches = (dashboardData.batches || []).filter((b: any) =>
                    (s.batchIds || []).includes(b.id) || (b.studentIds || []).includes(s.userId)
                  );
                  return (
                    <div key={s.id} className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-[#171613] truncate">{s.name}</p>
                          <p className="font-mono text-[11px] text-[#7C4DEF] truncate">{s.loginId}</p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                            s.status === 'active'
                              ? 'bg-[#DCEDE2] text-[#065F46]'
                              : 'bg-[#FBE8E6] text-[#B42318]'
                          }`}
                        >
                          {s.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#625F58]">
                        Plan: {s.planDurationMonths || 3}m • Exp:{' '}
                        {s.planExpiryDate ? new Date(s.planExpiryDate).toLocaleDateString() : '-'}
                      </p>
                      {effectiveRole !== 'teacher' ? (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          {s.status === 'active' ? (
                            <button
                              type="button"
                              onClick={() => handleStudentLifecycle(s.id, 'suspend')}
                              className="px-2.5 py-1 rounded bg-[#FBE8E6] text-[#B42318] text-[10px] font-semibold cursor-pointer"
                            >
                              Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStudentLifecycle(s.id, 'reactivate')}
                              className="px-2.5 py-1 rounded bg-[#DCEDE2] text-[#065F46] text-[10px] font-semibold cursor-pointer"
                            >
                              Reactivate
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleStudentLifecycle(s.id, 'renew_plan', { renewMonths: 3 })}
                            className="px-2.5 py-1 rounded bg-[#E9DFFF] text-[#7C4DEF] text-[10px] font-semibold cursor-pointer"
                          >
                            +3M Renew
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setResetPasswordModal({
                                memberId: s.id,
                                name: s.name,
                                loginId: s.loginId,
                                role: 'student'
                              })
                            }
                            className="px-2.5 py-1 rounded bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#171613] dark:text-white text-[10px] font-semibold cursor-pointer"
                          >
                            Reset Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteStudent(s)}
                            className="px-2.5 py-1 rounded bg-[#FBE8E6] hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 text-[#B42318] dark:text-rose-300 text-[10px] font-semibold cursor-pointer inline-flex items-center gap-1"
                            title="Permanently Delete Student"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] font-semibold text-[#7C4DEF]">
                          Batch: {studentBatches.length > 0 ? studentBatches.map((b: any) => b.name).join(', ') : 'Assigned Batch'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5DACE] text-[10px] uppercase text-[#625F58]">
                      <th className="py-2 pr-3">Name</th>
                      <th className="py-2 pr-3">Institute Login ID</th>
                      <th className="py-2 pr-3">Plan & Expiry</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">
                        {effectiveRole === 'teacher' ? 'Assigned Batch' : 'Lifecycle Actions'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DACE]">
                    {(dashboardData.students || []).map((s: any) => (
                      <tr key={s.id}>
                        <td className="py-2.5 pr-3 font-semibold">{s.name}</td>
                        <td className="py-2.5 pr-3 font-mono text-[#7C4DEF]">{s.loginId}</td>
                        <td className="py-2.5 pr-3 text-[11px]">
                          {s.planDurationMonths || 3}m • Exp:{' '}
                          {s.planExpiryDate ? new Date(s.planExpiryDate).toLocaleDateString() : '-'}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              s.status === 'active'
                                ? 'bg-[#DCEDE2] text-[#065F46]'
                                : 'bg-[#FBE8E6] text-[#B42318]'
                            }`}
                          >
                            {s.status}
                          </span>
                        </td>
                        {effectiveRole !== 'teacher' ? (
                          <td className="py-2.5 flex items-center gap-1.5">
                            {s.status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => handleStudentLifecycle(s.id, 'suspend')}
                                className="px-2 py-1 rounded bg-[#FBE8E6] text-[#B42318] text-[10px] font-semibold cursor-pointer"
                              >
                                Suspend
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleStudentLifecycle(s.id, 'reactivate')}
                                className="px-2 py-1 rounded bg-[#DCEDE2] text-[#065F46] text-[10px] font-semibold cursor-pointer"
                              >
                                Reactivate
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                handleStudentLifecycle(s.id, 'renew_plan', { renewMonths: 3 })
                              }
                              className="px-2 py-1 rounded bg-[#E9DFFF] text-[#7C4DEF] text-[10px] font-semibold cursor-pointer"
                            >
                              +3M Renew
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setResetPasswordModal({
                                  memberId: s.id,
                                  name: s.name,
                                  loginId: s.loginId,
                                  role: 'student'
                                })
                              }
                              className="px-2 py-1 rounded bg-[#F0EFEC] dark:bg-[#2A2A2A] hover:bg-[#E5DACE] dark:hover:bg-[#333333] text-[#171613] dark:text-white text-[10px] font-semibold cursor-pointer transition-colors"
                            >
                              Reset Pass
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteStudent(s)}
                              className="px-2 py-1 rounded bg-[#FBE8E6] hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 text-[#B42318] dark:text-rose-300 text-[10px] font-semibold cursor-pointer transition-colors inline-flex items-center gap-1"
                              title="Permanently Delete Student"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </td>
                        ) : (
                          <td className="py-2.5 text-[11px] font-semibold text-[#7C4DEF]">
                            {(() => {
                              const studentBatches = (dashboardData.batches || []).filter((b: any) =>
                                (s.batchIds || []).includes(b.id) || (b.studentIds || []).includes(s.userId)
                              );
                              return studentBatches.length > 0
                                ? studentBatches.map((b: any) => b.name).join(', ')
                                : 'Assigned Batch';
                            })()}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TEACHERS */}
        {activeTab === 'teachers' && (
          <div className="space-y-6">
            <h2 className="text-lg font-bold">Faculty & Teacher Management</h2>
            {lastTeacherCredentials && (
              <div className="p-4 rounded-2xl bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/40 text-xs text-[#171613] dark:text-white">
                Teacher Login ID: <strong>{lastTeacherCredentials.loginId}</strong> | Password:{' '}
                <strong className="font-mono">{lastTeacherCredentials.password || lastTeacherCredentials.temporaryPassword || defaultTeacherPass}</strong>
              </div>
            )}
            <form
              onSubmit={handleAddTeacher}
              className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Teacher Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={tchName}
                    onChange={e => setTchName(e.target.value)}
                    placeholder="Dr. Rajesh Koothrappali"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Teacher Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={tchEmail}
                    onChange={e => setTchEmail(e.target.value)}
                    placeholder="faculty@institute.edu"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#252525] px-3 py-2 outline-none"
                  />
                </div>
              </div>

              {/* Assign Batches Section */}
              <div className="space-y-1.5 pt-1">
                <label className="block font-semibold uppercase text-[10px] text-[#625F58] dark:text-[#A19D95]">
                  Assign Batches to Teacher (Select one or multiple)
                </label>
                {(dashboardData.batches || []).length === 0 ? (
                  <p className="text-[11px] text-[#A8A499] italic">No batches created yet. You can assign batches later.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(dashboardData.batches || []).map((b: any) => {
                      const isSelected = tchBatchIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setTchBatchIds(tchBatchIds.filter(id => id !== b.id));
                            } else {
                              setTchBatchIds([...tchBatchIds, b.id]);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                              : 'bg-[#FFFCF7] dark:bg-[#252525] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95]'
                          }`}
                        >
                          <span>{isSelected ? '✓' : '+'}</span>
                          <span>{b.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Assign Subject Folders Section */}
              <div className="space-y-1.5 pt-1">
                <label className="block font-semibold uppercase text-[10px] text-[#625F58] dark:text-[#A19D95]">
                  Assign Subject Folders to Teacher (Notes will be strictly saved into these folders)
                </label>
                {(dashboardData.folders || []).length === 0 ? (
                  <p className="text-[11px] text-[#A8A499] italic">No folders created yet. Please create subject folders in Content Library first.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {(dashboardData.folders || []).map((f: any) => {
                      const isSelected = tchFolderIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              setTchFolderIds(tchFolderIds.filter(id => id !== f.id));
                            } else {
                              setTchFolderIds([...tchFolderIds, f.id]);
                            }
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer transition-all flex items-center gap-1.5 ${
                            isSelected
                              ? 'bg-[#DCEDE2] dark:bg-emerald-950/40 border-emerald-500 text-[#065F46] dark:text-emerald-300'
                              : 'bg-[#FFFCF7] dark:bg-[#252525] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95]'
                          }`}
                        >
                          <FolderIcon className="h-3 w-3" />
                          <span>{isSelected ? '✓' : '+'}</span>
                          <span>{f.name} ({f.subject || 'General'})</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E5DACE] dark:border-[#2E2E2E]">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white font-bold cursor-pointer transition-colors shadow-2xs"
                >
                  Add Teacher Account
                </button>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Temporary Password: <strong className="text-[#7C4DEF] dark:text-[#C3B1FF] font-mono">{defaultTeacherPass || 'Auto-generated secure random password'}</strong> (must change on 1st login)
                </p>
              </div>
            </form>

            <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Authorized Teachers ({(dashboardData.teachers || []).length})</h3>
              {(dashboardData.teachers || []).length === 0 ? (
                <p className="text-xs text-[#625F58] dark:text-[#A19D95]">No faculty members added yet.</p>
              ) : (
                <div className="space-y-2">
                  {(dashboardData.teachers || []).map((t: any) => (
                    <div
                      key={t.id}
                      className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#33312B] flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <p className="font-bold text-[#171613] dark:text-white">{t.name}</p>
                          <span className="font-mono text-[#7C4DEF] dark:text-[#C3B1FF] font-bold text-xs bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 px-2 py-0.5 rounded-md">
                            {t.loginId}
                          </span>
                        </div>
                        <a href={`mailto:${t.email}`} className="text-[11px] text-[#625F58] dark:text-[#A19D95] hover:text-[#7C4DEF] hover:underline" title={`Email ${t.email}`}>{t.email}</a>

                        {/* Assigned Batches and Folders Badges */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                            Batches:
                          </span>
                          {t.batchIds && t.batchIds.length > 0 ? (
                            t.batchIds.map((bId: string) => {
                              const b = (dashboardData.batches || []).find((bat: any) => bat.id === bId);
                              return (
                                <span
                                  key={bId}
                                  className="px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] text-[10px] font-semibold"
                                >
                                  {b?.name || bId}
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-[10px] text-[#A8A499] italic">None</span>
                          )}

                          <span className="text-[#E5DACE] dark:text-[#3B372F] mx-1">|</span>

                          <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                            Folders:
                          </span>
                          {t.folderIds && t.folderIds.length > 0 ? (
                            t.folderIds.map((fId: string) => {
                              const f = (dashboardData.folders || []).find((fld: any) => fld.id === fId);
                              return (
                                <span
                                  key={fId}
                                  className="px-2 py-0.5 rounded-md bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-300 text-[10px] font-semibold flex items-center gap-1"
                                >
                                  <FolderIcon className="h-2.5 w-2.5" />
                                  <span>{f?.name || fId}</span>
                                </span>
                              );
                            })
                          ) : (
                            <span className="text-[10px] text-[#A8A499] italic">None</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setAssignTeacherModal({
                              memberId: t.id,
                              name: t.name,
                              loginId: t.loginId,
                              batchIds: Array.isArray(t.batchIds) ? [...t.batchIds] : [],
                              folderIds: Array.isArray(t.folderIds) ? [...t.folderIds] : []
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#1E1E1E] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] border border-[#E5DACE] dark:border-[#3B372F] text-[#7C4DEF] dark:text-[#C3B1FF] text-[11px] font-bold cursor-pointer transition-colors shadow-2xs flex items-center gap-1.5"
                        >
                          <Layers className="h-3 w-3" />
                          <span>Assign Batches & Folders</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setResetPasswordModal({
                              memberId: t.id,
                              name: t.name,
                              loginId: t.loginId,
                              role: 'teacher'
                            })
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-[#FFFFFF] dark:bg-[#1E1E1E] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] border border-[#E5DACE] dark:border-[#3B372F] text-[#171613] dark:text-white text-[11px] font-semibold cursor-pointer transition-colors shadow-2xs"
                        >
                          Reset Pass
                        </button>
                        {effectiveRole !== 'teacher' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTeacher(t)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#FBE8E6] hover:bg-rose-200 dark:bg-rose-950/60 dark:hover:bg-rose-900/70 border border-rose-200 dark:border-rose-900/60 text-[#B42318] dark:text-rose-300 text-[11px] font-semibold cursor-pointer transition-colors shadow-2xs inline-flex items-center gap-1"
                            title="Permanently Delete Teacher"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: BATCHES */}
        {activeTab === 'batches' && (
          <div className="space-y-6">
            <h2 className="text-lg font-bold">
              {effectiveRole === 'teacher'
                ? 'My Assigned Batches (View Only)'
                : 'Batch Creation & Academic Organization'}
            </h2>
            {effectiveRole !== 'teacher' && (
              <form
                onSubmit={handleCreateBatch}
                className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs shadow-xs"
              >
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">Batch Name *</label>
                  <input
                    type="text"
                    required
                    value={batchName}
                    onChange={e => setBatchName(e.target.value)}
                    placeholder="JEE Target 2027 - Batch A"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Course / Subject
                  </label>
                  <input
                    type="text"
                    value={batchSubject}
                    onChange={e => setBatchSubject(e.target.value)}
                    placeholder="Physics, Chemistry & Maths"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white font-bold cursor-pointer transition-colors"
                  >
                    Create Batch
                  </button>
                </div>
              </form>
            )}

            {(dashboardData.batches || []).length === 0 ? (
              <EmptyStateCard
                icon={Layers}
                title="No Batches Created Yet"
                description="Create your first batch above (e.g., JEE Target 2027 or NEET Morning) to organize students, faculty, and timetables."
              />
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(dashboardData.batches || []).map((b: any) => {
                const enrolled = (b.studentIds || []).length;
                const threshold = b.effectiveMinStudents || b.minStudentsToActivate || 20;
                const isActive = b.status === 'active';
                const isForming = b.status === 'forming';
                const isArchived = b.status === 'archived';
                const progressPct = Math.min(100, Math.round((enrolled / threshold) * 100));
                const needed = Math.max(0, threshold - enrolled);

                return (
                  <div
                    key={b.id}
                    className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs shadow-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-[#171613] dark:text-white">{b.name}</span>
                          {isActive && (
                            <span className="px-2 py-0.5 rounded-full bg-[#DCEDE2] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 font-bold text-[10px] uppercase font-mono">
                              Active (Ready • {enrolled}/{threshold})
                            </span>
                          )}
                          {isForming && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold text-[10px] uppercase font-mono">
                              Forming ({enrolled}/{threshold} • {needed} needed)
                            </span>
                          )}
                          {isArchived && (
                            <span className="px-2 py-0.5 rounded-full bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 font-bold text-[10px] uppercase font-mono">
                              Archived
                            </span>
                          )}
                        </div>
                        <p className="text-[#625F58] dark:text-[#A19D95] mt-1">
                          {b.courseOrSubject}
                        </p>
                      </div>

                      {effectiveRole !== 'teacher' && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isForming && (
                            <button
                              type="button"
                              onClick={() => {
                                if (enrolled < threshold) {
                                  setErrorMsg(`Cannot activate batch "${b.name}". At least ${threshold} students are required (currently ${enrolled}/${threshold}, ${needed} more needed).`);
                                } else {
                                  handleToggleBatchStatus(b.id, 'active');
                                }
                              }}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                                enrolled >= threshold
                                  ? 'bg-[#7C4DEF] hover:bg-[#6839DC] text-white'
                                  : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700'
                              }`}
                            >
                              {enrolled >= threshold ? 'Activate Now' : `Needs ${needed} More`}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              handleToggleBatchStatus(b.id, b.status === 'archived' ? 'active' : 'archived')
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#F0EFEC] dark:bg-[#2A2A2A] hover:bg-[#E5DACE] dark:hover:bg-[#333333] text-[11px] font-semibold text-[#171613] dark:text-white cursor-pointer"
                          >
                            {b.status === 'archived' ? 'Restore' : 'Archive'}
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Progress Bar & Student Count */}
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#171613] dark:text-white">
                          Enrolled: <strong className="font-mono text-[#7C4DEF] dark:text-[#C3B1FF]">{enrolled}</strong> / {threshold} Students
                        </span>
                        <span className={`font-mono font-bold text-[10px] ${isActive ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>
                          {isActive ? '✓ Activation Met' : `${needed} more needed to activate`}
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-[#F0EFEC] dark:bg-[#2E2E2E] overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${isActive ? 'bg-emerald-500' : 'bg-[#7C4DEF]'}`}
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    </div>

                    {/* Read-Only Threshold Info (Configured Exclusively by Super Admin) */}
                    <div className="pt-2 border-t border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between text-[11px]">
                      <span className="text-[#625F58] dark:text-[#A19D95]">
                        Required Threshold: <strong className="font-mono text-[#171613] dark:text-white">{threshold} students</strong>
                      </span>
                      <span className="text-[10px] text-[#7C4DEF] font-mono font-medium">
                        Configured by Super Admin
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            )}
          </div>
        )}

        {/* TAB 5: CONTENT LIBRARY & SHARED CONTENT ENGINE */}
        {/* TAB 5: CONTENT LIBRARY & SHARED CONTENT ENGINE */}
    </>
  );
}
