// ============================================================================
// ELITELEARNX — INSTITUTE MODE TYPE DEFINITIONS (PHASE 1)
// Isolated module: Does not modify or replace any existing B2C types.
// ============================================================================

export type InstituteRole =
  | 'platform_admin'
  | 'institute_admin'
  | 'teacher'
  | 'institute_student';

export type InstituteStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type StudentPlanDurationMonths = 3 | 6 | 9 | 12;

export type BillingBasis = 'active_enrolled' | 'all_enrolled';

export interface InstituteBranding {
  instituteName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  contactEmail: string;
  whatsappNumber: string;
  address: string;
  tagline: string;
}

export interface InstitutePricingConfig {
  pricePerStudentPerMonthInr: number; // Default: 200 (₹200/student/month)
  billingBasis: BillingBasis;
  allowStudentB2cGeneration: boolean; // Whether institute students can trigger independent B2C AI generation
  lowBalanceThresholdInr: number;
  minStudentsToActivateBatch?: number;
}

export interface InstituteOnboardingData {
  institutionType: string;
  designation: string;
  studentCountRange: string;
  teacherCountRange: string;
  learningGoals: string[];
  interestedAiTools: string[];
  discoverySource: string;
  completedAt: string;
}

export type ParentNotificationChannel = 'off' | 'email' | 'whatsapp' | 'both';

export type ParentNotificationEventType =
  | 'daily_digest'
  | 'instant_absent'
  | 'test_report'
  | 'monthly_pdf'
  | 'test_preview';

export interface ParentNotificationSettings {
  enabled: boolean;
  fallbackToEmail: boolean;
  dailyDigest: {
    channel: ParentNotificationChannel;
    sendHourIst: number; // 0..23 IST (default 19 -> 7 PM IST)
  };
  instantAbsent: {
    channel: ParentNotificationChannel;
  };
  testReport: {
    channel: ParentNotificationChannel;
    autoSendOnSubmit: boolean;
    autoSendOnRelease: boolean;
  };
  monthlyReportPdf: {
    channel: ParentNotificationChannel;
    sendDayOfMonth: number; // 1..28 (default 2)
    sendHourIst: number; // 0..23 IST (default 9 -> 9 AM IST)
  };
  emailSenderName?: string;
  replyToEmail?: string;
  whatsappByok?: {
    phoneNumberId?: string;
    accessToken?: string;
    dailyTemplateName?: string;
    absentTemplateName?: string;
    testTemplateName?: string;
    monthlyPdfTemplateName?: string;
    languageCode?: string;
  };
}

export interface InstituteNotificationLog {
  id: string;
  instituteId: string;
  studentMemberId: string;
  studentName: string;
  channel: 'email' | 'whatsapp';
  eventType: ParentNotificationEventType;
  referenceKey: string;
  recipient: string;
  status: 'sent' | 'simulated' | 'failed' | 'skipped';
  subjectOrSummary: string;
  attachmentFileName?: string;
  pdfStoragePath?: string;
  providerMessageId?: string;
  errorMessage?: string;
  createdAt: string;
}

export interface InstituteFeatureFlags {
  enableAiNotes?: boolean;
  enableHandwrittenNotes?: boolean;
  enableTestMaker?: boolean;
  enableMasterQuiz?: boolean;
  enableMindMaps?: boolean;
  enableFlashcards?: boolean;
  enableClassroom?: boolean;
  enableAttendance?: boolean;
  removeWatermark?: boolean;
  parentNotifications?: ParentNotificationSettings;
}

