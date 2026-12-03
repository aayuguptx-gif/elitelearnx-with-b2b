export interface MonthlyTestItem {
  attemptId: string;
  examId: string;
  examTitle: string;
  subject: string;
  topic?: string;
  roomCode?: string;
  date: string;
  submittedAt: string;
  status: string;
  resultsReleased: boolean;
  marksObtained: number | null;
  totalMarks: number;
  totalQuestions: number;
  percentage: number | null;
  correctCount: number | null;
  incorrectCount: number | null;
  unansweredCount: number | null;
  totalTimeSeconds: number;
  xpAwarded: number;
  rank: number | null;
  totalParticipants: number;
  weakTopics: string[];
}

export interface MonthlyAttendanceEntry {
  id: string;
  sessionId: string;
  date: string;
  timestamp: string;
  subject: string;
  batchId: string;
  batchName: string;
  teacherName: string;
  status: 'present' | 'absent' | 'flagged' | 'pending' | string;
}

export interface MonthlyNoteProgressItem {
  assignmentId: string;
  title: string;
  subject: string;
  contentType: string;
  completionStatus: 'completed' | 'in_progress' | 'not_started';
  progressPercent: number;
  completedAt: string | null;
  assignedAt: string;
  timeSpentSeconds: number;
  xpAwarded: number;
}

export interface StudentMonthlyReportData {
  success: boolean;
  generatedAt: string;
  period: {
    month: string; // YYYY-MM
    year: number;
    monthIndex: number; // 0-11
    daysInMonth: number;
    label: string;
    availableMonths: string[];
  };
  institute: {
    id: string;
    name: string;
    code: string;
    city?: string;
    state?: string;
    branding: {
      instituteName: string;
      logoUrl: string;
      primaryColor: string;
      secondaryColor: string;
      contactEmail: string;
      whatsappNumber: string;
      address: string;
      tagline: string;
    };
    removeWatermark?: boolean;
  };
  student: {
    id: string;
    userId: string;
    name: string;
    loginId: string;
    rollNumber: string;
    email: string;
    phone: string;
    status: string;
    joinedAt: string;
    batches: Array<{
      id: string;
      name: string;
      courseOrSubject: string;
    }>;
    teacherRemark: string;
  };
  tests: {
    summary: {
      totalTests: number;
      releasedCount: number;
      avgPercentage: number;
      bestPercentage: number;
      lowestPercentage: number;
      totalCorrect: number;
      totalIncorrect: number;
      totalUnanswered: number;
      totalQuestionsAttempted: number;
      overallAccuracy: number;
      totalXpFromTests: number;
      totalExamMinutes: number;
    };
    subjectStats: Array<{
      subject: string;
      testCount: number;
      avgPercentage: number;
      bestPercentage: number;
    }>;
    weakTopics: Array<{
      topic: string;
      count: number;
    }>;
    items: MonthlyTestItem[];
  };
  attendance: {
    summary: {
      totalSessions: number;
      presentCount: number;
      absentCount: number;
      flaggedCount: number;
      pendingCount: number;
      attendancePercent: number;
    };
    subjectStats: Array<{
      subject: string;
      total: number;
      present: number;
      absent: number;
      flagged: number;
      percentage: number;
    }>;
    dailyStatus: Record<string, 'present' | 'absent' | 'flagged' | 'mixed'>;
    entries: MonthlyAttendanceEntry[];
  };
  notesCompletion: {
    summary: {
      totalAssigned: number;
      completedCount: number;
      inProgressCount: number;
      notStartedCount: number;
      completionPercent: number;
      completedThisMonthCount: number;
      totalStudyMinutes: number;
      totalXpFromNotes: number;
    };
    bySubject: Array<{
      subject: string;
      total: number;
      completed: number;
      inProgress: number;
      notStarted: number;
      percent: number;
    }>;
    byType: Array<{
      type: string;
      total: number;
      completed: number;
    }>;
    items: MonthlyNoteProgressItem[];
  };
  activity: {
    activeDaysInMonth: string[];
    activeDaysCountInMonth: number;
    weeklyActiveDays: Array<{
      label: string;
      count: number;
      maxDays: number;
    }>;
    totalPortalMinutes: number;
    totalActiveDaysAllTime: number;
    avgDailyPortalMinutes: number;
    estimatedMonthPortalMinutes: number;
    lastLoginAt: string | null;
    totalXpMonth: number;
  };
}
