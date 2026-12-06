import React, { useState, useEffect, Suspense, lazy } from 'react';
import { parseBulkStudentCsvLine, isCsvHeaderRow } from '../../utils/bulkStudentCsv';
import {
  ArrowLeft,
  Building2,
  Users,
  GraduationCap,
  Layers,
  FolderKanban,
  FileText,
  CheckSquare,
  ClipboardList,
  BarChart3,
  Bell,
  BellRing,
  Calendar,
  Wallet,
  Palette,
  Settings,
  Plus,
  Sparkles,
  Play,
  CheckCircle2,
  AlertCircle,
  Clock,
  Lock,
  Unlock,
  RefreshCw,
  Trash2,
  Eye,
  EyeOff,
  LogOut,
  Send,
  Upload,
  ShieldCheck,
  Award,
  Target,
  RotateCcw,
  History as HistoryIcon,
  ExternalLink,
  BookOpen,
  Link as LinkIcon,
  Youtube,
  Mic,
  MicOff,
  Loader2,
  Menu,
  X,
  XCircle,
  ArrowRight,
  Copy,
  ChevronUp,
  ChevronDown,
  Check,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  Edit3,
  Inbox,
  ChevronRight,
  Search,
  FolderOutput,
  Filter,
  Download,
  Trophy,
  Printer,
  KeyRound,
  CreditCard,
  QrCode,
  Smartphone,
  Building,
  Shield,
  Pin,
  Brain,
  Lightbulb,
  Network,
  HelpCircle,
  Medal,
  Maximize
} from 'lucide-react';
import MindMapViewer from '../MindMapViewer';
import { Note, User } from '../../types';
import { extractTextFromFile } from '../../utils/sourceExtractor';
import LiveRecordingWaveform from '../LiveRecordingWaveform';
import { validateStrongPassword, STRONG_PASSWORD_HINT } from '../../utils/validation';
import LanguageSelector from '../LanguageSelector';
import { SubjectIllustrationBadge, EliteEmptyNotesIllustration } from '../illustrations/EliteIllustrations';
import { getDisplayTitle } from '../../utils/titleFormatter';
import ThemeToggle from '../ThemeToggle';
import { isBrowserFullscreen, exitBrowserFullscreen, requestBrowserFullscreen } from '../../utils/fullscreenManager';
import { hexToRgba, getContrastTextColor, getDynamicBrandTheme, ensureAccessibleAccentColor } from '../../utils/brandTheme';
import { getErrorMessage } from '../../utils/errorMapper';
import { clearAllUserStorage } from '../../utils/clientStorage';
import { printStudentScorecard, downloadStudentScorecardPdf, printExamOverviewReport } from './scorecardPrintHelpers';
import { BreadcrumbBar, type BreadcrumbItem } from './BreadcrumbBar';
import {
  type InstituteTabId,
  SETTINGS_GOAL_OPTIONS,
  SETTINGS_AI_TOOL_OPTIONS
} from './portalTypes';

const InstituteExamPageView = lazy(() => import('./InstituteExamPageView'));
const DetailedReportModal = lazy(() => import('./DetailedReportModal'));
const InstituteAuthAndGateView = lazy(() => import('./views/InstituteAuthAndGateView'));
const InstituteStudentPortalView = lazy(() => import('./views/InstituteStudentPortalView'));
const InstitutePeopleOverviewTabs = lazy(() => import('./tabs/InstitutePeopleOverviewTabs'));
const InstituteLibraryTab = lazy(() => import('./tabs/InstituteLibraryTab'));
const InstituteOperationsTabs = lazy(() => import('./tabs/InstituteOperationsTabs'));
const InstituteTestMakerTab = lazy(() => import('./tabs/InstituteTestMakerTab'));
const InstituteBillingSettingsTabs = lazy(() => import('./tabs/InstituteBillingSettingsTabs'));
const InstituteAttendanceTab = lazy(() => import('./tabs/InstituteAttendanceTab'));
const InstituteClassroomTab = lazy(() => import('./tabs/InstituteClassroomTab'));
const InstituteParentNotificationsPanel = lazy(() => import('./components/InstituteParentNotificationsPanel'));
const InstituteRootModals = lazy(() => import('./InstituteRootModals'));

export type { InstituteTabId } from './portalTypes';
export { SETTINGS_GOAL_OPTIONS, SETTINGS_AI_TOOL_OPTIONS } from './portalTypes';

interface InstitutePortalViewProps {
  user: User | null;
  onNavigateHome: () => void;
  onOpenNoteInWorkspace: (note: Note, initialTab?: any, brandTheme?: any) => void;
  onOpenGamification?: () => void;
  onOpenWeakTopics?: () => void;
  onOpenRevision?: () => void;
  onOpenHistory?: () => void;
  onUserUpdated?: (user: User, token?: string, member?: any) => void;
}

