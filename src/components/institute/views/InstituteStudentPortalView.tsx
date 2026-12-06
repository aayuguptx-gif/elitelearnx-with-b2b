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
  Check,
  ChevronDown,
  ChevronRight,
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
  FileBarChart2,
  LayoutDashboard,
  Menu,
  X,
  ArrowRight,
  FolderKanban
} from 'lucide-react';
import MindMapViewer from '../../MindMapViewer';
import ThemeToggle from '../../ThemeToggle';
import { isBrowserFullscreen, exitBrowserFullscreen, requestBrowserFullscreen } from '../../../utils/fullscreenManager';
import { hexToRgba } from '../../../utils/brandTheme';
import { type InstitutePortalContext } from '../portalTypes';
import InstituteAttendanceStudentModal from '../InstituteAttendanceStudentModal';
import StudentCalendarAttendancePanel from '../components/StudentCalendarAttendancePanel';
import StudentMyReportsModal from '../components/StudentMyReportsModal';
import StudentClassroomPanel from '../components/StudentClassroomPanel';

type StudentNavTab =
  | 'overview'
  | 'attendance'
  | 'classroom'
  | 'materials'
  | 'exams'
  | 'reports'
  | 'schedule';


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

  const isAttendanceEnabled =
    (studentPortalData?.institute?.featureFlags ?? activeInstitute?.featureFlags)?.enableAttendance !== false;
  const isClassroomEnabled =
    (studentPortalData?.institute?.featureFlags ?? activeInstitute?.featureFlags)?.enableClassroom !== false;

  const [showAttendanceModal, setShowAttendanceModal] = React.useState<boolean>(false);
  const [todayAttendanceRecord, setTodayAttendanceRecord] = React.useState<any>(null);
  const [attendanceRefreshKey, setAttendanceRefreshKey] = React.useState<number>(0);
  const [studentTab, setStudentTab] = React.useState<StudentNavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState<boolean>(false);
  const [reportsSubTab, setReportsSubTab] = React.useState<'tests' | 'monthly'>('tests');
  const [examFilter, setExamFilter] = React.useState<'all' | 'upcoming' | 'completed'>('all');
  const [timetableDayFilter, setTimetableDayFilter] = React.useState<string>('all');

  React.useEffect(() => {
    if (studentTab === 'attendance' && !isAttendanceEnabled) {
      setStudentTab('overview');
    } else if (studentTab === 'classroom' && !isClassroomEnabled) {
      setStudentTab('overview');
    }
  }, [studentTab, isAttendanceEnabled, isClassroomEnabled]);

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

    const member = studentPortalData.member || {};
    const enrolledBatches = (studentPortalData.batches || []).filter(
      (b: any) => Array.isArray(member.batchIds) && member.batchIds.includes(b.id)
    );
    const allExams = studentPortalData.exams || [];
    const completedExamsCount = allExams.filter(
      (e: any) => e.myAttempt?.status === 'submitted' || e.myAttempt?.status === 'auto_submitted'
    ).length;
    const completedMaterialsCount = materials.filter(
      (m: any) => m.myProgress?.completionStatus === 'completed'
    ).length;
    const allNotices = studentPortalData.notices || [];
    const pinnedNoticesCount = allNotices.filter((n: any) => Boolean(n.isPinned)).length;
    const allTimetable = studentPortalData.timetable || [];
    const todayWeekday = new Date().toLocaleDateString('en-US', { weekday: 'long' });
    const todayClasses = allTimetable.filter(
      (t: any) => String(t.dayOfWeek || '').trim().toLowerCase() === todayWeekday.toLowerCase()
    );
    const currentHour = new Date().getHours();
    const greeting =
      currentHour < 12 ? 'Good morning' : currentHour < 17 ? 'Good afternoon' : 'Good evening';

    const openTab = (tab: StudentNavTab) => {
      setStudentTab(tab);
      setMobileMenuOpen(false);
    };

    const openReportsTab = (subTab: 'tests' | 'monthly') => {
      setReportsSubTab(subTab);
      setStudentTab('reports');
      setMobileMenuOpen(false);
    };

    const openMaterialItem = (item: any) => {
      setActiveStudentMaterial(item);
      setStudentViewerSubTab('notes');
      setStudentPersonalNoteDraft(item.myProgress?.personalNotes || '');
      setStudentPracticeAnswers({});
      setStudentPracticeSubmitted(null);
      setStudentTab('materials');
      setMobileMenuOpen(false);
    };

    const studentNavItems: Array<{
      id: StudentNavTab;
      label: string;
      subtitle: string;
      icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
      badge?: string | number;
      badgeHighlight?: boolean;
    }> = [
      {
        id: 'overview',
        label: 'Overview',
        subtitle: 'Your daily academic snapshot',
        icon: LayoutDashboard
      },
      ...(isAttendanceEnabled
        ? [
            {
              id: 'attendance' as StudentNavTab,
              label: 'Attendance',
              subtitle: 'Live QR + Face + GPS check-in & monthly log',
              icon: QrCode
            }
          ]
        : []),
      ...(isClassroomEnabled
        ? [
            {
              id: 'classroom' as StudentNavTab,
              label: 'Classroom',
              subtitle: 'Subject files, assignments & doubt discussions',
              icon: BookOpen
            }
          ]
        : []),
      {
        id: 'materials',
        label: 'Study Material',
        subtitle: 'Assigned notes, mind maps, quizzes & flashcards',
        icon: FolderKanban,
        badge: materials.length > 0 ? materials.length : undefined
      },
      {
        id: 'exams',
        label: 'Tests & Exams',
        subtitle: 'Join live exams, view schedule & solutions',
        icon: ClipboardList,
        badge:
          liveEntryExams.length > 0
            ? `${liveEntryExams.length} LIVE`
            : allExams.length > 0
              ? allExams.length
              : undefined,
        badgeHighlight: liveEntryExams.length > 0
      },
      {
        id: 'reports',
        label: 'Reports & PDF',
        subtitle: 'Saved scorecards & monthly performance PDF',
        icon: FileBarChart2,
        badge: Number(studentPortalData?.myReportsCount || 0) > 0 ? studentPortalData.myReportsCount : undefined
      },
      {
        id: 'schedule',
        label: 'Notices & Schedule',
        subtitle: 'Institute announcements & weekly class schedule',
        icon: Bell,
        badge:
          pinnedNoticesCount > 0
            ? pinnedNoticesCount
            : allNotices.length > 0
              ? allNotices.length
              : undefined
      }
    ];

    const currentNavItem =
      studentNavItems.find(item => item.id === studentTab) || studentNavItems[0];
    const hasPersonalTools = Boolean(
      onOpenGamification ||
        onOpenWeakTopics ||
        onOpenRevision ||
        dashboardData.effectiveRole !== 'institute_student'
    );

    const studentInitials = String(member.name || 'Student')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part: string) => part[0]?.toUpperCase() || '')
      .join('') || 'S';

    const todayCompactDate = new Date().toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });

    const materialsPct =
      materials.length > 0 ? Math.round((completedMaterialsCount / materials.length) * 100) : 0;
    const examsPct =
      allExams.length > 0 ? Math.round((completedExamsCount / allExams.length) * 100) : 0;

    return (
      <div
        style={instituteScopeStyles}
        className="institute-mode-scope min-h-screen bg-[#F8F6F2] dark:bg-[#111111] text-[#171613] dark:text-[#F3F1EC] flex flex-col md:flex-row w-full max-w-full overflow-x-clip"
      >
        <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />

        {/* Mobile Drawer Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/45 backdrop-blur-xs md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Navigation Sidebar / Mobile Slide-Over Drawer */}
        <aside
          className={`fixed inset-y-0 left-0 z-50 h-screen w-72 md:w-64 bg-white dark:bg-[#161616] border-r border-[#EAE4DA] dark:border-[#262626] flex flex-col transition-transform duration-200 ease-in-out ${
            mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
          }`}
        >
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-4 space-y-5">
            {/* Brand Header */}
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={() => openTab('overview')}
                className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                title="Go to Dashboard Overview"
              >
                {activeInstitute?.branding?.logoUrl ? (
                  <img
                    src={activeInstitute.branding.logoUrl}
                    alt={activeInstitute.name}
                    className="h-9 w-9 rounded-xl object-contain border border-[#EAE4DA] dark:border-[#333333] bg-[#F8F6F2] dark:bg-[#222222] shrink-0"
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <div
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0 shadow-xs"
                    style={{ backgroundColor: themePrimary }}
                  >
                    {activeInstitute?.name?.[0] || 'I'}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-[#171613] dark:text-white truncate">
                    {activeInstitute?.branding?.instituteName || activeInstitute?.name}
                  </p>
                  <p
                    className="text-[10px] font-semibold uppercase tracking-wider truncate"
                    style={{ color: themePrimary }}
                  >
                    Student Portal
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg text-[#625F58] dark:text-[#A19D95] hover:bg-[#F3EFE8] dark:hover:bg-[#242424] md:hidden cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Compact Student Identity Card */}
            <div className="p-3 rounded-xl bg-[#FAF8F4] dark:bg-[#1E1E1E] border border-[#EAE4DA] dark:border-[#2A2A2A] space-y-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="h-9 w-9 rounded-full flex items-center justify-center text-xs font-extrabold shrink-0"
                  style={{
                    backgroundColor: hexToRgba(themePrimary, 0.12),
                    color: themePrimary
                  }}
                >
                  {studentInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#171613] dark:text-white truncate capitalize">
                    {member.name || 'Student'}
                  </p>
                  <p className="text-[10px] font-mono text-[#7C766C] dark:text-[#9A948A] truncate">
                    {member.loginId || 'Student ID'}
                  </p>
                </div>
              </div>

              {enrolledBatches.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {enrolledBatches.slice(0, 2).map((b: any) => (
                    <span
                      key={b.id}
                      className="px-2 py-0.5 rounded-md text-[10px] font-semibold uppercase tracking-wide truncate max-w-[118px] bg-white dark:bg-[#252525] border border-[#EAE4DA] dark:border-[#333333] text-[#4A4740] dark:text-[#D5D1C8]"
                    >
                      {b.name}
                    </span>
                  ))}
                  {enrolledBatches.length > 2 && (
                    <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-[#EFECE5] dark:bg-[#2A2A2A] text-[#625F58] dark:text-[#A19D95]">
                      +{enrolledBatches.length - 2}
                    </span>
                  )}
                </div>
              )}

              <div className="pt-2 border-t border-[#EAE4DA] dark:border-[#2A2A2A] flex items-center justify-between text-[10px] text-[#7C766C] dark:text-[#9A948A]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  <span>Status</span>
                </span>
                <span className="font-semibold text-[#171613] dark:text-[#E8E4DD]">
                  {member.planExpiryDate
                    ? new Date(member.planExpiryDate).toLocaleDateString()
                    : 'Active'}
                </span>
              </div>
            </div>

            {/* Primary Navigation */}
            <div className="space-y-1.5">
              <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#9A9387] dark:text-[#78736B]">
                Workspace
              </p>
              <nav className="space-y-0.5">
                {studentNavItems.map(item => {
                  const Icon = item.icon;
                  const active = studentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => openTab(item.id)}
                      style={
                        active
                          ? {
                              backgroundColor: hexToRgba(themePrimary, 0.09),
                              color: themePrimary
                            }
                          : undefined
                      }
                      className={`relative w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                        active
                          ? 'font-bold'
                          : 'font-medium text-[#5E5A52] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F5F2EC] dark:hover:bg-[#222222]'
                      }`}
                    >
                      {active && (
                        <span
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                          style={{ backgroundColor: themePrimary }}
                        />
                      )}
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className="h-4 w-4 shrink-0"
                          style={active ? { color: themePrimary } : undefined}
                        />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold leading-none tabular-nums shrink-0 ${
                            item.badgeHighlight
                              ? 'bg-emerald-500 text-white animate-pulse'
                              : active
                                ? 'bg-white dark:bg-[#161616] text-[#171613] dark:text-white border border-[#EAE4DA] dark:border-[#333333]'
                                : 'bg-[#F2EFE9] dark:bg-[#262626] text-[#625F58] dark:text-[#A19D95]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Study Tools */}
            {hasPersonalTools && (
              <div className="space-y-1.5 pt-3 border-t border-[#EAE4DA] dark:border-[#262626]">
                <p className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-[#9A9387] dark:text-[#78736B]">
                  Personal Tools
                </p>
                <div className="space-y-0.5">
                  {onOpenGamification && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenGamification();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5E5A52] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F5F2EC] dark:hover:bg-[#222222] cursor-pointer transition-colors"
                    >
                      <Award className="h-4 w-4 shrink-0" style={{ color: themePrimary }} />
                      <span>XP & Streak</span>
                    </button>
                  )}
                  {onOpenWeakTopics && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenWeakTopics();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5E5A52] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F5F2EC] dark:hover:bg-[#222222] cursor-pointer transition-colors"
                    >
                      <Target className="h-4 w-4 shrink-0" style={{ color: themePrimary }} />
                      <span>Weak Points</span>
                    </button>
                  )}
                  {onOpenRevision && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenRevision();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5E5A52] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F5F2EC] dark:hover:bg-[#222222] cursor-pointer transition-colors"
                    >
                      <RotateCcw className="h-4 w-4 shrink-0" style={{ color: themePrimary }} />
                      <span>Revision</span>
                    </button>
                  )}
                  {dashboardData.effectiveRole !== 'institute_student' && onNavigateHome && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onNavigateHome();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[#5E5A52] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F5F2EC] dark:hover:bg-[#222222] cursor-pointer transition-colors"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0" />
                      <span>Personal Workspace</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pinned Sidebar Footer */}
          <div className="shrink-0 px-3.5 py-3 border-t border-[#EAE4DA] dark:border-[#262626] bg-white dark:bg-[#161616] space-y-1.5">
            <ThemeToggle variant="menu-item" />
            <button
              type="button"
              onClick={handleInstituteLogout}
              className="w-full py-2 px-3 rounded-xl bg-transparent hover:bg-[#FBE8E6] dark:hover:bg-rose-950/40 text-[#625F58] hover:text-[#B42318] dark:text-[#A19D95] dark:hover:text-rose-300 font-semibold text-xs cursor-pointer transition-colors flex items-center justify-center gap-1.5"
              title="Log out of Institute Portal"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </aside>

        {/* Main Right Workspace Column */}
        <div className="flex-1 min-w-0 md:pl-64 flex flex-col min-h-screen">
          {/* Compact Contextual Sticky Top Header */}
          <header className="sticky top-0 z-30 h-14 sm:h-16 bg-[#F8F6F2]/90 dark:bg-[#111111]/90 backdrop-blur-md border-b border-[#EAE4DA] dark:border-[#242424] px-4 sm:px-8 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="p-2 -ml-1 rounded-xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#2A2A2A] text-[#171613] dark:text-white md:hidden cursor-pointer shrink-0"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-[#171613] dark:text-white truncate tracking-tight">
                  {currentNavItem.label}
                </h1>
                <p className="hidden sm:block text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                  {currentNavItem.subtitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="hidden lg:inline-flex items-center px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#2A2A2A] text-[11px] font-medium text-[#625F58] dark:text-[#A19D95]">
                {todayCompactDate}
              </span>
              <button
                type="button"
                onClick={() => openReportsTab('monthly')}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#2E2E2E] hover:bg-[#FAF8F4] dark:hover:bg-[#242424] text-[#171613] dark:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                title="View & Download Monthly Report PDF"
              >
                <FileBarChart2 className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                <span className="hidden sm:inline">Monthly PDF</span>
                <span className="sm:hidden">PDF</span>
              </button>
              {isAttendanceEnabled && (
                <button
                  type="button"
                  onClick={() => setShowAttendanceModal(true)}
                  className="px-3.5 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs hover:opacity-92 transition-opacity"
                  style={{ backgroundColor: themePrimary }}
                  title="Mark Live Class Attendance"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Mark Attendance</span>
                  <span className="sm:hidden">Attend</span>
                </button>
              )}
            </div>
          </header>

          {/* Main Scrollable Content */}
          <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 md:pb-12 max-w-6xl w-full mx-auto space-y-5">
            {errorMsg && (
              <div className="p-3.5 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[#B42318] dark:text-rose-300 text-xs flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  {errorMsg}
                </span>
                <button onClick={() => setErrorMsg('')} className="underline text-[11px] shrink-0 cursor-pointer">
                  Dismiss
                </button>
              </div>
            )}

            {successMsg && (
              <div className="p-3.5 rounded-xl bg-[#DCEDE2] dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#065F46] dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* LIVE EXAM START POPUP BANNER (10-MINUTE ENTRY WINDOW) - Pinned across tabs */}
            {liveEntryExams.length > 0 && !activeExamSession && (
              <div
                className="rounded-2xl p-4 sm:p-5 text-white shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                style={{ backgroundColor: themePrimary }}
              >
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-white/20">
                    <Clock className="h-3 w-3" /> Live Exam Entry Window Open (First 10 Mins Only)
                  </span>
                  <h2 className="text-base sm:text-lg font-bold">{liveEntryExams[0].title}</h2>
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

            {/* WAITING LOBBY (SCHEDULED TEST) - Pinned across tabs */}
            {activeLobbySession && !activeExamSession && (
              <div
                className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border-2 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6"
                style={{ borderColor: themePrimary }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5DACE] dark:border-[#2E2E2E] pb-4">
                  <div className="flex items-center gap-3">
                    <div
                      className="p-3 rounded-2xl"
                      style={{
                        backgroundColor: hexToRgba(themePrimary, 0.14),
                        color: themePrimary
                      }}
                    >
                      <Clock className="h-6 w-6" />
                    </div>
                    <div>
                      <span
                        className="text-[10px] font-mono uppercase font-bold"
                        style={{ color: themePrimary }}
                      >
                        Scheduled Exam Waiting Lobby
                      </span>
                      <h2 className="text-xl font-bold text-[#171613] dark:text-white">{activeLobbySession.title}</h2>
                      <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                        {activeLobbySession.subject}{' '}
                        {activeLobbySession.topic ? `• ${activeLobbySession.topic}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveLobbySession(null)}
                    className="px-4 py-2 rounded-xl bg-[#F0EFEC] dark:bg-[#2A2A2A] hover:bg-[#E5DACE] dark:hover:bg-[#333333] text-xs font-semibold cursor-pointer"
                  >
                    Leave Lobby
                  </button>
                </div>

                <div className="text-center py-6 space-y-4">
                  <span
                    className="inline-block px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider"
                    style={{
                      backgroundColor: hexToRgba(themePrimary, 0.14),
                      color: themePrimary
                    }}
                  >
                    Test Starts In
                  </span>
                  <div
                    className="text-5xl sm:text-6xl font-mono font-extrabold tracking-tight"
                    style={{ color: themePrimary }}
                  >
                    {Math.floor(activeLobbySession.remainingSecondsUntilStart / 60)}:
                    {String(activeLobbySession.remainingSecondsUntilStart % 60).padStart(2, '0')}
                  </div>
                  <p className="text-xs text-[#625F58] dark:text-[#A19D95] max-w-md mx-auto">
                    Please stay on this page. When the countdown reaches zero, you will automatically enter
                    the test hall without any manual refresh.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center">
                    <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">Questions</span>
                    <p className="text-base font-bold text-[#171613] dark:text-white">
                      {activeLobbySession.questionCount} MCQs
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center">
                    <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">Duration</span>
                    <p className="text-base font-bold text-[#171613] dark:text-white">
                      {activeLobbySession.durationMinutes} Minutes
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center">
                    <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">Total Marks</span>
                    <p className="text-base font-bold" style={{ color: themePrimary }}>
                      {activeLobbySession.totalMarks} Marks
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-center">
                    <span className="text-[10px] uppercase font-bold text-[#625F58] dark:text-[#A19D95]">Late Entry</span>
                    <p className="text-base font-bold text-[#B42318] dark:text-rose-400">Max 10 Mins</p>
                  </div>
                </div>

                {activeLobbySession.instructions && (
                  <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333333] text-xs text-[#625F58] dark:text-[#A19D95] space-y-1">
                    <p className="font-bold text-[#171613] dark:text-white">Instructions:</p>
                    <p>{activeLobbySession.instructions}</p>
                  </div>
                )}
              </div>
            )}

            {/* TAB 1: DASHBOARD OVERVIEW */}
            {studentTab === 'overview' && (
              <div className="space-y-6">
                {/* Elevated Clean Welcome Hero Card */}
                <div className="relative overflow-hidden rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] p-5 sm:p-6 shadow-[0_1px_2px_rgba(17,17,17,0.04)] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
                  <div
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ backgroundColor: themePrimary }}
                  />
                  <div
                    className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full opacity-50 blur-2xl"
                    style={{ backgroundColor: hexToRgba(themePrimary, 0.08) }}
                  />
                  <div className="relative space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.1),
                          color: themePrimary
                        }}
                      >
                        <Sparkles className="h-3 w-3" />
                        <span>{todayWeekday}</span>
                      </span>
                      {enrolledBatches.map((b: any) => (
                        <span
                          key={b.id}
                          className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wide bg-[#F5F2EC] dark:bg-[#252525] border border-[#EAE4DA] dark:border-[#333333] text-[#4A4740] dark:text-[#D5D1C8]"
                        >
                          {b.name}
                        </span>
                      ))}
                    </div>
                    <h2 className="text-xl sm:text-2xl font-bold text-[#171613] dark:text-white tracking-tight capitalize">
                      {greeting}, {member.name || 'Student'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95] max-w-2xl">
                      {todayClasses.length} {todayClasses.length === 1 ? 'class' : 'classes'} today
                      {' • '}
                      {allExams.length} assigned {allExams.length === 1 ? 'test' : 'tests'}
                      {' • '}
                      {materials.length} study {materials.length === 1 ? 'note' : 'notes'}
                    </p>
                  </div>

                  <div className="relative flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openTab('materials')}
                      className="px-4 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#242424] border border-[#EAE4DA] dark:border-[#333333] hover:bg-[#F2EFE9] dark:hover:bg-[#2C2C2C] text-[#171613] dark:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <FolderKanban className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                      <span>Study Material</span>
                    </button>
                    {isClassroomEnabled ? (
                      <button
                        type="button"
                        onClick={() => openTab('classroom')}
                        className="px-4 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#242424] border border-[#EAE4DA] dark:border-[#333333] hover:bg-[#F2EFE9] dark:hover:bg-[#2C2C2C] text-[#171613] dark:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <BookOpen className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                        <span>Open Classroom</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openTab('exams')}
                        className="px-4 py-2 rounded-xl bg-[#FAF8F4] dark:bg-[#242424] border border-[#EAE4DA] dark:border-[#333333] hover:bg-[#F2EFE9] dark:hover:bg-[#2C2C2C] text-[#171613] dark:text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <ClipboardList className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                        <span>View Tests</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* 4 Clickable KPI Summary Cards */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <button
                    type="button"
                    onClick={() => openTab('materials')}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer group space-y-2.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C766C] dark:text-[#9A948A]">
                        Study Material
                      </span>
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.1),
                          color: themePrimary
                        }}
                      >
                        <FolderKanban className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-2xl font-bold text-[#171613] dark:text-white tabular-nums tracking-tight">
                        {materials.length}
                      </p>
                      <div className="h-1 w-full rounded-full bg-[#EFECE5] dark:bg-[#2A2A2A] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${materialsPct}%`, backgroundColor: themePrimary }}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] flex items-center justify-between">
                      <span>
                        {completedMaterialsCount} completed • {organizedFolderGroups.length}{' '}
                        {organizedFolderGroups.length === 1 ? 'folder' : 'folders'}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openTab('exams')}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer group space-y-2.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C766C] dark:text-[#9A948A]">
                        Tests & Exams
                      </span>
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.1),
                          color: themePrimary
                        }}
                      >
                        <ClipboardList className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <p className="text-2xl font-bold text-[#171613] dark:text-white tabular-nums tracking-tight">
                        {allExams.length}
                      </p>
                      <div className="h-1 w-full rounded-full bg-[#EFECE5] dark:bg-[#2A2A2A] overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{ width: `${examsPct}%`, backgroundColor: themePrimary }}
                        />
                      </div>
                    </div>
                    <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] flex items-center justify-between">
                      <span className={liveEntryExams.length > 0 ? 'font-bold text-emerald-600 dark:text-emerald-400' : ''}>
                        {liveEntryExams.length > 0
                          ? `${liveEntryExams.length} live right now`
                          : `${completedExamsCount} completed`}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openReportsTab('tests')}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer group space-y-2.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C766C] dark:text-[#9A948A]">
                        Saved Reports
                      </span>
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.1),
                          color: themePrimary
                        }}
                      >
                        <FileBarChart2 className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-bold text-[#171613] dark:text-white tabular-nums tracking-tight">
                        {Number(studentPortalData?.myReportsCount || 0)}
                      </p>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300">
                        PDF Ready
                      </span>
                    </div>
                    <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] flex items-center justify-between pt-1">
                      <span>Scorecards & Monthly PDF</span>
                      <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => openTab('schedule')}
                    className="text-left p-4 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] hover:-translate-y-0.5 hover:shadow-sm transition-all cursor-pointer group space-y-2.5 shadow-[0_1px_2px_rgba(17,17,17,0.03)]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#7C766C] dark:text-[#9A948A]">
                        Today&apos;s Classes
                      </span>
                      <span
                        className="w-8 h-8 rounded-xl flex items-center justify-center"
                        style={{
                          backgroundColor: hexToRgba(themePrimary, 0.1),
                          color: themePrimary
                        }}
                      >
                        <Calendar className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-2xl font-bold text-[#171613] dark:text-white tabular-nums tracking-tight">
                        {todayClasses.length}
                      </p>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold bg-[#F2EFE9] dark:bg-[#262626] text-[#5E5A52] dark:text-[#A19D95]">
                        {pinnedNoticesCount > 0 ? `${pinnedNoticesCount} pinned` : todayWeekday.slice(0, 3)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] flex items-center justify-between pt-1">
                      <span>
                        {allNotices.length} institute {allNotices.length === 1 ? 'notice' : 'notices'}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 group-hover:translate-x-0.5 transition-transform shrink-0" />
                    </p>
                  </button>
                </div>

                {/* Balanced 2-Column Overview Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left Column (Tests & Continue Studying) */}
                  <div className="lg:col-span-7 space-y-5">
                    {/* Quick Join & Upcoming Exams */}
                    <div className="rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                          <ClipboardList className="h-4 w-4" style={{ color: themePrimary }} />
                          <span>Assigned Tests & Room Join</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => openTab('exams')}
                          className="text-xs font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                          style={{ color: themePrimary }}
                        >
                          <span>View All ({allExams.length})</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="p-4 border-b border-[#F2EDE5] dark:border-[#262626] bg-[#FAF8F4]/70 dark:bg-[#161616]/50">
                        <form onSubmit={handleJoinExamByCode} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={joinRoomCodeInput}
                            onChange={e => setJoinRoomCodeInput(e.target.value.toUpperCase())}
                            placeholder="Enter Exam Room Code (e.g. EXAM-1234)"
                            className="flex-1 rounded-xl border border-[#EAE4DA] dark:border-[#333333] bg-white dark:bg-[#1B1B1B] text-[#171613] dark:text-white px-3.5 py-2 text-xs font-mono uppercase outline-none placeholder-[#9A9387]"
                          />
                          <button
                            type="submit"
                            className="px-4 py-2 rounded-xl text-white font-bold text-xs cursor-pointer shrink-0 hover:opacity-92 transition-opacity"
                            style={{ backgroundColor: themePrimary }}
                          >
                            Join
                          </button>
                        </form>
                      </div>

                      {allExams.length === 0 ? (
                        <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                          No tests assigned to your batch yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                          {allExams.slice(0, 3).map((ex: any) => {
                            const pct = Number(ex.myAttempt?.percentage ?? 0);
                            const scoreTone =
                              pct >= 75
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : pct >= 40
                                  ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                                  : 'bg-[#F5F2EC] dark:bg-[#252525] text-[#5E5A52] dark:text-[#D5D1C8] border-[#EAE4DA] dark:border-[#333333]';

                            return (
                              <div
                                key={ex.id}
                                className="px-5 py-3.5 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <p className="font-semibold text-[#171613] dark:text-white truncate">
                                    {ex.title}
                                  </p>
                                  <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                    {ex.subject} • {ex.questionCount} MCQs •{' '}
                                    {ex.roomType === 'instant'
                                      ? 'Instant Live Test'
                                      : new Date(ex.scheduledStartAt).toLocaleString()}
                                  </p>
                                </div>
                                <div className="shrink-0 flex items-center gap-2">
                                  {ex.myAttempt?.status === 'submitted' ||
                                  ex.myAttempt?.status === 'auto_submitted' ? (
                                    <>
                                      <span
                                        className={`px-2 py-1 rounded-lg border text-[11px] font-bold tabular-nums ${scoreTone}`}
                                      >
                                        {pct}%
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleOpenStudentExamReport(ex.id)}
                                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#252525] border border-[#EAE4DA] dark:border-[#333333] hover:bg-[#FAF8F4] dark:hover:bg-[#2E2E2E] font-semibold text-[11px] text-[#171613] dark:text-white cursor-pointer flex items-center gap-1.5 transition-colors"
                                      >
                                        <Trophy className="h-3.5 w-3.5" style={{ color: themePrimary }} />
                                        <span>Solutions</span>
                                      </button>
                                    </>
                                  ) : ex.canEnterNow ? (
                                    <button
                                      type="button"
                                      onClick={() => handleStudentStartExam(ex)}
                                      className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer"
                                    >
                                      {ex.myAttempt?.status === 'in_progress' ? 'Resume Exam' : 'Start Live Exam'}
                                    </button>
                                  ) : ex.canEnterLobby || ex.isLobbyOpen ? (
                                    <button
                                      type="button"
                                      onClick={() => handleStudentStartExam(ex)}
                                      className="px-3.5 py-1.5 rounded-lg font-semibold text-[11px] cursor-pointer border transition-colors"
                                      style={{
                                        backgroundColor: hexToRgba(themePrimary, 0.08),
                                        color: themePrimary,
                                        borderColor: hexToRgba(themePrimary, 0.25)
                                      }}
                                    >
                                      Enter Lobby
                                    </button>
                                  ) : (
                                    <span className="inline-block px-2.5 py-1 rounded-lg bg-[#F5F2EC] dark:bg-[#252525] text-[#7C766C] dark:text-[#9A948A] text-[10px] font-semibold">
                                      {ex.entryWindowClosed ? 'Window Closed' : 'Scheduled'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Continue Studying Preview */}
                    <div className="rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                          <FileText className="h-4 w-4" style={{ color: themePrimary }} />
                          <span>Continue Studying</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => openTab('materials')}
                          className="text-xs font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                          style={{ color: themePrimary }}
                        >
                          <span>All ({materials.length})</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {materials.length === 0 ? (
                        <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                          No study materials assigned yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                          {materials.slice(0, 3).map((item: any) => {
                            const isDone = item.myProgress?.completionStatus === 'completed';
                            return (
                              <div
                                key={item.assignment.id}
                                className="px-5 py-3.5 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] transition-colors flex items-center justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <p className="text-xs font-semibold text-[#171613] dark:text-white truncate">
                                      {item.masterContent?.title}
                                    </p>
                                    {isDone && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold shrink-0">
                                        <CheckCircle2 className="h-3 w-3" />
                                        Done
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                    {item.masterContent?.subject || 'General'}
                                    {item.masterContent?.folderName ? ` • ${item.masterContent.folderName}` : ''}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openMaterialItem(item)}
                                  className="px-3.5 py-1.5 rounded-lg text-white text-[11px] font-bold cursor-pointer shrink-0 hover:opacity-92 transition-opacity"
                                  style={{ backgroundColor: themePrimary }}
                                >
                                  Open
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column (Today's Timetable, Latest Notices, Quick Access) */}
                  <div className="lg:col-span-5 space-y-5">
                    {/* Today's Classes Preview */}
                    <div className="rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                          <Calendar className="h-4 w-4" style={{ color: themePrimary }} />
                          <span>
                            {todayClasses.length > 0
                              ? `Today's Timetable (${todayWeekday})`
                              : 'Weekly Class Schedule'}
                          </span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => openTab('schedule')}
                          className="text-xs font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                          style={{ color: themePrimary }}
                        >
                          <span>Full Timetable</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {allTimetable.length === 0 ? (
                        <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                          No class slots scheduled for your batch yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                          {(todayClasses.length > 0 ? todayClasses : allTimetable.slice(0, 4)).map((t: any) => (
                            <div
                              key={t.id}
                              className="px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] transition-colors flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#171613] dark:text-white truncate">{t.subject}</p>
                                <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                  {t.dayOfWeek} • {t.teacherName || 'Faculty'}
                                </p>
                              </div>
                              <span
                                className="font-mono text-[10px] font-bold px-2.5 py-1 rounded-lg shrink-0 tabular-nums"
                                style={{
                                  backgroundColor: hexToRgba(themePrimary, 0.1),
                                  color: themePrimary
                                }}
                              >
                                {t.startTime} - {t.endTime}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Latest Notices Preview */}
                    <div className="rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                          <Bell className="h-4 w-4" style={{ color: themePrimary }} />
                          <span>Latest Notices</span>
                        </h3>
                        <button
                          type="button"
                          onClick={() => openTab('schedule')}
                          className="text-xs font-semibold flex items-center gap-1 cursor-pointer hover:underline"
                          style={{ color: themePrimary }}
                        >
                          <span>All ({allNotices.length})</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {allNotices.length === 0 ? (
                        <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                          No announcements published yet.
                        </p>
                      ) : (
                        <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                          {allNotices.slice(0, 3).map((n: any) => {
                            const isPinned = Boolean(n.isPinned);
                            return (
                              <div
                                key={n.id}
                                className="px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] transition-colors text-xs space-y-1"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="font-semibold text-[#171613] dark:text-white truncate flex items-center gap-1.5">
                                    {isPinned && (
                                      <Pin className="h-3 w-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                    )}
                                    <span className="truncate">{n.title}</span>
                                  </p>
                                  <span className="text-[10px] text-[#8C867C] dark:text-[#9A948A] shrink-0">
                                    {n.createdAt
                                      ? new Date(n.createdAt).toLocaleDateString('en-US', {
                                          month: 'short',
                                          day: 'numeric'
                                        })
                                      : 'Recent'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] line-clamp-2 leading-relaxed">
                                  {n.description}
                                </p>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Unified Quick Access Modules Card */}
                    <div className="rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                      <div className="px-5 py-3.5 border-b border-[#F2EDE5] dark:border-[#262626]">
                        <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                          Quick Access
                        </h3>
                      </div>
                      <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                        {isAttendanceEnabled && (
                          <button
                            type="button"
                            onClick={() => openTab('attendance')}
                            className="w-full px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] flex items-center justify-between gap-3 cursor-pointer transition-colors text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: hexToRgba(themePrimary, 0.1),
                                  color: themePrimary
                                }}
                              >
                                <QrCode className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#171613] dark:text-white">
                                  Attendance & Calendar
                                </p>
                                <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                  {todayAttendanceRecord
                                    ? 'Today verified • View monthly report'
                                    : 'Live QR check-in & subject stats'}
                                </p>
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 text-[#8C867C] shrink-0" />
                          </button>
                        )}

                        {isClassroomEnabled && (
                          <button
                            type="button"
                            onClick={() => openTab('classroom')}
                            className="w-full px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] flex items-center justify-between gap-3 cursor-pointer transition-colors text-left"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                                style={{
                                  backgroundColor: hexToRgba(themePrimary, 0.1),
                                  color: themePrimary
                                }}
                              >
                                <BookOpen className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#171613] dark:text-white">
                                  Batch Classroom
                                </p>
                                <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                  Documents, assignments & doubt comments
                                </p>
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 text-[#8C867C] shrink-0" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => openReportsTab('monthly')}
                          className="w-full px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] flex items-center justify-between gap-3 cursor-pointer transition-colors text-left"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: hexToRgba(themePrimary, 0.1),
                                color: themePrimary
                              }}
                            >
                              <FileBarChart2 className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#171613] dark:text-white">
                                Monthly Performance PDF
                              </p>
                              <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A] truncate">
                                Progress charts & faculty remarks
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-[#8C867C] shrink-0" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ATTENDANCE & MONTHLY CALENDAR */}
            {studentTab === 'attendance' && isAttendanceEnabled && (
              <div className="space-y-5">
                <div className="relative overflow-hidden rounded-2xl p-5 bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(17,17,17,0.04)]">
                  <div
                    className="absolute inset-x-0 top-0 h-[3px]"
                    style={{ backgroundColor: themePrimary }}
                  />
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <div
                      className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: hexToRgba(themePrimary, 0.12),
                        color: themePrimary
                      }}
                    >
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm sm:text-base font-bold text-[#171613] dark:text-white leading-tight">
                          Live Anti-Proxy Attendance
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
                          Live QR + Face + GPS
                        </span>
                        {todayAttendanceRecord && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap"
                            style={{
                              backgroundColor: hexToRgba(themePrimary, 0.12),
                              color: themePrimary
                            }}
                          >
                            ✓ Marked Today
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
                        Scan the live dynamic QR code on the teacher screen to verify presence and earn +15 XP.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAttendanceModal(true)}
                    className="w-full sm:w-auto justify-center px-5 py-2.5 rounded-xl text-white font-bold text-xs shrink-0 flex items-center gap-2 shadow-xs hover:opacity-92 transition-opacity cursor-pointer"
                    style={{ backgroundColor: themePrimary }}
                  >
                    <Camera className="w-4 h-4" />
                    Mark Attendance Now
                  </button>
                </div>

                <StudentCalendarAttendancePanel
                  instituteId={selectedInstituteId}
                  refreshKey={attendanceRefreshKey}
                  themePrimary={themePrimary}
                  onOpenAttendanceModal={() => setShowAttendanceModal(true)}
                />
              </div>
            )}

            {/* TAB 3: BATCH CLASSROOM */}
            {studentTab === 'classroom' && isClassroomEnabled && (
              <StudentClassroomPanel
                instituteId={selectedInstituteId}
                batches={studentPortalData.batches || []}
                themePrimary={themePrimary}
                apiFetch={apiFetch}
                currentUserId={studentPortalData?.member?.userId || ''}
              />
            )}

            {/* TAB 4: ASSIGNED STUDY MATERIAL & INLINE VIEWER */}
            {studentTab === 'materials' && (
              <div className="space-y-4">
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
                    <div className="flex flex-wrap items-center gap-2">
                      {activeStudentMaterial.myProgress?.completionStatus === 'completed' ? (
                        <span className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Completed</span>
                        </span>
                      ) : (
                        <span
                          className="px-3 py-1.5 rounded-xl bg-[#F5F2EC] dark:bg-[#252525] border border-[#EAE4DA] dark:border-[#333333] text-[#625F58] dark:text-[#A19D95] text-[11px] font-semibold flex items-center gap-1.5"
                          title="This note is marked completed automatically when you finish its Learning Mode or submit its Practice Quiz"
                        >
                          <Clock className="h-3.5 w-3.5" />
                          <span>Finish Learning Mode or Quiz to complete</span>
                        </span>
                      )}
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
                          setActiveStudentMaterial((prev: any) =>
                            prev
                              ? {
                                  ...prev,
                                  myProgress: { ...(prev.myProgress || {}), completionStatus: 'completed' }
                                }
                              : prev
                          );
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
                          setActiveStudentMaterial((prev: any) =>
                            prev
                              ? {
                                  ...prev,
                                  myProgress: { ...(prev.myProgress || {}), completionStatus: 'completed' }
                                }
                              : prev
                          );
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
                      Save Personal Notes
                    </button>
                  </div>
                </div>
              )}
              </div>
            )}

            {/* TAB 5: TESTS & EXAMS */}
            {studentTab === 'exams' && (() => {
              const filteredExams = allExams.filter((ex: any) => {
                const isDone =
                  ex.myAttempt?.status === 'submitted' ||
                  ex.myAttempt?.status === 'auto_submitted';
                if (examFilter === 'completed') return isDone;
                if (examFilter === 'upcoming') return !isDone;
                return true;
              });

              return (
                <div className="space-y-5">
                  {/* Top Bar: Room Code Join + Quick Reports Shortcuts */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                    <form
                      onSubmit={handleJoinExamByCode}
                      className="lg:col-span-7 p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
                    >
                      <div className="flex-1 min-w-0">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] mb-1">
                          Join Exam by Room Code
                        </label>
                        <input
                          type="text"
                          value={joinRoomCodeInput}
                          onChange={e => setJoinRoomCodeInput(e.target.value.toUpperCase())}
                          placeholder="Enter Code (e.g. EXAM-1234)"
                          className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#1A1A1A] text-[#171613] dark:text-white px-3 py-2 text-xs font-mono uppercase outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="sm:self-end px-5 py-2 rounded-xl text-white font-bold text-xs cursor-pointer shrink-0 hover:opacity-90 transition-opacity"
                        style={{ backgroundColor: themePrimary }}
                      >
                        Join Exam
                      </button>
                    </form>

                    <div className="lg:col-span-5 p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#171613] dark:text-white">
                          Scorecards & Monthly Report
                        </p>
                        <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          {Number(studentPortalData?.myReportsCount || 0)} saved reports archived
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openReportsTab('tests')}
                          className="px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] hover:bg-[#F0EAE0] dark:hover:bg-[#2E2E2E] text-xs font-bold cursor-pointer flex items-center gap-1.5"
                          style={{ color: themePrimary }}
                        >
                          <Trophy className="h-3.5 w-3.5" />
                          <span>My Reports</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openReportsTab('monthly')}
                          className="px-3 py-2 rounded-xl text-white text-xs font-bold cursor-pointer flex items-center gap-1.5 hover:opacity-90"
                          style={{ backgroundColor: themePrimary }}
                        >
                          <FileBarChart2 className="h-3.5 w-3.5" />
                          <span>Monthly PDF</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Segmented Filter Control */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EFECE5] dark:bg-[#202020] border border-[#EAE4DA] dark:border-[#2A2A2A]">
                      {(
                        [
                          { id: 'all', label: `All Tests (${allExams.length})` },
                          {
                            id: 'upcoming',
                            label: `Live & Upcoming (${allExams.filter((e: any) => e.myAttempt?.status !== 'submitted' && e.myAttempt?.status !== 'auto_submitted').length})`
                          },
                          { id: 'completed', label: `Completed (${completedExamsCount})` }
                        ] as const
                      ).map(tab => {
                        const active = examFilter === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setExamFilter(tab.id)}
                            style={active ? { color: themePrimary } : undefined}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all ${
                              active
                                ? 'bg-white dark:bg-[#161616] shadow-2xs'
                                : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                            }`}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {filteredExams.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] text-center text-xs text-[#7C766C] dark:text-[#9A948A]">
                      No tests match this filter yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredExams.map((ex: any) => (
                        <div
                          key={ex.id}
                          className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] flex flex-col justify-between gap-3.5 text-xs shadow-[0_1px_2px_rgba(17,17,17,0.04)]"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <span className="font-bold text-sm text-[#171613] dark:text-white block">
                                  {ex.title}
                                </span>
                                <span className="text-[11px] text-[#7C766C] dark:text-[#9A948A]">
                                  {ex.subject} {ex.topic ? `• ${ex.topic}` : ''}
                                </span>
                              </div>
                              <span
                                className="font-mono text-[10px] px-2.5 py-1 rounded-lg font-bold shrink-0"
                                style={{
                                  backgroundColor: hexToRgba(themePrimary, 0.1),
                                  color: themePrimary
                                }}
                              >
                                {ex.questionCount} MCQs • {ex.totalMarks || ex.questionCount} Marks
                              </span>
                            </div>
                            <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A]">
                              {ex.roomType === 'instant'
                                ? 'Instant Live Test'
                                : `Scheduled: ${new Date(ex.scheduledStartAt).toLocaleString()}`}
                            </p>
                          </div>

                          {ex.myAttempt?.status === 'submitted' ||
                          ex.myAttempt?.status === 'auto_submitted' ? (
                            <div className="space-y-2 pt-1">
                              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[#065F46] dark:text-emerald-300 font-semibold text-[11px] flex items-center justify-between">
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
                                className="w-full py-2 px-3 rounded-xl text-white font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 transition-opacity hover:opacity-92 shadow-xs"
                                style={{ backgroundColor: themePrimary }}
                              >
                                <Trophy className="h-3.5 w-3.5" />
                                <span>View Solutions, Explanations & Leaderboard</span>
                              </button>
                            </div>
                          ) : ex.canEnterNow ? (
                            <button
                              type="button"
                              onClick={() => handleStudentStartExam(ex)}
                              className="w-full py-2.5 rounded-xl text-white font-bold text-xs cursor-pointer shadow-xs hover:opacity-92"
                              style={{ backgroundColor: themePrimary }}
                            >
                              {ex.myAttempt?.status === 'in_progress'
                                ? 'Resume Exam Hall'
                                : 'Start Exam (10-Min Window Open)'}
                            </button>
                          ) : ex.canEnterLobby || ex.isLobbyOpen ? (
                            <button
                              type="button"
                              onClick={() => handleStudentStartExam(ex)}
                              className="w-full py-2.5 rounded-xl font-bold text-xs cursor-pointer flex items-center justify-center gap-1.5 border transition-colors"
                              style={{
                                backgroundColor: hexToRgba(themePrimary, 0.08),
                                color: themePrimary,
                                borderColor: hexToRgba(themePrimary, 0.25)
                              }}
                            >
                              <Clock className="h-3.5 w-3.5" />
                              <span>Enter Waiting Lobby</span>
                            </button>
                          ) : ex.entryWindowClosed ? (
                            <div className="p-2.5 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 text-[#B42318] dark:text-rose-300 text-[11px] font-medium">
                              Entry closed: first 10 minutes elapsed
                            </div>
                          ) : (
                            <div className="p-2.5 rounded-xl bg-[#F5F2EC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] text-[11px]">
                              Upcoming — Lobby opens at scheduled start time
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* TAB 6: REPORTS & MONTHLY PDF */}
            {studentTab === 'reports' && (
              <StudentMyReportsModal
                embedded={true}
                open={true}
                instituteId={selectedInstituteId}
                apiFetch={apiFetch}
                onOpenDetailedReport={examId => handleOpenStudentExamReport(examId)}
                initialTab={reportsSubTab}
                themePrimary={themePrimary}
              />
            )}

            {/* TAB 7: NOTICES & BATCH TIMETABLE */}
            {studentTab === 'schedule' && (() => {
              const distinctDays = Array.from(
                new Set(
                  allTimetable
                    .map((t: any) => String(t.dayOfWeek || '').trim())
                    .filter(Boolean)
                )
              ) as string[];

              const filteredTimetable = allTimetable.filter((t: any) => {
                if (timetableDayFilter === 'all') return true;
                if (timetableDayFilter === 'today') {
                  return String(t.dayOfWeek || '').trim().toLowerCase() === todayWeekday.toLowerCase();
                }
                return String(t.dayOfWeek || '').trim().toLowerCase() === timetableDayFilter.toLowerCase();
              });

              return (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Notices Column */}
                  <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                        <Bell className="h-4 w-4" style={{ color: themePrimary }} />
                        <span>Institute & Batch Notices</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-[#7C766C] dark:text-[#9A948A]">
                        {allNotices.length} Total
                      </span>
                    </div>

                    {allNotices.length === 0 ? (
                      <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                        No announcements published yet.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                        {allNotices.map((n: any) => {
                          const isPinned = Boolean(n.isPinned);
                          return (
                            <div
                              key={n.id}
                              className={`px-5 py-4 transition-colors space-y-1.5 text-xs ${
                                isPinned
                                  ? 'bg-amber-50/60 dark:bg-amber-950/20'
                                  : 'hover:bg-[#FAF8F4] dark:hover:bg-[#222222]'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-[#171613] dark:text-white flex items-center gap-1.5">
                                  {isPinned && (
                                    <Pin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  )}
                                  <span>{n.title}</span>
                                </p>
                                {isPinned ? (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 font-bold text-[9px] uppercase tracking-wider shrink-0">
                                    Important
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md bg-[#F5F2EC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] font-medium text-[9px] shrink-0">
                                    {n.targetScope === 'institute' ? 'Institute-wide' : 'Batch Notice'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[#625F58] dark:text-[#B9B4AC] text-xs leading-relaxed">
                                {n.description}
                              </p>
                              <div className="text-[10px] text-[#8C867C] dark:text-[#9A948A] flex items-center justify-between pt-0.5">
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
                      </div>
                    )}
                  </div>

                  {/* Timetable Column */}
                  <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#1B1B1B] border border-[#EAE4DA] dark:border-[#282828] shadow-[0_1px_2px_rgba(17,17,17,0.04)] overflow-hidden">
                    <div className="px-5 py-4 border-b border-[#F2EDE5] dark:border-[#262626] flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold flex items-center gap-2 text-[#171613] dark:text-white">
                        <Calendar className="h-4 w-4" style={{ color: themePrimary }} />
                        <span>Batch Timetable</span>
                      </h3>
                      <span className="text-[11px] font-semibold text-[#7C766C] dark:text-[#9A948A]">
                        {allTimetable.length} {allTimetable.length === 1 ? 'Slot' : 'Slots'}
                      </span>
                    </div>

                    {allTimetable.length > 0 && (
                      <div className="px-5 py-3 border-b border-[#F2EDE5] dark:border-[#262626] bg-[#FAF8F4]/70 dark:bg-[#161616]/40">
                        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#EFECE5] dark:bg-[#222222]">
                          {[
                            { id: 'all', label: 'All' },
                            { id: 'today', label: `Today (${todayWeekday.slice(0, 3)})` },
                            ...distinctDays.map(d => ({ id: d, label: d.slice(0, 3) }))
                          ].map(pill => {
                            const active = timetableDayFilter === pill.id;
                            return (
                              <button
                                key={pill.id}
                                type="button"
                                onClick={() => setTimetableDayFilter(pill.id)}
                                style={active ? { color: themePrimary } : undefined}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                                  active
                                    ? 'bg-white dark:bg-[#161616] shadow-2xs'
                                    : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                                }`}
                              >
                                {pill.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {allTimetable.length === 0 ? (
                      <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                        No class slots scheduled for your batch.
                      </p>
                    ) : filteredTimetable.length === 0 ? (
                      <p className="text-xs text-[#7C766C] dark:text-[#9A948A] p-5">
                        No classes scheduled for this day filter.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#F2EDE5] dark:divide-[#262626]">
                        {filteredTimetable.map((t: any) => {
                          const isToday =
                            String(t.dayOfWeek || '').trim().toLowerCase() === todayWeekday.toLowerCase();
                          return (
                            <div
                              key={t.id}
                              className="px-5 py-3 hover:bg-[#FAF8F4] dark:hover:bg-[#222222] transition-colors text-xs flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="font-semibold text-[#171613] dark:text-white truncate">
                                    {t.subject}
                                  </p>
                                  {isToday && (
                                    <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                                      Today
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#7C766C] dark:text-[#9A948A]">
                                  {t.dayOfWeek} • {t.teacherName || 'Faculty'}
                                </p>
                              </div>
                              <span
                                className="font-mono text-[11px] font-bold px-2.5 py-1 rounded-lg shrink-0 tabular-nums"
                                style={{
                                  backgroundColor: hexToRgba(themePrimary, 0.1),
                                  color: themePrimary
                                }}
                              >
                                {t.startTime} - {t.endTime}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
          </main>

          {/* Mobile Bottom Quick Navigation Bar */}
          <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 dark:bg-[#161616]/95 backdrop-blur-md border-t border-[#EAE4DA] dark:border-[#262626] px-2 py-1.5 flex items-center justify-around">
            {[
              { id: 'overview' as StudentNavTab, label: 'Home', icon: LayoutDashboard },
              { id: 'materials' as StudentNavTab, label: 'Material', icon: FolderKanban },
              { id: 'exams' as StudentNavTab, label: 'Exams', icon: ClipboardList },
              ...(isAttendanceEnabled
                ? [{ id: 'attendance' as StudentNavTab, label: 'Attend', icon: QrCode }]
                : isClassroomEnabled
                  ? [{ id: 'classroom' as StudentNavTab, label: 'Class', icon: BookOpen }]
                  : [{ id: 'reports' as StudentNavTab, label: 'Reports', icon: FileBarChart2 }])
            ].map(item => {
              const Icon = item.icon;
              const active = studentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openTab(item.id)}
                  style={active ? { color: themePrimary } : undefined}
                  className={`flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] cursor-pointer ${
                    active ? 'font-bold' : 'font-medium text-[#625F58] dark:text-[#A19D95]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex flex-col items-center gap-0.5 px-3 py-1 rounded-xl text-[10px] font-medium text-[#625F58] dark:text-[#A19D95] cursor-pointer"
            >
              <Menu className="h-4 w-4" />
              <span>More</span>
            </button>
          </nav>
        </div>

        {/* Detailed Solutions & Leaderboard Modal for Students */}
        {renderDetailedReportModal()}

        {isAttendanceEnabled && showAttendanceModal && (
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
