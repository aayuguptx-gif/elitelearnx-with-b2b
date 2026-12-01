import React from 'react';
import {
  Users,
  GraduationCap,
  FileText,
  ClipboardList,
  Calendar,
  Plus,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  Trash2,
  ShieldCheck,
  Award,
  Loader2,
  X,
  Copy,
  ChevronUp,
  ChevronDown,
  Check,
  Folder as FolderIcon,
  Edit3,
  Trophy
} from 'lucide-react';
import { hexToRgba } from '../../../utils/brandTheme';
import { type InstitutePortalContext } from '../portalTypes';


export default function InstituteTestMakerTab({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    dashboardData,
    activeTab,
    setActiveTab,
    examTitle,
    setExamTitle,
    examInstructions,
    setExamInstructions,
    examSubject,
    setExamSubject,
    examTopic,
    setExamTopic,
    examRoomType,
    setExamRoomType,
    examCreationMode,
    setExamCreationMode,
    examQuestionCount,
    setExamQuestionCount,
    examMarksPerQuestion,
    setExamMarksPerQuestion,
    examNegativeMarksPerQuestion,
    setExamNegativeMarksPerQuestion,
    examFolderId,
    setExamFolderId,
    examSelectedNoteIds,
    setExamSelectedNoteIds,
    examQuestions,
    setExamQuestions,
    examIsGeneratingAi,
    examIsPublishing,
    examPublishError,
    setExamPublishError,
    examPublishedRoom,
    setExamPublishedRoom,
    examBatchIds,
    setExamBatchIds,
    examStartAt,
    setExamStartAt,
    examDurationMins,
    setExamDurationMins,
    isDeletingExamId,
    roomCodeCopied,
    setRoomCodeCopied,
    getBatchStudentCount,
    themePrimary,
    contrastText,
    brandGradient,
    brandGradientSecondary,
    brand3DHeroCard,
    brand3DBtn,
    brand3DBtnSm,
    brandBadge,
    notifySuccess,
    handleCreateExam,
    handleGenerateAiPreview,
    handleAddManualQuestion,
    handleUpdateQuestion,
    handleUpdateOption,
    handleDeleteQuestion,
    handleMoveQuestion,
    handleLoadExamReport,
    handleDeleteExam
  } = ctx;

  return (
    <>
        {activeTab === 'test_maker' && (
          <div className="space-y-7">
            {/* 3D ELEGANT HEADER HERO CARD */}
            <div
              className="relative overflow-hidden p-6 sm:p-7 rounded-3xl bg-gradient-to-br from-white via-[#FCFAF7] to-[#FAF8F5] dark:from-[#1E1E1E] dark:via-[#181818] dark:to-[#141414] border border-[#E8DFD5] dark:border-[#2E2E2E] transition-all"
              style={brand3DHeroCard}
            >
              <div
                className="absolute top-0 right-0 w-96 h-96 rounded-full blur-3xl pointer-events-none -mr-24 -mt-24 opacity-25"
                style={{ background: brandGradient }}
              />
              <div className="absolute bottom-0 left-1/3 w-64 h-64 bg-amber-200/10 rounded-full blur-2xl pointer-events-none" />

              <div className="relative z-10 flex flex-wrap items-center justify-between gap-5">
                <div className="flex items-center gap-4">
                  {/* 3D Embossed Icon Emblem */}
                  <div
                    className="w-14 h-14 rounded-2xl p-[2px] flex items-center justify-center shrink-0 transition-all"
                    style={{
                      background: brandGradient,
                      boxShadow: `0 10px 22px ${hexToRgba(themePrimary, 0.38)}, inset 0 1px 1px rgba(255,255,255,0.45)`
                    }}
                  >
                    <div
                      className="w-full h-full rounded-[14px] flex items-center justify-center shadow-[inset_0_2px_4px_rgba(0,0,0,0.2)]"
                      style={{ background: brandGradientSecondary }}
                    >
                      <GraduationCap className="h-7 w-7 text-white drop-shadow-md" />
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[#171613] dark:text-[#F3F1EC]">
                        Institute Test Maker
                      </h2>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-white shadow-xs"
                        style={{ background: brandGradient, color: contrastText }}
                      >
                        AI Exam Engine 3.0
                      </span>
                    </div>
                    <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-1 font-medium max-w-2xl">
                      Craft instant or scheduled exams from authorized Institute Study Notes or manual MCQs with participant shuffling & strict 10-minute late entry.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 flex-wrap">
                  <div
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-white/95 dark:bg-[#252525] border shadow-xs backdrop-blur-sm"
                    style={{ borderColor: hexToRgba(themePrimary, 0.25), color: themePrimary }}
                  >
                    <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: themePrimary }} />
                    {examRoomType === 'instant' ? '⚡ Instant Test' : '🕒 Scheduled Test'}
                  </div>
                  <div className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 shadow-[0_4px_12px_rgba(16,185,129,0.08)]">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Strict 10-Min Entry
                  </div>
                </div>
              </div>
            </div>

            {/* PUBLISHED EXAM BANNER (If newly published) */}
            {examPublishedRoom && (
              <div id="published-exam-banner" className="relative overflow-hidden p-6 rounded-3xl bg-gradient-to-br from-[#E6F7EC] via-white to-[#DCEDE2] dark:from-emerald-950/40 dark:via-[#1A1A1A] dark:to-emerald-950/30 border border-emerald-300/80 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200 space-y-4 shadow-[0_12px_30px_-10px_rgba(16,185,129,0.22)] scroll-mt-6 animate-fadeIn">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                      <CheckCircle2 className="h-3 w-3" />
                      Exam Published Successfully
                    </div>
                    <h3 className="text-lg font-extrabold text-emerald-950 dark:text-emerald-200 pt-1">{examPublishedRoom.title}</h3>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300 font-medium">
                      Assigned to {examPublishedRoom.batchIds?.length || 0} batch(es) •{' '}
                      {examPublishedRoom.actualQuestionCount} MCQs •{' '}
                      {examPublishedRoom.durationMinutes} mins
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamPublishedRoom(null)}
                    className="p-1.5 rounded-xl text-emerald-700 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-white hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 cursor-pointer transition-all"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-2 bg-white dark:bg-[#1E1E1E] px-3.5 py-2 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-xs font-mono font-bold text-emerald-900 dark:text-emerald-200 shadow-xs">
                    <span className="text-neutral-500 font-sans text-[11px] uppercase tracking-wider font-semibold">Room Code:</span>
                    <span className="tracking-widest font-black" style={{ color: themePrimary }}>{examPublishedRoom.roomCode}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(examPublishedRoom.roomCode);
                        setRoomCodeCopied(true);
                        setTimeout(() => setRoomCodeCopied(false), 2000);
                      }}
                      className="p-1 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 rounded-lg cursor-pointer text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-emerald-100 transition-all"
                      title="Copy Room Code"
                    >
                      {roomCodeCopied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {examPublishedRoom.joiningUrl && (
                    <div className="flex items-center gap-2 bg-white dark:bg-[#1E1E1E] px-3.5 py-2 rounded-2xl border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 shadow-xs">
                      <span className="truncate max-w-xs font-medium text-neutral-600 dark:text-neutral-300">{examPublishedRoom.joiningUrl}</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(examPublishedRoom.joiningUrl);
                          notifySuccess('Direct invitation link copied to clipboard!');
                        }}
                        className="p-1 hover:bg-emerald-50 dark:hover:bg-emerald-900/40 rounded-lg cursor-pointer text-emerald-700 dark:text-emerald-300 hover:text-emerald-900 dark:hover:text-emerald-100 transition-all"
                        title="Copy Joining URL"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      handleLoadExamReport(examPublishedRoom.id);
                      setActiveTab('reports');
                    }}
                    className="px-4 py-2 rounded-2xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs cursor-pointer shadow-[0_6px_16px_rgba(16,185,129,0.3),inset_0_1px_0_rgba(255,255,255,0.3)] ml-auto active:translate-y-0.5 transition-all"
                  >
                    View Report & Leaderboard →
                  </button>
                </div>
              </div>
            )}

            {/* TEST MAKER 3D CREATION CARD */}
            <form
              onSubmit={handleCreateExam}
              className="p-6 sm:p-8 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#E8DFD5] dark:border-[#2E2E2E] shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)] space-y-7 text-xs"
            >
              {/* 3D SEGMENTED CREATION MODE SWITCHER */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider block" style={{ color: themePrimary }}>
                    Step 1 • Choose Mode
                  </span>
                  <h3 className="text-sm font-extrabold text-[#171613] dark:text-[#F3F1EC]">Question Generation Method</h3>
                </div>

                <div className="inline-flex p-1.5 rounded-2xl bg-[#F3EFE9] dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#383838] shadow-[inset_0_2px_5px_rgba(0,0,0,0.06)] gap-1.5 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setExamCreationMode('notes')}
                    style={examCreationMode === 'notes' ? brand3DBtnSm : {}}
                    className={`px-4 py-2 rounded-xl font-bold text-xs cursor-pointer transition-all flex items-center gap-2 ${
                      examCreationMode === 'notes'
                        ? 'text-white'
                        : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#303030] font-semibold'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Generate from Notes (AI)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setExamCreationMode('manual')}
                    style={examCreationMode === 'manual' ? brand3DBtnSm : {}}
                    className={`px-4 py-2 rounded-xl font-bold text-xs cursor-pointer transition-all flex items-center gap-2 ${
                      examCreationMode === 'manual'
                        ? 'text-white'
                        : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-white/60 dark:hover:bg-[#303030] font-semibold'
                    }`}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span>Manual Question Builder</span>
                  </button>
                </div>
              </div>

              {/* CORE METADATA FIELDS (3D SLEEK RECESSED INPUTS) */}
              <div className="space-y-4">
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-4 rounded-full" style={{ backgroundColor: themePrimary }} />
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#625F58] dark:text-[#A19D95]">
                    Step 2 • Exam Specifications
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                        Exam Title *
                      </label>
                      {!examTitle.trim() && (
                        <span
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                          style={brandBadge(0.1)}
                        >
                          Auto-generated from Subject/Topic if left blank
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      value={examTitle}
                      onChange={e => setExamTitle(e.target.value)}
                      placeholder="e.g. Unit 4 Physics & Thermodynamics Comprehensive Exam"
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold placeholder:text-[#A8A499] shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                      Test Mode (Instant vs Scheduled)
                    </label>
                    <div className="relative">
                      <select
                        value={examRoomType}
                        onChange={e => setExamRoomType(e.target.value as any)}
                        className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all appearance-none cursor-pointer"
                      >
                        <option value="scheduled">Scheduled Test (Waiting Lobby + Auto-Start)</option>
                        <option value="instant">Instant Test (Starts Immediately)</option>
                      </select>
                      <ChevronDown className="h-4 w-4 text-neutral-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                      Subject
                    </label>
                    <input
                      type="text"
                      value={examSubject}
                      onChange={e => setExamSubject(e.target.value)}
                      placeholder="e.g. Physics"
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold placeholder:text-[#A8A499] shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                      Topic
                    </label>
                    <input
                      type="text"
                      value={examTopic}
                      onChange={e => setExamTopic(e.target.value)}
                      placeholder="e.g. Thermodynamics & Heat Transfer"
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-semibold placeholder:text-[#A8A499] shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                      Exam Duration (Minutes) *
                    </label>
                    <div className="relative">
                      <input
                        type="number"
                        min={5}
                        max={240}
                        required
                        value={examDurationMins}
                        onChange={e => setExamDurationMins(Number(e.target.value))}
                        className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] px-4 py-2.5 text-xs text-[#171613] dark:text-white font-bold shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all pr-12"
                      />
                      <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase tracking-wider text-[#A8A499]">
                        Mins
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3D METRICS DECK: TIMING & MARKS CONFIGURATION */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 p-5 rounded-3xl bg-gradient-to-br from-[#FAF8F5] via-white to-[#FAF8F5] dark:from-[#1E1E1E] dark:via-[#1A1A1A] dark:to-[#161616] border border-[#E4DCCE] dark:border-[#2E2E2E] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.04)]">
                {examRoomType === 'scheduled' ? (
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242424] border border-[#E8DFD5] dark:border-[#333333] shadow-xs flex flex-col justify-between">
                    <label className="font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5 mb-1.5">
                      <Calendar className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                      Scheduled Start *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={examStartAt}
                      onChange={e => setExamStartAt(e.target.value)}
                      className="w-full rounded-xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#1E1E1E] text-[#171613] dark:text-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-[#7C4DEF] focus:bg-white dark:focus:bg-[#2A2A2A] transition-all"
                    />
                    <span className="text-[9px] text-[#A8A499] mt-1 block">Max 10 days in advance</span>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242424] border border-[#E8DFD5] dark:border-[#333333] shadow-xs flex flex-col justify-between">
                    <div>
                      <label className="font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5 mb-1">
                        <Clock className="h-3.5 w-3.5 text-amber-500" />
                        Start Timing
                      </label>
                      <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] leading-relaxed">
                        Starts immediately upon creation. Students can join during the active duration.
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded-lg self-start mt-2">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                      Live Mode Ready
                    </span>
                  </div>
                )}

                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242424] border border-[#E8DFD5] dark:border-[#333333] shadow-xs flex flex-col justify-between">
                  <label className="font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5 mb-1.5">
                    <Award className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                    Marks Per Question
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={examMarksPerQuestion}
                      onChange={e => setExamMarksPerQuestion(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#1E1E1E] text-[#171613] dark:text-white px-3 py-2 text-xs font-bold outline-none focus:border-[#7C4DEF] focus:bg-white dark:focus:bg-[#2A2A2A] text-center shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
                    />
                  </div>
                  <span className="text-[9px] text-[#A8A499] mt-1 block text-center">Score credited per correct MCQ</span>
                </div>

                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#242424] border border-[#E8DFD5] dark:border-[#333333] shadow-xs flex flex-col justify-between">
                  <label className="font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] flex items-center gap-1.5 mb-1.5">
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500" />
                    Negative Marks
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={examNegativeMarksPerQuestion}
                      onChange={e => setExamNegativeMarksPerQuestion(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#1E1E1E] px-3 py-2 text-xs font-bold outline-none focus:border-rose-400 focus:bg-white dark:focus:bg-[#2A2A2A] text-center text-rose-600 shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
                    />
                  </div>
                  <span className="text-[9px] text-rose-400 mt-1 block text-center font-medium">Deducted per incorrect MCQ</span>
                </div>

                {/* 3D HOLOGRAPHIC TOTAL MARKS STAT CARD (DYNAMIC BRANDING) */}
                <div
                  className="relative overflow-hidden p-4 rounded-2xl text-white text-center flex flex-col justify-center items-center transition-all"
                  style={{
                    background: brandGradient,
                    color: contrastText,
                    boxShadow: `0 10px 24px ${hexToRgba(themePrimary, 0.38)}, inset 0 1px 1px rgba(255,255,255,0.4)`
                  }}
                >
                  <div className="absolute -top-6 -right-6 w-20 h-20 bg-white/10 rounded-full blur-xl pointer-events-none" />
                  <div className="text-[10px] uppercase font-black tracking-widest opacity-90 flex items-center gap-1 mb-0.5">
                    <Trophy className="h-3 w-3 text-amber-300 drop-shadow-sm" />
                    Total Marks Calculation
                  </div>
                  <div className="text-2xl font-black tracking-tight drop-shadow-sm">
                    {(examQuestions.length || examQuestionCount) * examMarksPerQuestion}
                    <span className="text-xs font-semibold opacity-90 ml-1">Marks</span>
                  </div>
                  <p className="text-[10px] opacity-80 font-medium mt-0.5">
                    {examQuestions.length || examQuestionCount} Questions × {examMarksPerQuestion} Mark(s)
                  </p>
                </div>
              </div>

              {/* TEST INSTRUCTIONS */}
              <div>
                <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                  Test Instructions for Students
                </label>
                <textarea
                  rows={2}
                  value={examInstructions}
                  onChange={e => setExamInstructions(e.target.value)}
                  placeholder="Instructions displayed in the waiting lobby and test header..."
                  className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] p-3 text-xs text-[#171613] dark:text-white font-medium shadow-[inset_0_1px_3px_rgba(0,0,0,0.04)] focus:bg-white dark:focus:bg-[#2A2A2A] focus:border-[#7C4DEF] outline-none transition-all leading-relaxed"
                />
              </div>

              {/* AI MODE: STUDY NOTES SELECTION & 3D INTERACTIVE CARDS */}
              {examCreationMode === 'notes' && (
                <div className="p-6 rounded-3xl bg-gradient-to-br from-[#FAF8F5] via-white to-[#FAF8F5] dark:from-[#1E1E1E] dark:via-[#1A1A1A] dark:to-[#161616] border border-[#E4DCCE] dark:border-[#2E2E2E] shadow-[0_8px_24px_-8px_rgba(0,0,0,0.04)] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-black text-sm text-[#171613] dark:text-[#F3F1EC]">
                          Select Authorized Institute Study Notes
                        </h3>
                        <span
                          className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase"
                          style={brandBadge(0.12)}
                        >
                          Institute Library
                        </span>
                      </div>
                      <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                        Select at least 2 study notes to generate rich multi-concept test questions.
                      </p>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      <div className="flex items-center gap-2 bg-white dark:bg-[#252525] px-3 py-1.5 rounded-xl border border-[#DFD6C9] dark:border-[#383838] shadow-xs">
                        <label className="font-bold text-[11px] text-[#625F58] dark:text-[#A19D95]">Questions:</label>
                        <select
                          value={examQuestionCount}
                          onChange={e => setExamQuestionCount(Number(e.target.value) as any)}
                          className="bg-transparent font-bold text-xs text-[#171613] dark:text-white outline-none cursor-pointer"
                        >
                          <option value={25}>Exactly 25 MCQs</option>
                          <option value={50}>Exactly 50 MCQs</option>
                        </select>
                      </div>

                      {/* 3D GLOSSY AI GENERATE BUTTON (DYNAMIC BRANDING) */}
                      <button
                        type="button"
                        onClick={handleGenerateAiPreview}
                        disabled={
                          examIsGeneratingAi || (examSelectedNoteIds.length < 2 && !examFolderId)
                        }
                        style={brand3DBtnSm}
                        className="px-5 py-2.5 rounded-xl font-extrabold text-xs cursor-pointer disabled:opacity-40 flex items-center gap-2 active:translate-y-0.5 transition-all"
                      >
                        {examIsGeneratingAi ? (
                          <>
                            <RefreshCw className="h-4 w-4 animate-spin text-white" />
                            <span>Generating {examQuestionCount} MCQs...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4 opacity-90" />
                            <span>Generate Questions Preview</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* FOLDER OPTION */}
                  <div className="flex items-center gap-3 p-3 rounded-2xl bg-white dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#383838] shadow-xs">
                    <FolderIcon className="h-4 w-4 shrink-0" style={{ color: themePrimary }} />
                    <label className="text-[11px] font-bold text-[#625F58] dark:text-[#A19D95] shrink-0">
                      Or Source by Folder:
                    </label>
                    <select
                      value={examFolderId}
                      onChange={e => {
                        const nextFId = e.target.value;
                        setExamFolderId(nextFId);
                        if (nextFId) {
                          const inFolderNotes = (dashboardData.masterContents || [])
                            .filter(
                              (c: any) =>
                                c.status !== 'archived' &&
                                (c.contentType === 'note' ||
                                  c.contentType === 'handwritten' ||
                                  (c.contentType as string) === 'notes') &&
                                c.folderId === nextFId
                            )
                            .map((c: any) => c.id);
                          if (inFolderNotes.length > 0) {
                            setExamSelectedNoteIds(inFolderNotes);
                          }
                        }
                      }}
                      className="flex-1 rounded-xl border border-[#DFD6C9] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#1E1E1E] px-3 py-1.5 text-xs text-[#171613] dark:text-white font-semibold outline-none focus:border-[#7C4DEF] focus:bg-white dark:focus:bg-[#2A2A2A] cursor-pointer"
                    >
                      <option value="">-- No Folder Selected --</option>
                      {(dashboardData.folders || []).map((f: any) => {
                        const noteCount = (dashboardData.masterContents || []).filter(
                          (c: any) =>
                            c.status !== 'archived' &&
                            (c.contentType === 'note' ||
                              c.contentType === 'handwritten' ||
                              (c.contentType as string) === 'notes') &&
                            c.folderId === f.id
                        ).length;
                        return (
                          <option key={f.id} value={f.id}>
                            📁 {f.name} ({noteCount} note{noteCount === 1 ? '' : 's'})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  {/* STUDY NOTES CHECKLIST (3D MODERN CARDS WITH DYNAMIC BRANDING) */}
                  {(() => {
                    const libraryNotes = (dashboardData.masterContents || []).filter(
                      (c: any) =>
                        c.status !== 'archived' &&
                        (c.contentType === 'note' ||
                          c.contentType === 'handwritten' ||
                          (c.contentType as string) === 'notes')
                    );

                    const seenNoteIds = new Set<string>();
                    const allNotes = libraryNotes
                      .filter((n: any) => {
                        if (!n.id || seenNoteIds.has(n.id)) return false;
                        seenNoteIds.add(n.id);
                        return true;
                      })
                      .map((n: any) => ({
                        id: n.id,
                        title: n.title,
                        subject: n.subject || 'General',
                        topic: n.topic || '',
                        folderId: n.folderId,
                        version: n.version || 1,
                        source: 'Library'
                      }));

                    const folderNoteIds = examFolderId
                      ? allNotes.filter(n => n.folderId === examFolderId).map(n => n.id)
                      : [];

                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#625F58] dark:text-[#A19D95]">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[#171613] dark:text-[#F3F1EC]">
                              Authorized Study Notes ({examSelectedNoteIds.length} of {allNotes.length} selected):
                            </span>
                            {examSelectedNoteIds.length < 2 && !examFolderId && (
                              <span className="text-[#B42318] dark:text-rose-400 font-bold bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 px-2 py-0.5 rounded-full text-[10px]">
                                (Select at least 2 notes)
                              </span>
                            )}
                          </div>

                          {allNotes.length > 0 && (
                            <div className="flex items-center gap-3">
                              {examFolderId && folderNoteIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExamSelectedNoteIds(prev =>
                                      Array.from(new Set([...prev, ...folderNoteIds]))
                                    )
                                  }
                                  style={{ color: themePrimary }}
                                  className="text-[11px] hover:underline font-bold cursor-pointer"
                                >
                                  Select all in folder ({folderNoteIds.length})
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setExamSelectedNoteIds(allNotes.map(n => n.id))}
                                style={{ color: themePrimary }}
                                className="text-[11px] hover:underline font-bold cursor-pointer"
                              >
                                Select all ({allNotes.length})
                              </button>
                              {examSelectedNoteIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => setExamSelectedNoteIds([])}
                                  className="text-[11px] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:underline cursor-pointer"
                                >
                                  Clear selection
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {allNotes.length === 0 ? (
                          <div className="p-8 text-center rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-3 shadow-xs">
                            <FileText className="h-9 w-9 text-[#A8A499] mx-auto" />
                            <p className="text-xs text-[#625F58] dark:text-[#A19D95] font-medium">
                              No study notes found in this institute library yet.
                            </p>
                            <button
                              type="button"
                              onClick={() => setActiveTab('library')}
                              style={brand3DBtnSm}
                              className="px-4 py-2 rounded-xl text-white font-bold text-xs cursor-pointer inline-flex items-center gap-1.5"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Go to Content Library to Create Study Notes</span>
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto p-3 rounded-2xl bg-[#F6F3EE]/60 dark:bg-[#181818] border border-[#DFD6C9] dark:border-[#2E2E2E]">
                            {allNotes.map((note: any) => {
                              const checked = examSelectedNoteIds.includes(note.id);
                              const noteFolder = (dashboardData.folders || []).find(
                                (f: any) => f.id === note.folderId
                              );

                              return (
                                <label
                                  key={note.id}
                                  style={
                                    checked
                                      ? {
                                          borderColor: themePrimary,
                                          background: `linear-gradient(135deg, ${hexToRgba(themePrimary, 0.15)} 0%, rgba(30,30,30,0.8) 100%)`,
                                          boxShadow: `0 8px 20px ${hexToRgba(themePrimary, 0.25)}, inset 0 0 0 1px ${themePrimary}`
                                        }
                                      : {}
                                  }
                                  className={`relative p-3.5 rounded-2xl border text-xs cursor-pointer flex items-start gap-3 transition-all duration-200 select-none ${
                                    checked
                                      ? 'text-[#171613] dark:text-white -translate-y-0.5'
                                      : 'bg-white dark:bg-[#222222] border-[#E0D5C7] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95] hover:border-[#7C4DEF]/50 hover:shadow-[0_6px_16px_rgba(0,0,0,0.04)] hover:-translate-y-0.5'
                                  }`}
                                >
                                  {/* 3D Checkbox Indicator */}
                                  <div className="mt-0.5 shrink-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        setExamSelectedNoteIds(prev =>
                                          checked
                                            ? prev.filter(id => id !== note.id)
                                            : [...prev, note.id]
                                        )
                                      }
                                      className="sr-only"
                                    />
                                    <div
                                      style={
                                        checked
                                          ? {
                                              background: brandGradient,
                                              color: contrastText,
                                              boxShadow: `0 2px 8px ${hexToRgba(themePrimary, 0.4)}, inset 0 1px 0 rgba(255,255,255,0.4)`
                                            }
                                          : {}
                                      }
                                      className={`w-5 h-5 rounded-lg flex items-center justify-center transition-all ${
                                        checked
                                          ? 'text-white'
                                          : 'border-2 border-[#DFD6C9] dark:border-[#444444] bg-[#FAF8F5] dark:bg-[#1E1E1E]'
                                      }`}
                                    >
                                      {checked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                                    </div>
                                  </div>

                                  <div className="min-w-0 flex-1 space-y-1">
                                    <p className="font-extrabold truncate text-[#171613] dark:text-[#F3F1EC] text-xs">
                                      {note.title}
                                    </p>
                                    <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                      <span className="text-[#625F58] dark:text-[#A19D95] font-medium">{note.subject || 'General'}</span>
                                      {noteFolder ? (
                                        <span
                                          className="px-1.5 py-0.5 rounded-md font-bold text-[9px]"
                                          style={brandBadge(0.12)}
                                        >
                                          📁 {noteFolder.name}
                                        </span>
                                      ) : (
                                        <span className="px-1.5 py-0.5 rounded-md bg-gray-100 dark:bg-zinc-800 text-gray-500 dark:text-zinc-400 font-medium text-[9px]">
                                          Unfiled
                                        </span>
                                      )}
                                      <span
                                        className="px-1.5 py-0.5 rounded-md font-bold text-[9px]"
                                        style={brandBadge(0.15)}
                                      >
                                        Library Note
                                      </span>
                                    </div>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* MANUAL MODE: ADD QUESTION BUTTON */}
              {examCreationMode === 'manual' && (
                <div className="flex items-center justify-between p-5 rounded-2xl bg-gradient-to-br from-[#FAF8F5] via-white to-[#FAF8F5] dark:from-[#1E1E1E] dark:via-[#1A1A1A] dark:to-[#161616] border border-[#E4DCCE] dark:border-[#2E2E2E] shadow-xs">
                  <div>
                    <h3 className="font-extrabold text-sm text-[#171613] dark:text-[#F3F1EC]">Manual Question Builder</h3>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                      Add, edit, and arrange questions with options and explanations manually.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddManualQuestion}
                    style={brand3DBtnSm}
                    className="px-4 py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer flex items-center gap-2 active:translate-y-0.5 transition-all"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Question</span>
                  </button>
                </div>
              )}

              {/* INTERACTIVE QUESTION REVIEW & REORDER LIST (3D QUESTIONS) */}
              {examQuestions.length > 0 && (
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h3 className="font-black text-sm text-[#171613] dark:text-[#F3F1EC]">
                        Review & Edit Questions
                      </h3>
                      <span
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-black text-white shadow-xs"
                        style={{ background: brandGradient, color: contrastText }}
                      >
                        {examQuestions.length} Ready
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {examCreationMode === 'manual' && (
                        <button
                          type="button"
                          onClick={handleAddManualQuestion}
                          className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1E1E1E] hover:bg-[#FAF8F5] dark:hover:bg-[#252525] border border-[#DFD6C9] dark:border-[#383838] text-xs font-bold text-[#171613] dark:text-white cursor-pointer shadow-xs"
                        >
                          + Add Another Question
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExamQuestions([])}
                        className="px-3 py-1.5 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold cursor-pointer transition-all"
                      >
                        Clear All Questions
                      </button>
                    </div>
                  </div>

                  <div className="space-y-3.5 max-h-[460px] overflow-y-auto pr-1">
                    {examQuestions.map((q: any, idx: number) => (
                      <div
                        key={q.questionId || idx}
                        className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#222222] border border-[#DFD6C9] dark:border-[#333333] space-y-3.5 shadow-[0_4px_16px_-4px_rgba(0,0,0,0.04)] hover:border-[#7C4DEF]/50 transition-all"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span
                            className="w-8 h-8 rounded-xl text-white flex items-center justify-center font-black text-xs shrink-0 shadow-xs"
                            style={{ background: brandGradient, color: contrastText }}
                          >
                            Q{idx + 1}
                          </span>
                          <input
                            type="text"
                            value={q.question}
                            onChange={e =>
                              handleUpdateQuestion(idx, { question: e.target.value })
                            }
                            placeholder="Question prompt..."
                            className="flex-1 rounded-xl border border-[#DFD6C9] bg-[#FAF8F5] px-3.5 py-2 text-xs font-semibold outline-none focus:border-[#7C4DEF] focus:bg-white transition-all shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
                          />
                          <div className="flex items-center gap-1 shrink-0 bg-[#F4EFEA] p-1 rounded-xl border border-[#E0D5C7]">
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(idx, 'up')}
                              disabled={idx === 0}
                              className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer text-[#625F58]"
                              title="Move Question Up"
                            >
                              <ChevronUp className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveQuestion(idx, 'down')}
                              disabled={idx === examQuestions.length - 1}
                              className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer text-[#625F58]"
                              title="Move Question Down"
                            >
                              <ChevronDown className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteQuestion(idx)}
                              className="p-1.5 rounded-lg hover:bg-rose-100 text-rose-600 cursor-pointer transition-all"
                              title="Delete Question"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>

                        {/* OPTIONS */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pl-0 sm:pl-11">
                          {(q.options || []).map((opt: any, optIdx: number) => {
                            const optKey = String(opt?.optionKey || (optIdx + 1));
                            const optText = typeof opt === 'string' ? opt : (opt?.text ?? '');
                            const isCorrect =
                              String(q.correctOptionKey) === optKey ||
                              (typeof q.correctAnswerIndex === 'number' && q.correctAnswerIndex === optIdx);

                            return (
                              <div
                                key={optKey}
                                style={
                                  isCorrect
                                    ? {
                                        borderColor: themePrimary,
                                        background: `linear-gradient(90deg, ${hexToRgba(themePrimary, 0.08)} 0%, #FFFFFF 100%)`,
                                        boxShadow: `0 4px 12px ${hexToRgba(themePrimary, 0.15)}`
                                      }
                                    : {}
                                }
                                className={`flex items-center gap-2.5 p-2.5 rounded-xl border transition-all ${
                                  isCorrect
                                    ? 'ring-1'
                                    : 'border-[#DFD6C9] bg-[#FAF8F5] hover:border-[#7C4DEF]/40 hover:bg-white'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`correct_${q.questionId || idx}`}
                                  checked={isCorrect}
                                  onChange={() =>
                                    handleUpdateQuestion(idx, {
                                      correctOptionKey: optKey,
                                      correctAnswerIndex: optIdx
                                    })
                                  }
                                  title="Mark as Correct Option"
                                  className="cursor-pointer shrink-0 h-4 w-4"
                                  style={{ accentColor: themePrimary }}
                                />
                                <span
                                  style={
                                    isCorrect
                                      ? { background: brandGradient, color: contrastText }
                                      : {}
                                  }
                                  className={`h-6 min-w-6 px-1.5 rounded-lg flex items-center justify-center text-[10px] font-black shrink-0 ${
                                    isCorrect
                                      ? 'shadow-xs'
                                      : 'bg-[#EAE4DC] text-[#625F58]'
                                  }`}
                                >
                                  {optKey}
                                </span>
                                <input
                                  type="text"
                                  value={optText}
                                  onChange={e =>
                                    handleUpdateOption(idx, optKey, e.target.value)
                                  }
                                  placeholder={`Option ${optKey}`}
                                  className="flex-1 text-xs outline-none bg-transparent font-semibold text-[#171613]"
                                />
                              </div>
                            );
                          })}
                        </div>

                        {/* EXPLANATION */}
                        <div className="pl-0 sm:pl-11">
                          <input
                            type="text"
                            value={q.explanation || ''}
                            onChange={e =>
                              handleUpdateQuestion(idx, { explanation: e.target.value })
                            }
                            placeholder="Explanation / Solution rationale (shown after result release)..."
                            className="w-full rounded-xl border border-[#DFD6C9] bg-[#FAF8F5] px-3 py-1.5 text-[11px] text-[#625F58] outline-none focus:border-[#7C4DEF] focus:bg-white"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* BATCH ASSIGNMENT (3D CHIPS WITH DYNAMIC BRANDING) */}
              <div className="space-y-3 pt-3 border-t border-[#F0EAE1]">
                <div className="flex items-center justify-between">
                  <label className="font-extrabold uppercase tracking-wider text-[10px] text-[#171613] flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                    Assign to Batches * (Select one or multiple)
                  </label>
                  <span className="text-[10px] text-[#A8A499] font-medium">
                    Only active batches receive this exam
                  </span>
                </div>

                <div className="flex flex-wrap gap-2.5 p-4 rounded-2xl border border-[#DFD6C9] bg-[#FAF8F5]/80 shadow-[inset_0_1px_3px_rgba(0,0,0,0.03)]">
                  {(dashboardData.batches || [])
                    .filter((b: any) => b.status === 'active')
                    .map((b: any) => {
                      const checked = examBatchIds.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() =>
                            setExamBatchIds(prev =>
                              checked ? prev.filter(id => id !== b.id) : [...prev, b.id]
                            )
                          }
                          style={checked ? brand3DBtnSm : {}}
                          className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all duration-200 flex items-center gap-2 ${
                            checked
                              ? 'text-white scale-[1.02]'
                              : 'bg-white border border-[#DFD6C9] text-[#625F58] hover:border-[#7C4DEF]/50 hover:bg-white hover:shadow-xs'
                          }`}
                        >
                          <span>{b.name}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                              checked ? 'bg-white/20 text-white' : 'bg-[#EAE4DC] text-[#625F58]'
                            }`}
                          >
                            {getBatchStudentCount(b)} {getBatchStudentCount(b) === 1 ? 'student' : 'students'}
                          </span>
                        </button>
                      );
                    })}
                </div>
                {examBatchIds.length === 0 && (
                  <p className="text-[11px] text-[#B42318] font-bold flex items-center gap-1">
                    <AlertCircle className="h-3.5 w-3.5" />
                    Please select at least one batch to assign this exam.
                  </p>
                )}
              </div>

              {/* PUBLISH SUBMIT BUTTON & ERROR BANNER */}
              {examPublishError && (
                <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                    <span className="font-bold">{examPublishError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExamPublishError('')}
                    className="text-rose-600 hover:text-black text-xs font-bold p-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
              )}

              {/* 3D ACTION FOOTER */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#F0EAE1]">
                <div className="flex items-center gap-2 text-xs text-[#625F58]">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>
                    {examRoomType === 'scheduled'
                      ? 'Lobby will open before start time. Entry closes strictly after first 10 minutes.'
                      : 'Instant test will be active immediately for assigned batches.'}
                  </span>
                </div>

                {/* 3D HERO PUBLISH CTA BUTTON (DYNAMIC BRANDING) */}
                <button
                  type="submit"
                  disabled={examIsPublishing || examIsGeneratingAi}
                  style={brand3DBtn}
                  className="px-8 py-3.5 rounded-2xl disabled:opacity-50 text-white font-black text-xs uppercase tracking-wider cursor-pointer active:translate-y-0.5 transition-all flex items-center justify-center gap-2.5 shrink-0 min-w-[260px]"
                >
                  {examIsPublishing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                      <span>Publishing Exam & Assigning...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4 opacity-90" />
                      <span>Publish Exam Room & Assign Batches</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* LIST OF CREATED INSTITUTE TESTS (3D MODERN TABLE DECK WITH DYNAMIC BRANDING) */}
            <div className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] backdrop-blur-md border border-[#E8DFD5] dark:border-[#2E2E2E] shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)] space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#F0EAE1] dark:border-[#2E2E2E]">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center"
                    style={brandBadge(0.12)}
                  >
                    <ClipboardList className="h-4 w-4" style={{ color: themePrimary }} />
                  </div>
                  <div>
                    <h3 className="text-sm font-extrabold text-[#171613] dark:text-[#F3F1EC]">
                      Institute Exam Rooms & Scheduled Tests
                    </h3>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                      {(dashboardData.exams || []).length} active or upcoming examination rooms
                    </p>
                  </div>
                </div>
              </div>

              {(dashboardData.exams || []).length === 0 ? (
                <div className="p-8 text-center rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-dashed border-[#DFD6C9] dark:border-[#333333] space-y-2">
                  <ClipboardList className="h-8 w-8 text-[#A8A499] mx-auto" />
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] font-medium">
                    No exams created yet. Use the form above to schedule your first exam.
                  </p>
                </div>
              ) : (
                <>
                <div className="md:hidden space-y-2.5">
                  {(dashboardData.exams || []).map((ex: any) => (
                    <div key={ex.id} className="p-3.5 rounded-2xl border border-[#DFD6C9] dark:border-[#333333] bg-white dark:bg-[#252525] shadow-xs space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="font-extrabold text-[#171613] dark:text-[#F3F1EC] block truncate">{ex.title}</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md mt-1" style={brandBadge(0.12)}>
                            ROOM: {ex.roomCode || 'EXAM-ROOM'}
                          </span>
                        </div>
                        <span className="capitalize px-2 py-0.5 rounded-full text-[10px] font-black uppercase border shrink-0" style={brandBadge(0.1)}>
                          {ex.roomType || 'scheduled'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#625F58] space-y-0.5">
                        <p className="font-semibold text-[#171613]">{new Date(ex.scheduledStartAt).toLocaleString()}</p>
                        <p>{ex.durationMinutes} mins • {(ex.batchIds || []).length} Batch(es) • {ex.actualQuestionCount || ex.questionCount} MCQs</p>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-[#F0EAE1]">
                        <button
                          type="button"
                          onClick={() => {
                            handleLoadExamReport(ex.id);
                            setActiveTab('reports');
                          }}
                          style={brandBadge(0.14)}
                          className="px-3 py-1.5 rounded-xl font-extrabold text-xs cursor-pointer"
                        >
                          View Reports →
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteExam(ex.id)}
                          disabled={isDeletingExamId === ex.id}
                          className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40"
                          title="Delete Test Room"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto rounded-2xl border border-[#DFD6C9] dark:border-[#2E2E2E] bg-white dark:bg-[#1E1E1E] shadow-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-[#DFD6C9] dark:border-[#2E2E2E] bg-[#FAF8F5] dark:bg-[#252525] text-[10px] uppercase tracking-wider font-extrabold text-[#625F58] dark:text-[#A19D95]">
                        <th className="py-3 px-4">Exam Title & Room Code</th>
                        <th className="py-3 px-3">Type</th>
                        <th className="py-3 px-4">Schedule / Duration</th>
                        <th className="py-3 px-3">Batches</th>
                        <th className="py-3 px-4">Questions & Marks</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE1] dark:divide-[#2E2E2E]">
                      {(dashboardData.exams || []).map((ex: any) => (
                        <tr key={ex.id} className="hover:bg-[#FAF8F5]/80 dark:hover:bg-[#252525] transition-colors">
                          <td className="py-3.5 px-4">
                            <span className="font-extrabold text-[#171613] dark:text-[#F3F1EC] block text-xs">{ex.title}</span>
                            <div
                              className="inline-flex items-center gap-1 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md mt-0.5"
                              style={brandBadge(0.12)}
                            >
                              <span>ROOM:</span>
                              <span className="tracking-wider">{ex.roomCode || 'EXAM-ROOM'}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className="capitalize px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border"
                              style={brandBadge(0.1)}
                            >
                              {ex.roomType || 'scheduled'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <p className="font-bold text-[#171613]">
                              {new Date(ex.scheduledStartAt).toLocaleString()}
                            </p>
                            <span className="text-[10px] text-[#625F58] font-medium">
                              {ex.durationMinutes} mins (10m late window)
                            </span>
                          </td>
                          <td className="py-3.5 px-3">
                            <span className="px-2.5 py-1 rounded-full bg-[#FAF8F5] border border-[#DFD6C9] font-bold text-[#625F58] text-[11px]">
                              {(ex.batchIds || []).length} Batch(es)
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="font-mono font-extrabold block" style={{ color: themePrimary }}>
                              {ex.actualQuestionCount || ex.questionCount} MCQs
                            </span>
                            <span className="text-[10px] text-[#625F58] font-medium">
                              {ex.totalMarks || (ex.actualQuestionCount || ex.questionCount)} Total Marks
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  handleLoadExamReport(ex.id);
                                  setActiveTab('reports');
                                }}
                                style={brandBadge(0.14)}
                                className="px-3.5 py-1.5 rounded-xl font-extrabold text-xs cursor-pointer shadow-xs active:translate-y-0.5 transition-all"
                              >
                                View Reports →
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteExam(ex.id)}
                                disabled={isDeletingExamId === ex.id}
                                className="p-1.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 cursor-pointer transition-all disabled:opacity-40"
                                title="Delete Test Room"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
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

        {/* TAB 8: REPORTS & ANALYTICS */}
    </>
  );
}