export default function InstitutePortalView({
  user,
  onNavigateHome,
  onOpenNoteInWorkspace,
  onOpenGamification,
  onOpenWeakTopics,
  onOpenRevision,
  onOpenHistory,
  onUserUpdated
}: InstitutePortalViewProps) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isAlreadyLoggedIn, setIsAlreadyLoggedIn] = useState(false);
  const [memberLoginLoading, setMemberLoginLoading] = useState(false);
  const [registerLoading, setRegisterLoading] = useState(false);
  const [passwordResetLoading, setPasswordResetLoading] = useState(false);
  const [deletingBatchId, setDeletingBatchId] = useState<string | null>(null);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showNewOnboardingPass, setShowNewOnboardingPass] = useState(false);
  const [showConfirmOnboardingPass, setShowConfirmOnboardingPass] = useState(false);

  // Context state
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false);
  const [memberships, setMemberships] = useState<any[]>([]);
  const [allPlatformInstitutes, setAllPlatformInstitutes] = useState<any[]>([]);
  const [teacherSavedAssets, setTeacherSavedAssets] = useState<{
    notes: any[];
    quizzes: any[];
    flashcards: any[];
    mindmaps: any[];
    learningPaths: any[];
  }>({ notes: [], quizzes: [], flashcards: [], mindmaps: [], learningPaths: [] });

  const [selectedInstituteId, setSelectedInstituteId] = useState<string>('');
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [studentPortalData, setStudentPortalData] = useState<any>(null);
  const [activeTab, setActiveTabRaw] = useState<InstituteTabId>('overview');
  const [tabHistory, setTabHistory] = useState<InstituteTabId[]>([]);
  const setActiveTab = React.useCallback((nextTab: InstituteTabId) => {
    setActiveTabRaw(prev => {
      if (prev === nextTab) return prev;
      setTabHistory(h => [...h.slice(-19), prev]);
      return nextTab;
    });
  }, []);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Unenrolled / Registration / Login / Onboarding / Under Review state
  const [entryMode, setEntryMode] = useState<
    'register_institute' | 'member_login' | 'institute_onboarding' | 'under_review'
  >('member_login');
  const [reviewInstitute, setReviewInstitute] = useState<any>(null);
  const [checkingReviewStatus, setCheckingReviewStatus] = useState(false);
  const [onboardingInstitute, setOnboardingInstitute] = useState<any>(null);
  const [regName, setRegName] = useState('');
  const [regCode, setRegCode] = useState('');
  const [regOwnerName, setRegOwnerName] = useState(user?.name || '');
  const [regEmail, setRegEmail] = useState(user?.email || '');
  const [regPhone, setRegPhone] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regTagline, setRegTagline] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [regInitialTopup, setRegInitialTopup] = useState<number>(0);

  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [mustResetPassword, setMustResetPassword] = useState(false);
  const [newOnboardingPass, setNewOnboardingPass] = useState('');
  const [confirmOnboardingPass, setConfirmOnboardingPass] = useState('');

  // Student Creation & Bulk Import state
  const [stuName, setStuName] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuPhone, setStuPhone] = useState('');
  const [stuEnrollmentRef, setStuEnrollmentRef] = useState('');
  const [stuBatchId, setStuBatchId] = useState('');
  const [stuPlanMonths, setStuPlanMonths] = useState<3 | 6 | 9 | 12>(3);
  const [lastIssuedCredentials, setLastIssuedCredentials] = useState<any>(null);

  const [bulkCsvText, setBulkCsvText] = useState('');
  const [bulkPreviewResult, setBulkPreviewResult] = useState<any>(null);
  const [isBulkCommitting, setIsBulkCommitting] = useState(false);

  // Teacher Creation state
  const [tchName, setTchName] = useState('');
  const [tchEmail, setTchEmail] = useState('');
  const [tchPhone, setTchPhone] = useState('');
  const [tchBatchIds, setTchBatchIds] = useState<string[]>([]);
  const [tchFolderIds, setTchFolderIds] = useState<string[]>([]);
  const [lastTeacherCredentials, setLastTeacherCredentials] = useState<any>(null);
  const [assignTeacherModal, setAssignTeacherModal] = useState<{
    memberId: string;
    name: string;
    loginId?: string;
    batchIds: string[];
    folderIds: string[];
  } | null>(null);
  const [assignTeacherLoading, setAssignTeacherLoading] = useState(false);

  // Batch Creation state
  const [batchName, setBatchName] = useState('');
  const [batchSubject, setBatchSubject] = useState('');
  const [batchDesc, setBatchDesc] = useState('');

  // Content Library & Shared Generation state
  const [librarySubTab, setLibrarySubTab] = useState<'folders' | 'notes_history' | 'create_new'>('folders');
  const [libraryFolderSearch, setLibraryFolderSearch] = useState('');
  const [libraryNotesSearch, setLibraryNotesSearch] = useState('');
  const [libraryFolderFilter, setLibraryFolderFilter] = useState<'all' | 'unfiled' | string>('all');
  const [selectedDrilldownFolder, setSelectedDrilldownFolder] = useState<any | 'unfiled' | null>(null);
  
  // Folder modals
  const [createFolderModalOpen, setCreateFolderModalOpen] = useState(false);
  const [folderColorInput, setFolderColorInput] = useState('#7C4DEF');
  const [renamingFolder, setRenamingFolder] = useState<any | null>(null);
  const [renameFolderName, setRenameFolderName] = useState('');
  const [renameFolderSubject, setRenameFolderSubject] = useState('');
  const [renameFolderColor, setRenameFolderColor] = useState('#7C4DEF');
  const [deletingFolder, setDeletingFolder] = useState<any | null>(null);

  // Note modals
  const [movingNoteItem, setMovingNoteItem] = useState<any | null>(null);
  const [targetFolderForMove, setTargetFolderForMove] = useState<string>('unfiled');
  const [previewNoteModalItem, setPreviewNoteModalItem] = useState<any | null>(null);
  const [deletingNoteModalItem, setDeletingNoteModalItem] = useState<any | null>(null);
  const [unassigningAssignment, setUnassigningAssignment] = useState<any | null>(null);
  const [unassigningNoteItem, setUnassigningNoteItem] = useState<any | null>(null);

  const [folderName, setFolderName] = useState('');
  const [folderSubject, setFolderSubject] = useState('');
  const [contentSourceMode, setContentSourceMode] = useState<'import_saved' | 'generate_ai'>('generate_ai');
  const [mcType, setMcType] = useState<'note' | 'handwritten' | 'quiz' | 'flashcards' | 'mindmap' | 'learning_path'>('note');
  const [mcFolderId, setMcFolderId] = useState('');
  const [mcTitle, setMcTitle] = useState('');
  const [mcSubject, setMcSubject] = useState('');
  const [mcTopic, setMcTopic] = useState('');
  const [mcSourceNoteId, setMcSourceNoteId] = useState('');
  const [mcSourceArtifactId, setMcSourceArtifactId] = useState('');
  const [mcPromptText, setMcPromptText] = useState('');
  const [mcQuestionCount, setMcQuestionCount] = useState(10);
  const [mcTargetBatchIds, setMcTargetBatchIds] = useState<string[]>([]);
  const [previewContentItem, setPreviewContentItem] = useState<any>(null);

  // Full B2C Note Generation Studio state inside Teacher Workspace
  const [mcLanguage, setMcLanguage] = useState<string>(
    user?.preferredLanguage === 'Other' ? 'Custom' : (user?.preferredLanguage || 'English')
  );
  const [mcCustomLanguageText, setMcCustomLanguageText] = useState<string>(user?.customLanguage || '');
  const [mcNotesMode, setMcNotesMode] = useState<'FAST_HTML' | 'PREMIUM_AI'>('PREMIUM_AI');
  const [mcAttachedFile, setMcAttachedFile] = useState<{ name: string; text: string } | null>(null);
  const [mcIsExtractingFile, setMcIsExtractingFile] = useState(false);
  const [mcExtractError, setMcExtractError] = useState('');
  const [mcUrlModalType, setMcUrlModalType] = useState<'youtube' | 'web' | null>(null);
  const [mcUrlInput, setMcUrlInput] = useState('');
  const [mcIsRecording, setMcIsRecording] = useState(false);
  const [mcIsPaused, setMcIsPaused] = useState(false);
  const [mcRecordingDuration, setMcRecordingDuration] = useState(0);
  const [mcIsGenerating, setMcIsGenerating] = useState(false);
  const mcFileInputRef = React.useRef<HTMLInputElement>(null);
  const mcRecognitionRef = React.useRef<any>(null);
  const mcSpeechBaseTextRef = React.useRef<string>('');
  const mcCommittedTranscriptRef = React.useRef<string>('');
  const mcInterimTranscriptRef = React.useRef<string>('');
  const mcLastCommittedIndexRef = React.useRef<number>(-1);
  const mcIsRecordingRef = React.useRef<boolean>(false);
  const mcIsPausedRef = React.useRef<boolean>(false);

  // Unsaved Voice Draft Recovery State (B2B Teacher Master Content)
  const [mcSavedVoiceDraft, setMcSavedVoiceDraft] = useState<{ text: string; updatedAt: number; wordCount: number } | null>(null);

  const saveMcVoiceDraft = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    try {
      localStorage.setItem('elx_voice_draft_b2b', JSON.stringify({
        text: trimmed,
        updatedAt: Date.now(),
        wordCount: trimmed.split(/\s+/).filter(Boolean).length
      }));
    } catch (e) {
      console.warn("Could not save B2B voice draft to localStorage", e);
    }
  };

  const clearMcVoiceDraft = () => {
    try {
      localStorage.removeItem('elx_voice_draft_b2b');
    } catch (e) {}
    setMcSavedVoiceDraft(null);
  };

  // Check for recovered voice draft on mount (valid up to 24 hours)
  useEffect(() => {
    try {
      const raw = localStorage.getItem('elx_voice_draft_b2b');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.text === 'string' && parsed.text.trim().length > 0) {
          if (Date.now() - parsed.updatedAt < 86400000) {
            setMcSavedVoiceDraft(parsed);
          } else {
            localStorage.removeItem('elx_voice_draft_b2b');
          }
        }
      }
    } catch (e) {
      console.warn("Error reading B2B voice draft", e);
    }
  }, []);

  // Protect against accidental tab close or page reload during active recording
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (mcIsRecordingRef.current) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Assignment state
  const [asgMasterId, setAsgMasterId] = useState('');
  const [asgBatchIds, setAsgBatchIds] = useState<string[]>([]);
  const [asgDueDate, setAsgDueDate] = useState('');
  const [asgInstructions, setAsgInstructions] = useState('');

  // Test Maker state
  const [examTitle, setExamTitle] = useState('');
  const [examInstructions, setExamInstructions] = useState('Read each question carefully. Questions and options are uniquely shuffled for every student.');
  const [examSubject, setExamSubject] = useState('');
  const [examTopic, setExamTopic] = useState('');
  const [examRoomType, setExamRoomType] = useState<'instant' | 'scheduled'>('scheduled');
  const [examCreationMode, setExamCreationMode] = useState<'notes' | 'manual'>('notes');
  const [examQuestionCount, setExamQuestionCount] = useState<25 | 50 | 75 | 100>(25);
  const [examMarksPerQuestion, setExamMarksPerQuestion] = useState(1);
  const [examNegativeMarksPerQuestion, setExamNegativeMarksPerQuestion] = useState(0);
  const [examMasterContentId, setExamMasterContentId] = useState('');
  const [examFolderId, setExamFolderId] = useState('');
  const [examSourceNoteId, setExamSourceNoteId] = useState('');
  const [examSelectedNoteIds, setExamSelectedNoteIds] = useState<string[]>([]);
  const [examQuestions, setExamQuestions] = useState<any[]>([]);
  const [examIsGeneratingAi, setExamIsGeneratingAi] = useState(false);
  const [examIsPublishing, setExamIsPublishing] = useState(false);
  const [examPublishError, setExamPublishError] = useState('');
  const [examPublishedRoom, setExamPublishedRoom] = useState<any>(null);
  const [examBatchIds, setExamBatchIds] = useState<string[]>([]);
  const [examStartAt, setExamStartAt] = useState(() => {
    const d = new Date(Date.now() + 2 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [examDurationMins, setExamDurationMins] = useState(45);
  const [examGenerateMissingAi, setExamGenerateMissingAi] = useState(true);

  // Reports state
  const [selectedReportExamId, setSelectedReportExamId] = useState('');
  const [examReportData, setExamReportData] = useState<any>(null);
  const [reportPeriod, setReportPeriod] = useState<'weekly' | 'monthly' | 'all'>('monthly');
  const [periodSummaryData, setPeriodSummaryData] = useState<any>(null);

  // Notices & Timetable state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDesc, setNoticeDesc] = useState('');
  const [noticeCategory, setNoticeCategory] = useState<'general' | 'exam_reminder' | 'timetable' | 'urgent'>('general');
  const [noticeScope, setNoticeScope] = useState<'batch' | 'institute'>('batch');
  const [noticeBatchId, setNoticeBatchId] = useState('');
  const [noticeBatchIds, setNoticeBatchIds] = useState<string[]>([]);
  const [noticeIsPinned, setNoticeIsPinned] = useState(false);
  const [noticeIsSubmitting, setNoticeIsSubmitting] = useState(false);
  const [isDeletingNoticeId, setIsDeletingNoticeId] = useState<string | null>(null);
  const [isDeletingTtId, setIsDeletingTtId] = useState<string | null>(null);

  const [ttBatchId, setTtBatchId] = useState('');
  const [ttDay, setTtDay] = useState('Monday');
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('10:30');
  const [ttSubject, setTtSubject] = useState('');
  const [ttTopic, setTtTopic] = useState('');
  const [ttTeacherName, setTtTeacherName] = useState('');
  const [ttIsSubmitting, setTtIsSubmitting] = useState(false);

  // Student dashboard view-all / compact states
  const [showAllStudentExams, setShowAllStudentExams] = useState(false);
  const [showAllStudentNotices, setShowAllStudentNotices] = useState(false);
  const [showAllStudentTimetable, setShowAllStudentTimetable] = useState(false);

  // Exam & Report deletion states
  const [isDeletingExamId, setIsDeletingExamId] = useState<string | null>(null);
  const [isDeletingAttemptId, setIsDeletingAttemptId] = useState<string | null>(null);

  // Student Detailed Exam Report & Leaderboard Modal state
  const [studentViewingReportExamId, setStudentViewingReportExamId] = useState<string | null>(null);
  const [studentDetailedReportData, setStudentDetailedReportData] = useState<any>(null);
  const [loadingStudentReport, setLoadingStudentReport] = useState(false);
  const [studentReportActiveTab, setStudentReportActiveTab] = useState<'solutions' | 'leaderboard'>('solutions');
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Wallet & Branding state
  const [topupAmountInr, setTopupAmountInr] = useState(5000);
  const [, setPhonepeGatewayActive] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [brandLogoUrl, setBrandLogoUrl] = useState('');
  const [brandPrimary, setBrandPrimary] = useState('');
  const [brandSecondary, setBrandSecondary] = useState('');
  const [brandEmail, setBrandEmail] = useState('');
  const [brandWhatsapp, setBrandWhatsapp] = useState('');
  const [brandTagline, setBrandTagline] = useState('');
  const [allowStudentB2c, setAllowStudentB2c] = useState(false);
  const [billingBasis, setBillingBasis] = useState<'active_enrolled' | 'all_enrolled'>('active_enrolled');
  const [defaultStudentPass, setDefaultStudentPass] = useState('');
  const [defaultTeacherPass, setDefaultTeacherPass] = useState('');

  // Wallet Top-Up State
  const [walletTopupLoading, setWalletTopupLoading] = useState(false);

  // Dedicated Settings & Profile state (isolated from visual branding)
  const [settingsOwnerName, setSettingsOwnerName] = useState('');
  const [settingsEmail, setSettingsEmail] = useState('');
  const [settingsPhone, setSettingsPhone] = useState('');
  const [settingsInstName, setSettingsInstName] = useState('');
  const [settingsInstitutionType, setSettingsInstitutionType] = useState('Coaching Institute');
  const [settingsDesignation, setSettingsDesignation] = useState('Director');
  const [settingsStudentCount, setSettingsStudentCount] = useState('100–500');
  const [settingsTeacherCount, setSettingsTeacherCount] = useState('1–10');
  const [settingsGoals, setSettingsGoals] = useState<string[]>([]);
  const [settingsAiTools, setSettingsAiTools] = useState<string[]>([]);
  const [settingsDiscovery, setSettingsDiscovery] = useState('Google Search');
  const [settingsStudentPass, setSettingsStudentPass] = useState('');
  const [settingsTeacherPass, setSettingsTeacherPass] = useState('');
  const [settingsEnableClassroom, setSettingsEnableClassroom] = useState(true);
  const [settingsEnableAttendance, setSettingsEnableAttendance] = useState(true);
  const [moduleToggleSaving, setModuleToggleSaving] = useState(false);
  const [settingsCurrentPass, setSettingsCurrentPass] = useState('');
  const [settingsNewPass, setSettingsNewPass] = useState('');
  const [settingsConfirmPass, setSettingsConfirmPass] = useState('');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [resetPasswordModal, setResetPasswordModal] = useState<{
    memberId: string;
    name: string;
    loginId?: string;
    role: 'student' | 'teacher';
  } | null>(null);
  const [customResetPasswordInput, setCustomResetPasswordInput] = useState('');
  const [resettingPasswordLoading, setResettingPasswordLoading] = useState(false);

  // Student Portal Active Material, Waiting Lobby & Exam Runner state
  const [activeStudentMaterial, setActiveStudentMaterial] = useState<any>(null);
  const [studentPersonalNoteDraft, setStudentPersonalNoteDraft] = useState('');
  const [studentPracticeAnswers, setStudentPracticeAnswers] = useState<Record<string, any>>({});
  const [studentPracticeSubmitted, setStudentPracticeSubmitted] = useState<any>(null);
  const [studentExpandedFolders, setStudentExpandedFolders] = useState<Record<string, boolean>>({});
  const [studentNoteSearch, setStudentNoteSearch] = useState('');
  const [studentViewerSubTab, setStudentViewerSubTab] = useState<'notes' | 'mindmap' | 'learning_path' | 'quiz' | 'flashcards'>('notes');

  // Interactive Learning Mode & Flashcard States for Student Portal
  const [studentActiveLessonIndex, setStudentActiveLessonIndex] = useState<number>(0);
  const [studentCompletedLessons, setStudentCompletedLessons] = useState<Record<string, boolean>>({});
  const [studentQuickCheckAnswers, setStudentQuickCheckAnswers] = useState<Record<string, any>>({});
  const [studentQuickCheckFeedback, setStudentQuickCheckFeedback] = useState<Record<string, { correct: boolean; explanation: string }>>({});
  const [studentFlashcardIndex, setStudentFlashcardIndex] = useState<number>(0);
  const [studentFlashcardFlipped, setStudentFlashcardFlipped] = useState<boolean>(false);
  const [studentMasteredCards, setStudentMasteredCards] = useState<Record<string, boolean>>({});
  const [learningModeCompletedSuccess, setLearningModeCompletedSuccess] = useState<boolean>(false);

  const [activeLobbySession, setActiveLobbySession] = useState<{
    examId: string;
    title: string;
    instructions: string;
    subject: string;
    topic: string;
    scheduledStartAt: string;
    durationMinutes: number;
    questionCount: number;
    marksPerQuestion: number;
    totalMarks: number;
    remainingSecondsUntilStart: number;
    roomCode?: string;
  } | null>(null);

  const [activeExamSession, setActiveExamSession] = useState<{
    examId: string;
    examTitle: string;
    subject?: string;
    attemptId: string;
    deadlineAt: string;
    remainingSeconds: number;
    questions: any[];
    selectedAnswers: Record<string, string>;
    markedForReview?: Record<string, boolean>;
    submittedResult?: any;
    marksPerQuestion?: number;
    totalMarks?: number;
  } | null>(null);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [showSubmitConfirmModal, setShowSubmitConfirmModal] = useState(false);
  const [isExamFullscreen, setIsExamFullscreen] = useState(false);

  const toggleExamFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsExamFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsExamFullscreen(false);
    }
  };

  useEffect(() => {
    const onFsChange = () => setIsExamFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleMarkForReview = (questionId: string) => {
    setActiveExamSession(prev => {
      if (!prev) return null;
      const current = prev.markedForReview || {};
      return {
        ...prev,
        markedForReview: {
          ...current,
          [questionId]: !current[questionId]
        }
      };
    });
  };
  const [joinRoomCodeInput, setJoinRoomCodeInput] = useState('');
  const [roomCodeCopied, setRoomCodeCopied] = useState(false);

  const getToken = () => localStorage.getItem('token') || '';

  const getBatchStudentCount = (b: any): number => {
    if (!b) return 0;
    if (Array.isArray(b.studentIds) && b.studentIds.length > 0) return b.studentIds.length;
    if (typeof b.enrolledStudentsCount === 'number' && b.enrolledStudentsCount > 0) return b.enrolledStudentsCount;
    if (typeof b.studentCount === 'number' && b.studentCount > 0) return b.studentCount;
    if (Array.isArray(b.studentIds)) return b.studentIds.length;
    return (dashboardData?.students || []).filter(
      (s: any) => (s?.batchIds || []).includes(b.id) || s?.batchId === b.id
    ).length;
  };

  const apiFetch = async (url: string, options: RequestInit = {}) => {
    const token = getToken();
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    const res = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {}),
        ...(options.headers || {})
      }
    });
    let data: any = null;
    try {
      data = await res.json();
    } catch {
      throw new Error(getErrorMessage({ status: res.status }));
    }
    if (!res.ok || data.success === false) {
      if (data?.errorCode === 'MUST_RESET_PASSWORD' || data?.mustResetPassword) {
        setMustResetPassword(true);
      }
      if (data?.errorCode === 'ACCOUNT_ALREADY_LOGGED_IN' || data?.alreadyLoggedIn) {
        setIsAlreadyLoggedIn(true);
      }
      throw new Error(getErrorMessage(data) || `Request failed (${res.status})`);
    }
    return data;
  };

  const loadMyContext = async (preferredInstId?: string, options?: { silent?: boolean }) => {
    if (!options?.silent) setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiFetch('/api/institute/my-context');
      setIsPlatformAdmin(Boolean(data.isPlatformAdmin));
      setMemberships(data.memberships || []);
      setAllPlatformInstitutes(data.allInstitutes || []);
      if (data.teacherSavedAssets) {
        setTeacherSavedAssets(data.teacherSavedAssets);
      }

      const targetInstId =
        preferredInstId ||
        selectedInstituteId ||
        data.memberships?.[0]?.institute?.id ||
        data.allInstitutes?.[0]?.id ||
        '';

      const targetMembership = (data.memberships || []).find((m: any) =>
        m.institute?.id === targetInstId
      ) || (data.memberships || [])[0];

      const candidateInst = targetMembership?.institute;
      if (candidateInst && !data.isPlatformAdmin && (candidateInst.status === 'pending' || candidateInst.status === 'rejected')) {
        // If pending institute has not completed onboarding, route them to onboarding first
        if (candidateInst.status === 'pending' && (candidateInst.onboardingCompleted === false || !candidateInst.onboarding)) {
          setOnboardingInstitute(candidateInst);
          setSelectedInstituteId(candidateInst.id);
          setEntryMode('institute_onboarding');
          setDashboardData(null);
          return;
        }
        setReviewInstitute(candidateInst);
        setSelectedInstituteId(candidateInst.id);
        setEntryMode('under_review');
        setDashboardData(null);
        return;
      }

      if (candidateInst && candidateInst.status === 'approved' && entryMode === 'under_review') {
        setReviewInstitute(null);
        setEntryMode('member_login');
      }

      if (targetInstId) {
        setSelectedInstituteId(targetInstId);
        if (targetMembership?.member?.mustResetPassword && !data.isPlatformAdmin) {
          setMustResetPassword(true);
          return;
        }
        await loadInstituteDashboard(targetInstId, targetMembership?.member?.role);
      }
    } catch (err: any) {
      if (err.message !== 'Unauthorized') {
        setErrorMsg(err.message || 'Could not load Institute Mode context.');
      }
    } finally {
      if (!options?.silent) setLoading(false);
    }
  };

  const patchDashboardData = (updater: (prev: any) => any) => {
    setDashboardData((prev: any) => (prev ? updater(prev) : prev));
  };

  const loadInstituteDashboard = async (instId: string, roleHint?: string) => {
    if (!instId) return;
    try {
      const [dash, prefetchedPortal] = await Promise.all([
        apiFetch(`/api/institute/${instId}/dashboard`),
        roleHint === 'institute_student'
          ? apiFetch(`/api/institute/${instId}/student/portal`).catch(() => null)
          : Promise.resolve(null)
      ]);
      setDashboardData(dash);

      if (dash.institute) {
        const instPrimary = dash.institute.branding?.primaryColor || '#7C4DEF';
        const instSecondary = dash.institute.branding?.secondaryColor || '#6337D6';
        const instName = dash.institute.branding?.instituteName || dash.institute.name || '';
        const instLogo = dash.institute.branding?.logoUrl || '';
        const instTagline = dash.institute.branding?.tagline || '';

        setBrandName(instName);
        setBrandLogoUrl(instLogo);
        setBrandPrimary(instPrimary);
        setBrandSecondary(instSecondary);
        setBrandEmail(dash.institute.branding?.contactEmail || dash.institute.contactEmail || '');
        setBrandWhatsapp(dash.institute.branding?.whatsappNumber || '');
        setBrandTagline(instTagline);

        try {
          localStorage.setItem('elite_institute_branding', JSON.stringify({
            primaryColor: instPrimary,
            secondaryColor: instSecondary,
            instituteName: instName,
            logoUrl: instLogo,
            tagline: instTagline
          }));
        } catch (_) {}

        setAllowStudentB2c(Boolean(dash.institute.pricing?.allowStudentB2cGeneration));
        setBillingBasis(dash.institute.pricing?.billingBasis || 'active_enrolled');
        setDefaultStudentPass(dash.institute.defaultStudentPassword || 'Student@123');
        setDefaultTeacherPass(dash.institute.defaultTeacherPassword || 'Teacher@123');

        // Populate Dedicated Settings & Onboarding Profile
        setSettingsInstName(dash.institute.name || '');
        setSettingsOwnerName(dash.institute.ownerName || '');
        setSettingsEmail(dash.institute.contactEmail || '');
        setSettingsPhone(dash.institute.contactPhone || '');
        if (dash.institute.onboarding) {
          setSettingsInstitutionType(dash.institute.onboarding.institutionType || 'Coaching Institute');
          setSettingsDesignation(dash.institute.onboarding.designation || 'Director');
          setSettingsStudentCount(dash.institute.onboarding.studentCountRange || '100–500');
          setSettingsTeacherCount(dash.institute.onboarding.teacherCountRange || '1–10');
          setSettingsGoals(Array.isArray(dash.institute.onboarding.learningGoals) ? dash.institute.onboarding.learningGoals : []);
          setSettingsAiTools(Array.isArray(dash.institute.onboarding.interestedAiTools) ? dash.institute.onboarding.interestedAiTools : []);
          setSettingsDiscovery(dash.institute.onboarding.discoverySource || 'Google Search');
        }
        setSettingsStudentPass(dash.institute.defaultStudentPassword || 'Student@123');
        setSettingsTeacherPass(dash.institute.defaultTeacherPassword || 'Teacher@123');
        setSettingsEnableClassroom(dash.institute.featureFlags?.enableClassroom !== false);
        setSettingsEnableAttendance(dash.institute.featureFlags?.enableAttendance !== false);

        // Check if institute needs onboarding setup
        const isDirector = dash.effectiveRole === 'institute_admin' || !dash.effectiveRole;
        const onboardingPending =
          dash.institute.onboardingCompleted === false ||
          !dash.institute.onboarding ||
          sessionStorage.getItem('pending_onboarding_inst_id') === instId;

        if (isDirector && onboardingPending) {
          setOnboardingInstitute(dash.institute);
          setEntryMode('institute_onboarding');
        }
      }

      if (dash.member?.mustResetPassword) {
        setMustResetPassword(true);
      }

      if (dash.effectiveRole === 'institute_student') {
        const portal = prefetchedPortal || (await apiFetch(`/api/institute/${instId}/student/portal`));
        setStudentPortalData(portal);
        if (portal?.institute?.branding?.primaryColor) {
          setBrandPrimary(portal.institute.branding.primaryColor);
        }
        if (portal?.institute?.branding?.secondaryColor) {
          setBrandSecondary(portal.institute.branding.secondaryColor);
        }
        if (portal?.institute) {
          try {
            localStorage.setItem('elite_institute_branding', JSON.stringify({
              primaryColor: portal.institute.branding?.primaryColor || '#7C4DEF',
              secondaryColor: portal.institute.branding?.secondaryColor || '#6337D6',
              instituteName: portal.institute.branding?.instituteName || portal.institute.name || '',
              logoUrl: portal.institute.branding?.logoUrl || '',
              tagline: portal.institute.branding?.tagline || ''
            }));
          } catch (_) {}
        }
      } else {
        setStudentPortalData(null);
      }
    } catch (err: any) {
      if (err.message === 'INSTITUTE_PENDING_APPROVAL' || err.message?.includes('under review')) {
        setEntryMode('under_review');
        return;
      }
      if (err.message === 'INSTITUTE_REJECTED' || err.message?.includes('not approved')) {
        setEntryMode('under_review');
        return;
      }
      setErrorMsg(err.message || 'Failed to load institute dashboard.');
    }
  };

  useEffect(() => {
    loadMyContext();
    fetch('/api/payment/phonepe/config')
      .then(r => r.json())
      .then(d => {
        if (d?.active) setPhonepeGatewayActive(true);
      })
      .catch(() => {});

    try {
      const urlParams = new URLSearchParams(window.location.search);
      const paymentStatus = urlParams.get('payment');
      if (paymentStatus === 'success') {
        const amt = urlParams.get('amount');
        notifySuccess(
          `Payment of ₹${Number(amt || 0).toLocaleString('en-IN')} Successful! Institute Wallet balance has been credited.`
        );
        setActiveTab('wallet');
        window.history.replaceState({}, document.title, window.location.pathname);
      } else if (paymentStatus === 'failed') {
        setErrorMsg('Payment gateway transaction could not be completed.');
        setActiveTab('wallet');
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    } catch (e) {}
  }, []);

  // Portal Usage Telemetry Heartbeat for Institute Teachers & Admins
  useEffect(() => {
    const role = dashboardData?.effectiveRole;
    if (!selectedInstituteId || !dashboardData || role === 'institute_student') return;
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
  }, [selectedInstituteId, dashboardData?.effectiveRole, Boolean(dashboardData)]);

  const handleStudentStartExamRef = React.useRef<((exam: any) => Promise<void>) | undefined>(undefined);
  const handleStudentSubmitExamRef = React.useRef<(() => Promise<void>) | undefined>(undefined);

  // Countdown timer for waiting lobby session
  useEffect(() => {
    if (!activeLobbySession) return;
    const timer = setInterval(() => {
      setActiveLobbySession(prev => {
        if (!prev) return null;
        const nextSec = prev.remainingSecondsUntilStart - 1;
        if (nextSec <= 0) {
          if (handleStudentStartExamRef.current) {
            handleStudentStartExamRef.current({ id: prev.examId, title: prev.title });
          }
          return null;
        }
        return { ...prev, remainingSecondsUntilStart: nextSec };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeLobbySession?.examId, activeLobbySession?.remainingSecondsUntilStart]);

  // Countdown timer for active student exam session
  useEffect(() => {
    if (!activeExamSession || activeExamSession.submittedResult) return;
    const timer = setInterval(() => {
      setActiveExamSession(prev => {
        if (!prev || prev.submittedResult) return prev;
        const nextSec = Math.max(0, prev.remainingSeconds - 1);
        if (nextSec <= 0) {
          if (handleStudentSubmitExamRef.current) {
            handleStudentSubmitExamRef.current();
          }
          return { ...prev, remainingSeconds: 0 };
        }
        return { ...prev, remainingSeconds: nextSec };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [activeExamSession?.attemptId, activeExamSession?.submittedResult]);

  // Accidental exit protection during active exam session
  useEffect(() => {
    if (!activeExamSession || activeExamSession.submittedResult) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'You have an active exam in progress. Are you sure you want to leave?';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeExamSession?.attemptId, activeExamSession?.submittedResult]);

  // Synchronize browser URL and handle back button protection during active exam
  useEffect(() => {
    const handlePopState = () => {
      if (activeExamSession && !activeExamSession.submittedResult) {
        // Prevent accidental dashboard exit while exam is in progress
        window.history.pushState(null, '', `/institute/exam/${activeExamSession.examId}`);
      } else if (activeExamSession && activeExamSession.submittedResult) {
        setActiveExamSession(null);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [activeExamSession]);

  // Route restoration: restore active exam when refreshing or navigating to /institute/exam/:examId
  useEffect(() => {
    if (!studentPortalData || activeExamSession) return;
    const match = window.location.pathname.match(/^\/institute\/exam\/([^\/]+)/);
    if (match && match[1]) {
      const targetExamId = match[1];
      const exam = (studentPortalData.exams || []).find((e: any) => e.id === targetExamId);
      if (exam && handleStudentStartExamRef.current) {
        if (exam.myAttempt?.submittedAt) {
          notifySuccess('This test has already been completed.');
          window.history.replaceState(null, '', '/institute');
        } else {
          handleStudentStartExamRef.current(exam);
        }
      }
    }
  }, [studentPortalData]);

  // Scoped institute branding colors (strictly isolated to InstitutePortalView)
  const activeInstitute = dashboardData?.institute || studentPortalData?.institute;
  const themePrimary =
    brandPrimary ||
    activeInstitute?.branding?.primaryColor ||
    '#7C4DEF';
  const themeSecondary =
    brandSecondary ||
    activeInstitute?.branding?.secondaryColor ||
    '#6337D6';

  const [isDarkTheme, setIsDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncTheme = () => {
      setIsDarkTheme(document.documentElement.classList.contains('dark'));
    };
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const attEnabled = activeInstitute?.featureFlags?.enableAttendance !== false;
    const clsEnabled = activeInstitute?.featureFlags?.enableClassroom !== false;
    if (activeTab === 'attendance' && !attEnabled) {
      setActiveTabRaw('overview');
    } else if (activeTab === 'classroom' && !clsEnabled) {
      setActiveTabRaw('overview');
    }
  }, [activeTab, activeInstitute]);

  const contrastText = getContrastTextColor(themePrimary);
  const accessiblePrimaryLight = ensureAccessibleAccentColor(themePrimary, 'light');
  const accessiblePrimaryDark = ensureAccessibleAccentColor(themePrimary, 'dark');
  const accessiblePrimaryText = isDarkTheme ? accessiblePrimaryDark : accessiblePrimaryLight;

  // 3D Dynamic Personal Branding Tokens
  const brandGradient = `linear-gradient(135deg, ${themePrimary} 0%, ${themeSecondary || themePrimary} 100%)`;
  const brandGradientSecondary = `linear-gradient(135deg, ${themeSecondary || themePrimary} 0%, ${themePrimary} 100%)`;
  const brand3DHeroCard: React.CSSProperties = {
    boxShadow: `0 14px 34px -10px ${hexToRgba(themePrimary, 0.18)}, 0 2px 6px rgba(0,0,0,0.03)`,
    borderColor: hexToRgba(themePrimary, 0.22),
  };
  const brand3DBtn: React.CSSProperties = {
    background: brandGradient,
    color: contrastText,
    boxShadow: `0 8px 22px ${hexToRgba(themePrimary, 0.38)}, inset 0 1px 1px rgba(255,255,255,0.38)`,
  };
  const brand3DBtnSm: React.CSSProperties = {
    background: brandGradient,
    color: contrastText,
    boxShadow: `0 4px 14px ${hexToRgba(themePrimary, 0.28)}, inset 0 1px 1px rgba(255,255,255,0.3)`,
  };
  const brandBadge = (alpha: number = 0.12): React.CSSProperties => ({
    backgroundColor: hexToRgba(themePrimary, isDarkTheme ? Math.max(0.22, alpha) : alpha),
    color: accessiblePrimaryText,
    borderColor: hexToRgba(accessiblePrimaryText, Math.min(1, alpha * 2.2)),
  });

  const instituteScopeStyles: React.CSSProperties = {
    '--brand-primary': themePrimary,
    '--brand-secondary': themeSecondary,
    '--brand-primary-15': hexToRgba(themePrimary, 0.15),
    '--brand-violet': themePrimary,
    '--deep-violet': themeSecondary,
    '--soft-lavender': hexToRgba(themePrimary, isDarkTheme ? 0.24 : 0.15),
    '--soft-lavender-text': accessiblePrimaryText,
  } as React.CSSProperties;

  const scopedThemeCss = `
    .institute-mode-scope,
    .institute-mode-scope * {
      --brand-violet: ${themePrimary} !important;
      --deep-violet: ${themeSecondary} !important;
      --soft-lavender: ${hexToRgba(themePrimary, 0.15)} !important;
      --soft-lavender-text: ${accessiblePrimaryLight} !important;
      --brand-primary: ${themePrimary} !important;
      --brand-secondary: ${themeSecondary} !important;
      --brand-primary-15: ${hexToRgba(themePrimary, 0.15)} !important;
    }

    html.dark .institute-mode-scope,
    html.dark .institute-mode-scope * {
      --brand-violet: ${accessiblePrimaryDark} !important;
      --deep-violet: ${themeSecondary} !important;
      --soft-lavender: ${hexToRgba(themePrimary, 0.24)} !important;
      --soft-lavender-text: ${accessiblePrimaryDark} !important;
      --brand-primary: ${themePrimary} !important;
      --brand-secondary: ${themeSecondary} !important;
      --brand-primary-15: ${hexToRgba(themePrimary, 0.24)} !important;
    }

    html.dark .institute-mode-scope,
    html.dark .institute-mode-scope * {
      --soft-lavender: ${hexToRgba(themePrimary, 0.25)} !important;
      --soft-lavender-text: #F7F2E9 !important;
    }

    /* Primary Backgrounds */
    .institute-mode-scope [class*="bg-[#7C4DEF]"],
    .institute-mode-scope .bg-\\[\\#7C4DEF\\] {
      background-color: ${themePrimary} !important;
      color: ${contrastText} !important;
    }

    /* Primary Hovers */
    .institute-mode-scope [class*="hover:bg-[#6337D6]"]:hover,
    .institute-mode-scope [class*="hover:bg-[#6839DC]"]:hover,
    .institute-mode-scope [class*="hover:bg-[#7C4DEF]"]:hover,
    .institute-mode-scope .hover\\:bg-\\[\\#6337D6\\]:hover,
    .institute-mode-scope .hover\\:bg-\\[\\#6839DC\\]:hover {
      filter: brightness(0.9) !important;
      background-color: ${themeSecondary} !important;
      color: ${contrastText} !important;
    }

    /* Primary Text Accents */
    .institute-mode-scope [class*="text-[#7C4DEF]"],
    .institute-mode-scope [class*="text-[#C3B1FF]"],
    .institute-mode-scope [class*="text-[#E0D7FE]"],
    .institute-mode-scope [class*="text-[#6D28D9]"],
    .institute-mode-scope [class*="dark:text-[#C3B1FF]"],
    .dark .institute-mode-scope [class*="dark:text-[#C3B1FF]"],
    .institute-mode-scope .text-\\[\\#7C4DEF\\],
    .institute-mode-scope .dark\\:text-\\[\\#C3B1FF\\] {
      color: ${themePrimary} !important;
    }
    .institute-mode-scope [class*="hover:text-[#7C4DEF]"]:hover,
    .institute-mode-scope .hover\\:text-\\[\\#7C4DEF\\]:hover {
      color: ${themePrimary} !important;
    }

    /* Primary Borders */
    .institute-mode-scope [class*="border-[#7C4DEF]"],
    .institute-mode-scope [class*="border-[#D4C3FA]"],
    .institute-mode-scope .border-\\[\\#7C4DEF\\] {
      border-color: ${themePrimary} !important;
    }
    .institute-mode-scope [class*="hover:border-[#7C4DEF]"]:hover,
    .institute-mode-scope .hover\\:border-\\[\\#7C4DEF\\]:hover {
      border-color: ${themePrimary} !important;
    }

    /* Light Tinted Pill/Badge Backgrounds */
    .institute-mode-scope [class*="bg-[#E9DFFF]"],
    .institute-mode-scope [class*="bg-[#F4EFFE]"],
    .institute-mode-scope [class*="bg-[#F8F5FF]"],
    .institute-mode-scope [class*="bg-[#EFEAFF]"],
    .institute-mode-scope [class*="bg-[#EDE9FE]"],
    .institute-mode-scope .bg-\\[\\#E9DFFF\\],
    .institute-mode-scope .bg-\\[\\#F4EFFE\\],
    .institute-mode-scope .bg-\\[\\#F8F5FF\\] {
      background-color: ${hexToRgba(themePrimary, 0.15)} !important;
      color: ${themePrimary} !important;
    }

    /* Opacity Backgrounds */
    .institute-mode-scope [class*="bg-[#7C4DEF]/10"],
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/10"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/10"] {
      background-color: ${hexToRgba(themePrimary, 0.10)} !important;
    }
    .institute-mode-scope [class*="bg-[#7C4DEF]/15"] {
      background-color: ${hexToRgba(themePrimary, 0.15)} !important;
    }
    .institute-mode-scope [class*="bg-[#7C4DEF]/20"],
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/20"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/20"] {
      background-color: ${hexToRgba(themePrimary, 0.20)} !important;
    }
    .institute-mode-scope [class*="bg-[#7C4DEF]/30"],
    .institute-mode-scope [class*="dark:bg-[#7C4DEF]/30"],
    .dark .institute-mode-scope [class*="dark:bg-[#7C4DEF]/30"] {
      background-color: ${hexToRgba(themePrimary, 0.25)} !important;
    }

    /* Opacity Borders */
    .institute-mode-scope [class*="border-[#7C4DEF]/10"] {
      border-color: ${hexToRgba(themePrimary, 0.10)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/20"] {
      border-color: ${hexToRgba(themePrimary, 0.20)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/25"] {
      border-color: ${hexToRgba(themePrimary, 0.25)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/30"] {
      border-color: ${hexToRgba(themePrimary, 0.30)} !important;
    }
    .institute-mode-scope [class*="border-[#7C4DEF]/40"] {
      border-color: ${hexToRgba(themePrimary, 0.40)} !important;
    }

    /* Focus and Ring Utilities */
    .institute-mode-scope [class*="ring-[#7C4DEF]"],
    .institute-mode-scope .ring-\\[\\#7C4DEF\\] {
      --tw-ring-color: ${themePrimary} !important;
    }
    .institute-mode-scope [class*="ring-[#7C4DEF]/40"] {
      --tw-ring-color: ${hexToRgba(themePrimary, 0.4)} !important;
    }
    .institute-mode-scope [class*="focus:border-[#7C4DEF]"]:focus,
    .institute-mode-scope .focus\\:border-\\[\\#7C4DEF\\]:focus {
      border-color: ${themePrimary} !important;
    }

    /* Scoped Dark Mode Surface Protection */
    html.dark .institute-mode-scope [class*="bg-white/95"],
    html.dark .institute-mode-scope .bg-white\\/95,
    html.dark .institute-mode-scope [class*="bg-white/90"],
    html.dark .institute-mode-scope .bg-white\\/90 {
      background-color: #1E1E1E !important;
      border-color: #2E2E2E !important;
    }

    html.dark .institute-mode-scope [class*="bg-[#F3EFE9]"],
    html.dark .institute-mode-scope .bg-\\[\\#F3EFE9\\] {
      background-color: #252525 !important;
      border-color: #333333 !important;
    }

    html.dark .institute-mode-scope [class*="bg-[#F4EFEA]"],
    html.dark .institute-mode-scope .bg-\\[\\#F4EFEA\\] {
      background-color: #2A2A2A !important;
      color: #E8E4DD !important;
    }

    html.dark .institute-mode-scope [class*="bg-[#FCF8F5]"],
    html.dark .institute-mode-scope [class*="bg-[#FAF8F5]"] {
      background-color: #181818 !important;
      border-color: #2E2E2E !important;
    }
  `;
  const effectiveRole = dashboardData?.effectiveRole as
    | 'platform_admin'
    | 'institute_admin'
    | 'teacher'
    | 'institute_student'
    | undefined;

  // Automatically lock teacher to assigned folders and batches
  useEffect(() => {
    if (effectiveRole === 'teacher') {
      if (!mcFolderId && (dashboardData?.folders || []).length > 0) {
        setMcFolderId(dashboardData.folders[0].id);
      }
      if (noticeScope !== 'batch') {
        setNoticeScope('batch');
      }
      if (!noticeBatchId && (dashboardData?.batches || []).length > 0) {
        setNoticeBatchId(dashboardData.batches[0].id);
      }
    }
  }, [effectiveRole, mcFolderId, noticeScope, noticeBatchId, dashboardData?.folders, dashboardData?.batches]);

  // Reset interactive states when opening a new student study material
  useEffect(() => {
    if (activeStudentMaterial) {
      setStudentActiveLessonIndex(0);
      setStudentCompletedLessons({});
      setStudentQuickCheckAnswers({});
      setStudentQuickCheckFeedback({});
      setStudentFlashcardIndex(0);
      setStudentFlashcardFlipped(false);
      setStudentMasteredCards({});
      setLearningModeCompletedSuccess(false);
      setStudentPracticeSubmitted(null);
      setStudentPracticeAnswers({});
      setStudentPersonalNoteDraft(activeStudentMaterial.myProgress?.personalNotes || '');
    }
  }, [activeStudentMaterial]);

  const notifySuccess = (msg: string) => {
    setSuccessMsg(msg);
    setErrorMsg('');
    setTimeout(() => setSuccessMsg(''), 5000);
  };

  // Handlers
  const handleRegisterInstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (registerLoading) return;
    setErrorMsg('');
    const passCheck = validateStrongPassword(regPassword);
    if (!passCheck.isValid) {
      setErrorMsg(passCheck.error || 'Password must meet security requirements.');
      return;
    }
    if (regPassword !== regConfirmPassword) {
      setErrorMsg('Passwords do not match. Please verify both passwords match.');
      return;
    }
    setRegisterLoading(true);
    try {
      const res = await apiFetch('/api/institute/register', {
        method: 'POST',
        body: JSON.stringify({
          instituteName: regName,
          instituteCode: regCode,
          ownerName: regOwnerName,
          contactEmail: regEmail,
          contactPhone: regPhone,
          whatsappNumber: regWhatsapp,
          tagline: regTagline,
          password: regPassword,
          initialWalletTopupInr: regInitialTopup
        })
      });
      if (res.token) {
        localStorage.setItem('token', res.token);
        if (res.refreshToken) localStorage.setItem('refresh_token', res.refreshToken);
        if (res.expiresAt) localStorage.setItem('token_expires_at', String(res.expiresAt));
      }
      if (onUserUpdated && res.member) {
        onUserUpdated(
          {
            id: res.member.userId,
            name: res.member.name || res.institute?.ownerName,
            email: res.member.email || res.institute?.contactEmail,
            role: 'user',
            plan: 'Free',
            creditsRemaining: 100,
            onboardingCompleted: true
          } as any,
          res.token,
          res.member
        );
      }
      if (res.institute) {
        sessionStorage.setItem('pending_onboarding_inst_id', res.institute.id);
        setOnboardingInstitute(res.institute);
        setSelectedInstituteId(res.institute.id);
        setEntryMode('institute_onboarding');
        notifySuccess('Institute registered! Please complete your onboarding setup.');
      } else {
        notifySuccess(`Institute activated! Code: ${res.institute?.code}`);
        await loadMyContext(res.institute?.id, { silent: true });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setRegisterLoading(false);
    }
  };



  const handleMemberLogin = async (e?: React.FormEvent, forceLogin = false) => {
    if (e) e.preventDefault();
    if (memberLoginLoading) return;
    setMemberLoginLoading(true);
    setErrorMsg('');
    try {
      // Keep existing token during request so backend recognizes same-browser re-login
      const res = await apiFetch('/api/institute/login', {
        method: 'POST',
        body: JSON.stringify({
          loginIdOrEmail: loginIdentifier.trim(),
          password: loginPassword,
          forceLogin
        })
      });
      setIsAlreadyLoggedIn(false);
      if (res.token) {
        localStorage.setItem('token', res.token);
        if (res.refreshToken) localStorage.setItem('refresh_token', res.refreshToken);
        if (res.expiresAt) localStorage.setItem('token_expires_at', String(res.expiresAt));
      }
      try {
        localStorage.setItem('elite_portal_mode', 'b2b');
        if (res.member) {
          localStorage.setItem('elite_institute_member', JSON.stringify(res.member));
        }
      } catch (_) {}
      if (res.user && onUserUpdated) {
        const enrichedUser = {
          ...res.user,
          roleType: res.member?.role || 'institute_student',
          instituteRole: res.member?.role || 'institute_student',
          instituteId: res.member?.instituteId,
          isInstituteMember: true
        };
        onUserUpdated(enrichedUser, res.token, res.member);
      }
      setMustResetPassword(Boolean(res.mustResetPassword));
      if (res.member?.instituteId) {
        setSelectedInstituteId(res.member.instituteId);
      }
      notifySuccess(`Signed in as ${res.member?.name || res.user?.name}`);
      if (res.mustResetPassword) {
        return;
      }
      await loadMyContext(res.member?.instituteId, { silent: true });
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setMemberLoginLoading(false);
    }
  };

  const handleForceLogin = () => handleMemberLogin(undefined, true);

  const handleInstituteLogout = async () => {
    if (isBrowserFullscreen()) {
      exitBrowserFullscreen().catch(() => {});
    }
    const currentToken = localStorage.getItem('token');
    const currentRefresh = localStorage.getItem('refresh_token');
    if (currentToken || currentRefresh) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 1500);
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(currentToken ? { Authorization: `Bearer ${currentToken}` } : {})
          },
          body: JSON.stringify({ refreshToken: currentRefresh || undefined }),
          signal: ctrl.signal
        }).catch(() => {});
        clearTimeout(timer);
      } catch (_) {}
    }
    clearAllUserStorage();
    setIsAlreadyLoggedIn(false);
    setMustResetPassword(false);
    setSelectedInstituteId('');
    setDashboardData(null);
    setStudentPortalData(null);
    setMemberships([]);
    setEntryMode('member_login');
    notifySuccess('Logged out successfully.');
    onNavigateHome();
  };

  const handleDeleteCurrentInstitute = async () => {
    if (!selectedInstituteId) return;
    const instName = brandName || dashboardData?.institute?.name || 'this institute';
    const confirmed = window.confirm(
      `Are you sure you want to permanently delete ${instName}? All student/teacher accounts and institute data will be permanently purged.`
    );
    if (!confirmed) return;
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}`, {
        method: 'DELETE'
      });
      notifySuccess(`Institute ${instName} was deleted.`);
      await handleInstituteLogout();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete institute.');
    }
  };



  const handleCompletePasswordOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordResetLoading) return;
    setErrorMsg('');
    const cleanPass = newOnboardingPass.trim();
    const cleanConfirm = confirmOnboardingPass.trim();
    const passCheck = validateStrongPassword(cleanPass);
    if (!passCheck.isValid) {
      setErrorMsg(passCheck.reason || STRONG_PASSWORD_HINT);
      return;
    }
    if (cleanPass !== cleanConfirm) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }
    setPasswordResetLoading(true);
    try {
      const res = await apiFetch('/api/institute/student-onboarding-password', {
        method: 'POST',
        body: JSON.stringify({
          newPassword: cleanPass,
          confirmPassword: cleanConfirm
        })
      });
      if (res?.token) {
        localStorage.setItem('token', res.token);
        if (res.refreshToken) localStorage.setItem('refresh_token', res.refreshToken);
        if (res.expiresAt) localStorage.setItem('token_expires_at', String(res.expiresAt));
      }
      if (res?.member) {
        try {
          localStorage.setItem('elite_institute_member', JSON.stringify(res.member));
        } catch (_) {}
      }
      setNewOnboardingPass('');
      setConfirmOnboardingPass('');
      notifySuccess('Password updated! Welcome to your Institute Portal.');
      await loadMyContext(res?.member?.instituteId || selectedInstituteId, { silent: true });
      setMustResetPassword(false);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setPasswordResetLoading(false);
    }
  };



  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;

    if (!stuBatchId) {
      setErrorMsg('Batch selection is compulsory. Please select an active batch for the student.');
      return;
    }

    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/students`, {
        method: 'POST',
        body: JSON.stringify({
          name: stuName,
          email: stuEmail,
          phone: stuPhone,
          enrollmentRef: stuEnrollmentRef,
          batchIds: [stuBatchId],
          planDurationMonths: stuPlanMonths
        })
      });
      setStuName('');
      setStuEmail('');
      setStuPhone('');
      setStuEnrollmentRef('');
      if (res.onboardingCredentials) {
        setLastIssuedCredentials(res.onboardingCredentials);
      }
      notifySuccess(
        res.duplicate
          ? `Student "${res.student.name}" already enrolled (duplicate prevented).`
          : `Student "${res.student.name}" enrolled with Login ID ${res.student.loginId}!`
      );
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handleBulkPreview = async () => {
    if (!selectedInstituteId || !bulkCsvText.trim()) return;

    if (!stuBatchId) {
      setErrorMsg('Batch selection is compulsory. Please select a batch above before importing students.');
      return;
    }

    try {
      const lines = bulkCsvText
        .split(/\r?\n/)
        .map(l => l.trim())
        .filter(Boolean);
      const parsedLines = lines.map(parseBulkStudentCsvLine);
      const dataLines = parsedLines.length > 0 && isCsvHeaderRow(parsedLines[0])
        ? parsedLines.slice(1)
        : parsedLines;
      const rows = dataLines.map(([name, enrollmentRef, email, phone, months]) => ({
        name,
        enrollmentRef,
        email,
        phone,
        batchId: stuBatchId,
        planDurationMonths: Number(months) || stuPlanMonths
      }));
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/students/bulk-preview`, {
        method: 'POST',
        body: JSON.stringify({
          rows,
          defaultBatchId: stuBatchId,
          defaultPlanDurationMonths: stuPlanMonths
        })
      });
      setBulkPreviewResult(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handleBulkCommit = async () => {
    if (!selectedInstituteId || !bulkPreviewResult || isBulkCommitting) return;
    setIsBulkCommitting(true);
    try {
      const validRows = (bulkPreviewResult.previewItems || []).filter((r: any) => r.valid);
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/students/bulk-commit`, {
        method: 'POST',
        body: JSON.stringify({ students: validRows })
      });
      setBulkPreviewResult(null);
      setBulkCsvText('');
      notifySuccess(`Committed ${res.createdCount} student accounts (${res.skippedCount} skipped).`);
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setIsBulkCommitting(false);
    }
  };



  const handleStudentLifecycle = async (
    memberId: string,
    action: 'suspend' | 'reactivate' | 'renew_plan' | 'permanent_delete' | 'reset_password',
    extra: any = {}
  ) => {
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(
        `/api/institute/${selectedInstituteId}/students/${memberId}/lifecycle`,
        {
          method: 'POST',
          body: JSON.stringify({ action, ...extra })
        }
      );
      if (res.onboardingCredentials) {
        setLastIssuedCredentials(res.onboardingCredentials);
      }
      notifySuccess(res.message || 'Student updated.');
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handleAddTeacher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/teachers`, {
        method: 'POST',
        body: JSON.stringify({
          name: tchName,
          email: tchEmail,
          phone: tchPhone,
          batchIds: tchBatchIds,
          folderIds: tchFolderIds
        })
      });
      setTchName('');
      setTchEmail('');
      setTchPhone('');
      setTchBatchIds([]);
      setTchFolderIds([]);
      if (res.onboardingCredentials) {
        setLastTeacherCredentials(res.onboardingCredentials);
      }
      notifySuccess(`Teacher "${res.teacher.name}" added (${res.teacher.loginId}).`);
      if (res?.teacher) {
        patchDashboardData((prev) => {
          const nextTeachers = [...(prev.teachers || []), res.teacher];
          return {
            ...prev,
            teachers: nextTeachers,
            metrics: {
              ...(prev.metrics || {}),
              totalTeachers: nextTeachers.length,
            },
          };
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSaveTeacherAssignments = async () => {
    if (!selectedInstituteId || !assignTeacherModal) return;
    setAssignTeacherLoading(true);
    try {
      const res = await apiFetch(
        `/api/institute/${selectedInstituteId}/teachers/${assignTeacherModal.memberId}/assignments`,
        {
          method: 'POST',
          body: JSON.stringify({
            batchIds: assignTeacherModal.batchIds,
            folderIds: assignTeacherModal.folderIds
          })
        }
      );
      const targetMemberId = assignTeacherModal.memberId;
      const nextBatchIds = assignTeacherModal.batchIds;
      const nextFolderIds = assignTeacherModal.folderIds;
      notifySuccess(res.message || 'Teacher assignments updated successfully.');
      setAssignTeacherModal(null);
      patchDashboardData((prev) => ({
        ...prev,
        teachers: (prev.teachers || []).map((t: any) =>
          t.id === targetMemberId
            ? { ...t, batchIds: nextBatchIds, folderIds: nextFolderIds }
            : t
        ),
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update teacher assignments.');
    } finally {
      setAssignTeacherLoading(false);
    }
  };

  const handleDeleteStudent = async (student: any) => {
    if (!selectedInstituteId || !student?.id) return;
    if (
      !window.confirm(
        `Permanently delete student "${student.name}" (${student.loginId})? They will be removed from all batches and their login will be revoked.`
      )
    ) {
      return;
    }
    await handleStudentLifecycle(student.id, 'permanent_delete', {
      confirmPermanentDelete: 'CONFIRM_DELETE',
      reason: 'Deleted by Institute Admin'
    });
  };

  const handleDeleteTeacher = async (teacher: any) => {
    if (!selectedInstituteId || !teacher?.id) return;
    if (
      !window.confirm(
        `Permanently delete teacher "${teacher.name}" (${teacher.loginId})? They will be unassigned from all batches and their login will be revoked.`
      )
    ) {
      return;
    }
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/teachers/${teacher.id}`, {
        method: 'DELETE'
      });
      notifySuccess(res.message || `Teacher "${teacher.name}" deleted.`);
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete teacher.');
    }
  };



  const handleCreateBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/batches`, {
        method: 'POST',
        body: JSON.stringify({
          name: batchName,
          courseOrSubject: batchSubject,
          description: batchDesc
        })
      });
      setBatchName('');
      setBatchSubject('');
      setBatchDesc('');
      notifySuccess(`Batch "${res.batch.name}" created (${res.batch.status === 'active' ? 'Active' : 'Forming - Pending Student Threshold'}).`);
      patchDashboardData((prev) => {
        const nextBatches = [...(prev.batches || []), res.batch];
        return {
          ...prev,
          batches: nextBatches,
          metrics: {
            ...(prev.metrics || {}),
            activeBatches: nextBatches.filter((b: any) => b.status === 'active').length,
            archivedBatches: nextBatches.filter((b: any) => b.status === 'archived').length,
            assignedBatchesCount: nextBatches.length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleToggleBatchStatus = async (batchId: string, nextStatus: 'active' | 'archived') => {
    if (!selectedInstituteId) return;
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/batches/${batchId}/update`, {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus })
      });
      notifySuccess(`Batch ${nextStatus === 'archived' ? 'archived (records preserved)' : 'activated'}.`);
      patchDashboardData((prev) => {
        const nextBatches = (prev.batches || []).map((b: any) =>
          b.id === batchId ? { ...b, status: nextStatus } : b
        );
        return {
          ...prev,
          batches: nextBatches,
          metrics: {
            ...(prev.metrics || {}),
            activeBatches: nextBatches.filter((b: any) => b.status === 'active').length,
            archivedBatches: nextBatches.filter((b: any) => b.status === 'archived').length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteBatch = async (batch: any) => {
    if (!selectedInstituteId || !batch?.id) return;
    if (
      !window.confirm(
        `Permanently delete batch "${batch.name}"?\n\nEnrolled students and teachers will be unassigned from this batch (their accounts will NOT be deleted), and its timetable and classroom posts will be removed. This cannot be undone — use "Archive" if you want to keep it.`
      )
    ) {
      return;
    }
    setDeletingBatchId(batch.id);
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/batches/${batch.id}`, {
        method: 'DELETE'
      });
      notifySuccess(res.message || `Batch "${batch.name}" permanently deleted.`);
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete batch.');
    } finally {
      setDeletingBatchId(null);
    }
  };



  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/folders`, {
        method: 'POST',
        body: JSON.stringify({
          name: folderName,
          subject: folderSubject,
          color: folderColorInput
        })
      });
      setFolderName('');
      setFolderSubject('');
      setFolderColorInput('#7C4DEF');
      setCreateFolderModalOpen(false);
      notifySuccess('Content folder created.');
      if (res?.folder) {
        patchDashboardData((prev) => {
          const nextFolders = [...(prev.folders || []), res.folder];
          return {
            ...prev,
            folders: nextFolders,
            metrics: {
              ...(prev.metrics || {}),
              assignedFoldersCount: nextFolders.length,
            },
          };
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleRenameFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId || !renamingFolder) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/folders/${renamingFolder.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: renameFolderName,
          subject: renameFolderSubject,
          color: renameFolderColor
        })
      });
      const targetId = renamingFolder.id;
      notifySuccess('Folder renamed successfully.');
      setRenamingFolder(null);
      if (res?.folder) {
        patchDashboardData((prev) => ({
          ...prev,
          folders: (prev.folders || []).map((f: any) => (f.id === targetId ? res.folder : f)),
        }));
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteFolder = async () => {
    if (!selectedInstituteId || !deletingFolder) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/folders/${deletingFolder.id}`, {
        method: 'DELETE'
      });
      const deletedId = deletingFolder.id;
      notifySuccess(res.message || 'Folder deleted. Study notes moved to unfiled.');
      if (selectedDrilldownFolder && selectedDrilldownFolder !== 'unfiled' && selectedDrilldownFolder.id === deletingFolder.id) {
        setSelectedDrilldownFolder(null);
      }
      setDeletingFolder(null);
      patchDashboardData((prev) => {
        const nextFolders = (prev.folders || []).filter((f: any) => f.id !== deletedId);
        return {
          ...prev,
          folders: nextFolders,
          masterContents: (prev.masterContents || []).map((c: any) =>
            c.folderId === deletedId ? { ...c, folderId: null } : c
          ),
          metrics: {
            ...(prev.metrics || {}),
            assignedFoldersCount: nextFolders.length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleMoveNote = async (contentId: string, targetFolderId: string | null) => {
    if (!selectedInstituteId) return;
    try {
      const normalizedFolderId = targetFolderId === 'unfiled' ? null : targetFolderId;
      await apiFetch(`/api/institute/${selectedInstituteId}/content/${contentId}/folder`, {
        method: 'PUT',
        body: JSON.stringify({
          folderId: normalizedFolderId
        })
      });
      notifySuccess('Study note moved successfully.');
      setMovingNoteItem(null);
      patchDashboardData((prev) => {
        const nextContents = (prev.masterContents || []).map((c: any) =>
          c.id === contentId ? { ...c, folderId: normalizedFolderId } : c
        );
        const nextFolders = (prev.folders || []).map((f: any) => ({
          ...f,
          noteCount: nextContents.filter((c: any) => c.folderId === f.id && c.status !== 'archived').length,
        }));
        return { ...prev, masterContents: nextContents, folders: nextFolders };
      });
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteNote = async (contentId: string) => {
    const instId = selectedInstituteId || dashboardData?.institute?.id || (user as any)?.instituteId;
    if (!instId || !contentId) {
      setErrorMsg('Institute context not found. Please refresh the page.');
      return;
    }
    try {
      await apiFetch(`/api/institute/${instId}/content/${contentId}`, {
        method: 'DELETE'
      });
      notifySuccess('Study note deleted from institute library.');
      setDeletingNoteModalItem(null);
      if (previewNoteModalItem?.id === contentId) {
        setPreviewNoteModalItem(null);
      }
      patchDashboardData((prev) => {
        const nextContents = (prev.masterContents || []).filter((c: any) => c.id !== contentId);
        const nextAssignments = (prev.assignments || []).filter((a: any) => a.masterContentId !== contentId);
        const nextFolders = (prev.folders || []).map((f: any) => ({
          ...f,
          noteCount: nextContents.filter((c: any) => c.folderId === f.id && c.status !== 'archived').length,
        }));
        return {
          ...prev,
          masterContents: nextContents,
          assignments: nextAssignments,
          folders: nextFolders,
          metrics: {
            ...(prev.metrics || {}),
            masterContentCount: nextContents.length,
            assignmentsCount: nextAssignments.length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete note.');
    }
  };

  const handleUnassignAssignment = async (assignmentId: string) => {
    const instId = selectedInstituteId || dashboardData?.institute?.id || (user as any)?.instituteId;
    if (!instId || !assignmentId) {
      setErrorMsg('Institute context not found. Please refresh the page.');
      return;
    }
    try {
      await apiFetch(`/api/institute/${instId}/assignments/${assignmentId}`, {
        method: 'DELETE'
      });
      notifySuccess('Study note unassigned from batch.');
      setUnassigningAssignment(null);
      patchDashboardData((prev) => {
        const nextAssignments = (prev.assignments || []).filter((a: any) => a.id !== assignmentId);
        return {
          ...prev,
          assignments: nextAssignments,
          metrics: {
            ...(prev.metrics || {}),
            assignmentsCount: nextAssignments.length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to unassign material.');
    }
  };

  const handleUnassignAllForNote = async (contentId: string) => {
    const instId = selectedInstituteId || dashboardData?.institute?.id || (user as any)?.instituteId;
    if (!instId || !contentId) {
      setErrorMsg('Institute context not found. Please refresh the page.');
      return;
    }
    try {
      await apiFetch(`/api/institute/${instId}/content/${contentId}/unassign`, {
        method: 'POST'
      });
      notifySuccess('Study note unassigned from all batches.');
      setUnassigningNoteItem(null);
      patchDashboardData((prev) => {
        const nextAssignments = (prev.assignments || []).filter((a: any) => a.masterContentId !== contentId);
        return {
          ...prev,
          assignments: nextAssignments,
          metrics: {
            ...(prev.metrics || {}),
            assignmentsCount: nextAssignments.length,
          },
        };
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to unassign note.');
    }
  };

  const handleOpenNotePreview = async (mc: any) => {
    try {
      if (!mc.contentPayload || !mc.hasPayload) {
        const fullRes = await apiFetch(`/api/institute/${selectedInstituteId}/content/${mc.id}`);
        setPreviewNoteModalItem(fullRes.masterContent);
      } else {
        setPreviewNoteModalItem(mc);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load full note preview.');
    }
  };

  const handleOpenWorkspaceNote = async (mc: any) => {
    try {
      let fullItem = mc;
      if (!fullItem.contentPayload || !fullItem.hasPayload) {
        const fullRes = await apiFetch(`/api/institute/${selectedInstituteId}/content/${mc.id}`);
        fullItem = fullRes.masterContent;
      }
      const payload = fullItem.contentPayload;
      const noteRef: Note = {
        id: fullItem.sourceNoteId || `inst-note-${fullItem.id}`,
        userId: fullItem.createdByUserId,
        videoId: payload?.videoId || 'institute',
        title: fullItem.title,
        thumbnail: payload?.thumbnail || '',
        notesText:
          payload?.notesText ||
          (typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2)),
        handwrittenText: payload?.handwrittenText || '',
        transcriptText: payload?.transcriptText || '',
        youtubeUrl: payload?.youtubeUrl || '',
        language: payload?.language || 'English',
        date: fullItem.createdAt,
        isInstituteNote: true,
        instituteId: selectedInstituteId,
        masterContentId: fullItem.id
      };
      const activeBrandTheme = {
        primaryColor: themePrimary,
        secondaryColor: themeSecondary,
        instituteName: brandName || activeInstitute?.branding?.instituteName || activeInstitute?.name || '',
        logoUrl: brandLogoUrl || activeInstitute?.branding?.logoUrl || '',
        tagline: brandTagline || activeInstitute?.branding?.tagline || ''
      };
      try {
        localStorage.setItem('elite_institute_branding', JSON.stringify(activeBrandTheme));
      } catch (_) {}
      onOpenNoteInWorkspace(noteRef, 'notes', activeBrandTheme);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to open note in workspace.');
    }
  };



  // Recording Timer Effect for Teacher Note Generation Studio
  useEffect(() => {
    let interval: any = null;
    if (mcIsRecording && !mcIsPaused) {
      interval = setInterval(() => {
        setMcRecordingDuration(prev => prev + 1);
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [mcIsRecording, mcIsPaused]);

  const handleMcFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setMcIsExtractingFile(true);
    setMcExtractError('');

    try {
      const token = getToken();
      const result = await extractTextFromFile(file, token);
      const text = result.text;

      if (text && text.trim()) {
        const cleanFileName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
        setMcAttachedFile({ name: file.name, text: text.trim() });
        if (!mcTitle.trim()) {
          setMcTitle(cleanFileName || file.name);
        }
        if (!mcPromptText.trim()) {
          setMcPromptText(cleanFileName || file.name);
        }
      } else {
        setMcExtractError(`Could not extract readable text from "${file.name}". Please ensure the file has content or paste text directly.`);
      }
    } catch (err: any) {
      setMcExtractError(err.message || 'Could not extract content from the selected file.');
    } finally {
      setMcIsExtractingFile(false);
      if (mcFileInputRef.current) mcFileInputRef.current.value = '';
    }
  };

  const stopMcSpeechRecognition = () => {
    mcIsRecordingRef.current = false;
    mcIsPausedRef.current = false;
    setMcIsRecording(false);
    setMcIsPaused(false);
    setMcRecordingDuration(0);

    if (mcRecognitionRef.current) {
      try {
        mcRecognitionRef.current.stop();
      } catch (e) {}
      mcRecognitionRef.current = null;
    }

    mcInterimTranscriptRef.current = '';
    const committed = [mcSpeechBaseTextRef.current, mcCommittedTranscriptRef.current].filter(Boolean).join(' ').trim();
    mcSpeechBaseTextRef.current = committed;
    mcCommittedTranscriptRef.current = '';
    setMcPromptText(committed);
    if (committed) {
      saveMcVoiceDraft(committed);
    }
  };

  const startMcSpeechRecognition = (isResume = false) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErrorMsg('Speech recognition is not supported in this browser. Please type or paste your topic.');
      return;
    }

    try {
      if (!isResume) {
        mcSpeechBaseTextRef.current = mcPromptText.trim();
        mcCommittedTranscriptRef.current = '';
        mcInterimTranscriptRef.current = '';
        setMcRecordingDuration(0);
      }

      setMcIsRecording(true);
      mcIsRecordingRef.current = true;
      setMcIsPaused(false);
      mcIsPausedRef.current = false;
      mcLastCommittedIndexRef.current = -1;

      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = mcLanguage === 'Hindi' ? 'hi-IN' : 'en-US';

      recognition.onresult = (event: any) => {
        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            if (i > mcLastCommittedIndexRef.current) {
              const chunk = item[0].transcript.trim();
              if (chunk) {
                mcCommittedTranscriptRef.current = mcCommittedTranscriptRef.current
                  ? `${mcCommittedTranscriptRef.current} ${chunk}`
                  : chunk;
              }
              mcLastCommittedIndexRef.current = i;
            }
          } else {
            interimTranscript = item[0].transcript;
          }
        }
        mcInterimTranscriptRef.current = interimTranscript.trim();
        const parts: string[] = [];
        if (mcSpeechBaseTextRef.current) parts.push(mcSpeechBaseTextRef.current);
        if (mcCommittedTranscriptRef.current) parts.push(mcCommittedTranscriptRef.current);
        if (mcInterimTranscriptRef.current) parts.push(mcInterimTranscriptRef.current);
        const combined = parts.join(' ').replace(/\s+/g, ' ').trim();
        setMcPromptText(combined);
        if (combined) {
          saveMcVoiceDraft(combined);
        }
      };

      recognition.onerror = () => {
        stopMcSpeechRecognition();
      };

      recognition.onend = () => {
        if (!mcIsRecordingRef.current || mcIsPausedRef.current) return;
        try {
          startMcSpeechRecognition(true);
        } catch (e) {
          stopMcSpeechRecognition();
        }
      };

      recognition.start();
      mcRecognitionRef.current = recognition;
    } catch (e) {
      stopMcSpeechRecognition();
    }
  };

  const handleTogglePauseMcRecording = () => {
    if (!mcIsRecording) return;
    if (mcIsPaused) {
      startMcSpeechRecognition(true);
    } else {
      mcIsPausedRef.current = true;
      setMcIsPaused(true);
      if (mcRecognitionRef.current) {
        try {
          mcRecognitionRef.current.stop();
        } catch (e) {}
        mcRecognitionRef.current = null;
      }
      mcInterimTranscriptRef.current = '';
      const committed = [mcSpeechBaseTextRef.current, mcCommittedTranscriptRef.current].filter(Boolean).join(' ').trim();
      setMcPromptText(committed);
      if (committed) {
        saveMcVoiceDraft(committed);
      }
    }
  };

  const toggleMcSpeechRecognition = () => {
    if (mcIsRecording) {
      stopMcSpeechRecognition();
    } else {
      startMcSpeechRecognition(false);
    }
  };

  const handleSaveMasterContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId || mcIsGenerating) return;
    if (contentSourceMode === 'import_saved' && !mcSourceNoteId && !mcSourceArtifactId) {
      setErrorMsg('Please select an existing saved note/asset from the dropdown, or switch to "Generate New Master via AI".');
      return;
    }
    setMcIsGenerating(true);
    setErrorMsg('');
    const clientGeneratedIdempotencyKey = `inst-mc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const trimmedInput = mcPromptText.trim();
      const ytMatch =
        trimmedInput.match(
          /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|live\/|shorts\/))([a-zA-Z0-9_-]{11})/i
        ) || (trimmedInput.includes('youtube.com') || trimmedInput.includes('youtu.be') ? [trimmedInput, ''] : null);
      const isWebUrl = !ytMatch && /^https?:\/\//i.test(trimmedInput);

      let sourceType = 'topic';
      let youtubeUrl = '';
      let extractedText = trimmedInput;
      let fileName: string | undefined = undefined;

      if (mcAttachedFile) {
        sourceType = 'file';
        extractedText = mcAttachedFile.text;
        fileName = mcAttachedFile.name;
      } else if (ytMatch) {
        sourceType = 'youtube';
        youtubeUrl = trimmedInput;
        extractedText = '';
      } else if (isWebUrl) {
        sourceType = 'web';
      }

      const isShortCleanTopic = trimmedInput.split(/\s+/).filter(Boolean).length <= 4 && trimmedInput.length <= 40 && !trimmedInput.includes('\n');
      const resolvedTitle =
        mcTitle.trim() ||
        (mcAttachedFile
          ? mcAttachedFile.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim()
          : (isShortCleanTopic ? trimmedInput : ''));

      const res = await apiFetch(`/api/institute/${selectedInstituteId}/content`, {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: clientGeneratedIdempotencyKey,
          folderId: mcFolderId || null,
          batchIds: mcTargetBatchIds,
          contentType: mcType,
          title: resolvedTitle,
          subject: mcSubject || 'General',
          topic: mcTopic || resolvedTitle,
          sourceNoteId: mcSourceNoteId || null,
          sourceArtifactId: mcSourceArtifactId || null,
          generateWithAi: contentSourceMode === 'generate_ai',
          generationPromptOrText: extractedText || trimmedInput || resolvedTitle,
          questionCount: mcQuestionCount,
          youtubeUrl,
          extractedText: extractedText || undefined,
          studySource: sourceType,
          source_type: sourceType,
          source_name: resolvedTitle,
          file_name: fileName,
          language: mcLanguage,
          customLanguageText: mcCustomLanguageText,
          notesMode: mcNotesMode
        })
      });
      setMcTitle('');
      setMcPromptText('');
      setMcAttachedFile(null);
      setMcTargetBatchIds([]);
      clearMcVoiceDraft();
      setLibrarySubTab('notes_history');
      notifySuccess(
        res.duplicate
          ? `"${res.masterContent.title}" is already in your library.`
          : `Saved "${res.masterContent.title}" to Institute Library!`
      );
      await loadMyContext(selectedInstituteId);
      if (res?.masterContent) {
        patchDashboardData((prev) => {
          const exists = (prev.masterContents || []).some((c: any) => c.id === res.masterContent.id);
          const nextContents = exists
            ? prev.masterContents
            : [res.masterContent, ...(prev.masterContents || [])];
          return {
            ...prev,
            masterContents: nextContents,
            metrics: {
              ...(prev.metrics || {}),
              masterContentCount: nextContents.length,
            },
          };
        });
      }
      if (res.masterContent) {
        handleOpenWorkspaceNote(res.masterContent);
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    } finally {
      setMcIsGenerating(false);
    }
  };

  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/assignments`, {
        method: 'POST',
        body: JSON.stringify({
          masterContentId: asgMasterId,
          batchIds: asgBatchIds,
          dueDate: asgDueDate || null,
          instructions: asgInstructions
        })
      });
      setAsgBatchIds([]);
      setAsgInstructions('');
      notifySuccess(
        `Shared content assigned to ${res.assignment.batchIds.length} batch(es) with ${res.aiCallsTriggered} AI calls!`
      );
      if (res?.assignment) {
        patchDashboardData((prev) => {
          const existing = (prev.assignments || []).filter((a: any) => a.id !== res.assignment.id);
          const nextAssignments = [res.assignment, ...existing];
          return {
            ...prev,
            assignments: nextAssignments,
            metrics: {
              ...(prev.metrics || {}),
              assignmentsCount: nextAssignments.length,
            },
          };
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;

    setExamPublishError('');
    setErrorMsg('');

    if (examBatchIds.length === 0) {
      const err = 'Please select at least one batch to assign this test.';
      setExamPublishError(err);
      setErrorMsg(err);
      return;
    }

    if (
      examCreationMode === 'notes' &&
      examQuestions.length === 0 &&
      examSelectedNoteIds.length < 2 &&
      !examFolderId
    ) {
      const err = 'Note-based AI test generation requires at least 2 Study Notes or a Folder.';
      setExamPublishError(err);
      setErrorMsg(err);
      return;
    }

    const resolvedTitle =
      examTitle.trim() ||
      `${examTopic || examSubject || 'Institute'} Test (${new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})`;

    setExamIsPublishing(true);
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/exams`, {
        method: 'POST',
        body: JSON.stringify({
          title: resolvedTitle,
          instructions: examInstructions,
          subject: examSubject || 'General',
          topic: examTopic || resolvedTitle,
          roomType: examRoomType,
          requestedQuestionCount: examQuestions.length > 0 ? examQuestions.length : examQuestionCount,
          questionCount: examQuestions.length > 0 ? examQuestions.length : examQuestionCount,
          marksPerQuestion: examMarksPerQuestion,
          negativeMarksPerQuestion: examNegativeMarksPerQuestion,
          totalMarks: (examQuestions.length || examQuestionCount) * examMarksPerQuestion,
          folderId: examFolderId || null,
          selectedNoteIds: examCreationMode === 'notes' ? examSelectedNoteIds : [],
          sourceNoteIds: examCreationMode === 'notes' ? examSelectedNoteIds : [],
          batchIds: examBatchIds,
          scheduledStartAt:
            examRoomType === 'scheduled' ? new Date(examStartAt).toISOString() : undefined,
          entryWindowMinutes: 10,
          durationMinutes: examDurationMins,
          questions: examQuestions.length > 0 ? examQuestions : undefined,
          customQuestions: examQuestions.length > 0 ? examQuestions : undefined,
          generateMissingWithAi: examCreationMode === 'notes'
        })
      });
      setExamPublishedRoom(res.exam);
      setExamTitle('');
      setExamQuestions([]);
      notifySuccess(
        `Test Room "${res.exam.title}" created successfully! Room Code: ${res.exam.roomCode}`
      );
      if (res?.exam) {
        patchDashboardData((prev) => {
          const nextExams = [res.exam, ...(prev.exams || []).filter((ex: any) => ex.id !== res.exam.id)];
          return {
            ...prev,
            exams: nextExams,
            metrics: {
              ...(prev.metrics || {}),
              upcomingExamsCount: (prev.metrics?.upcomingExamsCount || 0) + 1,
            },
          };
        });
      }
      setTimeout(() => {
        const el = document.getElementById('published-exam-banner');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    } catch (err: any) {
      setExamPublishError(err.message || 'Failed to publish exam room.');
      setErrorMsg(err.message || 'Failed to publish exam room.');
    } finally {
      setExamIsPublishing(false);
    }
  };

  const handleGenerateAiPreview = async () => {
    if (!selectedInstituteId) return;

    setExamPublishError('');
    setErrorMsg('');

    if (examSelectedNoteIds.length < 2 && !examFolderId) {
      const err = 'Note-based AI test generation requires at least 2 Study Notes or a Folder.';
      setExamPublishError(err);
      setErrorMsg(err);
      return;
    }
    setExamIsGeneratingAi(true);
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/exams/generate-preview`, {
        method: 'POST',
        body: JSON.stringify({
          selectedNoteIds: examSelectedNoteIds,
          sourceNoteIds: examSelectedNoteIds,
          folderId: examFolderId || undefined,
          requestedQuestionCount: examQuestionCount,
          questionCount: examQuestionCount,
          subject: examSubject || 'General',
          topic: examTopic || examTitle || 'General',
          marksPerQuestion: examMarksPerQuestion
        })
      });
      if (res.questions && res.questions.length > 0) {
        const OPT_LABELS = ['1', '2', '3', '4'];
        const normalized = res.questions.map((q: any, qIdx: number) => {
          let opts: Array<{ optionKey: string; text: string }> = [];
          if (Array.isArray(q.options)) {
            opts = q.options.map((o: any, oIdx: number) => ({
              optionKey: OPT_LABELS[oIdx] || String(oIdx + 1),
              text: typeof o === 'string' ? o : String(o?.text ?? o?.title ?? o ?? '')
            }));
          }
          while (opts.length < 4) {
            const nextIdx = opts.length;
            opts.push({
              optionKey: OPT_LABELS[nextIdx] || String(nextIdx + 1),
              text: `Option ${nextIdx + 1}`
            });
          }
          opts = opts.slice(0, 4);

          let correctKey = '1';
          if (typeof q.correctAnswerIndex === 'number' && q.correctAnswerIndex >= 0 && q.correctAnswerIndex < 4) {
            correctKey = OPT_LABELS[q.correctAnswerIndex] || '1';
          } else if (q.correctOptionKey) {
            correctKey = String(q.correctOptionKey);
          } else if (typeof q.correctAnswer === 'string') {
            const cIdx = opts.findIndex(
              o => o.text.trim().toLowerCase() === q.correctAnswer.trim().toLowerCase()
            );
            if (cIdx !== -1) correctKey = OPT_LABELS[cIdx];
          }

          return {
            questionId: q.id || `q_${Date.now()}_${qIdx + 1}`,
            displayNumber: qIdx + 1,
            question: q.question || '',
            topic: q.topic || examTopic || 'General',
            marks: q.marks || examMarksPerQuestion || 1,
            options: opts,
            correctOptionKey: correctKey,
            correctAnswerIndex: OPT_LABELS.indexOf(correctKey) !== -1 ? OPT_LABELS.indexOf(correctKey) : 0,
            explanation: q.explanation || ''
          };
        });

        setExamQuestions(normalized);
        notifySuccess(
          `Generated ${normalized.length} questions from ${res.notesUsedCount || res.sourceNoteIds?.length || 'selected'} study notes! You can review or edit below.`
        );
      }
    } catch (err: any) {
      setExamPublishError(err.message || 'Failed to generate question preview.');
      setErrorMsg(err.message || 'Failed to generate question preview.');
    } finally {
      setExamIsGeneratingAi(false);
    }
  };

  const handleAddManualQuestion = () => {
    const newQ = {
      questionId: `q_${Date.now()}_${examQuestions.length + 1}`,
      displayNumber: examQuestions.length + 1,
      question: '',
      topic: examTopic || 'General',
      marks: examMarksPerQuestion || 1,
      options: [
        { optionKey: '1', text: '' },
        { optionKey: '2', text: '' },
        { optionKey: '3', text: '' },
        { optionKey: '4', text: '' }
      ],
      correctOptionKey: '1',
      correctAnswerIndex: 0,
      explanation: ''
    };
    setExamQuestions(prev => [...prev, newQ]);
  };

  const handleUpdateQuestion = (index: number, updated: Partial<any>) => {
    setExamQuestions(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], ...updated };
      return copy;
    });
  };

  const handleUpdateOption = (qIndex: number, optKey: string, text: string) => {
    setExamQuestions(prev => {
      const copy = [...prev];
      const q = { ...copy[qIndex] };
      q.options = (q.options || []).map((o: any, idx: number) => {
        const key = typeof o === 'object' && o?.optionKey ? o.optionKey : String(idx + 1);
        return key === optKey
          ? { optionKey: key, text }
          : typeof o === 'object'
          ? o
          : { optionKey: key, text: String(o ?? '') };
      });
      copy[qIndex] = q;
      return copy;
    });
  };

  const handleDeleteQuestion = (index: number) => {
    setExamQuestions(prev => {
      const filtered = prev.filter((_, idx) => idx !== index);
      return filtered.map((q, idx) => ({ ...q, displayNumber: idx + 1 }));
    });
  };

  const handleMoveQuestion = (index: number, direction: 'up' | 'down') => {
    setExamQuestions(prev => {
      if (
        (direction === 'up' && index === 0) ||
        (direction === 'down' && index === prev.length - 1)
      ) {
        return prev;
      }
      const targetIdx = direction === 'up' ? index - 1 : index + 1;
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy.map((q, idx) => ({ ...q, displayNumber: idx + 1 }));
    });
  };



  const handleLoadExamReport = async (examId: string) => {
    if (!selectedInstituteId || !examId) return;
    setSelectedReportExamId(examId);
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/reports/exam/${examId}`);
      setExamReportData(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteExam = async (examId: string) => {
    if (!selectedInstituteId || !examId) return;
    if (
      !window.confirm(
        'Are you sure you want to delete this test room? All student attempt reports and question records for this test will be permanently deleted.'
      )
    )
      return;

    setIsDeletingExamId(examId);
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/exams/${examId}`, {
        method: 'DELETE'
      });
      notifySuccess('Test room and all associated attempt reports deleted successfully.');
      if (selectedReportExamId === examId) {
        setSelectedReportExamId('');
        setExamReportData(null);
      }
      patchDashboardData((prev) => ({
        ...prev,
        exams: (prev.exams || []).filter((ex: any) => ex.id !== examId),
        recentAttempts: (prev.recentAttempts || []).filter((att: any) => att.examId !== examId),
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete test room.');
    } finally {
      setIsDeletingExamId(null);
    }
  };

  const handleDeleteAttempt = async (examId: string, attemptId: string) => {
    if (!selectedInstituteId || !examId || !attemptId) return;
    if (!window.confirm('Are you sure you want to delete this student attempt report?')) return;

    setIsDeletingAttemptId(attemptId);
    try {
      await apiFetch(
        `/api/institute/${selectedInstituteId}/exams/${examId}/attempts/${attemptId}`,
        {
          method: 'DELETE'
        }
      );
      notifySuccess('Student attempt report deleted.');
      await handleLoadExamReport(examId);
      patchDashboardData((prev) => ({
        ...prev,
        recentAttempts: (prev.recentAttempts || []).filter((att: any) => att.id !== attemptId),
        metrics: {
          ...(prev.metrics || {}),
          totalExamSubmissions: Math.max(0, (prev.metrics?.totalExamSubmissions || 1) - 1),
        },
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete attempt.');
    } finally {
      setIsDeletingAttemptId(null);
    }
  };

  const handleOpenStudentExamReport = async (examId: string, studentUserId?: string) => {
    if (!selectedInstituteId || !examId) return;
    setStudentViewingReportExamId(examId);
    setLoadingStudentReport(true);
    setStudentReportActiveTab('solutions');
    try {
      const url = studentUserId
        ? `/api/institute/${selectedInstituteId}/reports/exam/${examId}?studentUserId=${encodeURIComponent(studentUserId)}`
        : `/api/institute/${selectedInstituteId}/reports/exam/${examId}`;
      const data = await apiFetch(url);
      setStudentDetailedReportData(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to load test report.');
    } finally {
      setLoadingStudentReport(false);
    }
  };

  const handlePrintStudentScorecard = (reportData: any) => printStudentScorecard(reportData);
  const handleDownloadStudentScorecardPdf = (reportData: any) => downloadStudentScorecardPdf(reportData, setIsGeneratingPdf);
  const handlePrintExamOverviewReport = (reportData: any) => printExamOverviewReport(reportData);
  const renderDetailedReportModal = () =>
    studentViewingReportExamId ? (
      <Suspense fallback={null}>
        <DetailedReportModal
          studentViewingReportExamId={studentViewingReportExamId}
          setStudentViewingReportExamId={setStudentViewingReportExamId}
          studentDetailedReportData={studentDetailedReportData}
          setStudentDetailedReportData={setStudentDetailedReportData}
          loadingStudentReport={loadingStudentReport}
          isGeneratingPdf={isGeneratingPdf}
          isDeletingAttemptId={isDeletingAttemptId}
          studentReportActiveTab={studentReportActiveTab}
          setStudentReportActiveTab={setStudentReportActiveTab}
          effectiveRole={effectiveRole}
          handleDownloadStudentScorecardPdf={handleDownloadStudentScorecardPdf}
          handlePrintStudentScorecard={handlePrintStudentScorecard}
          handleOpenStudentExamReport={handleOpenStudentExamReport}
          handleDeleteAttempt={handleDeleteAttempt}
        />
      </Suspense>
    ) : null;


  const handleLoadPeriodSummary = async (period: 'weekly' | 'monthly' | 'all') => {
    if (!selectedInstituteId) return;
    setReportPeriod(period);
    try {
      const res = await apiFetch(
        `/api/institute/${selectedInstituteId}/reports/summary?period=${period}`
      );
      setPeriodSummaryData(res);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handlePostNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;

    if (!noticeTitle.trim() || !noticeDesc.trim()) {
      setErrorMsg('Please enter both notice title and announcement details.');
      return;
    }

    if (noticeScope === 'batch' && !noticeBatchId && !noticeIsPinned) {
      setErrorMsg('Please select a target batch for this notice.');
      return;
    }

    setNoticeIsSubmitting(true);
    try {
      const targetScope = noticeIsPinned ? 'institute' : noticeScope;
      const batchIds = targetScope === 'batch' && noticeBatchId ? [noticeBatchId] : [];

      const res = await apiFetch(`/api/institute/${selectedInstituteId}/notices`, {
        method: 'POST',
        body: JSON.stringify({
          title: noticeTitle.trim(),
          description: noticeDesc.trim(),
          category: noticeIsPinned ? 'urgent' : noticeCategory,
          targetScope,
          batchIds,
          isPinned: noticeIsPinned
        })
      });
      setNoticeTitle('');
      setNoticeDesc('');
      setNoticeIsPinned(false);
      notifySuccess(
        noticeIsPinned
          ? '📌 Important notice pinned & broadcasted to all batches!'
          : targetScope === 'batch'
          ? 'Batch notice published successfully.'
          : 'General notice published to entire institute.'
      );
      if (res?.notice) {
        patchDashboardData((prev) => ({
          ...prev,
          notices: [res.notice, ...(prev.notices || [])],
        }));
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to publish notice.');
    } finally {
      setNoticeIsSubmitting(false);
    }
  };

  const handleDeleteNotice = async (noticeId: string) => {
    if (!selectedInstituteId) return;
    if (!window.confirm('Are you sure you want to delete this notice?')) return;
    setIsDeletingNoticeId(noticeId);
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/notices/${noticeId}`, {
        method: 'DELETE'
      });
      notifySuccess('Notice deleted successfully.');
      patchDashboardData((prev) => ({
        ...prev,
        notices: (prev.notices || []).filter((n: any) => n.id !== noticeId),
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete notice.');
    } finally {
      setIsDeletingNoticeId(null);
    }
  };

  const handleAddTimetable = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    if (!ttBatchId) {
      setErrorMsg('Please select a target batch for this timetable slot.');
      return;
    }
    if (!ttSubject.trim()) {
      setErrorMsg('Please enter a subject name.');
      return;
    }
    setTtIsSubmitting(true);
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/timetable`, {
        method: 'POST',
        body: JSON.stringify({
          batchId: ttBatchId,
          dayOfWeek: ttDay,
          startTime: ttStart,
          endTime: ttEnd,
          subject: ttSubject.trim(),
          topicTitle: ttTopic.trim() || ttSubject.trim(),
          teacherName: ttTeacherName.trim()
        })
      });
      setTtSubject('');
      setTtTopic('');
      notifySuccess('Timetable slot added successfully.');
      if (res?.entry) {
        patchDashboardData((prev) => ({
          ...prev,
          timetable: [...(prev.timetable || []), res.entry],
        }));
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to add timetable slot.');
    } finally {
      setTtIsSubmitting(false);
    }
  };

  const handleDeleteTimetable = async (ttId: string) => {
    if (!selectedInstituteId) return;
    if (!window.confirm('Are you sure you want to delete this timetable slot?')) return;
    setIsDeletingTtId(ttId);
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/timetable/${ttId}`, {
        method: 'DELETE'
      });
      notifySuccess('Timetable slot deleted successfully.');
      patchDashboardData((prev) => ({
        ...prev,
        timetable: (prev.timetable || []).filter((t: any) => t.id !== ttId),
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to delete timetable slot.');
    } finally {
      setIsDeletingTtId(null);
    }
  };



  const handleWalletTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    if (!topupAmountInr || topupAmountInr <= 0) {
      setErrorMsg('Please enter a valid wallet top-up amount.');
      return;
    }

    setWalletTopupLoading(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/wallet/pay-initiate`, {
        method: 'POST',
        body: JSON.stringify({ amountInr: topupAmountInr })
      });

      if (res.gatewayUrl) {
        // Direct redirect to PhonePe official payment gateway
        window.location.href = res.gatewayUrl;
      } else {
        setErrorMsg(res.error || 'Failed to initiate PhonePe payment session.');
        setWalletTopupLoading(false);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Payment gateway connection failed.');
      setWalletTopupLoading(false);
    }
  };



  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/branding`, {
        method: 'POST',
        body: JSON.stringify({
          instituteName: brandName,
          logoUrl: brandLogoUrl,
          primaryColor: brandPrimary,
          secondaryColor: brandSecondary,
          contactEmail: brandEmail,
          whatsappNumber: brandWhatsapp,
          tagline: brandTagline,
          allowStudentB2cGeneration: allowStudentB2c,
          billingBasis
        })
      });
      notifySuccess('Institute branding configuration saved.');
      try {
        localStorage.setItem('elite_institute_branding', JSON.stringify({
          instituteName: brandName,
          logoUrl: brandLogoUrl,
          primaryColor: brandPrimary,
          secondaryColor: brandSecondary,
          tagline: brandTagline
        }));
      } catch (_) {}
      patchDashboardData((prev) => ({
        ...prev,
        institute: prev.institute
          ? {
              ...prev.institute,
              branding: {
                ...(prev.institute.branding || {}),
                instituteName: brandName,
                logoUrl: brandLogoUrl,
                primaryColor: brandPrimary,
                secondaryColor: brandSecondary,
                contactEmail: brandEmail,
                whatsappNumber: brandWhatsapp,
                tagline: brandTagline,
              },
              pricing: {
                ...(prev.institute.pricing || {}),
                allowStudentB2cGeneration: allowStudentB2c,
                billingBasis,
              },
            }
          : prev.institute,
      }));
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to save branding.');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId) return;
    if (settingsNewPass && settingsNewPass !== settingsConfirmPass) {
      setErrorMsg('New password and confirmation do not match.');
      return;
    }
    if (settingsNewPass && !settingsCurrentPass) {
      setErrorMsg('Current password is required to change your director password.');
      return;
    }
    setSettingsSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/settings`, {
        method: 'POST',
        body: JSON.stringify({
          instituteName: settingsInstName,
          ownerName: settingsOwnerName,
          contactEmail: settingsEmail,
          contactPhone: settingsPhone,
          institutionType: settingsInstitutionType,
          designation: settingsDesignation,
          studentCountRange: settingsStudentCount,
          teacherCountRange: settingsTeacherCount,
          learningGoals: settingsGoals,
          interestedAiTools: settingsAiTools,
          discoverySource: settingsDiscovery,
          defaultStudentPassword: settingsStudentPass,
          defaultTeacherPassword: settingsTeacherPass,
          enableClassroom: settingsEnableClassroom,
          enableAttendance: settingsEnableAttendance,
          currentPassword: settingsCurrentPass,
          newPassword: settingsNewPass,
          confirmPassword: settingsConfirmPass
        })
      });
      notifySuccess(res.message || 'Institute settings and profile saved successfully.');
      setSettingsCurrentPass('');
      setSettingsNewPass('');
      setSettingsConfirmPass('');
      await loadInstituteDashboard(selectedInstituteId);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to update institute settings.');
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleTogglePortalModule = async (
    key: 'enableClassroom' | 'enableAttendance',
    nextValue: boolean
  ) => {
    if (!selectedInstituteId || moduleToggleSaving) return;
    if (key === 'enableClassroom') setSettingsEnableClassroom(nextValue);
    else setSettingsEnableAttendance(nextValue);

    setModuleToggleSaving(true);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/settings`, {
        method: 'POST',
        body: JSON.stringify({ [key]: nextValue })
      });
      if (res?.institute) {
        patchDashboardData(prev => ({
          ...prev,
          institute: res.institute
        }));
      } else {
        patchDashboardData(prev => ({
          ...prev,
          institute: prev.institute
            ? {
                ...prev.institute,
                featureFlags: {
                  ...(prev.institute.featureFlags || {}),
                  [key]: nextValue
                }
              }
            : prev.institute
        }));
      }
      const label = key === 'enableClassroom' ? 'Batch Classroom' : 'Attendance System';
      notifySuccess(
        nextValue
          ? `${label} enabled across Admin, Teacher, and Student portals.`
          : `${label} hidden from Admin, Teacher, and Student portals.`
      );
      if (!nextValue) {
        if (key === 'enableClassroom' && activeTab === 'classroom') setActiveTabRaw('overview');
        if (key === 'enableAttendance' && activeTab === 'attendance') setActiveTabRaw('overview');
      }
    } catch (err: any) {
      if (key === 'enableClassroom') setSettingsEnableClassroom(!nextValue);
      else setSettingsEnableAttendance(!nextValue);
      setErrorMsg(err.message || 'Failed to update portal module setting.');
    } finally {
      setModuleToggleSaving(false);
    }
  };

  const handleExecutePasswordReset = async (newPasswordToApply?: string) => {
    const targetInstId = selectedInstituteId || activeInstitute?.id || dashboardData?.institute?.id;
    if (!targetInstId || !resetPasswordModal) return;
    const cleanPassword = (newPasswordToApply || '').trim();
    if (cleanPassword) {
      const passCheck = validateStrongPassword(cleanPassword);
      if (!passCheck.isValid) {
        setErrorMsg(passCheck.error || passCheck.reason || 'Password must meet security requirements.');
        return;
      }
    }
    setResettingPasswordLoading(true);
    setErrorMsg('');
    try {
      if (resetPasswordModal.role === 'student') {
        const res = await apiFetch(
          `/api/institute/${targetInstId}/students/${resetPasswordModal.memberId}/lifecycle`,
          {
            method: 'POST',
            body: JSON.stringify({
              action: 'reset_password',
              ...(cleanPassword ? { newPassword: cleanPassword } : {})
            })
          }
        );
        notifySuccess(res.message || `Temporary password generated: ${res.password || cleanPassword}`);
      } else {
        // Teacher reset: try dedicated teacher reset route first, fallback to lifecycle
        let res: any;
        try {
          res = await apiFetch(
            `/api/institute/${targetInstId}/teachers/${resetPasswordModal.memberId}/reset-password`,
            {
              method: 'POST',
              body: JSON.stringify(cleanPassword ? { newPassword: cleanPassword } : {})
            }
          );
        } catch (tErr: any) {
          const tErrMsg = String(tErr?.message || '');
          if (
            tErrMsg.includes('404') ||
            tErrMsg.includes('not found') ||
            tErrMsg.includes('API_ROUTE_NOT_FOUND') ||
            tErrMsg.includes('Something went wrong')
          ) {
            // Fallback via lifecycle endpoint
            res = await apiFetch(
              `/api/institute/${targetInstId}/students/${resetPasswordModal.memberId}/lifecycle`,
              {
                method: 'POST',
                body: JSON.stringify({
                  action: 'reset_password',
                  ...(cleanPassword ? { newPassword: cleanPassword } : {})
                })
              }
            );
          } else {
            throw tErr;
          }
        }
        notifySuccess(res.message || `Password reset to ${cleanPassword}`);
      }
      setResetPasswordModal(null);
      setCustomResetPasswordInput('');
      await loadInstituteDashboard(targetInstId);
    } catch (err: any) {
      console.error('Password reset failed:', err);
      const msg = err.message || 'Failed to reset password.';
      setErrorMsg(
        msg.includes('API_ROUTE_NOT_FOUND') || msg.includes('404') || msg.includes('Something went wrong')
          ? 'Backend endpoint updating. Please restart dev server (npm run dev) in terminal to reload backend routes.'
          : msg
      );
    } finally {
      setResettingPasswordLoading(false);
    }
  };



  // Student Portal Actions
  const handleStudentStartExam = async (exam: any) => {
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(
        `/api/institute/${selectedInstituteId}/exams/${exam.id}/start`,
        {
          method: 'POST',
          body: JSON.stringify({})
        }
      );
      if (res.isLobby) {
        setActiveLobbySession({
          examId: exam.id,
          title: res.lobby?.title || exam.title,
          instructions: res.lobby?.instructions || exam.instructions || '',
          subject: res.lobby?.subject || exam.subject || '',
          topic: res.lobby?.topic || exam.topic || '',
          scheduledStartAt: res.lobby?.scheduledStartAt || exam.scheduledStartAt,
          durationMinutes: res.lobby?.durationMinutes || exam.durationMinutes || 45,
          questionCount: res.lobby?.questionCount || exam.questionCount || 25,
          marksPerQuestion: res.lobby?.marksPerQuestion || exam.marksPerQuestion || 1,
          totalMarks: res.lobby?.totalMarks || exam.totalMarks || 25,
          remainingSecondsUntilStart: res.lobby?.remainingSecondsUntilStart || 0,
          roomCode: res.lobby?.roomCode || exam.roomCode
        });
        setActiveExamSession(null);
      } else {
        setActiveLobbySession(null);
        setActiveExamSession({
          examId: exam.id,
          examTitle: exam.title,
          subject: exam.subject || exam.courseOrSubject || exam.topic || 'General',
          attemptId: res.attemptId,
          deadlineAt: res.deadlineAt,
          remainingSeconds: res.remainingSeconds,
          questions: res.questions || [],
          selectedAnswers: res.selectedAnswers || {},
          markedForReview: {},
          marksPerQuestion: res.marksPerQuestion || exam.marksPerQuestion || 1,
          totalMarks: res.totalMarks || exam.totalMarks
        });
        setActiveQuestionIndex(0);
        if (window.location.pathname !== `/institute/exam/${exam.id}`) {
          window.history.pushState({ examId: exam.id }, '', `/institute/exam/${exam.id}`);
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };
  handleStudentStartExamRef.current = handleStudentStartExam;

  const handleJoinExamByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInstituteId || !joinRoomCodeInput.trim()) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/exams/join-by-code`, {
        method: 'POST',
        body: JSON.stringify({ roomCode: joinRoomCodeInput.trim() })
      });
      setJoinRoomCodeInput('');
      notifySuccess(`Found exam: "${res.exam.title}". Connecting...`);
      await handleStudentStartExam(res.exam);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleSelectExamOption = async (questionId: string, optionKey: string) => {
    if (!activeExamSession || activeExamSession.submittedResult) return;
    const updatedAnswers = {
      ...activeExamSession.selectedAnswers,
      [questionId]: optionKey
    };
    setActiveExamSession(prev => (prev ? { ...prev, selectedAnswers: updatedAnswers } : null));

    try {
      await apiFetch(
        `/api/institute/${selectedInstituteId}/exams/${activeExamSession.examId}/save-progress`,
        {
          method: 'POST',
          body: JSON.stringify({
            attemptId: activeExamSession.attemptId,
            selectedAnswers: updatedAnswers
          })
        }
      );
    } catch (err) {
      // safe fallback on temporary network glitch
    }
  };

  const handleStudentSubmitExam = async () => {
    if (!selectedInstituteId || !activeExamSession) return;
    try {
      const res = await apiFetch(
        `/api/institute/${selectedInstituteId}/exams/${activeExamSession.examId}/submit`,
        {
          method: 'POST',
          body: JSON.stringify({
            attemptId: activeExamSession.attemptId,
            selectedAnswers: activeExamSession.selectedAnswers,
            idempotencyKey: `submit-${activeExamSession.attemptId}`
          })
        }
      );
      setShowSubmitConfirmModal(false);
      setActiveExamSession(prev =>
        prev ? { ...prev, submittedResult: res.attempt } : null
      );
      notifySuccess(`Exam submitted! ${res.xpAwarded ? `+${res.xpAwarded} XP earned!` : ''}`);
      if (res?.attempt) {
        patchDashboardData((prev) => ({
          ...prev,
          recentAttempts: [res.attempt, ...(prev.recentAttempts || [])],
          metrics: {
            ...(prev.metrics || {}),
            totalExamSubmissions: (prev.metrics?.totalExamSubmissions || 0) + 1,
          },
        }));
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };
  handleStudentSubmitExamRef.current = handleStudentSubmitExam;



  const handleStudentAddToWorkspace = async (materialItem: any, openImmediately: boolean) => {
    if (!selectedInstituteId) return;
    try {
      const res = await apiFetch(`/api/institute/${selectedInstituteId}/student/activity`, {
        method: 'POST',
        body: JSON.stringify({
          assignmentId: materialItem.assignment.id,
          addedToWorkspace: true
        })
      });
      notifySuccess(`"${materialItem.masterContent.title}" added to your study workspace.`);
      if (openImmediately && res.workspaceNoteRef) {
        const activeBrandTheme = {
          primaryColor: themePrimary,
          secondaryColor: themeSecondary,
          instituteName: brandName || activeInstitute?.branding?.instituteName || activeInstitute?.name || '',
          logoUrl: brandLogoUrl || activeInstitute?.branding?.logoUrl || '',
          tagline: brandTagline || activeInstitute?.branding?.tagline || ''
        };
        try {
          localStorage.setItem('elite_institute_branding', JSON.stringify(activeBrandTheme));
        } catch (_) {}
        onOpenNoteInWorkspace(res.workspaceNoteRef, 'notes', activeBrandTheme);
      } else {
        patchDashboardData((prev) => {
          const existing = prev.studentProgressSummary || [];
          const hasEntry = existing.some((p: any) => p.assignmentId === materialItem.assignment.id);
          const nextSummary = hasEntry
            ? existing.map((p: any) =>
                p.assignmentId === materialItem.assignment.id
                  ? { ...p, addedToWorkspace: true }
                  : p
              )
            : [
                ...existing,
                {
                  assignmentId: materialItem.assignment.id,
                  addedToWorkspace: true,
                  completionStatus: 'in_progress',
                },
              ];
          return { ...prev, studentProgressSummary: nextSummary };
        });
      }
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const handleSaveStudentPersonalNotes = async () => {
    if (!selectedInstituteId || !activeStudentMaterial) return;
    try {
      await apiFetch(`/api/institute/${selectedInstituteId}/student/activity`, {
        method: 'POST',
        body: JSON.stringify({
          assignmentId: activeStudentMaterial.assignment.id,
          personalNotes: studentPersonalNoteDraft
        })
      });
      notifySuccess('Your private study annotations were saved (isolated from teacher master content).');
      const targetId = activeStudentMaterial.assignment.id;
      patchDashboardData((prev) => {
        const existing = prev.studentProgressSummary || [];
        const hasEntry = existing.some((p: any) => p.assignmentId === targetId);
        const nextSummary = hasEntry
          ? existing.map((p: any) =>
              p.assignmentId === targetId
                ? { ...p, personalNotes: studentPersonalNoteDraft }
                : p
            )
          : [
              ...existing,
              {
                assignmentId: targetId,
                personalNotes: studentPersonalNoteDraft,
                completionStatus: 'in_progress',
              },
            ];
        return { ...prev, studentProgressSummary: nextSummary };
      });
      setStudentPortalData((prev: any) => {
        if (!prev || !Array.isArray(prev.assignedMaterials)) return prev;
        return {
          ...prev,
          assignedMaterials: prev.assignedMaterials.map((m: any) =>
            m?.assignment?.id === targetId
              ? {
                  ...m,
                  myProgress: {
                    ...(m.myProgress || {}),
                    personalNotes: studentPersonalNoteDraft
                  }
                }
              : m
          )
        };
      });
      setActiveStudentMaterial((prev: any) =>
        prev?.assignment?.id === targetId
          ? {
              ...prev,
              myProgress: {
                ...(prev.myProgress || {}),
                personalNotes: studentPersonalNoteDraft
              }
            }
          : prev
      );
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };



  const metrics = dashboardData?.metrics || {};
  const currentStudentRate = Number(metrics.pricePerStudentPerMonthInr || activeInstitute?.pricing?.pricePerStudentPerMonthInr || 200);
  const portalCtx: Record<string, any> = {
    user,
    onNavigateHome,
    onOpenNoteInWorkspace,
    onOpenGamification,
    onOpenWeakTopics,
    onOpenRevision,
    onOpenHistory,
    onUserUpdated,
    metrics,
    currentStudentRate,
    loading,
    setLoading,
    errorMsg,
    setErrorMsg,
    successMsg,
    setSuccessMsg,
    isPlatformAdmin,
    setIsPlatformAdmin,
    memberships,
    setMemberships,
    allPlatformInstitutes,
    setAllPlatformInstitutes,
    teacherSavedAssets,
    setTeacherSavedAssets,
    selectedInstituteId,
    setSelectedInstituteId,
    dashboardData,
    setDashboardData,
    studentPortalData,
    setStudentPortalData,
    activeTab,
    setActiveTab,
    mobileMenuOpen,
    setMobileMenuOpen,
    entryMode,
    setEntryMode,
    reviewInstitute,
    setReviewInstitute,
    checkingReviewStatus,
    setCheckingReviewStatus,
    onboardingInstitute,
    setOnboardingInstitute,
    regName,
    setRegName,
    regCode,
    setRegCode,
    regOwnerName,
    setRegOwnerName,
    regEmail,
    setRegEmail,
    regPhone,
    setRegPhone,
    regWhatsapp,
    setRegWhatsapp,
    regTagline,
    setRegTagline,
    regPassword,
    setRegPassword,
    regConfirmPassword,
    setRegConfirmPassword,
    showRegPassword,
    setShowRegPassword,
    regInitialTopup,
    setRegInitialTopup,
    loginIdentifier,
    setLoginIdentifier,
    loginPassword,
    setLoginPassword,
    mustResetPassword,
    setMustResetPassword,
    newOnboardingPass,
    setNewOnboardingPass,
    confirmOnboardingPass,
    setConfirmOnboardingPass,
    stuName,
    setStuName,
    stuEmail,
    setStuEmail,
    stuPhone,
    setStuPhone,
    stuEnrollmentRef,
    setStuEnrollmentRef,
    stuBatchId,
    setStuBatchId,
    stuPlanMonths,
    setStuPlanMonths,
    lastIssuedCredentials,
    setLastIssuedCredentials,
    bulkCsvText,
    setBulkCsvText,
    bulkPreviewResult,
    setBulkPreviewResult,
    tchName,
    setTchName,
    tchEmail,
    setTchEmail,
    tchPhone,
    setTchPhone,
    tchBatchIds,
    setTchBatchIds,
    tchFolderIds,
    setTchFolderIds,
    lastTeacherCredentials,
    setLastTeacherCredentials,
    assignTeacherModal,
    setAssignTeacherModal,
    assignTeacherLoading,
    setAssignTeacherLoading,
    batchName,
    setBatchName,
    batchSubject,
    setBatchSubject,
    batchDesc,
    setBatchDesc,
    librarySubTab,
    setLibrarySubTab,
    libraryFolderSearch,
    setLibraryFolderSearch,
    libraryNotesSearch,
    setLibraryNotesSearch,
    libraryFolderFilter,
    setLibraryFolderFilter,
    selectedDrilldownFolder,
    setSelectedDrilldownFolder,
    createFolderModalOpen,
    setCreateFolderModalOpen,
    folderColorInput,
    setFolderColorInput,
    renamingFolder,
    setRenamingFolder,
    renameFolderName,
    setRenameFolderName,
    renameFolderSubject,
    setRenameFolderSubject,
    renameFolderColor,
    setRenameFolderColor,
    deletingFolder,
    setDeletingFolder,
    movingNoteItem,
    setMovingNoteItem,
    targetFolderForMove,
    setTargetFolderForMove,
    previewNoteModalItem,
    setPreviewNoteModalItem,
    deletingNoteModalItem,
    setDeletingNoteModalItem,
    unassigningAssignment,
    setUnassigningAssignment,
    unassigningNoteItem,
    setUnassigningNoteItem,
    folderName,
    setFolderName,
    folderSubject,
    setFolderSubject,
    contentSourceMode,
    setContentSourceMode,
    mcType,
    setMcType,
    mcFolderId,
    setMcFolderId,
    mcTitle,
    setMcTitle,
    mcSubject,
    setMcSubject,
    mcTopic,
    setMcTopic,
    mcSourceNoteId,
    setMcSourceNoteId,
    mcSourceArtifactId,
    setMcSourceArtifactId,
    mcPromptText,
    setMcPromptText,
    mcQuestionCount,
    setMcQuestionCount,
    mcTargetBatchIds,
    setMcTargetBatchIds,
    previewContentItem,
    setPreviewContentItem,
    mcLanguage,
    setMcLanguage,
    mcCustomLanguageText,
    setMcCustomLanguageText,
    mcNotesMode,
    setMcNotesMode,
    mcAttachedFile,
    setMcAttachedFile,
    mcIsExtractingFile,
    setMcIsExtractingFile,
    mcExtractError,
    setMcExtractError,
    mcUrlModalType,
    setMcUrlModalType,
    mcUrlInput,
    setMcUrlInput,
    mcIsRecording,
    setMcIsRecording,
    mcIsPaused,
    setMcIsPaused,
    mcRecordingDuration,
    setMcRecordingDuration,
    mcIsGenerating,
    setMcIsGenerating,
    mcFileInputRef,
    mcRecognitionRef,
    mcSpeechBaseTextRef,
    mcCommittedTranscriptRef,
    mcInterimTranscriptRef,
    mcLastCommittedIndexRef,
    mcIsRecordingRef,
    mcIsPausedRef,
    mcSavedVoiceDraft,
    setMcSavedVoiceDraft,
    saveMcVoiceDraft,
    clearMcVoiceDraft,
    asgMasterId,
    setAsgMasterId,
    asgBatchIds,
    setAsgBatchIds,
    asgDueDate,
    setAsgDueDate,
    asgInstructions,
    setAsgInstructions,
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
    examMasterContentId,
    setExamMasterContentId,
    examFolderId,
    setExamFolderId,
    examSourceNoteId,
    setExamSourceNoteId,
    examSelectedNoteIds,
    setExamSelectedNoteIds,
    examQuestions,
    setExamQuestions,
    examIsGeneratingAi,
    setExamIsGeneratingAi,
    examIsPublishing,
    setExamIsPublishing,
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
    examGenerateMissingAi,
    setExamGenerateMissingAi,
    selectedReportExamId,
    setSelectedReportExamId,
    examReportData,
    setExamReportData,
    reportPeriod,
    setReportPeriod,
    periodSummaryData,
    setPeriodSummaryData,
    noticeTitle,
    setNoticeTitle,
    noticeDesc,
    setNoticeDesc,
    noticeCategory,
    setNoticeCategory,
    noticeScope,
    setNoticeScope,
    noticeBatchId,
    setNoticeBatchId,
    noticeBatchIds,
    setNoticeBatchIds,
    noticeIsPinned,
    setNoticeIsPinned,
    noticeIsSubmitting,
    setNoticeIsSubmitting,
    isDeletingNoticeId,
    setIsDeletingNoticeId,
    isDeletingTtId,
    setIsDeletingTtId,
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
    ttTopic,
    setTtTopic,
    ttTeacherName,
    setTtTeacherName,
    ttIsSubmitting,
    setTtIsSubmitting,
    showAllStudentExams,
    setShowAllStudentExams,
    showAllStudentNotices,
    setShowAllStudentNotices,
    showAllStudentTimetable,
    setShowAllStudentTimetable,
    isDeletingExamId,
    setIsDeletingExamId,
    isDeletingAttemptId,
    setIsDeletingAttemptId,
    studentViewingReportExamId,
    setStudentViewingReportExamId,
    studentDetailedReportData,
    setStudentDetailedReportData,
    loadingStudentReport,
    setLoadingStudentReport,
    studentReportActiveTab,
    setStudentReportActiveTab,
    isGeneratingPdf,
    setIsGeneratingPdf,
    topupAmountInr,
    setTopupAmountInr,
    brandName,
    setBrandName,
    brandLogoUrl,
    setBrandLogoUrl,
    brandPrimary,
    setBrandPrimary,
    brandSecondary,
    setBrandSecondary,
    brandEmail,
    setBrandEmail,
    brandWhatsapp,
    setBrandWhatsapp,
    brandTagline,
    setBrandTagline,
    allowStudentB2c,
    setAllowStudentB2c,
    billingBasis,
    setBillingBasis,
    defaultStudentPass,
    setDefaultStudentPass,
    defaultTeacherPass,
    setDefaultTeacherPass,
    walletTopupLoading,
    setWalletTopupLoading,
    settingsOwnerName,
    setSettingsOwnerName,
    settingsEmail,
    setSettingsEmail,
    settingsPhone,
    setSettingsPhone,
    settingsInstName,
    setSettingsInstName,
    settingsInstitutionType,
    setSettingsInstitutionType,
    settingsDesignation,
    setSettingsDesignation,
    settingsStudentCount,
    setSettingsStudentCount,
    settingsTeacherCount,
    setSettingsTeacherCount,
    settingsGoals,
    setSettingsGoals,
    settingsAiTools,
    setSettingsAiTools,
    settingsDiscovery,
    setSettingsDiscovery,
    settingsStudentPass,
    setSettingsStudentPass,
    settingsTeacherPass,
    setSettingsTeacherPass,
    settingsEnableClassroom,
    settingsEnableAttendance,
    moduleToggleSaving,
    handleTogglePortalModule,
    settingsCurrentPass,
    setSettingsCurrentPass,
    settingsNewPass,
    setSettingsNewPass,
    settingsConfirmPass,
    setSettingsConfirmPass,
    settingsSaving,
    setSettingsSaving,
    resetPasswordModal,
    setResetPasswordModal,
    customResetPasswordInput,
    setCustomResetPasswordInput,
    resettingPasswordLoading,
    setResettingPasswordLoading,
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
    setActiveExamSession,
    activeQuestionIndex,
    setActiveQuestionIndex,
    showSubmitConfirmModal,
    setShowSubmitConfirmModal,
    isExamFullscreen,
    setIsExamFullscreen,
    toggleExamFullscreen,
    handleToggleMarkForReview,
    joinRoomCodeInput,
    setJoinRoomCodeInput,
    roomCodeCopied,
    setRoomCodeCopied,
    getToken,
    getBatchStudentCount,
    apiFetch,
    loadMyContext,
    loadInstituteDashboard,
    handleStudentStartExamRef,
    handleStudentSubmitExamRef,
    activeInstitute,
    themePrimary,
    themeSecondary,
    contrastText,
    brandGradient,
    brandGradientSecondary,
    brand3DHeroCard,
    brand3DBtn,
    brand3DBtnSm,
    brandBadge,
    instituteScopeStyles,
    scopedThemeCss,
    effectiveRole,
    notifySuccess,
    isAlreadyLoggedIn,
    setIsAlreadyLoggedIn,
    memberLoginLoading,
    registerLoading,
    passwordResetLoading,
    showLoginPassword,
    setShowLoginPassword,
    showNewOnboardingPass,
    setShowNewOnboardingPass,
    showConfirmOnboardingPass,
    setShowConfirmOnboardingPass,
    handleForceLogin,
    handleRegisterInstitute,
    handleMemberLogin,
    handleInstituteLogout,
    handleDeleteCurrentInstitute,
    handleCompletePasswordOnboarding,
    handleAddStudent,
    handleBulkPreview,
    handleBulkCommit,
    handleStudentLifecycle,
    handleDeleteStudent,
    handleAddTeacher,
    handleSaveTeacherAssignments,
    handleDeleteTeacher,
    handleCreateBatch,
    handleToggleBatchStatus,
    handleDeleteBatch,
    deletingBatchId,
    handleCreateFolder,
    handleRenameFolder,
    handleDeleteFolder,
    handleMoveNote,
    handleDeleteNote,
    handleUnassignAssignment,
    handleUnassignAllForNote,
    handleOpenNotePreview,
    handleOpenWorkspaceNote,
    handleMcFileUpload,
    stopMcSpeechRecognition,
    startMcSpeechRecognition,
    handleTogglePauseMcRecording,
    toggleMcSpeechRecognition,
    handleSaveMasterContent,
    handleCreateAssignment,
    handleCreateExam,
    handleGenerateAiPreview,
    handleAddManualQuestion,
    handleUpdateQuestion,
    handleUpdateOption,
    handleDeleteQuestion,
    handleMoveQuestion,
    handleLoadExamReport,
    handleDeleteExam,
    handleDeleteAttempt,
    handleOpenStudentExamReport,
    handlePrintStudentScorecard,
    handleDownloadStudentScorecardPdf,
    handlePrintExamOverviewReport,
    renderDetailedReportModal,
    handleLoadPeriodSummary,
    handlePostNotice,
    handleDeleteNotice,
    handleAddTimetable,
    handleDeleteTimetable,
    handleWalletTopup,
    handleSaveBranding,
    handleSaveSettings,
    handleExecutePasswordReset,
    handleStudentStartExam,
    handleJoinExamByCode,
    handleSelectExamOption,
    handleStudentSubmitExam,
    handleStudentAddToWorkspace,
    handleSaveStudentPersonalNotes
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FCF8F5] text-[#171613] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-[#625F58]">
          <RefreshCw className="h-5 w-5 animate-spin text-[#7C4DEF]" />
          <span>Loading EliteLearnX Institute Mode...</span>
        </div>
      </div>
    );
  }

  const tabLoadingFallback = (
    <div className="py-16 flex items-center justify-center">
      <Loader2 className="h-5 w-5 animate-spin opacity-60" />
    </div>
  );

  // First-Login Password Onboarding Reset Screen for Students/Teachers
  if (
    mustResetPassword ||
    (entryMode === 'institute_onboarding' && (onboardingInstitute || dashboardData?.institute)) ||
    entryMode === 'under_review' ||
    (reviewInstitute && (reviewInstitute.status === 'pending' || reviewInstitute.status === 'rejected')) ||
    !selectedInstituteId ||
    !dashboardData
  ) {
    return (
      <Suspense fallback={tabLoadingFallback}>
        <InstituteAuthAndGateView ctx={portalCtx} />
      </Suspense>
    );
  }
  // ==========================================================================
  // DEDICATED FULL-SCREEN EXAM PAGE (NO DASHBOARD SECTIONS)
  // ==========================================================================
  if (activeExamSession) {
    return (
      <Suspense fallback={tabLoadingFallback}>
        <InstituteExamPageView
          examSession={activeExamSession}
          onSelectOption={handleSelectExamOption}
          onToggleMarkForReview={handleToggleMarkForReview}
          activeQuestionIndex={activeQuestionIndex}
          setActiveQuestionIndex={setActiveQuestionIndex}
          showSubmitModal={showSubmitConfirmModal}
          setShowSubmitModal={setShowSubmitConfirmModal}
          onSubmit={handleStudentSubmitExam}
          onClose={() => {
            if (document.fullscreenElement) {
              document.exitFullscreen().catch(() => {});
            }
            setActiveExamSession(null);
            if (window.location.pathname.startsWith('/institute/exam/')) {
              window.history.pushState(null, '', '/institute');
            }
          }}
          onViewSolutions={(examId) => {
            if (document.fullscreenElement) {
              document.exitFullscreen().catch(() => {});
            }
            setActiveExamSession(null);
            if (window.location.pathname.startsWith('/institute/exam/')) {
              window.history.pushState(null, '', '/institute');
            }
            handleOpenStudentExamReport(examId);
          }}
          isFullscreen={isExamFullscreen}
          onToggleFullscreen={toggleExamFullscreen}
          studentName={studentPortalData?.member?.name || user?.name}
          studentLoginId={studentPortalData?.member?.loginId}
          instituteName={dashboardData?.institute?.name}
          brandTheme={{
            primaryColor: themePrimary,
            secondaryColor: themeSecondary,
            logoUrl: activeInstitute?.branding?.logoUrl || '',
            instituteName: activeInstitute?.branding?.instituteName || activeInstitute?.name
          }}
        />
      </Suspense>
    );
  }

  // ==========================================================================
  // DEDICATED INSTITUTE STUDENT PORTAL VIEW (PART J)
  // ==========================================================================
  if (effectiveRole === 'institute_student' && studentPortalData) {
    return (
      <Suspense fallback={tabLoadingFallback}>
        <InstituteStudentPortalView ctx={portalCtx} />
      </Suspense>
    );
  }
  // ==========================================================================
  // INSTITUTE ADMIN / TEACHER / PLATFORM ADMIN DASHBOARD (PARTS D–I, K–O)
  // ==========================================================================
  const isAttendanceEnabled = activeInstitute?.featureFlags?.enableAttendance !== false;
  const isClassroomEnabled = activeInstitute?.featureFlags?.enableClassroom !== false;

  const allNavItems: { id: InstituteTabId; label: string; icon: any; adminOnly?: boolean }[] = [
    { id: 'overview', label: 'Overview', icon: Building2 },
    { id: 'attendance', label: 'Attendance', icon: QrCode },
    { id: 'students', label: 'Students', icon: GraduationCap },
    { id: 'teachers', label: 'Teachers', icon: Users, adminOnly: true },
    { id: 'batches', label: 'Batches', icon: Layers },
    { id: 'classroom', label: 'Classroom', icon: BookOpen },
    { id: 'library', label: 'Content Library', icon: FolderKanban },
    { id: 'assignments', label: 'Assignments', icon: Send },
    { id: 'test_maker', label: 'Test Maker', icon: ClipboardList },
    { id: 'reports', label: 'Test Results & Reports', icon: BarChart3 },
    { id: 'notices_timetable', label: 'Notices & Timetable', icon: Bell },
    { id: 'parent_alerts', label: 'Parent Alerts', icon: BellRing, adminOnly: true },
    { id: 'wallet', label: 'Wallet & Billing', icon: Wallet, adminOnly: true },
    { id: 'branding', label: 'Institute Branding', icon: Palette, adminOnly: true },
    { id: 'settings', label: 'Settings', icon: Settings, adminOnly: true }
  ];

  const navItems = allNavItems.filter(item => {
    if (item.id === 'attendance' && !isAttendanceEnabled) return false;
    if (item.id === 'classroom' && !isClassroomEnabled) return false;
    return true;
  });

  const currentNavItem = navItems.find(item => item.id === activeTab);
  const instituteDisplayName = activeInstitute?.branding?.instituteName || activeInstitute?.name || 'Institute';
  const inLibraryFolder = activeTab === 'library' && Boolean(selectedDrilldownFolder);
  const canGoBack = inLibraryFolder || tabHistory.length > 0 || activeTab !== 'overview';
  const handleGoBack = () => {
    if (inLibraryFolder) {
      setSelectedDrilldownFolder(null);
      return;
    }
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory(h => h.slice(0, -1));
      setActiveTabRaw(prevTab);
      return;
    }
    if (activeTab !== 'overview') {
      setActiveTabRaw('overview');
    }
  };

  const breadcrumbItems: BreadcrumbItem[] = [
    {
      label: instituteDisplayName,
      onClick: activeTab !== 'overview' || inLibraryFolder
        ? () => {
            setSelectedDrilldownFolder(null);
            setActiveTab('overview');
          }
        : undefined
    }
  ];
  if (activeTab !== 'overview' && currentNavItem) {
    breadcrumbItems.push({
      label: currentNavItem.label,
      onClick: inLibraryFolder ? () => setSelectedDrilldownFolder(null) : undefined
    });
  }
  if (inLibraryFolder) {
    breadcrumbItems.push({
      label: selectedDrilldownFolder === 'unfiled' ? 'Unfiled Study Notes' : (selectedDrilldownFolder?.name || 'Folder')
    });
  }


  return (
    <div
      style={instituteScopeStyles}
      className="institute-mode-scope min-h-screen bg-[#F7F2E9] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col md:flex-row antialiased overflow-x-hidden w-full max-w-full"
    >
      <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />

      {/* Mobile Top Header (Screens < md) */}
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#F7F2E9] dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-xl bg-[#FFFFFF] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#2E2E2E] text-[#171613] dark:text-white cursor-pointer active:scale-95 transition-transform"
            aria-label="Toggle Navigation Menu"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div 
            onClick={() => { setActiveTab('overview'); setMobileMenuOpen(false); }}
            className="flex items-center gap-2 cursor-pointer select-none"
            title="Go to Overview"
          >
            {activeInstitute?.branding?.logoUrl ? (
              <img src={activeInstitute.branding.logoUrl}
                alt={activeInstitute.name}
                loading="lazy"
                decoding="async"
                className="h-7 w-7 rounded-lg object-contain border border-[#E5DACE] dark:border-[#3E3E3E]"
              />
            ) : (
              <div
                className="h-7 w-7 rounded-lg flex items-center justify-center text-white font-bold text-xs"
                style={{ backgroundColor: themePrimary }}
              >
                {activeInstitute?.name?.[0] || 'I'}
              </div>
            )}
            <span className="font-bold text-xs text-[#171613] dark:text-white truncate max-w-[140px]">
              {activeInstitute?.branding?.instituteName || activeInstitute?.name}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle variant="icon-only" />
          <span
            style={{
              backgroundColor: hexToRgba(themePrimary, 0.15),
              color: themePrimary,
              borderColor: hexToRgba(themePrimary, 0.3)
            }}
            className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border"
          >
            {effectiveRole?.replace('institute_', '')}
          </span>
        </div>
      </div>

      {/* Backdrop for Mobile Drawer */}
      {mobileMenuOpen && (
        <div 
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs md:hidden animate-fade-in"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Navigation Rail / Responsive Mobile Drawer */}
      <aside 
        className={`fixed md:sticky top-0 left-0 z-50 h-screen w-72 md:w-64 shrink-0 bg-[#F7F2E9] dark:bg-[#1A1A1A] border-r border-[#E5DACE] dark:border-[#2E2E2E] p-4 flex flex-col justify-between overflow-y-auto transition-transform duration-200 ease-in-out ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            {effectiveRole !== 'institute_admin' && (
              <button
                type="button"
                onClick={onNavigateHome}
                className="flex items-center gap-1.5 text-xs font-medium text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Personal Workspace</span>
              </button>
            )}
            <div className="flex items-center gap-1.5">
              <ThemeToggle variant="icon-only" />
              <span
                style={{
                  backgroundColor: hexToRgba(themePrimary, 0.15),
                  color: themePrimary,
                  borderColor: hexToRgba(themePrimary, 0.3)
                }}
                className="px-2 py-0.5 rounded text-[10px] font-mono uppercase font-bold border"
              >
                {effectiveRole?.replace('institute_', '')}
              </span>
            </div>
          </div>

          {/* Scoped Institute Brand Identity Card */}
          <div 
            onClick={() => { setActiveTab('overview'); setMobileMenuOpen(false); }}
            className="p-3 rounded-2xl bg-[#FFFFFF] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#2E2E2E] flex items-center gap-3 cursor-pointer hover:border-[#7C4DEF]/50 transition-colors"
            title="Go to Overview"
          >
            {activeInstitute?.branding?.logoUrl ? (
              <img src={activeInstitute.branding.logoUrl}
                alt={activeInstitute.name}
                loading="lazy"
                decoding="async"
                className="h-10 w-10 rounded-xl object-contain border border-[#E5DACE] dark:border-[#3E3E3E]"
              />
            ) : (
              <div
                className="h-10 w-10 rounded-xl flex items-center justify-center text-white font-bold text-sm shrink-0"
                style={{ backgroundColor: themePrimary }}
              >
                {activeInstitute?.name?.[0] || 'I'}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#171613] dark:text-white truncate">
                {activeInstitute?.branding?.instituteName || activeInstitute?.name}
              </p>
              <p className="text-[10px] font-mono text-[#625F58] dark:text-[#A19D95] truncate">
                Code: {activeInstitute?.code}
              </p>
            </div>
          </div>

          <nav className="space-y-1">
            {navItems
              .filter(item => !item.adminOnly || effectiveRole !== 'teacher')
              .map(item => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                      if (item.id === 'reports' && !periodSummaryData) {
                        handleLoadPeriodSummary('monthly');
                      }
                    }}
                    style={
                      active
                        ? {
                            backgroundColor: hexToRgba(themePrimary, 0.15),
                            color: themePrimary,
                            borderColor: hexToRgba(themePrimary, 0.35)
                          }
                        : {}
                    }
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-all cursor-pointer ${
                      active
                        ? 'font-semibold border shadow-xs'
                        : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252525]'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" style={active ? { color: themePrimary } : {}} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
          </nav>
        </div>

        <div className="pt-4 border-t border-[#E5DACE] dark:border-[#2E2E2E] text-[11px] text-[#625F58] dark:text-[#A19D95] space-y-2">
          {(effectiveRole === 'platform_admin' || effectiveRole === 'institute_admin') && (
            <>
              <div className="flex items-center justify-between">
                <span>Wallet Balance:</span>
                <span className="font-mono font-bold text-[#171613] dark:text-white">
                  ₹{Number(metrics.walletBalanceInr || 0).toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>Student Rate:</span>
                <span className="font-mono">₹{currentStudentRate}/mo</span>
              </div>
            </>
          )}
          <ThemeToggle variant="menu-item" />
          <button
            type="button"
            onClick={handleInstituteLogout}
            className="w-full mt-2 py-2 px-3 rounded-xl bg-[#FBE8E6] dark:bg-rose-950/40 hover:bg-[#F9D8D5] dark:hover:bg-rose-900/50 text-[#B42318] dark:text-rose-300 font-semibold text-xs cursor-pointer transition-all flex items-center justify-center gap-1.5 shadow-xs"
            title="Log out of Institute Portal"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 bg-[#FCF8F5] dark:bg-[#121212] p-4 sm:p-8 overflow-y-auto space-y-6">
        <BreadcrumbBar
          items={breadcrumbItems}
          canGoBack={canGoBack}
          onBack={handleGoBack}
          backLabel={
            inLibraryFolder
              ? 'All Folders'
              : tabHistory.length > 0
                ? `Back to ${navItems.find(i => i.id === tabHistory[tabHistory.length - 1])?.label || 'Previous'}`
                : 'Back to Overview'
          }
          accentColor={themePrimary}
        />

        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#FBE8E6] border border-rose-200 text-[#B42318] text-xs flex items-center justify-between">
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
          <div className="p-3.5 rounded-xl bg-[#DCEDE2] border border-emerald-200 text-[#065F46] text-xs flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <Suspense fallback={tabLoadingFallback}>
          {['overview', 'students', 'teachers', 'batches'].includes(activeTab) && (
            <InstitutePeopleOverviewTabs ctx={portalCtx} />
          )}
          {isAttendanceEnabled && activeTab === 'attendance' && (
            <InstituteAttendanceTab ctx={portalCtx} />
          )}
          {isClassroomEnabled && activeTab === 'classroom' && (
            <InstituteClassroomTab ctx={portalCtx} />
          )}
          {activeTab === 'library' && <InstituteLibraryTab ctx={portalCtx} />}
          {activeTab === 'test_maker' && <InstituteTestMakerTab ctx={portalCtx} />}
          {['assignments', 'reports', 'notices_timetable'].includes(activeTab) && (
            <InstituteOperationsTabs ctx={portalCtx} />
          )}
          {['wallet', 'branding', 'settings'].includes(activeTab) && (
            <InstituteBillingSettingsTabs ctx={portalCtx} />
          )}
          {activeTab === 'parent_alerts' && effectiveRole !== 'teacher' && selectedInstituteId && (
            <div className="max-w-5xl">
              <InstituteParentNotificationsPanel
                instituteId={selectedInstituteId}
                themePrimary={themePrimary}
                apiFetch={apiFetch}
              />
            </div>
          )}
        </Suspense>
      </main>

      {/* Detailed Solutions & Leaderboard Modal */}
      {renderDetailedReportModal()}

      <Suspense fallback={null}>
        <InstituteRootModals ctx={portalCtx} />
      </Suspense>
    </div>
  );
}
