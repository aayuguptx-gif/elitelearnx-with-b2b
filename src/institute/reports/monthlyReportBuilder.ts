import { instituteStore } from '../instituteStore';
import type {
  AttendanceRecord,
  AttendanceSession,
  Institute,
  InstituteMember
} from '../instituteTypes';
import type { StudentMonthlyReportData } from '../../components/institute/reports/monthlyReportTypes';

export interface BuildMonthlyReportOptions {
  rawMonth?: string;
  forStudentViewer?: boolean;
  teacherRemarkOverride?: string;
}

export function buildStudentMonthlyReportData(
  institute: Institute,
  student: InstituteMember,
  opts: BuildMonthlyReportOptions = {}
): StudentMonthlyReportData {
  const instituteId = institute.id;
  const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
  const studentBatchIds = new Set<string>(student.batchIds || []);
  for (const b of allBatches) {
    if ((b.studentIds || []).includes(student.userId)) studentBatchIds.add(b.id);
  }

  const now = new Date();
  const currentMonthKey = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const rawMonth = String(opts.rawMonth || '').trim();
  const monthPrefix = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth) ? rawMonth : currentMonthKey;
  const [yearStr, monthStr] = monthPrefix.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const periodLabel = `${monthNames[monthIndex]} ${year}`;
  const monthEndMs = new Date(Date.UTC(year, monthIndex + 1, 0, 23, 59, 59, 999)).getTime();

  const toMonthKey = (iso?: string | null): string => {
    if (!iso || typeof iso !== 'string') return '';
    const trimmed = iso.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed.slice(0, 7);
    const d = new Date(trimmed);
    return !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 7) : '';
  };

  const toDateKey = (iso?: string | null): string => {
    if (!iso || typeof iso !== 'string') return '';
    const trimmed = iso.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const d = new Date(trimmed);
    return !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : '';
  };

  const assignedBatches = allBatches.filter(b => studentBatchIds.has(b.id));
  const batchMap = new Map<string, string>(allBatches.map(b => [b.id, b.name]));
  const candidateStudentIds = new Set<string>(
    [student.id, student.userId, student.loginId].filter(Boolean) as string[]
  );

  const availableMonthsSet = new Set<string>([currentMonthKey, monthPrefix]);

  // 1. Tests Aggregation
  const allExams = instituteStore.getExams().filter(e => e.instituteId === instituteId);
  const examMap = new Map(allExams.map(e => [e.id, e]));
  const allInstAttempts = instituteStore
    .getExamAttempts()
    .filter(
      a =>
        a.instituteId === instituteId &&
        (a.status === 'submitted' || a.status === 'auto_submitted')
    );

  const attemptsByExam = new Map<string, typeof allInstAttempts>();
  for (const att of allInstAttempts) {
    if (!attemptsByExam.has(att.examId)) attemptsByExam.set(att.examId, []);
    attemptsByExam.get(att.examId)!.push(att);
  }

  const studentAllAttempts = allInstAttempts.filter(att => {
    const attLogin = (att.studentLoginId || att.loginId || '').toLowerCase();
    return (
      candidateStudentIds.has(att.studentUserId) ||
      Boolean(student.loginId && attLogin && attLogin === student.loginId.toLowerCase())
    );
  });

  for (const att of studentAllAttempts) {
    const mk = toMonthKey(att.submittedAt || att.admittedAt || att.createdAt);
    if (mk) availableMonthsSet.add(mk);
  }

  const monthlyTestItems = studentAllAttempts
    .filter(att => toMonthKey(att.submittedAt || att.admittedAt || att.createdAt) === monthPrefix)
    .map(att => {
      const exam = examMap.get(att.examId);
      const canSeeResults = !opts.forStudentViewer
        ? true
        : exam !== undefined
        ? (exam.resultReleaseMode === 'manual' ? Boolean(exam.resultsReleased) : exam.resultsReleased !== false)
        : (att.resultReleaseMode === 'manual' ? Boolean(att.resultsReleased) : att.resultsReleased !== false);

      const examPeers = [...(attemptsByExam.get(att.examId) || [])].sort(
        (a, b) =>
          Number(b.marksObtained ?? b.score ?? 0) - Number(a.marksObtained ?? a.score ?? 0) ||
          Number(a.totalTimeSeconds || 0) - Number(b.totalTimeSeconds || 0)
      );
      const rankIdx = examPeers.findIndex(p => p.id === att.id);
      const totalMarksPossible = Number(
        att.totalMarksPossible || att.totalMarks || exam?.totalMarks || att.totalQuestions || 0
      );
      const incorrectCount = Number(att.incorrectCount ?? att.wrongCount ?? 0);
      const submittedIso = att.submittedAt || att.admittedAt || att.createdAt || '';

      return {
        attemptId: att.id,
        examId: att.examId,
        examTitle: exam?.title || att.examTitle || 'Institute Test',
        subject: exam?.subject || att.examSubject || 'General',
        topic: exam?.topic || att.examTopic || '',
        roomCode: exam?.roomCode || att.roomCode || '',
        date: toDateKey(submittedIso),
        submittedAt: submittedIso,
        status: att.status,
        resultsReleased: canSeeResults,
        marksObtained: canSeeResults ? Number(att.marksObtained ?? att.score ?? 0) : null,
        totalMarks: totalMarksPossible,
        totalQuestions: Number(att.totalQuestions || exam?.actualQuestionCount || 0),
        percentage: canSeeResults ? Number(att.percentage ?? 0) : null,
        correctCount: canSeeResults ? Number(att.correctCount || 0) : null,
        incorrectCount: canSeeResults ? incorrectCount : null,
        unansweredCount: canSeeResults ? Number(att.unansweredCount || 0) : null,
        totalTimeSeconds: Number(att.totalTimeSeconds || 0),
        xpAwarded: Number(att.xpAwarded || 0),
        rank: canSeeResults && rankIdx >= 0 ? rankIdx + 1 : null,
        totalParticipants: examPeers.length,
        weakTopics: canSeeResults && Array.isArray(att.weakTopics) ? att.weakTopics : []
      };
    })
    .sort((a, b) => new Date(a.submittedAt || 0).getTime() - new Date(b.submittedAt || 0).getTime());

  const releasedTests = monthlyTestItems.filter(t => t.resultsReleased && t.percentage !== null);
  const totalTests = monthlyTestItems.length;
  const avgPercentage =
    releasedTests.length > 0
      ? Math.round(releasedTests.reduce((s, t) => s + Number(t.percentage || 0), 0) / releasedTests.length)
      : 0;
  const bestPercentage =
    releasedTests.length > 0 ? Math.max(...releasedTests.map(t => Number(t.percentage || 0))) : 0;
  const lowestPercentage =
    releasedTests.length > 0 ? Math.min(...releasedTests.map(t => Number(t.percentage || 0))) : 0;
  const totalCorrect = releasedTests.reduce((s, t) => s + Number(t.correctCount || 0), 0);
  const totalIncorrect = releasedTests.reduce((s, t) => s + Number(t.incorrectCount || 0), 0);
  const totalUnanswered = releasedTests.reduce((s, t) => s + Number(t.unansweredCount || 0), 0);
  const totalQuestionsAttempted = releasedTests.reduce((s, t) => s + Number(t.totalQuestions || 0), 0);
  const overallAccuracy =
    totalQuestionsAttempted > 0 ? Math.round((totalCorrect / totalQuestionsAttempted) * 100) : 0;
  const totalXpFromTests = monthlyTestItems.reduce((s, t) => s + Number(t.xpAwarded || 0), 0);
  const totalExamMinutes = Math.round(
    monthlyTestItems.reduce((s, t) => s + Number(t.totalTimeSeconds || 0), 0) / 60
  );

  const testSubjBuckets = new Map<
    string,
    { subject: string; testCount: number; pctSum: number; bestPercentage: number }
  >();
  const weakTopicCounts = new Map<string, number>();

  for (const t of releasedTests) {
    const subj = (t.subject || 'General').trim() || 'General';
    const key = subj.toLowerCase();
    if (!testSubjBuckets.has(key)) {
      testSubjBuckets.set(key, { subject: subj, testCount: 0, pctSum: 0, bestPercentage: 0 });
    }
    const bkt = testSubjBuckets.get(key)!;
    bkt.testCount += 1;
    bkt.pctSum += Number(t.percentage || 0);
    bkt.bestPercentage = Math.max(bkt.bestPercentage, Number(t.percentage || 0));

    for (const wt of t.weakTopics || []) {
      const clean = String(wt || '').trim();
      if (clean) weakTopicCounts.set(clean, (weakTopicCounts.get(clean) || 0) + 1);
    }
  }

  const testSubjectStats = Array.from(testSubjBuckets.values())
    .map(b => ({
      subject: b.subject,
      testCount: b.testCount,
      avgPercentage: Math.round(b.pctSum / b.testCount),
      bestPercentage: b.bestPercentage
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const weakTopics = Array.from(weakTopicCounts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => b.count - a.count || a.topic.localeCompare(b.topic))
    .slice(0, 8);

  // 2. Attendance Aggregation
  const rawAttRecords = Array.from(candidateStudentIds).flatMap(id =>
    instituteStore.getAttendanceRecordsForStudent(id)
  );
  const uniqueAttRecords = Array.from(
    new Map(rawAttRecords.filter(r => r.instituteId === instituteId).map(r => [r.id, r])).values()
  );
  const recordBySessionId = new Map<string, AttendanceRecord>();
  for (const r of uniqueAttRecords) if (r.sessionId) recordBySessionId.set(r.sessionId, r);

  const allSessions = instituteStore.listAttendanceSessions(instituteId);
  const sessionMap = new Map<string, AttendanceSession>(allSessions.map(s => [s.id, s]));
  const nowMs = Date.now();
  const relevantSessions = allSessions.filter(
    s => studentBatchIds.has(s.batchId) || recordBySessionId.has(s.id)
  );

  const allAttEntries: any[] = [];
  const coveredRecIds = new Set<string>();
  for (const sess of relevantSessions) {
    const rec = recordBySessionId.get(sess.id);
    const tsIso = rec?.timestamp || sess.createdAt;
    const isoDate = toDateKey(tsIso);
    const isOpen =
      sess.status === 'active' && (!sess.expiresAt || new Date(sess.expiresAt).getTime() > nowMs);
    if (rec) coveredRecIds.add(rec.id);
    allAttEntries.push({
      id: rec?.id || `sess-entry-${sess.id}`,
      sessionId: sess.id,
      date: isoDate,
      timestamp: tsIso,
      subject: rec?.subject || sess.subject || sess.batchName || batchMap.get(sess.batchId) || 'General',
      batchId: sess.batchId,
      batchName: rec?.batchName || sess.batchName || batchMap.get(sess.batchId) || 'General',
      teacherName: rec?.teacherName || sess.teacherName || 'Faculty',
      status: rec ? rec.status : isOpen ? 'pending' : 'absent',
      verificationMethod: rec?.verificationMethod,
      isManualOverride: Boolean(rec?.isManualOverride || rec?.verificationMethod === 'manual_override'),
      manualRemark: rec?.manualRemark,
      manualUpdatedByName: rec?.manualUpdatedByName,
      manualUpdatedByRole: rec?.manualUpdatedByRole,
      manualUpdatedAt: rec?.manualUpdatedAt
    });
  }
  for (const rec of uniqueAttRecords) {
    if (coveredRecIds.has(rec.id)) continue;
    const sess = sessionMap.get(rec.sessionId);
    allAttEntries.push({
      id: rec.id,
      sessionId: rec.sessionId,
      date: toDateKey(rec.timestamp),
      timestamp: rec.timestamp,
      subject: rec.subject || sess?.subject || rec.batchName || batchMap.get(rec.batchId) || 'General',
      batchId: rec.batchId,
      batchName: rec.batchName || sess?.batchName || batchMap.get(rec.batchId) || 'General',
      teacherName: rec.teacherName || sess?.teacherName || 'Faculty',
      status: rec.status,
      verificationMethod: rec.verificationMethod,
      isManualOverride: Boolean(rec.isManualOverride || rec.verificationMethod === 'manual_override'),
      manualRemark: rec.manualRemark,
      manualUpdatedByName: rec.manualUpdatedByName,
      manualUpdatedByRole: rec.manualUpdatedByRole,
      manualUpdatedAt: rec.manualUpdatedAt
    });
  }

  for (const e of allAttEntries) {
    const mk = toMonthKey(e.date || e.timestamp);
    if (mk) availableMonthsSet.add(mk);
  }

  const monthlyAttEntries = allAttEntries
    .filter(e => (e.date || '').startsWith(monthPrefix))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  let totalSessions = 0;
  let presentCount = 0;
  let absentCount = 0;
  let flaggedCount = 0;
  let pendingCount = 0;
  const attBySubject = new Map<
    string,
    { subject: string; total: number; present: number; absent: number; flagged: number }
  >();
  const dailyStatusSets = new Map<string, Set<string>>();

  for (const e of monthlyAttEntries) {
    if (e.status === 'pending') {
      pendingCount += 1;
      continue;
    }
    totalSessions += 1;
    if (e.status === 'present') presentCount += 1;
    else if (e.status === 'flagged') flaggedCount += 1;
    else absentCount += 1;

    const subjName = (e.subject || 'General').trim() || 'General';
    const subjKey = subjName.toLowerCase();
    if (!attBySubject.has(subjKey)) {
      attBySubject.set(subjKey, { subject: subjName, total: 0, present: 0, absent: 0, flagged: 0 });
    }
    const bkt = attBySubject.get(subjKey)!;
    bkt.total += 1;
    if (e.status === 'present') bkt.present += 1;
    else if (e.status === 'flagged') bkt.flagged += 1;
    else bkt.absent += 1;

    if (e.date) {
      if (!dailyStatusSets.has(e.date)) dailyStatusSets.set(e.date, new Set<string>());
      dailyStatusSets.get(e.date)!.add(e.status);
    }
  }

  const dailyStatus: Record<string, 'present' | 'absent' | 'flagged' | 'mixed'> = {};
  for (const [dt, set] of dailyStatusSets.entries()) {
    if (set.size === 1) {
      const only = Array.from(set)[0];
      dailyStatus[dt] =
        only === 'present' ? 'present' : only === 'flagged' ? 'flagged' : 'absent';
    } else {
      dailyStatus[dt] = 'mixed';
    }
  }

  const attSubjectStats = Array.from(attBySubject.values())
    .map(s => ({
      ...s,
      percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));

  // 3. Notes & Assignments Completion
  const allStudentAssignments = instituteStore
    .getAssignments()
    .filter(
      a =>
        a.instituteId === instituteId &&
        a.status === 'active' &&
        ((Array.isArray(a.studentUserIds) && a.studentUserIds.some(id => candidateStudentIds.has(id))) ||
          (Array.isArray(a.batchIds) && a.batchIds.some(bId => studentBatchIds.has(bId))))
    );

  const masterMap = new Map(
    instituteStore
      .getMasterContents()
      .filter(m => m.instituteId === instituteId)
      .map(m => [m.id, m])
  );
  const progressByAssign = new Map(
    instituteStore
      .getStudentProgress()
      .filter(p => p.instituteId === instituteId && candidateStudentIds.has(p.studentUserId))
      .map(p => [p.assignmentId, p])
  );

  for (const a of allStudentAssignments) {
    const prog = progressByAssign.get(a.id);
    const mkDone = toMonthKey(prog?.completedAt);
    if (mkDone) availableMonthsSet.add(mkDone);
  }

  const assignmentsUpToMonth = allStudentAssignments.filter(a => {
    if (!a.createdAt) return true;
    const ts = new Date(a.createdAt).getTime();
    return Number.isNaN(ts) || ts <= monthEndMs;
  });

  const noteItems = assignmentsUpToMonth.map(a => {
    const mc = masterMap.get(a.masterContentId);
    const prog = progressByAssign.get(a.id);
    const completionStatus = (prog?.completionStatus || 'not_started') as
      | 'not_started'
      | 'in_progress'
      | 'completed';
    const progressPercent =
      typeof prog?.progressPercent === 'number'
        ? prog.progressPercent
        : completionStatus === 'completed'
        ? 100
        : completionStatus === 'in_progress'
        ? 50
        : 0;
    return {
      assignmentId: a.id,
      title: mc?.title || a.title || 'Assigned Material',
      subject: mc?.subject || 'General',
      contentType: a.contentType || mc?.contentType || 'note',
      completionStatus,
      progressPercent,
      completedAt: prog?.completedAt || null,
      assignedAt: a.createdAt || '',
      timeSpentSeconds: Number(prog?.timeSpentSeconds || 0),
      xpAwarded: Number(prog?.xpAwardedTotal || 0)
    };
  });

  const completedCount = noteItems.filter(i => i.completionStatus === 'completed').length;
  const inProgressCount = noteItems.filter(i => i.completionStatus === 'in_progress').length;
  const notStartedCount = noteItems.filter(i => i.completionStatus === 'not_started').length;
  const completedThisMonthCount = noteItems.filter(
    i => i.completionStatus === 'completed' && toMonthKey(i.completedAt) === monthPrefix
  ).length;
  const totalStudyMinutes = Math.round(
    noteItems.reduce((s, i) => s + Number(i.timeSpentSeconds || 0), 0) / 60
  );
  const totalXpFromNotes = noteItems.reduce((s, i) => s + Number(i.xpAwarded || 0), 0);

  const notesBySubjectMap = new Map<
    string,
    { subject: string; total: number; completed: number; inProgress: number; notStarted: number }
  >();
  const notesByTypeMap = new Map<string, { type: string; total: number; completed: number }>();

  for (const item of noteItems) {
    const subj = (item.subject || 'General').trim() || 'General';
    const sk = subj.toLowerCase();
    if (!notesBySubjectMap.has(sk)) {
      notesBySubjectMap.set(sk, { subject: subj, total: 0, completed: 0, inProgress: 0, notStarted: 0 });
    }
    const sb = notesBySubjectMap.get(sk)!;
    sb.total += 1;
    if (item.completionStatus === 'completed') sb.completed += 1;
    else if (item.completionStatus === 'in_progress') sb.inProgress += 1;
    else sb.notStarted += 1;

    const tKey = item.contentType || 'note';
    if (!notesByTypeMap.has(tKey)) notesByTypeMap.set(tKey, { type: tKey, total: 0, completed: 0 });
    const tb = notesByTypeMap.get(tKey)!;
    tb.total += 1;
    if (item.completionStatus === 'completed') tb.completed += 1;
  }

  const notesBySubject = Array.from(notesBySubjectMap.values())
    .map(s => ({
      ...s,
      percent: s.total > 0 ? Math.round((s.completed / s.total) * 100) : 0
    }))
    .sort((a, b) => a.subject.localeCompare(b.subject));

  const notesByType = Array.from(notesByTypeMap.values()).sort((a, b) =>
    a.type.localeCompare(b.type)
  );

  // 4. Portal Activity Telemetry
  const allActiveDays = Array.isArray(student.activePortalDays) ? student.activePortalDays : [];
  for (const d of allActiveDays) {
    if (typeof d === 'string' && /^\d{4}-\d{2}/.test(d)) {
      availableMonthsSet.add(d.slice(0, 7));
    }
  }

  const activeDaysInMonth = allActiveDays
    .filter(d => typeof d === 'string' && d.startsWith(monthPrefix))
    .sort();

  const weekCounts = [0, 0, 0, 0, 0];
  for (const dStr of activeDaysInMonth) {
    const dayNum = Number(dStr.slice(8, 10));
    if (!dayNum || Number.isNaN(dayNum)) continue;
    if (dayNum <= 7) weekCounts[0] += 1;
    else if (dayNum <= 14) weekCounts[1] += 1;
    else if (dayNum <= 21) weekCounts[2] += 1;
    else if (dayNum <= 28) weekCounts[3] += 1;
    else weekCounts[4] += 1;
  }

  const weeklyActiveDays: Array<{ label: string; count: number; maxDays: number }> = [
    { label: 'Wk 1 (1-7)', count: weekCounts[0], maxDays: 7 },
    { label: 'Wk 2 (8-14)', count: weekCounts[1], maxDays: 7 },
    { label: 'Wk 3 (15-21)', count: weekCounts[2], maxDays: 7 },
    { label: 'Wk 4 (22-28)', count: weekCounts[3], maxDays: 7 }
  ];
  if (daysInMonth > 28) {
    weeklyActiveDays.push({
      label: `Wk 5 (29-${daysInMonth})`,
      count: weekCounts[4],
      maxDays: daysInMonth - 28
    });
  }

  const totalPortalMinutes = Number(student.totalPortalMinutes || 0);
  const totalActiveDaysAllTime = allActiveDays.length;
  const avgDailyPortalMinutes =
    totalActiveDaysAllTime > 0
      ? Math.round(totalPortalMinutes / totalActiveDaysAllTime)
      : totalPortalMinutes;
  const estimatedMonthPortalMinutes = activeDaysInMonth.length * avgDailyPortalMinutes;
  const totalXpMonth = totalXpFromTests + totalXpFromNotes;

  const availableMonths = Array.from(availableMonthsSet)
    .filter(m => /^\d{4}-(0[1-9]|1[0-2])$/.test(m))
    .sort((a, b) => b.localeCompare(a));

  return {
    success: true,
    generatedAt: new Date().toISOString(),
    period: {
      month: monthPrefix,
      year,
      monthIndex,
      daysInMonth,
      label: periodLabel,
      availableMonths
    },
    institute: {
      id: institute.id,
      name: institute.name,
      code: institute.code,
      city: institute.city || '',
      state: institute.state || '',
      branding: institute.branding,
      removeWatermark: Boolean(institute.featureFlags?.removeWatermark)
    },
    student: {
      id: student.id,
      userId: student.userId,
      name: student.name,
      loginId: student.loginId,
      rollNumber: student.rollNumber || student.enrollmentRef || '',
      email: student.email || '',
      phone: student.phone || '',
      status: student.status,
      joinedAt: student.createdAt,
      batches: assignedBatches.map(b => ({
        id: b.id,
        name: b.name,
        courseOrSubject: b.courseOrSubject || b.subject || ''
      })),
      teacherRemark:
        typeof opts.teacherRemarkOverride === 'string'
          ? opts.teacherRemarkOverride
          : student.crmNotes || ''
    },
    tests: {
      summary: {
        totalTests,
        releasedCount: releasedTests.length,
        avgPercentage,
        bestPercentage,
        lowestPercentage,
        totalCorrect,
        totalIncorrect,
        totalUnanswered,
        totalQuestionsAttempted,
        overallAccuracy,
        totalXpFromTests,
        totalExamMinutes
      },
      subjectStats: testSubjectStats,
      weakTopics,
      items: monthlyTestItems
    },
    attendance: {
      summary: {
        totalSessions,
        presentCount,
        absentCount,
        flaggedCount,
        pendingCount,
        attendancePercent: totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0
      },
      subjectStats: attSubjectStats,
      dailyStatus,
      entries: monthlyAttEntries
    },
    notesCompletion: {
      summary: {
        totalAssigned: noteItems.length,
        completedCount,
        inProgressCount,
        notStartedCount,
        completionPercent:
          noteItems.length > 0 ? Math.round((completedCount / noteItems.length) * 100) : 0,
        completedThisMonthCount,
        totalStudyMinutes,
        totalXpFromNotes
      },
      bySubject: notesBySubject,
      byType: notesByType,
      items: noteItems
    },
    activity: {
      activeDaysInMonth,
      activeDaysCountInMonth: activeDaysInMonth.length,
      weeklyActiveDays,
      totalPortalMinutes,
      totalActiveDaysAllTime,
      avgDailyPortalMinutes,
      estimatedMonthPortalMinutes,
      lastLoginAt: student.lastLoginAt || null,
      totalXpMonth
    }
  };
}
