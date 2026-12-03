import React from 'react';
import {
  GraduationCap,
  Layers,
  FileText,
  ClipboardList,
  Bell,
  Calendar,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Clock,
  LogOut,
  Award,
  Target,
  RotateCcw,
  ExternalLink,
  BookOpen,
  ChevronUp,
  ChevronDown,
  Check,
  Folder as FolderIcon,
  FolderOpen,
  Search,
  Trophy,
  Pin,
  Brain,
  Lightbulb,
  Network,
  HelpCircle,
  Maximize,
  QrCode,
  Camera,
  MapPin,
  FileBarChart2
} from 'lucide-react';
import MindMapViewer from '../../MindMapViewer';
import ThemeToggle from '../../ThemeToggle';
import { isBrowserFullscreen, exitBrowserFullscreen, requestBrowserFullscreen } from '../../../utils/fullscreenManager';
import { type InstitutePortalContext } from '../portalTypes';
import InstituteAttendanceStudentModal from '../InstituteAttendanceStudentModal';
import StudentCalendarAttendancePanel from '../components/StudentCalendarAttendancePanel';
import StudentMyReportsModal from '../components/StudentMyReportsModal';
import StudentClassroomPanel from '../components/StudentClassroomPanel';


export default function InstituteStudentPortalView({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    onNavigateHome,
    onOpenGamification,
    onOpenWeakTopics,
    onOpenRevision,
    loading,
    errorMsg,
    setErrorMsg,
    successMsg,
    selectedInstituteId,
    dashboardData,
    studentPortalData,
    folderName,
    showAllStudentExams,
    setShowAllStudentExams,
    showAllStudentNotices,
    setShowAllStudentNotices,
    showAllStudentTimetable,
    setShowAllStudentTimetable,
    activeStudentMaterial,
    setActiveStudentMaterial,
    studentPersonalNoteDraft,
    setStudentPersonalNoteDraft,
    studentPracticeAnswers,
    setStudentPracticeAnswers,
    studentPracticeSubmitted,
    setStudentPracticeSubmitted,
    studentExpandedFolders,
    setStudentExpandedFolders,
    studentNoteSearch,
    setStudentNoteSearch,
    studentViewerSubTab,
    setStudentViewerSubTab,
    studentActiveLessonIndex,
    setStudentActiveLessonIndex,
    studentCompletedLessons,
    setStudentCompletedLessons,
    studentQuickCheckAnswers,
    setStudentQuickCheckAnswers,
    studentQuickCheckFeedback,
    setStudentQuickCheckFeedback,
    studentFlashcardIndex,
    setStudentFlashcardIndex,
    studentFlashcardFlipped,
    setStudentFlashcardFlipped,
    studentMasteredCards,
    setStudentMasteredCards,
    learningModeCompletedSuccess,
    setLearningModeCompletedSuccess,
    activeLobbySession,
    setActiveLobbySession,
    activeExamSession,
    joinRoomCodeInput,
    setJoinRoomCodeInput,
    apiFetch,
    loadInstituteDashboard,
    activeInstitute,
    themePrimary,
    instituteScopeStyles,
    scopedThemeCss,
    effectiveRole,
    handleInstituteLogout,
    handleOpenStudentExamReport,
    renderDetailedReportModal,
    handleStudentStartExam,
    handleJoinExamByCode,
    handleStudentAddToWorkspace,
    handleSaveStudentPersonalNotes
  } = ctx;

  const [showAttendanceModal, setShowAttendanceModal] = React.useState<boolean>(false);
  const [showMyReportsModal, setShowMyReportsModal] = React.useState<boolean>(false);
  const [myReportsInitialTab, setMyReportsInitialTab] = React.useState<'tests' | 'monthly'>('tests');
  const [todayAttendanceRecord, setTodayAttendanceRecord] = React.useState<any>(null);
  const [attendanceRefreshKey, setAttendanceRefreshKey] = React.useState<number>(0);

  // Portal Usage Telemetry Heartbeat for Student CRM (last login & avg daily usage time)
  React.useEffect(() => {
    if (!selectedInstituteId || effectiveRole !== 'institute_student') return;
    const sendBeat = (deltaMinutes: number) => {
      if (typeof document !== 'undefined' && document.hidden) return;
      apiFetch(`/api/institute/${selectedInstituteId}/crm/heartbeat`, {
        method: 'POST',
        body: JSON.stringify({ deltaMinutes })
      }).catch(() => {});
    };
    const initialTimer = setTimeout(() => sendBeat(1), 30_000);
    const interval = setInterval(() => sendBeat(2), 120_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [selectedInstituteId, effectiveRole]);

  // ==========================================================================
  // DEDICATED INSTITUTE STUDENT PORTAL VIEW (PART J)
  // ==========================================================================
  if (effectiveRole === 'institute_student' && studentPortalData) {
    const liveEntryExams = (studentPortalData.exams || []).filter((e: any) => e.canEnterNow && !e.myAttempt?.submittedAt);

    const materials = studentPortalData.assignedMaterials || [];
    
    // Resolve folders from studentPortalData.folders or fallback to dashboardData.folders
    const rawFoldersList =
      Array.isArray(studentPortalData.folders) && studentPortalData.folders.length > 0
        ? studentPortalData.folders
        : (Array.isArray(dashboardData?.folders) ? dashboardData.folders : []);

    const foldersList = rawFoldersList.filter((f: any) => f && f.status !== 'archived');
    const folderMap = new Map<string, any>();
    foldersList.forEach((f: any) => folderMap.set(f.id, f));

    // Resolve master contents map to bridge folderId if backend route was not yet refreshed
    const allMasterNotes = (dashboardData?.masterContents || []).filter((mc: any) => mc && mc.status !== 'archived');
    const masterNotesMap = new Map<string, any>();
    allMasterNotes.forEach((mc: any) => masterNotesMap.set(mc.id, mc));

    const folderBuckets = new Map<string, { folderId: string; folderName: string; subject?: string; items: any[] }>();
    const unfiledItems: any[] = [];

    materials.forEach((item: any) => {
      // 1. Direct folderId from masterContent
      let fId = item.masterContent?.folderId;

      // 2. Lookup via masterContentId in dashboardData.masterContents
      if (!fId) {
        const mcId = item.masterContent?.id || item.assignment?.masterContentId;
        if (mcId && masterNotesMap.has(mcId)) {
          fId = masterNotesMap.get(mcId)?.folderId;
        }
      }

      // 3. Fallback: match by title if IDs differ
      if (!fId && item.masterContent?.title) {
        const targetTitle = item.masterContent.title.trim().toLowerCase();
        const matchingMc = allMasterNotes.find(
          (m: any) => m.title && m.title.trim().toLowerCase() === targetTitle
        );
        if (matchingMc?.folderId) {
          fId = matchingMc.folderId;
        }
      }

      if (fId && folderMap.has(fId)) {
        const f = folderMap.get(fId);
        if (!folderBuckets.has(fId)) {
          folderBuckets.set(fId, {
            folderId: fId,
            folderName: f.name,
            subject: f.subject || f.topic,
            items: []
          });
        }
        folderBuckets.get(fId)!.items.push(item);
      } else if (fId && item.masterContent?.folderName) {
        if (!folderBuckets.has(fId)) {
          folderBuckets.set(fId, {
            folderId: fId,
            folderName: item.masterContent.folderName,
            subject: item.masterContent.subject,
            items: []
          });
        }
        folderBuckets.get(fId)!.items.push(item);
      } else {
        unfiledItems.push(item);
      }
    });

    const organizedFolderGroups: { folderId: string; folderName: string; subject?: string; items: any[] }[] = [];

    foldersList.forEach((f: any) => {
      if (folderBuckets.has(f.id)) {
        organizedFolderGroups.push(folderBuckets.get(f.id)!);
        folderBuckets.delete(f.id);
      }
    });

    folderBuckets.forEach(bucket => {
      organizedFolderGroups.push(bucket);
    });

    if (unfiledItems.length > 0) {
      organizedFolderGroups.push({
        folderId: 'unfiled-general',
        folderName: organizedFolderGroups.length === 0 ? 'General Study Material' : 'General & Unassigned Notes',
        subject: 'General',
        items: unfiledItems
      });
    }

    const query = studentNoteSearch.trim().toLowerCase();
    const filteredFolderGroups = query
      ? (organizedFolderGroups
          .map(group => {
            const folderMatches =
              group.folderName.toLowerCase().includes(query) ||
              (group.subject && group.subject.toLowerCase().includes(query));
            const matchingItems = group.items.filter((item: any) => {
              const titleMatch = item.masterContent?.title?.toLowerCase().includes(query);
              const subjectMatch = item.masterContent?.subject?.toLowerCase().includes(query);
              const topicMatch = item.masterContent?.topic?.toLowerCase().includes(query);
              return titleMatch || subjectMatch || topicMatch;
            });

            if (folderMatches) return group;
            if (matchingItems.length > 0) {
              return { ...group, items: matchingItems };
            }
            return null;
          })
          .filter(Boolean) as typeof organizedFolderGroups)
      : organizedFolderGroups;

    const isFolderOpen = (folderId: string) => {
      if (query.length > 0) return true;
      if (studentExpandedFolders[folderId] !== undefined) {
        return studentExpandedFolders[folderId];
      }
      return true;
    };

    const toggleFolder = (folderId: string) => {
      setStudentExpandedFolders(prev => ({
        ...prev,
        [folderId]: !isFolderOpen(folderId)
      }));
    };

    const toggleAllFolders = () => {
      const allOpen = filteredFolderGroups.every(g => isFolderOpen(g.folderId));
      const next: Record<string, boolean> = {};
      filteredFolderGroups.forEach(g => {
        next[g.folderId] = !allOpen;
      });
      setStudentExpandedFolders(next);
    };

    const allFoldersOpen =
      filteredFolderGroups.length > 0 &&
      filteredFolderGroups.every(g => isFolderOpen(g.folderId));

    return (
      <div
        style={instituteScopeStyles}
        className="institute-mode-scope min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col overflow-x-hidden w-full max-w-full"
      >
        <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />
        {/* Scoped Institute Branded Header */}
        <header
          className="sticky top-0 z-30 min-h-[56px] sm:h-16 bg-[#F7F2E9] dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] px-3 sm:px-8 py-2 sm:py-0 flex items-center justify-between gap-2"
          style={{ borderBottomColor: `${themePrimary}40` }}
        >
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            {activeInstitute?.branding?.logoUrl ? (
              <img src={activeInstitute.branding.logoUrl}
                alt={activeInstitute.name}
                className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl object-contain border border-[#E5DACE] dark:border-[#3E3E3E] bg-white dark:bg-[#252525] shrink-0"
              loading="lazy" decoding="async" />
            ) : (
              <div
                className="h-8 w-8 sm:h-9 sm:w-9 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0"
                style={{ backgroundColor: themePrimary }}
              >
                {activeInstitute?.name?.[0] || 'I'}
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-[#171613] dark:text-white leading-tight truncate">
                {activeInstitute?.branding?.instituteName || activeInstitute?.name}
              </h1>
              <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] font-mono truncate">
                Student ID: {studentPortalData.member?.loginId} • Plan valid till{' '}
                {studentPortalData.member?.planExpiryDate
                  ? new Date(studentPortalData.member.planExpiryDate).toLocaleDateString()
                  : 'Active'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMyReportsInitialTab('tests');
                setShowMyReportsModal(true);
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F4EEFF] dark:bg-[#7C4DEF]/20 border border-[#D4C3FA] dark:border-[#7C4DEF]/40 text-xs font-bold text-[#6337D6] dark:text-[#C3B1FF] flex items-center gap-1.5 cursor-pointer hover:bg-[#E9DFFF] transition-colors"
              title="View all your saved test reports & scorecards"
            >
              <ClipboardList className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#C3B1FF]" />
              <span>My Reports</span>
              {Number(studentPortalData?.myReportsCount || 0) > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-[#7C4DEF] text-white text-[10px] font-extrabold leading-tight">
                  {studentPortalData.myReportsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setMyReportsInitialTab('monthly');
                setShowMyReportsModal(true);
              }}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs transition-opacity hover:opacity-90"
              style={{ backgroundColor: themePrimary }}
              title="View & Download Branded Monthly Report PDF"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Monthly Report</span>
              <span className="sm:hidden">Monthly</span>
            </button>
            {onOpenGamification && (
              <button
                type="button"
                onClick={onOpenGamification}
                className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#171613] dark:text-white flex items-center gap-1.5 cursor-pointer hover:border-[#7C4DEF]"
                title="XP & Streak"
              >
                <Award className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span className="hidden sm:inline">XP & Streak</span>
                <span className="sm:hidden">XP</span>
              </button>
            )}
            {onOpenWeakTopics && (
              <button
                type="button"
                onClick={onOpenWeakTopics}
                className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#171613] dark:text-white flex items-center gap-1.5 cursor-pointer hover:border-[#7C4DEF]"
                title="Weak Points"
              >
                <Target className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span className="hidden sm:inline">Weak Points</span>
              </button>
            )}
            {onOpenRevision && (
              <button
                type="button"
                onClick={onOpenRevision}
                className="p-2 sm:px-2.5 sm:py-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#171613] dark:text-white flex items-center gap-1.5 cursor-pointer hover:border-[#7C4DEF]"
                title="Revision"
              >
                <RotateCcw className="h-3.5 w-3.5 text-[#7C4DEF]" />
                <span className="hidden sm:inline">Revision</span>
              </button>
            )}
            {dashboardData.effectiveRole !== 'institute_student' && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F0EFEC] dark:bg-[#252525] hover:bg-[#E5DACE] dark:hover:bg-[#333333] text-[#171613] dark:text-white text-xs font-semibold cursor-pointer"
                title="Return to Individual Student Workspace"
              >
                <span className="hidden sm:inline">Workspace Home</span>
                <span className="sm:hidden">Home</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAttendanceModal(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm hover:opacity-95 transition-opacity"
              title="Mark Live Class Attendance"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mark Attendance</span>
              <span className="sm:hidden">Attend</span>
            </button>
            <ThemeToggle variant="icon-only" />
            <button
              type="button"
              onClick={handleInstituteLogout}
              aria-label="Logout"
              className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300 hover:bg-[#F9D8D5] dark:hover:bg-rose-900/50 text-xs font-semibold cursor-pointer flex items-center gap-1.5"
              title="Log out of Institute Portal"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <div className="max-w-6xl w-full mx-auto p-3 sm:p-8 space-y-4 sm:space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs flex items-center justify-between">
              <span className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {errorMsg}
              </span>
              <button onClick={() => setErrorMsg('')} className="underline text-[11px]">
                Dismiss
              </button>
            </div>
          )}

          {successMsg && (
            <div className="p-3.5 rounded-xl bg-[#DCEDE2] text-[#065F46] text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* LIVE CLASS ATTENDANCE CARD */}
          <div className="rounded-2xl p-4 sm:p-5 bg-gradient-to-r from-indigo-500/10 via-purple-500/10 to-indigo-500/5 dark:from-indigo-950/40 dark:via-purple-950/30 dark:to-slate-900 border border-indigo-200 dark:border-indigo-800/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3.5 sm:gap-4 shadow-sm">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-500/25">
                <QrCode className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight">
                    Live Anti-Proxy Attendance
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                    Live QR + Face + GPS
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Scan the live dynamic QR code on the teacher screen to verify presence and earn +15 XP.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowAttendanceModal(true)}
              className="w-full sm:w-auto justify-center px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shrink-0 flex items-center gap-2 shadow-md shadow-indigo-600/20 transition-all cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Mark Attendance Now
            </button>
          </div>

          {/* STUDENT ATTENDANCE CALENDAR + SUBJECT/DATE ATTENDANCE REPORT */}
          <StudentCalendarAttendancePanel
            instituteId={selectedInstituteId}
            refreshKey={attendanceRefreshKey}
            themePrimary={themePrimary}
            onOpenAttendanceModal={() => setShowAttendanceModal(true)}
          />

          {/* LIVE EXAM START POPUP BANNER (10-MINUTE ENTRY WINDOW) */}
          {liveEntryExams.length > 0 && !activeExamSession && (
            <div
              className="rounded-2xl p-5 text-white shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              style={{ backgroundColor: themePrimary }}
            >
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/20">
                  <Clock className="h-3 w-3" /> Live Exam Entry Window Open (First 10 Mins Only)
                </span>
                <h2 className="text-lg font-bold">{liveEntryExams[0].title}</h2>
                <p className="text-xs text-white/90">
                  {liveEntryExams[0].questionCount} MCQs • Duration: {liveEntryExams[0].durationMinutes} mins • Entry closes at{' '}
                  {new Date(liveEntryExams[0].entryWindowClosesAt).toLocaleTimeString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleStudentStartExam(liveEntryExams[0])}
                className="px-5 py-2.5 rounded-xl bg-white dark:bg-[#2A2A2A] text-[#171613] dark:text-white font-bold text-xs cursor-pointer hover:bg-[#F7F2E9] dark:hover:bg-[#333333] shrink-0"
              >
                Enter Exam Hall Now →
              </button>
            </div>
          )}

          {/* WAITING LOBBY (SCHEDULED TEST) */}
          {activeLobbySession && !activeExamSession && (
            <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border-2 border-[#7C4DEF] rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DACE] pb-4">
                <div className="flex items-center gap-3">
                  <div className="p-3 rounded-2xl bg-[#E9DFFF] text-[#7C4DEF]">
                    <Clock className="h-6 w-6" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase font-bold text-[#7C4DEF]">
                      Scheduled Exam Waiting Lobby
                    </span>
                    <h2 className="text-xl font-bold text-[#171613] dark:text-white">{activeLobbySession.title}</h2>
                    <p className="text-xs text-[#625F58]">
                      {activeLobbySession.subject}{' '}
                      {activeLobbySession.topic ? `• ${activeLobbySession.topic}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveLobbySession(null)}
                  className="px-4 py-2 rounded-xl bg-[#F0EFEC] hover:bg-[#E5DACE] text-xs font-semibold cursor-pointer"
                >
                  Leave Lobby
                </button>
              </div>

              <div className="text-center py-6 space-y-4">
                <span className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#E9DFFF] text-[#7C4DEF]">
                  Test Starts In
                </span>
                <div className="text-5xl sm:text-6xl font-mono font-extrabold text-[#7C4DEF] tracking-tight">
                  {Math.floor(activeLobbySession.remainingSecondsUntilStart / 60)}:
                  {String(activeLobbySession.remainingSecondsUntilStart % 60).padStart(2, '0')}
                </div>
                <p className="text-xs text-[#625F58] max-w-md mx-auto">
                  Please stay on this page. When the countdown reaches zero, you will automatically enter
                  the test hall without any manual refresh.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                <div className="p-3 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#625F58]">Questions</span>
                  <p className="text-base font-bold text-[#171613]">
                    {activeLobbySession.questionCount} MCQs
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#625F58]">Duration</span>
                  <p className="text-base font-bold text-[#171613]">
                    {activeLobbySession.durationMinutes} Minutes
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#625F58]">Total Marks</span>
                  <p className="text-base font-bold text-[#7C4DEF]">
                    {activeLobbySession.totalMarks} Marks
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-[#FCF8F5] border border-[#E5DACE] text-center">
                  <span className="text-[10px] uppercase font-bold text-[#625F58]">Late Entry</span>
                  <p className="text-base font-bold text-[#B42318]">Max 10 Mins</p>
                </div>
              </div>

              {activeLobbySession.instructions && (
                <div className="p-4 rounded-2xl bg-[#FCF8F5] border border-[#E5DACE] text-xs text-[#625F58] space-y-1">
                  <p className="font-bold text-[#171613]">Instructions:</p>
                  <p>{activeLobbySession.instructions}</p>
                </div>
              )}
            </div>
          )}

          {/* BATCH CLASSROOM (SUBJECT-WISE DOCUMENTS, ASSIGNMENTS & DOUBT COMMENTS) */}
          <StudentClassroomPanel
            instituteId={selectedInstituteId}
            batches={studentPortalData.batches || []}
            themePrimary={themePrimary}
            apiFetch={apiFetch}
            currentUserId={studentPortalData?.member?.userId || ''}
          />

          {/* ASSIGNED LEARNING CONTENT & PERSONAL WORKSPACE BRIDGE */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#7C4DEF]" />
                  <h2 className="text-base font-bold text-[#171613] dark:text-white">
                    Assigned Study Material & Shared Master Content
                  </h2>
                </div>
                {materials.length > 0 && (
                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    <span className="px-2.5 py-1 rounded-lg bg-[#EFEAFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] text-[11px] font-semibold">
                      {materials.length} {materials.length === 1 ? 'Note' : 'Notes'} • {organizedFolderGroups.length} {organizedFolderGroups.length === 1 ? 'Folder' : 'Folders'}
                    </span>
                    <button
                      type="button"
                      onClick={toggleAllFolders}
                      className="text-xs text-[#7C4DEF] dark:text-[#C3B1FF] hover:underline font-semibold cursor-pointer"
                    >
                      {allFoldersOpen ? 'Collapse All' : 'Expand All'}
                    </button>
                  </div>
                )}
              </div>

              {/* Quick Search */}
              {materials.length > 2 && (
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#A19D95]" />
                  <input
                    type="text"
                    value={studentNoteSearch}
                    onChange={e => setStudentNoteSearch(e.target.value)}
                    placeholder="Search study notes by title or subject..."
                    className="w-full pl-9.5 pr-8 py-2.5 text-xs rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] text-[#171613] dark:text-white placeholder-[#A19D95] focus:outline-none focus:border-[#7C4DEF] transition-colors"
                  />
                  {studentNoteSearch && (
                    <button
                      type="button"
                      onClick={() => setStudentNoteSearch('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              )}

              {materials.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] text-center text-xs text-[#625F58] dark:text-[#A19D95]">
                  No study materials have been assigned to your batch yet.
                </div>
              ) : filteredFolderGroups.length === 0 ? (
                <div className="p-8 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] text-center text-xs text-[#625F58] dark:text-[#A19D95]">
                  No study notes found matching &ldquo;{studentNoteSearch}&rdquo;.
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredFolderGroups.map(group => {
                    const isOpen = isFolderOpen(group.folderId);
                    const completedInGroup = group.items.filter(
                      (i: any) => i.myProgress?.completionStatus === 'completed'
                    ).length;

                    return (
                      <div
                        key={group.folderId}
                        className="rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] overflow-hidden transition-all shadow-[0_2px_8px_rgba(0,0,0,0.03)]"
                      >
                        {/* Folder Header (Matches User Reference Image 2) */}
                        <div
                          onClick={() => toggleFolder(group.folderId)}
                          className="p-4 bg-[#FAF8F5] dark:bg-[#252525] hover:bg-[#F2EEE9] dark:hover:bg-[#2C2C2C] transition-colors flex items-center justify-between gap-3 cursor-pointer select-none"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-10 h-10 rounded-xl bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/25 flex items-center justify-center shrink-0">
                              {isOpen ? (
                                <FolderOpen className="w-5 h-5" />
                              ) : (
                                <FolderIcon className="w-5 h-5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h4 className="text-sm sm:text-base font-bold text-[#171613] dark:text-white truncate">
                                  {group.folderName}
                                </h4>
                                {group.subject && group.subject !== 'General' && (
                                  <span className="px-2 py-0.5 rounded text-[10px] bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] font-medium">
                                    {group.subject}
                                  </span>
                                )}
                              </div>
                              <span className="text-xs text-[#625F58] dark:text-[#A19D95]">
                                {group.items.length}{' '}
                                {group.items.length === 1 ? 'note' : 'notes'} to study ·{' '}
                                {completedInGroup} completed
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="w-8 h-8 rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#3B372F] flex items-center justify-center text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white shadow-xs">
                              <ChevronDown
                                className={`w-4 h-4 transition-transform duration-200 ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        {/* Expanded Study Notes inside Folder */}
                        {isOpen && (
                          <div className="p-4 space-y-3 bg-white dark:bg-[#181818] border-t border-[#E5DACE] dark:border-[#2E2E2E]">
                            {group.items.map((item: any) => (
                              <div
                                key={item.assignment.id}
                                className="p-3.5 rounded-xl bg-[#FAF8F5] dark:bg-[#202020] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[#7C4DEF]/40 dark:hover:border-[#7C4DEF]/40 transition-colors"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="px-2 py-0.5 rounded text-[10px] font-mono uppercase bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] font-bold">
                                      {item.masterContent.contentType === 'note' ? 'WORKSPACE' : item.masterContent.contentType} • v{item.masterContent.version}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] font-semibold">
                                      Notes
                                    </span>
                                    {item.masterContent.availableMaterials?.handwritten && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#FEF0C7] dark:bg-amber-950/40 text-[#B54708] dark:text-amber-300 font-semibold">
                                        Handwritten
                                      </span>
                                    )}
                                    {item.masterContent.availableMaterials?.mindmap && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#E0F2FE] dark:bg-sky-950/40 text-[#0369A1] dark:text-sky-300 font-semibold">
                                        Mind Map
                                      </span>
                                    )}
                                    {item.masterContent.availableMaterials?.learningPath && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-300 font-semibold">
                                        Learning Mode
                                      </span>
                                    )}
                                    {item.masterContent.availableMaterials?.quiz && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#FCE7F3] dark:bg-pink-950/40 text-[#9D174D] dark:text-pink-300 font-semibold">
                                        Quiz
                                      </span>
                                    )}
                                    {item.masterContent.availableMaterials?.flashcards && (
                                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-[#EDE9FE] dark:bg-purple-950/40 text-[#6D28D9] dark:text-purple-300 font-semibold">
                                        Flashcards
                                      </span>
                                    )}
                                    <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                                      {item.masterContent.subject}
                                    </span>
                                    {item.myProgress?.completionStatus === 'completed' && (
                                      <span className="px-2 py-0.5 rounded text-[10px] bg-[#DCEDE2] dark:bg-emerald-950/40 text-[#065F46] dark:text-emerald-400 font-bold flex items-center gap-1">
                                        <CheckCircle2 className="w-3 h-3" /> Completed
                                      </span>
                                    )}
                                  </div>
                                  <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                                    {item.masterContent.title}
                                  </h3>
                                  {item.assignment.instructions && (
                                    <p className="text-xs text-[#625F58] dark:text-[#A19D95] line-clamp-2">
                                      {item.assignment.instructions}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setActiveStudentMaterial(item);
                                      setStudentViewerSubTab('notes');
                                      setStudentPersonalNoteDraft(
                                        item.myProgress?.personalNotes || ''
                                      );
                                      setStudentPracticeAnswers({});
                                      setStudentPracticeSubmitted(null);
                                    }}
                                    className="px-3.5 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-semibold cursor-pointer shadow-xs transition-colors"
                                  >
                                    Open Material
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleStudentAddToWorkspace(item, true)}
                                    className="px-3.5 py-2 rounded-xl bg-white dark:bg-[#2A2A2A] hover:bg-[#F0EFEC] dark:hover:bg-[#333333] border border-[#E5DACE] dark:border-[#3B372F] text-[#171613] dark:text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-colors"
                                    title="Link to your Workspace without regenerating AI content"
                                  >
                                    <ExternalLink className="h-3.5 w-3.5 text-[#7C4DEF] dark:text-[#C3B1FF]" />
                                    <span>Add to Workspace</span>
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Active Material Viewer & Personal Annotations */}
              {activeStudentMaterial && (
                <div className="p-6 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-3 gap-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#7C4DEF] dark:text-[#C3B1FF] font-bold">
                        {activeStudentMaterial.masterContent.contentType === 'note' ? 'WORKSPACE' : activeStudentMaterial.masterContent.contentType} (v
                        {activeStudentMaterial.masterContent.version})
                      </span>
                      <h3 className="text-base font-bold text-[#171613] dark:text-white">
                        {activeStudentMaterial.masterContent.title}
                      </h3>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleStudentAddToWorkspace(activeStudentMaterial, true)}
                        className="px-3.5 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 shadow-xs transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>Open in Full Workspace</span>
                      </button>
                      {(studentViewerSubTab === 'learning_path' || studentViewerSubTab === 'quiz' || studentViewerSubTab === 'flashcards') && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isBrowserFullscreen()) {
                              exitBrowserFullscreen().catch(() => {});
                            } else {
                              requestBrowserFullscreen().catch(() => {});
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333333] text-xs text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer flex items-center gap-1.5"
                          title={isBrowserFullscreen() ? 'Exit Full Screen' : 'Enter Full Screen Focus Mode'}
                        >
                          <Maximize className="h-3.5 w-3.5" />
                          <span>{isBrowserFullscreen() ? 'Exit Full Screen' : 'Focus Full Screen'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (isBrowserFullscreen()) {
                            exitBrowserFullscreen().catch(() => {});
                          }
                          setActiveStudentMaterial(null);
                        }}
                        className="px-2.5 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333333] text-xs text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                  </div>

                  {/* Material Sub-tabs selector */}
                  <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
                    <button
                      type="button"
                      onClick={() => setStudentViewerSubTab('notes')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1.5 ${
                        studentViewerSubTab === 'notes'
                          ? 'bg-[#7C4DEF] text-white shadow-xs'
                          : 'bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613]'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" />
                      <span>Notes</span>
                    </button>
                    {(activeStudentMaterial.masterContent.availableMaterials?.mindmap || activeStudentMaterial.masterContent.contentPayload?.mindMapData || activeStudentMaterial.masterContent.contentPayload?.mindmap) && (
                      <button
                        type="button"
                        onClick={() => setStudentViewerSubTab('mindmap')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1.5 ${
                          studentViewerSubTab === 'mindmap'
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613]'
                        }`}
                      >
                        <Network className="h-3.5 w-3.5" />
                        <span>Mind Map</span>
                      </button>
                    )}
                    {(activeStudentMaterial.masterContent.availableMaterials?.learningPath || activeStudentMaterial.masterContent.contentPayload?.learningPath || activeStudentMaterial.masterContent.contentPayload?.lessons) && (
                      <button
                        type="button"
                        onClick={() => setStudentViewerSubTab('learning_path')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1.5 ${
                          studentViewerSubTab === 'learning_path'
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613]'
                        }`}
                      >
                        <GraduationCap className="h-3.5 w-3.5" />
                        <span>Learning Mode</span>
                      </button>
                    )}
                    {(activeStudentMaterial.masterContent.availableMaterials?.quiz || activeStudentMaterial.masterContent.contentPayload?.questions) && (
                      <button
                        type="button"
                        onClick={() => setStudentViewerSubTab('quiz')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1.5 ${
                          studentViewerSubTab === 'quiz'
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613]'
                        }`}
                      >
                        <HelpCircle className="h-3.5 w-3.5" />
                        <span>Quiz</span>
                      </button>
                    )}
                    {(activeStudentMaterial.masterContent.availableMaterials?.flashcards || activeStudentMaterial.masterContent.contentPayload?.cards) && (
                      <button
                        type="button"
                        onClick={() => setStudentViewerSubTab('flashcards')}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all flex items-center gap-1.5 ${
                          studentViewerSubTab === 'flashcards'
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-[#F0EFEC] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613]'
                        }`}
                      >
                        <Layers className="h-3.5 w-3.5" />
                        <span>Flashcards</span>
                      </button>
                    )}
                  </div>

                  {/* 1. QUIZ VIEWER */}
                  {(studentViewerSubTab === 'quiz' || activeStudentMaterial.masterContent.contentType === 'quiz') &&
                  Array.isArray(activeStudentMaterial.masterContent.contentPayload?.questions) ? (
                    <div className="space-y-4">
                      {activeStudentMaterial.masterContent.contentPayload.questions.map(
                        (q: any, idx: number) => (
                          <div
                            key={q.id || idx}
                            className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] space-y-2"
                          >
                            <p className="text-xs font-semibold text-[#171613] dark:text-white">
                              {idx + 1}. {q.question}
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {(q.options || []).map((opt: string, oIdx: number) => (
                                <button
                                  key={oIdx}
                                  type="button"
                                  onClick={() =>
                                    setStudentPracticeAnswers(prev => ({
                                      ...prev,
                                      [q.id || idx]: oIdx
                                    }))
                                  }
                                  className={`text-left p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                                    studentPracticeAnswers[q.id || idx] === oIdx
                                      ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] font-semibold text-[#7C4DEF] dark:text-[#C3B1FF]'
                                      : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#333333] text-[#171613] dark:text-[#E8E4DD]'
                                  }`}
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          </div>
                        )
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const qs =
                            activeStudentMaterial.masterContent.contentPayload.questions || [];
                          let correct = 0;
                          qs.forEach((q: any, idx: number) => {
                            const ans = studentPracticeAnswers[q.id || idx];
                            const expected =
                              q.correctAnswerIndex !== undefined
                                ? q.correctAnswerIndex
                                : q.correctAnswer;
                            if (ans === expected || q.options?.[ans] === expected) {
                              correct++;
                            }
                          });
                          const res = await apiFetch(
                            `/api/institute/${selectedInstituteId}/student/activity`,
                            {
                              method: 'POST',
                              body: JSON.stringify({
                                assignmentId: activeStudentMaterial.assignment.id,
                                score: correct,
                                totalQuestions: qs.length,
                                answers: studentPracticeAnswers,
                                completionStatus: 'completed'
                              })
                            }
                          );
                          setStudentPracticeSubmitted({
                            score: correct,
                            total: qs.length,
                            xpAwarded: res.xpAwardedNow
                          });
                          await loadInstituteDashboard(selectedInstituteId);
                        }}
                        className="px-5 py-2.5 rounded-xl bg-[#7C4DEF] text-white text-xs font-bold cursor-pointer hover:bg-[#6839DC] transition-all"
                      >
                        Submit Practice Quiz
                      </button>
                      {studentPracticeSubmitted && (
                        <div className="p-3 rounded-xl bg-[#DCEDE2] dark:bg-emerald-900/30 text-[#065F46] dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-semibold">
                          Score: {studentPracticeSubmitted.score} / {studentPracticeSubmitted.total}{' '}
                          {studentPracticeSubmitted.xpAwarded
                            ? `(+${studentPracticeSubmitted.xpAwarded} XP earned!)`
                            : ''}
                        </div>
                      )}
                    </div>
                  ) : (studentViewerSubTab === 'mindmap' || activeStudentMaterial.masterContent.contentType === 'mindmap') && (activeStudentMaterial.masterContent.contentPayload?.mindMapData || activeStudentMaterial.masterContent.contentPayload?.mindmap || activeStudentMaterial.masterContent.contentType === 'mindmap') ? (
                    /* 2. MIND MAP VIEWER */
                    <div className="space-y-4">
                      <div className="flex items-center justify-between bg-[#F8F5FF] dark:bg-[#7C4DEF]/10 p-3.5 rounded-2xl border border-[#7C4DEF]/20">
                        <div className="flex items-center gap-2">
                          <Sparkles className="h-4 w-4 text-[#7C4DEF] dark:text-[#C3B1FF]" />
                          <span className="text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                            Interactive Concept Mind Map
                          </span>
                        </div>
                        <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          Full Canvas Visual Breakdown • Expand/Collapse Nodes • Zoom & Search
                        </span>
                      </div>
                      <div className="min-h-[500px] rounded-2xl border border-[#E5DACE] dark:border-[#333333] overflow-hidden bg-white dark:bg-[#1E1E1E]">
                        <MindMapViewer
                          mindMapJson={
                            typeof activeStudentMaterial.masterContent.contentPayload?.mindMapData === 'string'
                              ? activeStudentMaterial.masterContent.contentPayload.mindMapData
                              : JSON.stringify(
                                  activeStudentMaterial.masterContent.contentPayload?.mindMapData ||
                                  activeStudentMaterial.masterContent.contentPayload?.mindmap ||
                                  activeStudentMaterial.masterContent.contentPayload ||
                                  { title: activeStudentMaterial.masterContent.title, children: [] }
                                )
                          }
                          title={activeStudentMaterial.masterContent.title}
                          defaultViewMode="expandable-tree"
                        />
                      </div>
                    </div>
                  ) : (studentViewerSubTab === 'learning_path' || activeStudentMaterial.masterContent.contentType === 'learning_path') && (activeStudentMaterial.masterContent.contentPayload?.learningPath || activeStudentMaterial.masterContent.contentPayload?.lessons || activeStudentMaterial.masterContent.contentType === 'learning_path') ? (
                    /* 3. LEARNING MODE COURSE VIEWER */
                    (() => {
                      const payload = activeStudentMaterial.masterContent.contentPayload?.learningPath || activeStudentMaterial.masterContent.contentPayload || {};
                      let lessons: any[] = [];
                      if (Array.isArray(payload.lessons) && payload.lessons.length > 0) {
                        lessons = payload.lessons.map((l: any, i: number) => ({
                          id: l.id || `les-${i + 1}`,
                          order: l.order || i + 1,
                          title: l.title || `Lesson ${i + 1}`,
                          subtitle: l.subtitle || l.summary || '',
                          concept: typeof l.concept === 'object' ? l.concept : { title: l.title || 'Core Concept', definition: l.concept || l.content || '' },
                          explanation: l.explanation || l.content || l.summary || '',
                          example: l.example || '',
                          application: l.application || '',
                          reasoning: l.reasoning || '',
                          quickCheck: l.quickCheck || null
                        }));
                      } else if (Array.isArray(payload.modules) && payload.modules.length > 0) {
                        let order = 1;
                        payload.modules.forEach((mod: any, mIdx: number) => {
                          const modLessons = Array.isArray(mod.lessons) ? mod.lessons : [];
                          if (modLessons.length > 0) {
                            modLessons.forEach((l: any, lIdx: number) => {
                              lessons.push({
                                id: l.id || `mod-${mIdx + 1}-les-${lIdx + 1}`,
                                order: order++,
                                moduleTitle: mod.title || `Module ${mIdx + 1}`,
                                title: l.title || `Lesson ${lIdx + 1}`,
                                subtitle: l.subtitle || l.summary || mod.summary || '',
                                concept: typeof l.concept === 'object' ? l.concept : { title: l.title || 'Core Concept', definition: l.concept || l.content || '' },
                                explanation: l.explanation || l.content || l.summary || '',
                                example: l.example || '',
                                application: l.application || '',
                                reasoning: l.reasoning || '',
                                quickCheck: l.quickCheck || null
                              });
                            });
                          } else {
                            lessons.push({
                              id: mod.id || `mod-${mIdx + 1}`,
                              order: order++,
                              moduleTitle: mod.title || `Module ${mIdx + 1}`,
                              title: mod.title || `Lesson ${mIdx + 1}`,
                              subtitle: mod.summary || '',
                              concept: { title: mod.title, definition: mod.summary || '' },
                              explanation: mod.content || mod.summary || '',
                              example: '',
                              application: '',
                              reasoning: '',
                              quickCheck: null
                            });
                          }
                        });
                      } else if (Array.isArray(payload.steps)) {
                        lessons = payload.steps.map((s: any, idx: number) => ({
                          id: s.id || `step-${idx + 1}`,
                          order: idx + 1,
                          title: s.title || `Step ${idx + 1}`,
                          subtitle: s.subtitle || '',
                          concept: { title: s.title, definition: s.description || '' },
                          explanation: s.content || s.description || '',
                          example: '',
                          application: '',
                          reasoning: '',
                          quickCheck: null
                        }));
                      }

                      if (lessons.length === 0) {
                        return (
                          <div className="p-6 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center space-y-3">
                            <p className="text-sm font-semibold text-[#171613] dark:text-white">
                              Learning Path Curriculum
                            </p>
                            <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                              {payload.description || 'Structured academic curriculum'}
                            </p>
                            <div className="p-4 rounded-xl bg-white dark:bg-[#1E1E1E] text-xs whitespace-pre-wrap text-left">
                              {JSON.stringify(payload, null, 2)}
                            </div>
                          </div>
                        );
                      }

                      const currentLesson = lessons[Math.min(studentActiveLessonIndex, lessons.length - 1)];
                      const completedCount = lessons.filter(l => studentCompletedLessons[l.id]).length;
                      const progressPct = Math.round((completedCount / lessons.length) * 100);

                      const handleCompleteCurrentLesson = async () => {
                        const nextCompleted = { ...studentCompletedLessons, [currentLesson.id]: true };
                        setStudentCompletedLessons(nextCompleted);
                        const isAllDone = lessons.every(l => nextCompleted[l.id]);
                        if (isAllDone) {
                          setLearningModeCompletedSuccess(true);
                        }

                        try {
                          await apiFetch(`/api/institute/${selectedInstituteId}/student/activity`, {
                            method: 'POST',
                            body: JSON.stringify({
                              assignmentId: activeStudentMaterial.assignment.id,
                              learningPathCompletedLessons: Object.keys(nextCompleted).filter(k => nextCompleted[k]),
                              completionStatus: isAllDone ? 'completed' : 'in_progress',
                              timeSpentSeconds: 60
                            })
                          });
                          await loadInstituteDashboard(selectedInstituteId);
                        } catch (e) {
                          console.error(e);
                        }

                        if (studentActiveLessonIndex < lessons.length - 1) {
                          setStudentActiveLessonIndex(prev => prev + 1);
                        }
                      };

                      return (
                        <div className="space-y-6">
                          {/* Course Roadmap & Progress Header */}
                          <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] space-y-4">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF]">
                                    Interactive Learning Mode
                                  </span>
                                  <span className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95]">
                                    {completedCount} of {lessons.length} Lessons Completed ({progressPct}%)
                                  </span>
                                </div>
                                <h4 className="text-base font-bold text-[#171613] dark:text-white mt-1">
                                  {payload.title || activeStudentMaterial.masterContent.title}
                                </h4>
                                {payload.description && (
                                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">
                                    {payload.description}
                                  </p>
                                )}
                              </div>
                              {learningModeCompletedSuccess && (
                                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-xs font-bold animate-fade-in">
                                  <CheckCircle2 className="h-4 w-4" />
                                  <span>Course Completed! (+50 XP Earned)</span>
                                </div>
                              )}
                            </div>

                            {/* Smooth Progress Bar */}
                            <div className="w-full bg-[#E5DACE]/60 dark:bg-[#1A1A1A] h-2 rounded-full overflow-hidden">
                              <div
                                className="bg-[#7C4DEF] h-full transition-all duration-500 rounded-full"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>

                            {/* Lesson Roadmap Navigation Chips */}
                            <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1 scrollbar-thin">
                              {lessons.map((l, idx) => {
                                const isCompleted = !!studentCompletedLessons[l.id];
                                const isActive = idx === studentActiveLessonIndex;
                                return (
                                  <button
                                    key={l.id}
                                    type="button"
                                    onClick={() => setStudentActiveLessonIndex(idx)}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all border shrink-0 ${
                                      isActive
                                        ? 'bg-[#7C4DEF] text-white border-[#7C4DEF] shadow-xs'
                                        : isCompleted
                                        ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95] hover:border-[#7C4DEF]/50'
                                    }`}
                                  >
                                    {isCompleted ? (
                                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                    ) : (
                                      <span className="text-[10px] opacity-70">#{idx + 1}</span>
                                    )}
                                    <span>{l.title}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Active Lesson Reader Card */}
                          <div className="p-6 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333333] space-y-5">
                            <div className="flex items-start justify-between gap-4 border-b border-[#E5DACE] dark:border-[#333333] pb-4">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="text-[10px] font-mono font-bold uppercase text-[#7C4DEF] dark:text-[#C3B1FF]">
                                    {currentLesson.moduleTitle ? `${currentLesson.moduleTitle} • ` : ''}Lesson {currentLesson.order} of {lessons.length}
                                  </span>
                                  {studentCompletedLessons[currentLesson.id] && (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300">
                                      Completed ✓
                                    </span>
                                  )}
                                </div>
                                <h3 className="text-lg font-bold text-[#171613] dark:text-white mt-1">
                                  {currentLesson.title}
                                </h3>
                                {currentLesson.subtitle && (
                                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">
                                    {currentLesson.subtitle}
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  disabled={studentActiveLessonIndex === 0}
                                  onClick={() => setStudentActiveLessonIndex(prev => Math.max(0, prev - 1))}
                                  className="px-3 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#625F58] dark:text-[#A19D95] disabled:opacity-40 hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] cursor-pointer"
                                >
                                  ← Prev
                                </button>
                                <button
                                  type="button"
                                  disabled={studentActiveLessonIndex === lessons.length - 1}
                                  onClick={() => setStudentActiveLessonIndex(prev => Math.min(lessons.length - 1, prev + 1))}
                                  className="px-3 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#625F58] dark:text-[#A19D95] disabled:opacity-40 hover:bg-[#F0EFEC] dark:hover:bg-[#2E2E2E] cursor-pointer"
                                >
                                  Next →
                                </button>
                              </div>
                            </div>

                            {/* 1. Core Concept & Definition */}
                            {currentLesson.concept && (
                              <div className="p-4 rounded-xl bg-[#F8F5FF] dark:bg-[#7C4DEF]/10 border border-[#7C4DEF]/20 space-y-1.5">
                                <div className="flex items-center gap-2 text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF] uppercase tracking-wider">
                                  <Sparkles className="h-4 w-4" />
                                  <span>Core Concept & Definition</span>
                                </div>
                                {currentLesson.concept.title && currentLesson.concept.title !== currentLesson.title && (
                                  <p className="text-xs font-bold text-[#171613] dark:text-white">
                                    {currentLesson.concept.title}
                                  </p>
                                )}
                                <p className="text-xs text-[#302A36] dark:text-[#E0DBEC] leading-relaxed">
                                  {currentLesson.concept.definition || currentLesson.concept.title}
                                </p>
                              </div>
                            )}

                            {/* 2. In-Depth Academic Explanation */}
                            {currentLesson.explanation && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] flex items-center gap-1.5">
                                  <BookOpen className="h-3.5 w-3.5 text-[#7C4DEF]" />
                                  <span>In-Depth Academic Explanation</span>
                                </h4>
                                <div className="p-5 rounded-2xl bg-[#FFFCF7] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] text-xs leading-relaxed text-[#171613] dark:text-[#E8E4DD] whitespace-pre-line font-sans">
                                  {currentLesson.explanation}
                                </div>
                              </div>
                            )}

                            {/* 3. Worked Example / Practical Application / Logical Reasoning (if available) */}
                            {(currentLesson.example || currentLesson.application || currentLesson.reasoning) && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                {currentLesson.example && (
                                  <div className="p-4 rounded-xl bg-[#FFFBF0] dark:bg-[#2A2418] border border-[#F6E1C3] dark:border-[#524426] space-y-1.5">
                                    <span className="text-[10px] font-bold uppercase text-[#A16207] dark:text-[#FBBF24] flex items-center gap-1.5">
                                      <Lightbulb className="h-3 w-3" />
                                      <span>Worked Example & Case Study</span>
                                    </span>
                                    <p className="text-xs text-[#784618] dark:text-[#F3E8D2] leading-relaxed whitespace-pre-line">
                                      {currentLesson.example}
                                    </p>
                                  </div>
                                )}
                                {currentLesson.application && (
                                  <div className="p-4 rounded-xl bg-[#F0FDF4] dark:bg-[#14261C] border border-[#BBF7D0] dark:border-[#1E4A30] space-y-1.5">
                                    <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                                      <Target className="h-3 w-3" />
                                      <span>Real-World Application</span>
                                    </span>
                                    <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed whitespace-pre-line">
                                      {currentLesson.application}
                                    </p>
                                  </div>
                                )}
                                {currentLesson.reasoning && (
                                  <div className="md:col-span-2 p-4 rounded-xl bg-[#EFF6FF] dark:bg-[#172238] border border-[#BFDBFE] dark:border-[#223963] space-y-1.5">
                                    <span className="text-[10px] font-bold uppercase text-blue-700 dark:text-blue-400 flex items-center gap-1.5">
                                      <Brain className="h-3 w-3" />
                                      <span>Logical Reasoning & Mental Model</span>
                                    </span>
                                    <p className="text-xs text-blue-950 dark:text-blue-200 leading-relaxed whitespace-pre-line">
                                      {currentLesson.reasoning}
                                    </p>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* 4. Quick Verification Check (Interactive) */}
                            {currentLesson.quickCheck && currentLesson.quickCheck.question && (
                              <div className="p-5 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] space-y-3">
                                <span className="text-[10px] font-mono font-bold uppercase text-[#7C4DEF] dark:text-[#C3B1FF] block">
                                  Quick Concept Verification Check
                                </span>
                                <p className="text-xs font-semibold text-[#171613] dark:text-white">
                                  {currentLesson.quickCheck.question}
                                </p>

                                {Array.isArray(currentLesson.quickCheck.options) && currentLesson.quickCheck.options.length > 0 ? (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {currentLesson.quickCheck.options.map((opt: string, optIdx: number) => {
                                      const selected = studentQuickCheckAnswers[currentLesson.id] === optIdx;
                                      const isSubmitted = studentQuickCheckFeedback[currentLesson.id] !== undefined;
                                      const isCorrect =
                                        optIdx === currentLesson.quickCheck.correctAnswer ||
                                        opt === currentLesson.quickCheck.correctAnswer;
                                      return (
                                        <button
                                          key={optIdx}
                                          type="button"
                                          onClick={() => {
                                            setStudentQuickCheckAnswers(prev => ({ ...prev, [currentLesson.id]: optIdx }));
                                            const correct =
                                              optIdx === currentLesson.quickCheck.correctAnswer ||
                                              opt === currentLesson.quickCheck.correctAnswer;
                                            setStudentQuickCheckFeedback(prev => ({
                                              ...prev,
                                              [currentLesson.id]: {
                                                correct,
                                                explanation: currentLesson.quickCheck.explanation || ''
                                              }
                                            }));
                                          }}
                                          className={`text-left p-3 rounded-xl border text-xs cursor-pointer transition-all ${
                                            isSubmitted && isCorrect
                                              ? 'bg-emerald-50 dark:bg-emerald-900/40 border-emerald-400 text-emerald-800 dark:text-emerald-200 font-bold'
                                              : selected && !isCorrect
                                              ? 'bg-rose-50 dark:bg-rose-900/40 border-rose-300 text-rose-800 dark:text-rose-200'
                                              : selected
                                              ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] font-bold'
                                              : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#333333] text-[#171613] dark:text-[#E8E4DD] hover:border-[#7C4DEF]/50'
                                          }`}
                                        >
                                          {String.fromCharCode(65 + optIdx)}. {opt}
                                        </button>
                                      );
                                    })}
                                  </div>
                                ) : null}

                                {studentQuickCheckFeedback[currentLesson.id] && (
                                  <div
                                    className={`p-3 rounded-xl text-xs ${
                                      studentQuickCheckFeedback[currentLesson.id].correct
                                        ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-800 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800'
                                        : 'bg-rose-50 dark:bg-rose-900/30 text-rose-800 dark:text-rose-200 border border-rose-200 dark:border-rose-800'
                                    }`}
                                  >
                                    <p className="font-bold">
                                      {studentQuickCheckFeedback[currentLesson.id].correct ? '✓ Correct Answer!' : '✗ Needs review.'}
                                    </p>
                                    {studentQuickCheckFeedback[currentLesson.id].explanation && (
                                      <p className="mt-1 opacity-90">
                                        {studentQuickCheckFeedback[currentLesson.id].explanation}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Lesson Complete Button & Action Footer */}
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E5DACE] dark:border-[#333333]">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={studentActiveLessonIndex === 0}
                                  onClick={() => setStudentActiveLessonIndex(prev => Math.max(0, prev - 1))}
                                  className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#333333] bg-[#FFFFFF] dark:bg-[#252525] text-xs font-semibold text-[#171613] dark:text-[#E8E4DD] disabled:opacity-40 cursor-pointer"
                                >
                                  ← Previous Lesson
                                </button>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={handleCompleteCurrentLesson}
                                  className={`px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-all flex items-center gap-2 shadow-xs ${
                                    studentCompletedLessons[currentLesson.id]
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                      : 'bg-[#7C4DEF] hover:bg-[#6839DC] text-white'
                                  }`}
                                >
                                  <CheckCircle2 className="h-4 w-4" />
                                  <span>
                                    {studentCompletedLessons[currentLesson.id]
                                      ? (studentActiveLessonIndex < lessons.length - 1 ? 'Lesson Conquered • Next Lesson →' : 'Course Conquered ✓')
                                      : 'Mark Lesson Completed (+15 XP)'}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })()
                  ) : (studentViewerSubTab === 'flashcards' || activeStudentMaterial.masterContent.contentType === 'flashcards') &&
                    Array.isArray(activeStudentMaterial.masterContent.contentPayload?.cards || activeStudentMaterial.masterContent.contentPayload?.flashcards) &&
                    (activeStudentMaterial.masterContent.contentPayload?.cards || activeStudentMaterial.masterContent.contentPayload?.flashcards).length > 0 ? (
                    /* 4. FLASHCARDS VIEWER */
                    (() => {
                      const cards = activeStudentMaterial.masterContent.contentPayload.cards || activeStudentMaterial.masterContent.contentPayload.flashcards;
                      const card = cards[Math.min(studentFlashcardIndex, cards.length - 1)];
                      const cardKey = card.id || studentFlashcardIndex;
                      const isMastered = !!studentMasteredCards[cardKey];
                      const masteredCount = Object.values(studentMasteredCards).filter(Boolean).length;
                      return (
                        <div className="space-y-4 max-w-xl mx-auto py-2">
                          <div className="flex items-center justify-between text-xs text-[#625F58] dark:text-[#A19D95]">
                            <span className="font-mono font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                              Card {studentFlashcardIndex + 1} of {cards.length}
                            </span>
                            <span>{masteredCount} of {cards.length} Mastered</span>
                          </div>

                          {/* Flip Card Container */}
                          <div
                            onClick={() => setStudentFlashcardFlipped(prev => !prev)}
                            className="min-h-[220px] p-8 rounded-3xl border border-[#E5DACE] dark:border-[#333333] bg-[#FFFCF7] dark:bg-[#252525] shadow-xs cursor-pointer flex flex-col justify-between text-center transition-all hover:shadow-md select-none"
                          >
                            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">
                              {studentFlashcardFlipped ? 'Back (Answer / Definition)' : 'Front (Question / Concept)'}
                            </span>
                            <p className="text-base sm:text-lg font-bold text-[#171613] dark:text-white my-auto py-4">
                              {studentFlashcardFlipped ? card.back : card.front}
                            </p>
                            <span className="text-[10px] text-[#A19D95] dark:text-[#625F58]">
                              Click card to flip
                            </span>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2">
                            <button
                              type="button"
                              disabled={studentFlashcardIndex === 0}
                              onClick={() => {
                                setStudentFlashcardIndex(prev => Math.max(0, prev - 1));
                                setStudentFlashcardFlipped(false);
                              }}
                              className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#625F58] dark:text-[#A19D95] disabled:opacity-40 cursor-pointer"
                            >
                              ← Previous
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setStudentMasteredCards(prev => ({ ...prev, [cardKey]: !prev[cardKey] }));
                              }}
                              className={`px-4 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all border ${
                                isMastered
                                  ? 'bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                                  : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95]'
                              }`}
                            >
                              {isMastered ? '✓ Mastered' : 'Mark as Mastered'}
                            </button>

                            <button
                              type="button"
                              disabled={studentFlashcardIndex === cards.length - 1}
                              onClick={() => {
                                setStudentFlashcardIndex(prev => Math.min(cards.length - 1, prev + 1));
                                setStudentFlashcardFlipped(false);
                              }}
                              className="px-4 py-2 rounded-xl border border-[#E5DACE] dark:border-[#333333] text-xs font-semibold text-[#625F58] dark:text-[#A19D95] disabled:opacity-40 cursor-pointer"
                            >
                              Next →
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    /* 5. STUDY NOTES & TEXT VIEWER */
                    <div className="p-5 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-xs whitespace-pre-wrap max-h-96 overflow-y-auto leading-relaxed text-[#171613] dark:text-[#E8E4DD] font-sans">
                      {activeStudentMaterial.masterContent.contentPayload?.notesText ||
                        activeStudentMaterial.masterContent.contentPayload?.handwrittenText ||
                        (typeof activeStudentMaterial.masterContent.contentPayload === 'string'
                          ? activeStudentMaterial.masterContent.contentPayload
                          : JSON.stringify(
                              activeStudentMaterial.masterContent.contentPayload,
                              null,
                              2
                            ))}
                    </div>
                  )}

                  {/* Isolated Student Personal Notes */}
                  <div className="pt-3 border-t border-[#E5DACE] space-y-2">
                    <label className="block text-[10px] font-bold uppercase text-[#625F58]">
                      My Private Study Notes (Isolated from Teacher Master Content)
                    </label>
                    <textarea
                      rows={3}
                      value={studentPersonalNoteDraft}
                      onChange={e => setStudentPersonalNoteDraft(e.target.value)}
                      placeholder="Write your personal revision notes here..."
                      className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white p-3 text-xs outline-none focus:border-[#7C4DEF]"
                    />
                    <button
                      type="button"
                      onClick={handleSaveStudentPersonalNotes}
                      className="px-4 py-2 rounded-xl bg-[#7C4DEF] text-white text-xs font-semibold cursor-pointer"
                    >
                      Save Personal Notes & Mark Complete
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Scheduled Tests, Notices & Timetable */}
            <div className="space-y-6">
              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <ClipboardList className="h-4 w-4 text-[#7C4DEF]" />
                    <span>Assigned Tests & Exams</span>
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setMyReportsInitialTab('tests');
                        setShowMyReportsModal(true);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#F4EEFF] dark:bg-[#7C4DEF]/20 hover:bg-[#E9DFFF] text-[#6337D6] dark:text-[#C3B1FF] text-[11px] font-bold cursor-pointer flex items-center gap-1"
                    >
                      <Trophy className="h-3 w-3" />
                      <span>My Reports</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMyReportsInitialTab('monthly');
                        setShowMyReportsModal(true);
                      }}
                      className="px-2.5 py-1 rounded-lg text-white text-[11px] font-bold cursor-pointer flex items-center gap-1"
                      style={{ backgroundColor: themePrimary }}
                    >
                      <FileBarChart2 className="h-3 w-3" />
                      <span>Monthly PDF</span>
                    </button>
                    {(studentPortalData.exams || []).length > 0 && (
                      <span className="text-[10px] text-[#625F58] font-bold">
                        {(studentPortalData.exams || []).length} Total
                      </span>
                    )}
                  </div>
                </div>

                {/* Join by Room Code form */}
                <form
                  onSubmit={handleJoinExamByCode}
                  className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={joinRoomCodeInput}
                    onChange={e => setJoinRoomCodeInput(e.target.value.toUpperCase())}
                    placeholder="Enter Code (e.g. EXAM-1234)"
                    className="flex-1 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#1A1A1A] text-[#171613] dark:text-white px-2.5 py-1.5 text-xs font-mono uppercase outline-none focus:border-[#7C4DEF]"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    Join
                  </button>
                </form>

                {(() => {
                  const allStudentExams = studentPortalData.exams || [];
                  const displayedStudentExams = showAllStudentExams
                    ? allStudentExams
                    : allStudentExams.slice(0, 2);

                  if (allStudentExams.length === 0) {
                    return <p className="text-xs text-[#625F58]">No assigned tests yet.</p>;
                  }

                  return (
                    <div className="space-y-2.5">
                      {displayedStudentExams.map((ex: any) => (
                        <div
                          key={ex.id}
                          className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] space-y-2 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-bold text-[#171613] block">{ex.title}</span>
                              <span className="text-[10px] text-[#625F58]">
                                {ex.subject} {ex.topic ? `• ${ex.topic}` : ''}
                              </span>
                            </div>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#E9DFFF] text-[#7C4DEF] font-bold shrink-0">
                              {ex.questionCount} MCQs • {ex.totalMarks || ex.questionCount} Marks
                            </span>
                          </div>
                          <p className="text-[11px] text-[#625F58]">
                            {ex.roomType === 'instant'
                              ? 'Instant Live Test'
                              : `Scheduled: ${new Date(ex.scheduledStartAt).toLocaleString()}`}
                          </p>

                          {ex.myAttempt?.status === 'submitted' ||
                          ex.myAttempt?.status === 'auto_submitted' ? (
                            <div className="space-y-2">
                              <div className="p-2 rounded-lg bg-[#DCEDE2] border border-emerald-200 text-[#065F46] font-bold text-[11px] flex items-center justify-between">
                                <span>
                                  {ex.myAttempt.status === 'auto_submitted' ? 'Auto-Submitted' : 'Submitted'} •
                                  Score: {ex.myAttempt.marksObtained ?? ex.myAttempt.score} /{' '}
                                  {ex.myAttempt.totalMarksPossible ?? ex.myAttempt.totalQuestions} (
                                  {ex.myAttempt.percentage}%)
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleOpenStudentExamReport(ex.id)}
                                className="w-full py-1.5 px-3 rounded-lg bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 transition-colors shadow-xs"
                              >
                                <Trophy className="h-3.5 w-3.5" />
                                <span>View Solutions, Explanations & Leaderboard</span>
                              </button>
                            </div>
                          ) : ex.canEnterNow ? (
                            <button
                              type="button"
                              onClick={() => handleStudentStartExam(ex)}
                              className="w-full py-2 rounded-lg bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs cursor-pointer shadow-xs"
                            >
                              {ex.myAttempt?.status === 'in_progress'
                                ? 'Resume Exam Hall'
                                : 'Start Exam (10-Min Window Open)'}
                            </button>
                          ) : ex.canEnterLobby || ex.isLobbyOpen ? (
                            <button
                              type="button"
                              onClick={() => handleStudentStartExam(ex)}
                              className="w-full py-2 rounded-lg bg-[#E9DFFF] hover:bg-[#D4C3FA] text-[#7C4DEF] font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>Enter Waiting Lobby</span>
                            </button>
                          ) : ex.entryWindowClosed ? (
                            <div className="p-2 rounded-lg bg-[#FBE8E6] text-[#B42318] text-[11px] font-medium">
                              Entry closed: first 10 minutes elapsed
                            </div>
                          ) : (
                            <div className="p-2 rounded-lg bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] text-[11px]">
                              Upcoming — Lobby opens at scheduled start time
                            </div>
                          )}
                        </div>
                      ))}

                      {allStudentExams.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setShowAllStudentExams(prev => !prev)}
                          className="w-full py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#252525] hover:bg-[#FCF8F5] dark:hover:bg-[#2C2C2C] text-xs font-bold text-[#7C4DEF] dark:text-[#C3B1FF] cursor-pointer flex items-center justify-center gap-1.5 transition-all shadow-xs"
                        >
                          <span>
                            {showAllStudentExams
                              ? 'Show Fewer Tests (Top 2)'
                              : `View All Tests (${allStudentExams.length})`}
                          </span>
                          {showAllStudentExams ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Bell className="h-4 w-4 text-[#7C4DEF]" />
                    <span>Institute & Batch Notices</span>
                  </h3>
                  {(studentPortalData.notices || []).length > 0 && (
                    <span className="text-[10px] text-[#625F58] font-bold">
                      {(studentPortalData.notices || []).length} Total
                    </span>
                  )}
                </div>

                {(() => {
                  const allStudentNotices = studentPortalData.notices || [];
                  const displayedStudentNotices = showAllStudentNotices
                    ? allStudentNotices
                    : allStudentNotices.slice(0, 2);

                  if (allStudentNotices.length === 0) {
                    return <p className="text-xs text-[#625F58]">No announcements published yet.</p>;
                  }

                  return (
                    <div className="space-y-2.5">
                      {displayedStudentNotices.map((n: any) => {
                        const isPinned = Boolean(n.isPinned);
                        return (
                          <div
                            key={n.id}
                            className={`p-3.5 rounded-xl border transition-all space-y-1.5 text-xs ${
                              isPinned
                                ? 'bg-[#FFFBEB] border-amber-300 ring-1 ring-amber-400/40 shadow-xs'
                                : 'bg-[#FCF8F5] border-[#E5DACE]'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <p className="font-bold text-[#171613] flex items-center gap-1.5">
                                {isPinned && <Pin className="h-3.5 w-3.5 text-amber-600 shrink-0" />}
                                <span>{n.title}</span>
                              </p>
                              {isPinned ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold text-[9px] uppercase tracking-wider shrink-0">
                                  Important Notice
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-gray-100 text-gray-600 font-medium text-[9px] shrink-0">
                                  {n.targetScope === 'institute' ? 'Institute-wide' : 'Batch Notice'}
                                </span>
                              )}
                            </div>
                            <p className="text-[#625F58] text-[11px] leading-relaxed">{n.description}</p>
                            <div className="text-[10px] text-[#A8A499] flex items-center justify-between pt-0.5">
                              <span>By {n.createdByName || 'Instructor'}</span>
                              <span>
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
                        );
                      })}

                      {allStudentNotices.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setShowAllStudentNotices(prev => !prev)}
                          className="w-full py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#252525] hover:bg-[#FCF8F5] dark:hover:bg-[#2C2C2C] text-[11px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] cursor-pointer flex items-center justify-center gap-1 transition-all shadow-xs"
                        >
                          <span>
                            {showAllStudentNotices
                              ? 'Show Fewer Notices (Top 2)'
                              : `View All Notices (${allStudentNotices.length})`}
                          </span>
                          {showAllStudentNotices ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="p-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-[#7C4DEF]" />
                    <span>Batch Timetable</span>
                  </h3>
                  {(studentPortalData.timetable || []).length > 0 && (
                    <span className="text-[10px] text-[#625F58] font-bold">
                      {(studentPortalData.timetable || []).length} Slots
                    </span>
                  )}
                </div>

                {(() => {
                  const allStudentTt = studentPortalData.timetable || [];
                  const displayedStudentTt = showAllStudentTimetable
                    ? allStudentTt
                    : allStudentTt.slice(0, 7);

                  if (allStudentTt.length === 0) {
                    return <p className="text-xs text-[#625F58]">No class slots scheduled for your batch.</p>;
                  }

                  return (
                    <div className="space-y-2">
                      {displayedStudentTt.map((t: any) => (
                        <div
                          key={t.id}
                          className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-xs flex items-center justify-between"
                        >
                          <div>
                            <p className="font-bold text-[#171613]">{t.subject}</p>
                            <p className="text-[10px] text-[#625F58]">
                              {t.dayOfWeek} • {t.teacherName || 'Faculty'}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] font-bold text-[#7C4DEF] bg-[#E9DFFF]/40 px-2 py-0.5 rounded">
                            {t.startTime} - {t.endTime}
                          </span>
                        </div>
                      ))}

                      {allStudentTt.length > 7 && (
                        <button
                          type="button"
                          onClick={() => setShowAllStudentTimetable(prev => !prev)}
                          className="w-full py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#252525] hover:bg-[#FCF8F5] dark:hover:bg-[#2C2C2C] text-[11px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] cursor-pointer flex items-center justify-center gap-1 transition-all shadow-xs"
                        >
                          <span>
                            {showAllStudentTimetable
                              ? 'Show Fewer (Top 7)'
                              : `View All Timetable Slots (${allStudentTt.length})`}
                          </span>
                          {showAllStudentTimetable ? (
                            <ChevronUp className="h-3 w-3" />
                          ) : (
                            <ChevronDown className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>

        {/* Permanent Student "My Reports" Modal */}
        <StudentMyReportsModal
          open={showMyReportsModal}
          instituteId={selectedInstituteId}
          apiFetch={apiFetch}
          onClose={() => setShowMyReportsModal(false)}
          onOpenDetailedReport={(examId) => handleOpenStudentExamReport(examId)}
          initialTab={myReportsInitialTab}
          themePrimary={themePrimary}
        />

        {/* Detailed Solutions & Leaderboard Modal for Students */}
        {renderDetailedReportModal()}

        {showAttendanceModal && (
          <InstituteAttendanceStudentModal
            instituteId={selectedInstituteId}
            studentId={studentPortalData.member?.id || studentPortalData.member?.userId || ''}
            studentName={studentPortalData.member?.name || 'Student'}
            batchId={studentPortalData.member?.batchIds?.[0]}
            onClose={() => setShowAttendanceModal(false)}
            onAttendanceSuccess={(rec) => {
              setTodayAttendanceRecord(rec);
              setAttendanceRefreshKey(k => k + 1);
            }}
          />
        )}
      </div>
    );
  }


  return null;
}
