/**
 * Shared Type Definitions for EliteLearnX AI Notes
 */

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  roleType?: 'super_admin' | 'institute_admin' | 'teacher' | 'institute_student' | 'normal_user';
  instituteRole?: string;
  isInstituteMember?: boolean;
  instituteId?: string;
  affiliation?: string; // 'B2C' or Institute Name (e.g. 'Allen')
  accessLevel?: 'full_access' | 'read_only'; // For super admin permissions
  plan: 'Free' | 'Monthly' | 'Yearly' | 'Lifetime';
  planExpiresAt?: string;
  createdAt: string;
  isSuspended?: boolean;
  passwordHash?: string;
  creditsRemaining?: number;
  quizCreditsDeducted?: number;
  signupBonusGranted?: boolean;
  creditsUsed?: number;
  totalGranted?: number;
  xp?: number;
  level?: number;
  totalXp?: number;
  todayXp?: number;
  weeklyXp?: number;
  currentStreak?: number;
  streak?: number;
  longestStreak?: number;
  lastActive?: string;
  weeklyDaysActive?: number[];
  badges?: string[];
  // Onboarding & Profile Preferences
  onboardingCompleted?: boolean;
  userType?: string;
  studyField?: string;
  preferredLanguage?: string;
  customLanguage?: string;
  preparationGoals?: string[];
  discoverySource?: string;
  creditRewards?: {
    rewardType: string;
    amount: number;
    awardedAt: string;
  }[];
  achievementHistory?: {
    id: string;
    type: string;
    title: string;
    description: string;
    awardedAt: string;
  }[];
  notificationPreferences?: {
    morning: boolean;
    afternoon: boolean;
    evening: boolean;
  };
  hasCheckedInToday?: boolean;
  globalBestStreak?: {
    hasBestStreak: boolean;
    displayName?: string;
    streak?: number;
    totalXp?: number;
    tieCount?: number;
    message?: string;
  };
  notifications?: {
    id: string;
    type: string;
    title: string;
    message: string;
    isRead: boolean;
    createdAt: string;
  }[];
}

export interface Note {
  id: string;
  userId: string;
  title: string;
  youtubeUrl: string;
  videoId: string;
  thumbnail: string;
  date: string;
  language: 'English' | 'Hindi' | 'Hinglish' | 'Custom';
  customLanguageText?: string;
  notesType?: string;
  notesText: string;
  handwrittenText?: string; // HTML stylized handwritten notes
  transcriptText?: string; // Simulated/extracted timed transcript Text
  isDeleted?: boolean;
  deletedAt?: string;
  generationId?: string;
  isTestRender?: boolean;
  testMode?: string;
  source?: string;
  usedPass1?: boolean;
  usedPass2?: boolean;
  usedHtmlFallback?: boolean;
  videoDurationMinutes?: number;
  notesMode?: "FAST_HTML" | "PREMIUM_AI";
  usedHtmlRenderer?: boolean;
  isPublic?: boolean;
  shareSlug?: string;
  sharedAt?: string;
  instituteId?: string;
  isInstituteNote?: boolean;
  masterContentId?: string;
  source_type?: string;
  source_name?: string;
  file_name?: string;
  mime_type?: string;
  audio_duration?: number;
  created_at?: string;
  quiz?: any;
  flashcards?: any;
  mindMap?: any;
}

export interface ActiveJob {
  id: string;
  userId: string;
  videoId: string;
  notesType?: string;
  youtubeUrl: string;
  videoTitle: string;
  language: 'English' | 'Hindi' | 'Hinglish' | 'Custom';
  customLanguageText?: string;
  status: 'Pending' | 'Processing' | 'Pass1' | 'Pass2' | 'Completed' | 'Failed';
  statusText: string;
  progress: number;
  error?: string;
  createdAt: string;
  updatedAt: string;
  noteId?: string;
  notesMode?: "FAST_HTML" | "PREMIUM_AI";
  videoDurationMinutes?: number;
  requiredCredits?: number;
  extractedText?: string;
  studySource?: string;
  source_type?: string;
  source_name?: string;
  file_name?: string;
  mime_type?: string;
  audio_duration?: number;
  errorCode?: string;
}

export interface QueuedTask {
  id: string;
  youtubeUrl: string;
  videoTitle: string;
  language: 'English' | 'Hindi' | 'Hinglish' | 'Custom';
  customLanguageText?: string;
  notesType?: string;
  status: 'idle' | 'processing' | 'completed' | 'failed';
  statusText: string;
  progress: number;
  error?: string;
  addedAt: string;
  notesMode?: "FAST_HTML" | "PREMIUM_AI";
  extractedText?: string;
  studySource?: string;
}