export interface Institute {
  id: string;
  name: string;
  code: string; // e.g., "ALLENKOTA" or "ELXINST01"
  slug?: string;
  type?: string;
  city?: string;
  state?: string;
  seatLimit?: number;
  whatsappNumber?: string;
  status: InstituteStatus;
  isVerified?: boolean;
  ownerUserId: string;
  ownerName: string;
  contactEmail: string;
  contactPhone: string;
  branding: InstituteBranding;
  pricing: InstitutePricingConfig;
  defaultStudentPassword?: string; // Configured default password for newly enrolled students (default: "Student@123")
  defaultTeacherPassword?: string; // Configured default password for newly added faculty (default: "Teacher@123")
  minStudentsToActivateBatch?: number; // Institute-level custom threshold for batch activation (default: 20)
  overdraftLimitInr?: number; // Allowed negative balance before locking exams
  featureFlags?: InstituteFeatureFlags;
  walletBalanceInr: number;
  onboarding?: InstituteOnboardingData;
  onboardingCompleted?: boolean;
  rejectionReason?: string;
  approvedAt?: string;
  approvedBy?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  submittedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteMember {
  id: string;
  instituteId: string;
  userId: string; // Maps to EliteLearnX User.id
  role: 'institute_admin' | 'teacher' | 'institute_student';
  name: string;
  loginId: string; // Unique internal institute login identifier e.g., ELX-INST01-STU-0001
  email: string;
  phone?: string;
  enrollmentRef?: string;
  rollNumber?: string;
  parentName?: string;
  parentEmail?: string;
  parentPhone?: string;
  crmNotes?: string;
  specialization?: string;
  lastLoginAt?: string;
  totalPortalMinutes?: number;
  activePortalDays?: string[];
  lastPortalHeartbeatAt?: string;
  batchIds: string[];
  folderIds?: string[]; // Academic folders assigned by Admin to Teacher
  // Student subscription/plan lifecycle
  planDurationMonths?: StudentPlanDurationMonths;
  planStartDate?: string;
  planExpiryDate?: string;
  monthlyRateInr?: number;
  totalBilledInr?: number;
  status: 'active' | 'suspended' | 'deleted';
  mustResetPassword?: boolean;
  suspendedReason?: string;
  registeredFacePhoto?: string; // One-time enrolled biometric baseline photo
  faceEnrolledAt?: string;
  faceEnrolled?: boolean;
  deletedAt?: string;
  deletedByUserId?: string;
  deletionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteBatch {
  id: string;
  instituteId: string;
  name: string;
  code?: string;
  gradeOrCourse?: string;
  subject?: string;
  academicYear?: string;
  scheduleSummary?: string;
  studentCount?: number;
  archived?: boolean;
  description: string;
  courseOrSubject: string;
  teacherIds: string[]; // userIds of assigned teachers
  studentIds: string[]; // userIds of enrolled students
  status: 'active' | 'archived' | 'forming'; // 'forming' when enrolled students < activation threshold
  minStudentsToActivate?: number; // Custom threshold override for this specific batch
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteFolder {
  id: string;
  instituteId: string;
  name: string;
  subject: string;
  topic: string;
  description?: string;
  parentFolderId?: string | null;
  createdByUserId: string;
  createdBy?: string;
  color?: string;
  icon?: string;
  noteCount?: number;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export type SharedContentType =
  | 'note'
  | 'handwritten'
  | 'quiz'
  | 'flashcards'
  | 'mindmap'
  | 'oral_test'
  | 'learning_path';

export interface MasterContentVersionSnapshot {
  version: number;
  title: string;
  contentPayload: any;
  updatedByUserId: string;
  updatedAt: string;
  changeNote?: string;
}

export interface InstituteMasterContent {
  id: string;
  instituteId: string;
  folderId?: string | null;
  createdByUserId: string;
  createdByName: string;
  contentType: SharedContentType;
  sourceNoteId?: string | null; // Links to canonical Note in serverDb/Supabase
  sourceArtifactId?: string | null; // Links to canonical Quiz / FlashcardSet / MindMap / LearningPathCourse
  title: string;
  subject: string;
  topic: string;
  language?: string;
  version: number;
  contentPayload: any; // Canonical saved artifact data (markdown, HTML, questions, cards, mindmap, or course)
  payload?: any;
  creditsCharged?: number;
  createdBy?: string;
  versionHistory: MasterContentVersionSnapshot[];
  status: 'draft' | 'published' | 'archived';
  idempotencyKey?: string;
  aiGenerationCount: number; // Explicitly tracks that AI was invoked at most once per version
  createdAt: string;
  updatedAt: string;
}

export interface InstituteAssignment {
  id: string;
  instituteId: string;
  masterContentId: string;
  masterContentVersion: number;
  contentType: SharedContentType;
  title: string;
  targetType: 'batch' | 'student';
  batchIds: string[];
  studentUserIds: string[];
  assignedByUserId: string;
  assignedByName: string;
  dueDate?: string | null;
  instructions?: string;
  status: 'active' | 'archived';
  published?: boolean;
  assignedBy?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface StudentAttemptRecord {
  attemptId: string;
  masterContentVersion: number;
  score: number;
  totalQuestions: number;
  accuracy: number;
  timeSpentSeconds: number;
  answers: Record<string, any>;
  completedAt: string;
}

export interface InstituteStudentProgress {
  id: string;
  instituteId: string;
  studentUserId: string;
  assignmentId: string;
  masterContentId: string;
  masterContentVersion: number;
  contentType: SharedContentType;
  addedToWorkspace: boolean;
  personalNotes: string; // Student's private annotations isolated from teacher's master content
  completionStatus: 'not_started' | 'in_progress' | 'completed';
  bestScore?: number;
  latestScore?: number;
  accuracy?: number;
  timeSpentSeconds: number;
  attemptsCount: number;
  flashcardMasteredIds?: string[];
  learningPathCompletedLessons?: string[];
  attemptHistory: StudentAttemptRecord[];
  xpAwardedTotal: number;
  lastActivityAt: string;
  status?: string;
  progressPercent?: number;
  workspaceNoteId?: string | null;
  lastAccessedAt?: string;
  completedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExamQuestionItem {
  id: string;
  question: string;
  options: string[];
  correctAnswerIndex: number; // 0-based index into options
  correctAnswerText: string;
  explanation: string;
  topic: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  marks?: number;
}

export type ExamQuestionCount = 25 | 50 | 75 | 100;

export interface InstituteScheduledExam {
  id: string;
  instituteId: string;
  title: string;
  instructions: string;
  subject: string;
  topic: string;
  roomType?: 'instant' | 'scheduled';
  roomCode?: string;
  joiningUrl?: string;
  folderId?: string | null;
  sourceNoteId?: string | null;
  sourceNoteIds?: string[];
  selectedNoteIds?: string[];
  canonicalQuestionSetId?: string;
  masterContentId?: string | null;
  requestedQuestionCount: ExamQuestionCount;
  actualQuestionCount: number;
  questions: ExamQuestionItem[];
  version: number;
  batchIds: string[];
  studentUserIds: string[];
  scheduledStartAt: string; // ISO timestamp
  entryWindowMinutes: number; // Default: 10 minutes strict entry window
  durationMinutes: number; // e.g., 30, 45, 60, 90, 120, 180 minutes
  commonDeadlineAt?: string;
  marksPerQuestion?: number;
  negativeMarksPerQuestion?: number;
  totalMarks?: number;
  allowLateEntryPolicy: boolean; // Teacher override toggle
  lateEntryExceptionStudentIds: string[]; // Specific students granted late entry by teacher
  resultReleaseMode: 'immediate' | 'after_exam_window' | 'manual';
  resultsReleased: boolean;
  allowRetake: boolean;
  createdByUserId: string;
  createdBy?: string;
  createdByName: string;
  status: 'scheduled' | 'waiting' | 'live' | 'in_progress' | 'completed' | 'archived';
  deadlineAt?: string | null;
  startedAt?: string;
  completedAt?: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ShuffledStudentQuestionView {
  questionId: string;
  displayNumber: number;
  question: string;
  topic: string;
  marks?: number;
  shuffledOptions: {
    optionKey: string; // e.g., "OPT_0", "OPT_1", "OPT_2", "OPT_3"
    text: string;
  }[];
}

export interface InstituteExamAttempt {
  id: string;
  instituteId: string;
  examId: string;
  examVersion: number;
  studentUserId: string;
  studentName: string;
  studentLoginId?: string;
  loginId?: string;
  batchId?: string | null;
  roomCode?: string;
  admittedAt: string; // Server timestamp when student entered within the 10-min window
  deadlineAt: string; // Server-authoritative common test deadline
  submittedAt?: string | null;
  status: 'in_progress' | 'submitted' | 'auto_submitted';
  // Deterministic per-student shuffle state persisted on server
  questionOrder: string[]; // Ordered array of ExamQuestionItem.id
  optionPermutationByQuestion: Record<string, number[]>; // questionId -> array mapping shuffled slot (0..3) to original option index (0..3)
  selectedOptionKeyByQuestion: Record<string, string>; // questionId -> "OPT_0" | "OPT_1" | "OPT_2" | "OPT_3"
  timeSpentByQuestionSeconds: Record<string, number>;
  // Server-computed scoring
  score: number;
  marksObtained?: number;
  totalMarks?: number;
  totalMarksPossible?: number;
  totalQuestions: number;
  percentage: number;
  accuracyPercent?: number;
  correctCount: number;
  incorrectCount: number;
  wrongCount?: number;
  unansweredCount: number;
  answers?: Record<string, any>;
  weakTopics?: string[];
  markedForReview?: Record<string, boolean>;
  totalTimeSeconds: number;
  questionResults: {
    questionId: string;
    topic: string;
    status: 'correct' | 'incorrect' | 'unanswered';
    selectedOptionKey?: string | null;
    selectedText?: string | null;
    correctOptionKey: string;
    correctText: string;
    explanation: string;
    timeSpentSeconds: number;
    marksAwarded?: number;
  }[];
  topicPerformance: Record<string, { total: number; correct: number; accuracy: number }>;
  xpAwarded: number;
  submissionIdempotencyKey?: string;
  createdAt?: string;
  // Permanent exam metadata snapshot so reports always survive exam archival/cold boots
  examTitle?: string;
  examSubject?: string;
  examTopic?: string;
  marksPerQuestion?: number;
  negativeMarksPerQuestion?: number;
  examScheduledStartAt?: string;
  resultsReleased?: boolean;
  resultReleaseMode?: 'immediate' | 'after_exam_window' | 'manual';
}

export interface InstituteNotice {
  id: string;
  instituteId: string;
  targetScope: 'institute' | 'batch';
  batchIds: string[];
  title: string;
  description: string;
  content?: string;
  body?: string;
  targetRole?: string;
  targetBatchIds?: string[];
  priority?: string;
  category: 'general' | 'exam_reminder' | 'timetable' | 'urgent';
  attachmentLink?: string;
  scheduledFor?: string;
  createdByUserId: string;
  createdByName: string;
  createdByRole: string;
  readByUserIds: string[];
  createdAt: string;
  isPinned?: boolean;
}

export interface InstituteTimetableEntry {
  id: string;
  instituteId: string;
  batchId: string;
  batchName: string;
  dayOfWeek: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  startTime: string; // e.g., "09:00"
  endTime: string; // e.g., "10:30"
  subject: string;
  topicTitle: string;
  teacherUserId?: string;
  teacherName: string;
  roomOrLink?: string;
  room?: string;
  createdAt: string;
}

export interface InstituteWalletTransaction {
  id: string;
  instituteId: string;
  type: 'topup' | 'student_plan_allocation' | 'student_plan_renewal' | 'refund' | 'adjustment';
  amountInr: number; // Positive for credit/topup/refund, negative for deduction
  balanceBeforeInr: number;
  balanceAfterInr: number;
  description: string;
  studentUserId?: string;
  studentName?: string;
  planDurationMonths?: number;
  monthlyRateInr?: number;
  billingPeriodStart?: string;
  billingPeriodEnd?: string;
  idempotencyKey: string;
  createdByUserId: string;
  createdAt: string;
}

export interface InstituteSystemSettings {
  defaultMinStudentsToActivateBatch: number; // Global default: 20
  defaultPricePerStudentPerMonthInr?: number; // Global default: 200
}

export interface AttendanceSession {
  id: string;
  instituteId: string;
  teacherId: string;
  teacherName: string;
  batchId: string;
  batchName: string;
  subject: string;
  status: 'active' | 'ended';
  instituteLat: number;
  instituteLng: number;
  allowedRadiusMeters: number; // e.g., 80 or 100 meters
  qrRotationIntervalSeconds: number; // default: 60 seconds
  secretToken: string; // HMAC / rolling nonce seed
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  instituteId: string;
  batchId: string;
  batchName?: string;
  subject?: string;
  teacherId?: string;
  teacherName?: string;
  studentId: string;
  studentName: string;
  studentLoginId: string;
  timestamp: string;
  status: 'present' | 'flagged' | 'absent';
  verificationMethod: 'dual_camera' | 'sequential_camera' | 'laptop_webcam' | 'manual_override';
  studentLat: number;
  studentLng: number;
  distanceMeters: number;
  faceVerified: boolean;
  faceConfidenceScore: number;
  capturedFacePhotoUrl?: string;
  deviceInfo?: string;
  ipAddress?: string;
  // CRM manual attendance status override audit metadata
  isManualOverride?: boolean;
  manualRemark?: string;
  manualUpdatedById?: string;
  manualUpdatedByName?: string;
  manualUpdatedByRole?: string;
  manualUpdatedAt?: string;
  previousStatus?: 'present' | 'flagged' | 'absent' | 'pending';
}

export type ClassroomPostType = 'material' | 'assignment' | 'announcement';

export type ClassroomAttachmentKind = 'pdf' | 'image' | 'doc' | 'sheet' | 'slide' | 'other';

export interface ClassroomAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  storagePath: string;
  storageBackend: 'supabase' | 'local';
  kind: ClassroomAttachmentKind;
  uploadedAt: string;
}

export interface ClassroomExternalLink {
  id: string;
  title: string;
  url: string;
}

export interface InstituteClassroomPost {
  id: string;
  instituteId: string;
  batchId: string;
  batchName?: string;
  subject: string;
  postType: ClassroomPostType;
  title: string;
  bodyText: string;
  attachments: ClassroomAttachment[];
  links: ClassroomExternalLink[];
  dueDate?: string | null;
  isPinned: boolean;
  status: 'published' | 'draft' | 'archived';
  createdByUserId: string;
  createdByName: string;
  createdByRole: string;
  createdAt: string;
  updatedAt: string;
}

export interface InstituteClassroomComment {
  id: string;
  instituteId: string;
  postId: string;
  batchId: string;
  authorUserId: string;
  authorName: string;
  authorRole: 'platform_admin' | 'institute_admin' | 'teacher' | 'institute_student' | string;
  body: string;
  createdAt: string;
}

export interface InstituteDatabaseState {
  institutes: Institute[];
  members: InstituteMember[];
  batches: InstituteBatch[];
  folders: InstituteFolder[];
  masterContents: InstituteMasterContent[];
  assignments: InstituteAssignment[];
  studentProgress: InstituteStudentProgress[];
  exams: InstituteScheduledExam[];
  examAttempts: InstituteExamAttempt[];
  notices: InstituteNotice[];
  timetable: InstituteTimetableEntry[];
  walletTransactions: InstituteWalletTransaction[];
  attendanceSessions?: AttendanceSession[];
  attendanceRecords?: AttendanceRecord[];
  classroomPosts?: InstituteClassroomPost[];
  classroomComments?: InstituteClassroomComment[];
  notificationLogs?: InstituteNotificationLog[];
  systemSettings?: InstituteSystemSettings;
}