export interface Plan {
  id: string; // "free" | "monthly" | "yearly" | "lifetime"
  name: string;
  price: number;
  noteLimit: number;
  pdfLimit: number;
  handwrittenLimit: number;
  features: string[];
  interval?: string;
  credits?: number;
  currency?: string;
  popular?: boolean;
  active?: boolean;
}


export interface Coupon {
  id?: string;
  code: string;
  discountType: 'percentage' | 'fixed';
  discountValue: number;
  expiryDate: string;
  usageLimit: number;
  usageCount: number;
}

export interface SmtpConfig {
  host: string;
  port: number;
  username: string;
  senderName: string;
  senderEmail: string;
}

export interface ApiConfig {
  geminiKey: string;
  useCustomKey: boolean;
  openaiKey?: string;
  youtubeKey?: string;
  phonepeMerchantId?: string;
  phonepeSaltKey?: string;
  phonepeSaltIndex?: string;
  phonepeEnv?: string;
  phonepeActive?: boolean;
}

export interface CmsContent {
  // Brand Identity & Theme
  siteName?: string;
  siteNamePrimary?: string;
  siteNameAccent?: string;
  siteTagline?: string;
  siteSlogan?: string;
  logoType?: 'icon_text' | 'image' | 'text';
  logoUrl?: string;
  fullLogoUrl?: string;
  faviconUrl?: string;
  brandPrimaryColor?: string;
  brandSecondaryColor?: string;

  // SEO & Meta Tags
  siteTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;

  // Main Page Content & Context
  heroTitle: string;
  heroSubtitle: string;
  inputPlaceholder?: string;
  generateButtonText?: string;
  footerCopyrightText?: string;
  authWelcomeTitle?: string;
  authWelcomeSubtitle?: string;
  authCreateTitle?: string;
  authCreateSubtitle?: string;
  featuresText: string;
  aboutText: string;
  contactEmail: string;
  contactAddress?: string;
  termsText: string;
  privacyText: string;
  refundText: string;

  // All Platform Images & Illustrations
  heroMascotImageUrl?: string;
  generatingMascotImageUrl?: string;
  notesMascotImageUrl?: string;
  handwrittenMascotImageUrl?: string;
  quizMascotImageUrl?: string;
  flashcardsMascotImageUrl?: string;
  mindmapMascotImageUrl?: string;
  learningPathMascotImageUrl?: string;
}

export interface GeminiKeyConfig {
  id: string;
  name: string;
  key: string;
  enabled: boolean;
  role: 'primary' | 'backup';
  backupOrder: number;
  health: 'healthy' | 'quota_exceeded' | 'error' | 'unknown';
  requestCount: number;
  errorCount: number;
  lastUsedAt?: string;
}

export interface Quiz {
  id: string;
  userId: string;
  noteId: string;
  generationId?: string;
  title: string;
  questionsJson: string; // JSON serialized string of questions
  createdAt: string;
  sourceType?: 'YOUTUBE' | 'NOTE';
  sourceUrl?: string;
  videoTitle?: string;
  language?: string;
  quizType?: string;
}

export interface QuizAttempt {
  id: string;
  userId: string;
  quizId: string;
  noteId: string;
  score: number;
  totalQuestions: number;
  answersJson: string; // JSON Array serialized list of selected choices
  completedAt: string;
}

export interface MindMap {
  id: string;
  userId: string;
  noteId: string;
  generationId?: string;
  title: string;
  mindMapJson: string; // JSON serialized tree
  createdAt: string;
  sourceType?: 'YOUTUBE' | 'NOTE';
  sourceUrl?: string;
  videoTitle?: string;
  language?: string;
  mindMapStyle?: string;
}

export interface Flashcard {
  front: string;
  back: string;
  topic: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  importance: 'High' | 'Medium' | 'Low';
  timestamp?: string;
  archetype?: string;
  mechanism?: string;
  trapToAvoid?: string;
  mnemonicHook?: string;
}

export interface FlashcardSet {
  id: string;
  userId: string;
  noteId?: string | null;
  generationId?: string | null;
  sourceType: 'NOTE' | 'YOUTUBE';
  sourceUrl?: string | null;
  videoTitle?: string | null;
  title: string;
  language: string;
  mode: string;
  cardCount: number;
  flashcardsJson: string; // JSON serialized array of Flashcard
  createdAt: string;
  updatedAt: string;
}

export interface FlashcardProgress {
  id: string;
  userId: string;
  flashcardSetId: string;
  cardIndex: number;
  difficultyMarked: 'Known' | 'Don\'t Know' | 'Easy' | 'Medium' | 'Hard';
  lastReviewedAt: string;
}

export interface SystemRules {
  noteGenerationCost?: number;
  pdfExportCost?: number;
  handwrittenNoteCost?: number;
  quizGenerationCost?: number;
  mindMapCost?: number;
  flashcardCost?: number;
  aiTeacherCost?: number;
  summaryAuditCost?: number;
  ytCredits30?: number;
  ytCredits60?: number;
  ytCredits90?: number;
  ytCredits120?: number;
  audioCredits30?: number;
  audioCredits60?: number;
  audioCredits90?: number;
  audioCredits120?: number;
  recCredits30?: number;
  recCredits60?: number;
  recCredits90?: number;
  recCredits120?: number;
  guestTrialCredits?: number;
}

export type LearnCourse = any;
export type UserCourseProgressRecord = any;
export type UserConceptMastery = any;
export type UserLearnDailyGoal = any;
export type UserLessonProgress = any;

export interface DatabaseState {
  users: User[];
  notes: Note[];
  plans: Plan[];
  coupons: Coupon[];
  rules: SystemRules;
  smtp: SmtpConfig;
  api: ApiConfig;
  cms: CmsContent;
  geminiKeys?: GeminiKeyConfig[];
  activeJobs?: ActiveJob[];
  creditLedger?: Record<string, boolean>;
  quizzes?: Quiz[];
  quizAttempts?: QuizAttempt[];
  mindMaps?: MindMap[];
  flashcardSets?: FlashcardSet[];
  flashcardProgress?: FlashcardProgress[];
  gamification?: Record<string, any>;
  summaryAudits?: SummaryAudit[];
  userXp?: UserXp[];
  xpLedger?: XpLedger[];
  weakTopics?: WeakTopic[];
  bookmarks?: Bookmark[];
  understandingMaps?: UnderstandingMap[];
  understandingAttempts?: UnderstandingTestAttempt[];
  learnCourses?: LearnCourse[];
  userCourseProgress?: UserCourseProgressRecord[];
  userConceptMastery?: UserConceptMastery[];
  learnDailyGoals?: UserLearnDailyGoal[];
  learningPathCourses?: LearningPathCourse[];
  learningPathProgress?: UserLearningProgress[];
  dailyCheckins?: any[];
  streakRestores?: any[];
  masterQuizRooms?: PersistentMasterQuizRoomRecord[];
  masterQuizParticipants?: PersistentMasterQuizParticipantRecord[];
  masterQuizQuestionSets?: PersistentMasterQuizQuestionSetRecord[];
  sessions?: Record<string, string>;
  sessionMeta?: Record<string, {
    userId: string;
    issuedAt: number;
    expiresAt: number;
    lastSeenAt: number;
    isImpersonation?: boolean;
  }>;
  refreshTokens?: Record<string, {
    userId: string;
    accessToken: string;
    issuedAt: number;
    expiresAt: number;
  }>;
  userSessionInvalidatedAt?: Record<string, number>;
  folders?: Folder[];
  folderItems?: FolderItem[];
}

export interface PersistentMasterQuizRoomRecord {
  id: string;
  roomCode: string;
  hostUserId: string;
  hostName: string;
  title: string;
  roomType: 'instant' | 'scheduled';
  questionCount: 25 | 50;
  scheduledStartTime?: string;
  status: 'CREATED' | 'WAITING' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
  noteIds?: string[];
  sourceNoteTitles?: string[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface PersistentMasterQuizParticipantRecord {
  id: string;
  roomId?: string;
  roomCode: string;
  userId: string;
  displayName: string;
  joinedAt: string;
  status: 'JOINED' | 'SUBMITTED' | 'DISCONNECTED';
}

export interface PersistentMasterQuizQuestionSetRecord {
  id: string;
  ownerId: string;
  roomCode?: string;
  quizMode: 'individual' | 'instant_room' | 'scheduled_room';
  questions: any[];
  questionCount: number;
  sourceNoteIds?: string[];
  createdAt: string;
  expiresAt: string;
}

export interface Folder {
  id: string;
  userId: string;
  name: string;
  color?: string;
  icon?: string;
  createdAt: string;
  updatedAt: string;
}

export interface FolderItem {
  id: string;
  folderId: string;
  userId: string;
  contentType: 'note' | 'quiz' | 'flashcard' | 'mindmap';
  contentId: string;
  createdAt: string;
}

export interface Bookmark {
  id: string; // bookmark_id
  userId: string; // user_id
  resourceType: 'note' | 'quiz' | 'flashcard' | 'mindmap'; // resource_type (note, quiz, flashcard, mindmap)
  resourceId: string; // resource_id
  title: string; // title
  thumbnail?: string; // thumbnail (optional)
  sourceType: 'youtube' | 'pdf' | 'text' | 'txt'; // source_type (youtube, pdf, text, txt)
  createdAt: string; // created_at
}

export interface WeakTopic {
  id: string;
  userId: string;
  noteId?: string;
  noteTitle?: string;
  sourceType: 'quiz' | 'flashcard' | 'note' | 'summary_audit';
  sourceId?: string;
  topic: string;
  parentConcept?: string;
  questionOrCardText?: string;
  correctAnswer?: string;
  userAnswer?: string;
  weaknessReason: 'wrong_answer' | 'flashcard_hard' | 'flashcard_skipped' | 'concept_gap' | 'misconception' | 'summary_audit';
  difficulty?: 'easy' | 'medium' | 'hard';
  attemptCount: number;
  wrongCount?: number;
  correctCount?: number;
  lastAttemptId?: string;
  consecutiveCorrect?: number;
  masteryScore?: number;
  status?: 'at_risk' | 'weak' | 'critical' | 'mastered' | 'unclear' | string;
  folderStatus?: string;
  folderAttemptCount?: number;
  folderMasteryScore?: number;
  folderMastered?: boolean;
  lastWrongAt?: string;
  lastPracticedAt?: string;
  mastered: boolean;
  freePracticeUsed: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  explanation?: any;
}

export interface UserXp {
  userId: string;
  totalXp: number;
  todayXp: number;
  level: number;
  updatedAt: string;
}

export interface XpLedger {
  id: string;
  userId: string;
  amount: number;
  reason: string;
  sourceType?: string;
  sourceId?: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface MasteredConcept {
  concept: string;
  explanation: string;
  confidence: number;
}

export interface MissingConcept {
  topic: string;
  importance: 'High' | 'Medium' | 'Low';
  description?: string;
}

export interface Misconception {
  incorrectExplanation: string;
  whyIncorrect: string;
  correctExplanation: string;
}

export interface SummaryAudit {
  id: string;
  userId: string;
  noteId: string;
  summaryText: string;
  inputMethod: 'text' | 'voice';
  overallScore: number;
  conceptAccuracy: number;
  coverage: number;
  memoryRecall: number;
  explanationQuality: number;
  terminologyUsage: number;
  masteredConcepts: MasteredConcept[];
  missingConcepts: MissingConcept[];
  misconceptions: Misconception[];
  strengths: string[];
  weaknesses: string[];
  opportunities: string[];
  threats: string[];
  remediationExplanations: { topic: string; explanation: string }[];
  examReadiness: 'Excellent' | 'Good' | 'Average' | 'Needs Revision';
  revisionPlan: {
    today: string[];
    tomorrow: string[];
    after3Days: string[];
    after7Days: string[];
  };
  memoryRetention: 'Excellent' | 'Good' | 'Weak';
  recommendedPractice: string[];
  createdAt: string;
  aiUnavailable?: boolean;
  noteTitle?: string;
  analysisResult?: any;
  coverageScore?: number;
  accuracyScore?: number;
  recall_score?: number;
  explanation_score?: number;
  terminology_score?: number;
  strong_topics?: string[];
  weak_topics?: string[];
  missing_concepts?: any[];
  ai_provider_used?: string;
  ai_available?: boolean;
  saveFailed?: boolean;
}

export interface ExpectedConcept {
  conceptId?: string;
  concept: string;
  weight: number;
  keywords: string[];
  acceptedPhrases: string[];
  negationBlockers?: string[];
}

export interface UnderstandingConcept {
  id: string;
  concept: string;
  topic: string;
  keyPoints: string[];
  importantKeywords: string[];
  acceptedSynonyms: Record<string, string[]>;
  keyFacts: string[];
  formulas: string[];
  examples: string[];
  difficulty: 'easy' | 'medium' | 'hard';
}

export type QuestionType =
  | 'recall'
  | 'definition'
  | 'understanding'
  | 'why_how'
  | 'application'
  | 'example'
  | 'true_false'
  | 'fill_blank'
  | 'short_answer'
  | 'mcq';

export interface UnderstandingQuestion {
  id: string;
  conceptId: string;
  conceptName: string;
  questionType: QuestionType;
  difficulty: 'easy' | 'medium' | 'hard';
  questionText: string;
  options?: string[];
  correctOption?: string;
  correctBoolean?: boolean;
  acceptedAnswers?: string[];
  expectedConcepts: ExpectedConcept[];
  explanation: string;
  hint?: string;
  questionWeight: number;
}

export interface UnderstandingMap {
  noteId: string;
  noteTitle: string;
  concepts: UnderstandingConcept[];
  questionBank: UnderstandingQuestion[];
  createdAt: string;
  updatedAt: string;
}

export type UnderstandingTestMode = 'quick_check' | 'explain' | 'feynman' | 'adaptive_followup' | 'misconception_challenge';

export interface CognitiveDimensionScores {
  recall: number; // 0-100%
  explanation: number; // 0-100%
  application: number; // 0-100%
  reasoning: number; // 0-100%
  feynman: number; // 0-100%
}

export type ConfidenceLevel = 'not_sure' | 'somewhat' | 'confident' | 'very_confident';

export interface ConceptScoreResult {
  conceptId: string;
  conceptName: string;
  score: number;
  matchedConcepts: string[];
  missingConcepts: string[];
  misconceptions?: string[];
  dimensions?: {
    meaning?: number;
    formula?: number;
    application?: number;
    reasoning?: number;
  };
  status: 'mastered' | 'strong' | 'partial' | 'weak' | 'critical';
}

export interface QuestionEvaluationResult {
  questionId: string;
  questionText: string;
  questionType: QuestionType;
  difficulty: 'easy' | 'medium' | 'hard';
  cognitiveSkill?: 'recall' | 'explanation' | 'application' | 'reasoning' | 'feynman';
  conceptId: string;
  conceptName: string;
  studentAnswer: string;
  isCorrect: boolean;
  score: number;
  maxScore: number;
  matchedConcepts: { concept: string; weight: number; matchedPhrase: string }[];
  missingConcepts: { concept: string; weight: number }[];
  classification?: 'correct' | 'partial' | 'missing' | 'misconception';
  misconceptionDetails?: string;
  evaluationMethod?: 'deterministic_local' | 'hybrid_verified' | 'ai_evaluated';
  confidenceScore?: number;
  feedback: string;
  modelAnswer: string;
  studentConfidence?: ConfidenceLevel;
}

export interface UnderstandingTestAttempt {
  id: string;
  userId: string;
  noteId: string;
  noteTitle: string;
  mode: UnderstandingTestMode;
  overallScore: number;
  cognitiveScores: CognitiveDimensionScores;
  understandingLevel: 'excellent' | 'mastery' | 'partial' | 'weak' | 'poor';
  levelLabel: string;
  levelBadge: string;
  questionResults: QuestionEvaluationResult[];
  conceptResults: ConceptScoreResult[];
  strongConcepts: string[];
  weakConcepts: string[];
  missingConcepts: string[];
  misconceptions: string[];
  confidenceRatings?: Record<string, ConfidenceLevel>;
  confidenceCalibration?: {
    averageConfidencePercent: number;
    actualScore: number;
    alignment: 'well_calibrated' | 'overconfident' | 'underconfident';
  };
  metrics?: {
    totalQuestions: number;
    localEvaluatedCount: number;
    aiEvaluatedCount: number;
    tokensSavedEstimate: number;
  };
  recommendedPractice: string[];
  completedAt: string;
  durationSeconds?: number;
}

export type AIFeatureKey = 'notes' | 'quiz' | 'flashcards' | 'mindmap' | 'aiTeacher';

export interface AIModelConfig {
  id: string;
  name: string;
  displayName?: string;
  provider: string;
  modelString?: string;
  model?: string;
  role: 'primary' | 'backup';
  backupOrder?: number;
  enabled: boolean;
  health?: 'healthy' | 'quota_exceeded' | 'error' | 'unknown' | string;
  lastLatencyMs?: number;
  requestCount?: number;
}

export interface FeatureFallbackChains {
  [key: string]: {
    primaryModel: string;
    fallbacks: string[];
  };
}

export type AssessmentQuestionType = 'mcq' | 'true_false' | 'fill_blank' | 'one_word';

export interface AssessmentQuestion {
  id: string;
  type: AssessmentQuestionType;
  question: string;
  options?: string[];
  correctAnswer: string | boolean;
  acceptedAlternatives?: string[];
  matchingPairs?: { left: string; right: string }[];
  explanation: string;
  concept: string;
}

export interface LearningPathLesson {
  id: string;
  order: number;
  title: string;
  subtitle: string;
  concept: {
    title: string;
    definition: string;
  };
  explanation: string;
  example: string;
  application: string;
  reasoning: string;
  quickCheck: {
    question: string;
    options?: string[];
    correctAnswer: string | boolean;
    explanation: string;
  };
  assessmentQuestions: AssessmentQuestion[];
}

export interface MasterTest {
  id: string;
  title: string;
  description: string;
  questions: AssessmentQuestion[];
}

export interface LearningPathCourse {
  id: string;
  userId: string;
  noteId: string;
  title: string;
  description: string;
  learningObjectives: string[];
  lessons: LearningPathLesson[];
  masterTest: MasterTest;
  createdAt: string;
}

export interface UserLearningProgress {
  userId: string;
  courseId: string;
  noteId: string;
  unlockedLessonIds: string[];
  completedLessonIds: string[];
  lessonScores: Record<string, number>;
  lessonAttempts: Record<string, number>;
  masterTestCompleted: boolean;
  masterTestScore?: number;
  completedAt?: string;
  totalXpEarned: number;
  currentActiveLessonId?: string;
  submittedAnswers?: Record<string, any>;
}

// ==========================================
// CURRICULUM, STUDY PLAN & NOTIFICATIONS TYPES
// ==========================================

export interface CurriculumChapter {
  id: string;
  title: string;
  estimatedHours: number;
  importance: 'High' | 'Medium' | 'Low';
  summary: string;
  keyConcepts: string[];
  formulas?: string[];
  sampleQuestions?: {
    question: string;
    answer: string;
    type?: 'MCQ' | 'Short' | 'Numerical';
  }[];
  notesMarkdown?: string;
  isCompleted?: boolean;
}

export interface CurriculumSubject {
  id: string;
  name: string;
  icon: string;
  color: string;
  totalChapters: number;
  chapters: CurriculumChapter[];
}

export interface CurriculumCourse {
  id: string;
  title: string;
  subtitle: string;
  category: 'school' | 'competitive';
  gradeOrExam: 'Class 8' | 'Class 9' | 'Class 10' | 'Class 11' | 'Class 12' | 'JEE' | 'NEET' | 'CAT' | 'CUET' | 'NDA' | 'SLAT';
  targetAudience: string;
  examType?: string;
  board?: string;
  badge: string;
  subjects: CurriculumSubject[];
  customUploaded?: boolean;
  uploadedAt?: string;
}

export interface StudySlot {
  id: string;
  timeRange: string; // e.g. "07:00 AM - 08:30 AM"
  subject: string;
  chapterTitle: string;
  courseTitle: string;
  actionType: 'Study' | 'Practice' | 'Revision';
  durationMinutes: number;
  completed: boolean;
  notesRefId?: string;
  notesSummary?: string;
}

export interface DaySchedule {
  date: string; // YYYY-MM-DD
  dayOfWeek: string; // "Monday", "Tuesday", etc.
  focusTheme: string;
  targetHours: number;
  slots: StudySlot[];
  isDayCompleted?: boolean;
}

export interface WeeklyMilestone {
  weekNumber: number;
  title: string;
  targetDates: string;
  status: 'pending' | 'in_progress' | 'completed';
  chapters: {
    id: string;
    subject: string;
    title: string;
    completed: boolean;
  }[];
}

export interface UserStudyPlan {
  id: string;
  userId: string;
  courseId: string;
  courseTitle: string;
  examDate?: string;
  dailyHoursTarget: number;
  plannerMode: 'DAILY_TIMETABLE' | 'WEEKLY_ROADMAP';
  createdAt: string;
  updatedAt: string;
  days: DaySchedule[];
  milestones: WeeklyMilestone[];
  completedSlotsCount: number;
  totalSlotsCount: number;
  activeStreak: number;
}

export interface AppNotification {
  id: string;
  userId: string;
  type: 'DAILY_AGENDA' | 'STREAK_ALERT' | 'EXAM_COUNTDOWN' | 'SYSTEM';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
}

