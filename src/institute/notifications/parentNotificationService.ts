import crypto from 'crypto';
import { instituteStore } from '../instituteStore';
import type {
  AttendanceSession,
  Institute,
  InstituteMember,
  InstituteNotificationLog,
  InstituteScheduledExam,
  ParentNotificationChannel,
  ParentNotificationEventType,
  ParentNotificationSettings,
} from '../instituteTypes';
import { buildStudentMonthlyReportData } from '../reports/monthlyReportBuilder';
import {
  buildDailyDigestEmailHtml,
  buildInstantAbsentEmailHtml,
  buildMonthlyPdfCoverEmailHtml,
  buildTestReportEmailHtml,
  isEmailProviderConfigured,
  isValidEmailAddress,
  sendParentEmail,
  type EmailAttachmentPayload,
} from './emailProvider';
import {
  normalizeIndianWhatsAppPhone,
  resolveWhatsAppCredentials,
  sendParentWhatsApp,
} from './whatsappProvider';
import {
  renderAndCacheMonthlyReportPdf,
  withPdfBrowser,
  type RenderHtmlToPdfFn,
} from './serverPdfRenderer';

function genNotifId(): string {
  return `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

export function getIstDateTimeParts(date: Date = new Date()): {
  dateIst: string;
  monthIst: string;
  year: number;
  month: number;
  day: number;
  hour: number;
} {
  const istMs = date.getTime() + 330 * 60 * 1000;
  const d = new Date(istMs);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hour = d.getUTCHours();
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return {
    dateIst: `${year}-${mm}-${dd}`,
    monthIst: `${year}-${mm}`,
    year,
    month,
    day,
    hour,
  };
}

export function getPreviousMonthKey(monthIst: string): string {
  const [yStr, mStr] = monthIst.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function formatIstTimeLabel(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return 'Class Session';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function getDefaultParentNotificationSettings(): ParentNotificationSettings {
  return {
    enabled: false,
    fallbackToEmail: true,
    dailyDigest: {
      channel: 'email',
      sendHourIst: 19,
    },
    instantAbsent: {
      channel: 'whatsapp',
    },
    testReport: {
      channel: 'both',
      autoSendOnSubmit: false,
      autoSendOnRelease: true,
    },
    monthlyReportPdf: {
      channel: 'both',
      sendDayOfMonth: 2,
      sendHourIst: 9,
    },
    emailSenderName: '',
    replyToEmail: '',
    whatsappByok: {},
  };
}

export function getEffectiveParentNotificationSettings(institute: Institute): ParentNotificationSettings {
  const defaults = getDefaultParentNotificationSettings();
  const raw = (institute.featureFlags?.parentNotifications || {}) as Partial<ParentNotificationSettings>;
  const validChannel = (val: any, fb: ParentNotificationChannel): ParentNotificationChannel =>
    val === 'off' || val === 'email' || val === 'whatsapp' || val === 'both' ? val : fb;

  return {
    enabled: Boolean(raw.enabled),
    fallbackToEmail: raw.fallbackToEmail !== undefined ? Boolean(raw.fallbackToEmail) : defaults.fallbackToEmail,
    dailyDigest: {
      channel: validChannel(raw.dailyDigest?.channel, defaults.dailyDigest.channel),
      sendHourIst: Math.max(6, Math.min(22, Number(raw.dailyDigest?.sendHourIst ?? defaults.dailyDigest.sendHourIst))),
    },
    instantAbsent: {
      channel: validChannel(raw.instantAbsent?.channel, defaults.instantAbsent.channel),
    },
    testReport: {
      channel: validChannel(raw.testReport?.channel, defaults.testReport.channel),
      autoSendOnSubmit: Boolean(raw.testReport?.autoSendOnSubmit),
      autoSendOnRelease:
        raw.testReport?.autoSendOnRelease !== undefined
          ? Boolean(raw.testReport.autoSendOnRelease)
          : defaults.testReport.autoSendOnRelease,
    },
    monthlyReportPdf: {
      channel: validChannel(raw.monthlyReportPdf?.channel, defaults.monthlyReportPdf.channel),
      sendDayOfMonth: Math.max(1, Math.min(28, Number(raw.monthlyReportPdf?.sendDayOfMonth ?? defaults.monthlyReportPdf.sendDayOfMonth))),
      sendHourIst: Math.max(6, Math.min(22, Number(raw.monthlyReportPdf?.sendHourIst ?? defaults.monthlyReportPdf.sendHourIst))),
    },
    emailSenderName: typeof raw.emailSenderName === 'string' ? raw.emailSenderName.trim() : '',
    replyToEmail: typeof raw.replyToEmail === 'string' ? raw.replyToEmail.trim() : '',
    whatsappByok: {
      phoneNumberId: raw.whatsappByok?.phoneNumberId || '',
      accessToken: raw.whatsappByok?.accessToken || '',
      dailyTemplateName: raw.whatsappByok?.dailyTemplateName || '',
      absentTemplateName: raw.whatsappByok?.absentTemplateName || '',
      testTemplateName: raw.whatsappByok?.testTemplateName || '',
      monthlyPdfTemplateName: raw.whatsappByok?.monthlyPdfTemplateName || '',
      languageCode: raw.whatsappByok?.languageCode || 'en',
    },
  };
}

export function maskParentNotificationSettingsForClient(settings: ParentNotificationSettings) {
  const token = String(settings.whatsappByok?.accessToken || '').trim();
  const maskedToken = token.length > 6 ? `••••••••${token.slice(-4)}` : token ? '••••••' : '';
  return {
    ...settings,
    whatsappByok: {
      ...(settings.whatsappByok || {}),
      accessToken: maskedToken,
      hasAccessToken: Boolean(token),
    },
  };
}

interface DispatchTarget {
  institute: Institute;
  settings: ParentNotificationSettings;
  studentMemberId: string;
  studentName: string;
  parentEmail?: string;
  parentPhone?: string;
  channel: ParentNotificationChannel;
  eventType: ParentNotificationEventType;
  referenceKey: string;
  forceResend?: boolean;
  emailSubject: string;
  emailHtml: string;
  emailAttachments?: EmailAttachmentPayload[];
  whatsappText: string;
  whatsappTemplateName?: string;
  whatsappTemplateParams?: string[];
  whatsappDocumentUrl?: string | null;
  whatsappDocumentFilename?: string;
  attachmentFileName?: string;
  pdfStoragePath?: string;
}

interface DispatchOutcome {
  sent: number;
  simulated: number;
  failed: number;
  skipped: number;
  logs: InstituteNotificationLog[];
}

async function dispatchParentMessage(target: DispatchTarget): Promise<DispatchOutcome> {
  const {
    institute,
    settings,
    studentMemberId,
    studentName,
    channel,
    eventType,
    referenceKey,
    forceResend,
  } = target;

  const outcome: DispatchOutcome = { sent: 0, simulated: 0, failed: 0, skipped: 0, logs: [] };
  if (channel === 'off') return outcome;

  const wantWhatsapp = channel === 'whatsapp' || channel === 'both';
  let wantEmail = channel === 'email' || channel === 'both';

  const nowIso = new Date().toISOString();
  const senderName =
    settings.emailSenderName || institute.branding?.instituteName || institute.name || 'EliteLearnX Reports';
  const replyTo = settings.replyToEmail || institute.branding?.contactEmail || institute.contactEmail;

  let whatsappSucceededOrSimulated = false;

  if (wantWhatsapp) {
    const alreadySentWa =
      !forceResend &&
      eventType !== 'test_preview' &&
      instituteStore.hasDeliveredNotification(institute.id, studentMemberId, eventType, referenceKey, 'whatsapp');

    if (alreadySentWa) {
      outcome.skipped++;
      whatsappSucceededOrSimulated = true;
    } else {
      const normalized = normalizeIndianWhatsAppPhone(target.parentPhone);
      if (!normalized) {
        outcome.skipped++;
        outcome.logs.push({
          id: genNotifId(),
          instituteId: institute.id,
          studentMemberId,
          studentName,
          channel: 'whatsapp',
          eventType,
          referenceKey,
          recipient: target.parentPhone || '(missing)',
          status: 'skipped',
          subjectOrSummary: target.whatsappText.slice(0, 120),
          attachmentFileName: target.attachmentFileName,
          pdfStoragePath: target.pdfStoragePath,
          errorMessage: 'Parent WhatsApp number missing or invalid.',
          createdAt: nowIso,
        });
        if (settings.fallbackToEmail) wantEmail = true;
      } else {
        const waRes = await sendParentWhatsApp({
          toPhoneRaw: normalized,
          bodyText: target.whatsappText,
          templateName: target.whatsappTemplateName,
          templateLanguage: settings.whatsappByok?.languageCode,
          templateBodyParams: target.whatsappTemplateParams,
          documentUrl: target.whatsappDocumentUrl,
          documentFilename: target.whatsappDocumentFilename,
          settings,
        });
        const status: InstituteNotificationLog['status'] = waRes.ok
          ? waRes.simulated
            ? 'simulated'
            : 'sent'
          : 'failed';
        if (status === 'sent') {
          outcome.sent++;
          whatsappSucceededOrSimulated = true;
        } else if (status === 'simulated') {
          outcome.simulated++;
          whatsappSucceededOrSimulated = true;
        } else {
          outcome.failed++;
          if (settings.fallbackToEmail) wantEmail = true;
        }
        outcome.logs.push({
          id: genNotifId(),
          instituteId: institute.id,
          studentMemberId,
          studentName,
          channel: 'whatsapp',
          eventType,
          referenceKey,
          recipient: normalized,
          status,
          subjectOrSummary: target.whatsappText.slice(0, 140),
          attachmentFileName: target.attachmentFileName,
          pdfStoragePath: target.pdfStoragePath,
          providerMessageId: waRes.messageId,
          errorMessage: waRes.error,
          createdAt: nowIso,
        });
      }
    }
  }

  if (wantEmail) {
    const alreadySentEmail =
      !forceResend &&
      eventType !== 'test_preview' &&
      instituteStore.hasDeliveredNotification(institute.id, studentMemberId, eventType, referenceKey, 'email');

    if (alreadySentEmail) {
      outcome.skipped++;
    } else if (!isValidEmailAddress(target.parentEmail)) {
      if (!whatsappSucceededOrSimulated || channel === 'both' || channel === 'email') {
        outcome.skipped++;
        outcome.logs.push({
          id: genNotifId(),
          instituteId: institute.id,
          studentMemberId,
          studentName,
          channel: 'email',
          eventType,
          referenceKey,
          recipient: target.parentEmail || '(missing)',
          status: 'skipped',
          subjectOrSummary: target.emailSubject,
          attachmentFileName: target.attachmentFileName,
          pdfStoragePath: target.pdfStoragePath,
          errorMessage: 'Parent email missing or invalid.',
          createdAt: nowIso,
        });
      }
    } else {
      const emRes = await sendParentEmail({
        to: target.parentEmail!,
        subject: target.emailSubject,
        html: target.emailHtml,
        fromName: senderName,
        replyTo,
        attachments: target.emailAttachments,
      });
      const status: InstituteNotificationLog['status'] = emRes.ok
        ? emRes.simulated
          ? 'simulated'
          : 'sent'
        : 'failed';
      if (status === 'sent') outcome.sent++;
      else if (status === 'simulated') outcome.simulated++;
      else outcome.failed++;

      outcome.logs.push({
        id: genNotifId(),
        instituteId: institute.id,
        studentMemberId,
        studentName,
        channel: 'email',
        eventType,
        referenceKey,
        recipient: target.parentEmail!,
        status,
        subjectOrSummary: target.emailSubject,
        attachmentFileName: target.attachmentFileName,
        pdfStoragePath: target.pdfStoragePath,
        providerMessageId: emRes.messageId,
        errorMessage: emRes.error,
        createdAt: nowIso,
      });
    }
  }

  return outcome;
}

function getActiveStudentsForInstitute(instituteId: string): InstituteMember[] {
  return instituteStore
    .getMembers()
    .filter(m => m.instituteId === instituteId && m.role === 'institute_student' && m.status === 'active');
}

export async function sendInstantAbsentAlertsForSession(
  institute: Institute,
  session: AttendanceSession
): Promise<{ totalAbsent: number; sent: number; simulated: number; skipped: number; failed: number }> {
  const settings = getEffectiveParentNotificationSettings(institute);
  if (!settings.enabled || settings.instantAbsent.channel === 'off') {
    return { totalAbsent: 0, sent: 0, simulated: 0, skipped: 0, failed: 0 };
  }

  const students = getActiveStudentsForInstitute(institute.id).filter(
    s => Array.isArray(s.batchIds) && s.batchIds.includes(session.batchId)
  );
  const records = instituteStore.getAttendanceRecordsForSession(session.id);
  const presentIds = new Set(
    records.filter(r => r.status === 'present').map(r => r.studentId)
  );
  const explicitAbsentIds = new Set(
    records.filter(r => r.status === 'absent').map(r => r.studentId)
  );

  const absentStudents = students.filter(s => {
    const isPresent = presentIds.has(s.userId) || presentIds.has(s.id);
    const isExplicitAbsent = explicitAbsentIds.has(s.userId) || explicitAbsentIds.has(s.id);
    return isExplicitAbsent || !isPresent;
  });

  const { dateIst } = getIstDateTimeParts(new Date(session.createdAt || Date.now()));
  const timeLabel = formatIstTimeLabel(session.createdAt);
  const instName = institute.branding?.instituteName || institute.name;

  let sent = 0, simulated = 0, failed = 0, skipped = 0;
  const allLogs: InstituteNotificationLog[] = [];

  for (const stu of absentStudents) {
    const out = await dispatchParentMessage({
      institute,
      settings,
      studentMemberId: stu.id,
      studentName: stu.name,
      parentEmail: stu.parentEmail,
      parentPhone: stu.parentPhone,
      channel: settings.instantAbsent.channel,
      eventType: 'instant_absent',
      referenceKey: session.id,
      emailSubject: `[Absent Alert] ${stu.name} missed ${session.subject} (${dateIst})`,
      emailHtml: buildInstantAbsentEmailHtml({
        institute,
        studentName: stu.name,
        parentName: stu.parentName,
        subject: session.subject,
        batchName: session.batchName,
        teacherName: session.teacherName,
        dateIst,
        timeLabel,
      }),
      whatsappText: `[${instName}] Attendance Alert: ${stu.name} was marked ABSENT in ${session.subject} (${session.batchName}) on ${dateIst} at ${timeLabel}.`,
      whatsappTemplateName:
        settings.whatsappByok?.absentTemplateName || process.env.WHATSAPP_TEMPLATE_ABSENT || undefined,
      whatsappTemplateParams: [stu.name, session.subject, session.batchName, `${dateIst} ${timeLabel}`, instName],
    });
    sent += out.sent;
    simulated += out.simulated;
    failed += out.failed;
    skipped += out.skipped;
    allLogs.push(...out.logs);
  }

  if (allLogs.length > 0) {
    instituteStore.appendNotificationLogs(allLogs);
    await instituteStore.flushNotificationLogsOnly().catch(() => false);
  }

  return { totalAbsent: absentStudents.length, sent, simulated, skipped, failed };
}

export async function sendTestReportAlertsForExam(
  institute: Institute,
  exam: InstituteScheduledExam,
  opts: { studentMemberId?: string; forceResend?: boolean; channelOverride?: ParentNotificationChannel } = {}
): Promise<{ totalAttempts: number; sent: number; simulated: number; skipped: number; failed: number }> {
  const settings = getEffectiveParentNotificationSettings(institute);
  const channel = opts.channelOverride || settings.testReport.channel;
  if (!opts.channelOverride && (!settings.enabled || channel === 'off')) {
    return { totalAttempts: 0, sent: 0, simulated: 0, skipped: 0, failed: 0 };
  }

  const students = getActiveStudentsForInstitute(institute.id);
  const attempts = instituteStore
    .getExamAttempts()
    .filter(
      a =>
        a.instituteId === institute.id &&
        a.examId === exam.id &&
        (a.status === 'submitted' || a.status === 'auto_submitted')
    );

  const sortedPeers = [...attempts].sort(
    (a, b) =>
      Number(b.marksObtained ?? b.score ?? 0) - Number(a.marksObtained ?? a.score ?? 0) ||
      Number(a.totalTimeSeconds || 0) - Number(b.totalTimeSeconds || 0)
  );

  const instName = institute.branding?.instituteName || institute.name;
  let sent = 0, simulated = 0, failed = 0, skipped = 0;
  const allLogs: InstituteNotificationLog[] = [];

  for (const stu of students) {
    if (opts.studentMemberId && stu.id !== opts.studentMemberId && stu.userId !== opts.studentMemberId) {
      continue;
    }
    const candidateIds = new Set([stu.id, stu.userId, stu.loginId].filter(Boolean));
    const att = sortedPeers.find(a => candidateIds.has(a.studentUserId));
    if (!att) continue;

    const rankIdx = sortedPeers.findIndex(p => p.id === att.id);
    const marksObtained = Number(att.marksObtained ?? att.score ?? 0);
    const totalMarks = Number(att.totalMarksPossible || att.totalMarks || exam.totalMarks || att.totalQuestions || 0);
    const pct = Number(att.percentage ?? 0);
    const correct = Number(att.correctCount || 0);
    const wrong = Number(att.incorrectCount ?? att.wrongCount ?? 0);
    const skippedQ = Number(att.unansweredCount || 0);

    const out = await dispatchParentMessage({
      institute,
      settings,
      studentMemberId: stu.id,
      studentName: stu.name,
      parentEmail: stu.parentEmail,
      parentPhone: stu.parentPhone,
      channel,
      eventType: 'test_report',
      referenceKey: exam.id,
      forceResend: opts.forceResend,
      emailSubject: `[Test Report] ${stu.name}: ${pct}% in ${exam.title}`,
      emailHtml: buildTestReportEmailHtml({
        institute,
        studentName: stu.name,
        parentName: stu.parentName,
        examTitle: exam.title,
        subject: exam.subject,
        marksObtained,
        totalMarks,
        percentage: pct,
        correctCount: correct,
        incorrectCount: wrong,
        unansweredCount: skippedQ,
        rank: rankIdx >= 0 ? rankIdx + 1 : null,
        totalParticipants: sortedPeers.length,
        weakTopics: att.weakTopics,
      }),
      whatsappText: `[${instName}] Test Report — ${stu.name}: Scored ${marksObtained}/${totalMarks} (${pct}%) in ${exam.title} (${exam.subject}). Correct: ${correct}, Wrong: ${wrong}${rankIdx >= 0 ? `, Rank: #${rankIdx + 1}/${sortedPeers.length}` : ''}.`,
      whatsappTemplateName:
        settings.whatsappByok?.testTemplateName || process.env.WHATSAPP_TEMPLATE_TEST_REPORT || undefined,
      whatsappTemplateParams: [stu.name, exam.title, `${marksObtained}/${totalMarks} (${pct}%)`, instName],
    });
    sent += out.sent;
    simulated += out.simulated;
    failed += out.failed;
    skipped += out.skipped;
    allLogs.push(...out.logs);
  }

  if (allLogs.length > 0) {
    instituteStore.appendNotificationLogs(allLogs);
    await instituteStore.flushNotificationLogsOnly().catch(() => false);
  }

  return { totalAttempts: sortedPeers.length, sent, simulated, skipped, failed };
}

export async function runDailyDigestForInstitute(
  institute: Institute,
  dateIstOverride?: string,
  opts: { forceResend?: boolean; channelOverride?: ParentNotificationChannel } = {}
): Promise<{ dateIst: string; eligibleStudents: number; sent: number; simulated: number; skipped: number; failed: number }> {
  const settings = getEffectiveParentNotificationSettings(institute);
  const channel = opts.channelOverride || settings.dailyDigest.channel;
  const dateIst = dateIstOverride || getIstDateTimeParts().dateIst;

  if (!opts.channelOverride && (!settings.enabled || channel === 'off')) {
    return { dateIst, eligibleStudents: 0, sent: 0, simulated: 0, skipped: 0, failed: 0 };
  }

  const students = getActiveStudentsForInstitute(institute.id);
  const sessions = instituteStore.listAttendanceSessions(institute.id).filter(s => {
    const sDate = getIstDateTimeParts(new Date(s.createdAt)).dateIst;
    return sDate === dateIst;
  });
  const allAttempts = instituteStore.getExamAttempts().filter(a => {
    if (a.instituteId !== institute.id) return false;
    if (a.status !== 'submitted' && a.status !== 'auto_submitted') return false;
    const subDate = getIstDateTimeParts(new Date(a.submittedAt || a.createdAt || 0)).dateIst;
    return subDate === dateIst;
  });
  const examsMap = new Map(
    instituteStore.getExams().filter(e => e.instituteId === institute.id).map(e => [e.id, e])
  );

  const instName = institute.branding?.instituteName || institute.name;
  let eligibleStudents = 0;
  let sent = 0, simulated = 0, failed = 0, skipped = 0;
  const allLogs: InstituteNotificationLog[] = [];

  for (const stu of students) {
    const studentBatchIds = new Set(stu.batchIds || []);
    const candidateIds = new Set([stu.id, stu.userId, stu.loginId].filter(Boolean));

    const attendanceLines: Array<{ subject: string; batchName: string; status: string; timeLabel: string }> = [];
    for (const sess of sessions) {
      const recs = instituteStore.getAttendanceRecordsForSession(sess.id);
      const myRec = recs.find(r => candidateIds.has(r.studentId));
      if (!myRec && !studentBatchIds.has(sess.batchId)) continue;
      if (!myRec && sess.status === 'active') continue;
      attendanceLines.push({
        subject: myRec?.subject || sess.subject,
        batchName: myRec?.batchName || sess.batchName,
        status: myRec?.status || 'absent',
        timeLabel: formatIstTimeLabel(myRec?.timestamp || sess.createdAt),
      });
    }

    const testLines: Array<{ title: string; subject: string; marksText: string; percentage: number }> = [];
    for (const att of allAttempts) {
      if (!candidateIds.has(att.studentUserId)) continue;
      const ex = examsMap.get(att.examId);
      const released = ex ? (ex.resultReleaseMode === 'manual' ? Boolean(ex.resultsReleased) : ex.resultsReleased !== false) : att.resultsReleased !== false;
      if (!released) continue;
      const marks = Number(att.marksObtained ?? att.score ?? 0);
      const total = Number(att.totalMarksPossible || att.totalMarks || ex?.totalMarks || att.totalQuestions || 0);
      testLines.push({
        title: ex?.title || att.examTitle || 'Test',
        subject: ex?.subject || att.examSubject || 'General',
        marksText: `${marks}/${total}`,
        percentage: Number(att.percentage ?? 0),
      });
    }

    // Skip students who had neither classes nor tests today (e.g. Sunday / holiday)
    if (attendanceLines.length === 0 && testLines.length === 0) {
      continue;
    }

    eligibleStudents++;
    const presentCnt = attendanceLines.filter(a => a.status === 'present').length;
    const attSummary = attendanceLines.length > 0 ? `Attendance ${presentCnt}/${attendanceLines.length}` : 'No classes';
    const testSummary =
      testLines.length > 0
        ? `; Tests: ${testLines.map(t => `${t.title} (${t.percentage}%)`).join(', ')}`
        : '';

    const out = await dispatchParentMessage({
      institute,
      settings,
      studentMemberId: stu.id,
      studentName: stu.name,
      parentEmail: stu.parentEmail,
      parentPhone: stu.parentPhone,
      channel,
      eventType: 'daily_digest',
      referenceKey: dateIst,
      forceResend: opts.forceResend,
      emailSubject: `[Daily Report] ${stu.name} — ${dateIst} (${attSummary})`,
      emailHtml: buildDailyDigestEmailHtml({
        institute,
        studentName: stu.name,
        parentName: stu.parentName,
        dateIst,
        attendanceLines,
        testLines,
      }),
      whatsappText: `[${instName}] Daily Update (${dateIst}) for ${stu.name}: ${attSummary}${testSummary}.`,
      whatsappTemplateName:
        settings.whatsappByok?.dailyTemplateName || process.env.WHATSAPP_TEMPLATE_DAILY_DIGEST || undefined,
      whatsappTemplateParams: [stu.name, dateIst, `${attSummary}${testSummary}`, instName],
    });
    sent += out.sent;
    simulated += out.simulated;
    failed += out.failed;
    skipped += out.skipped;
    allLogs.push(...out.logs);
  }

  if (allLogs.length > 0) {
    instituteStore.appendNotificationLogs(allLogs);
    await instituteStore.flushNotificationLogsOnly().catch(() => false);
  }

  return { dateIst, eligibleStudents, sent, simulated, skipped, failed };
}

export async function sendMonthlyPdfForStudent(
  institute: Institute,
  student: InstituteMember,
  monthKey: string,
  opts: {
    channelOverride?: ParentNotificationChannel;
    forceResend?: boolean;
    teacherRemarkOverride?: string;
    renderHtmlToPdf?: RenderHtmlToPdfFn;
  } = {}
): Promise<{
  ok: boolean;
  monthKey: string;
  fileName: string;
  storagePath: string;
  signedUrl: string | null;
  sent: number;
  simulated: number;
  skipped: number;
  failed: number;
  logs: InstituteNotificationLog[];
}> {
  const settings = getEffectiveParentNotificationSettings(institute);
  const channel = opts.channelOverride || settings.monthlyReportPdf.channel;
  const report = buildStudentMonthlyReportData(institute, student, {
    rawMonth: monthKey,
    forStudentViewer: false,
    teacherRemarkOverride: opts.teacherRemarkOverride,
  });

  const rendered = await renderAndCacheMonthlyReportPdf(report, {
    teacherRemark: opts.teacherRemarkOverride ?? student.crmNotes,
    renderHtmlToPdf: opts.renderHtmlToPdf,
  });

  const instName = institute.branding?.instituteName || institute.name;
  const out = await dispatchParentMessage({
    institute,
    settings,
    studentMemberId: student.id,
    studentName: student.name,
    parentEmail: student.parentEmail,
    parentPhone: student.parentPhone,
    channel: channel === 'off' ? 'email' : channel,
    eventType: 'monthly_pdf',
    referenceKey: report.period.month,
    forceResend: opts.forceResend,
    emailSubject: `[Monthly Report PDF] ${student.name} — ${report.period.label}`,
    emailHtml: buildMonthlyPdfCoverEmailHtml(institute, report, student.parentName),
    emailAttachments: [{ filename: rendered.fileName, content: rendered.pdfBuffer }],
    whatsappText: `[${instName}] ${report.period.label} Monthly Report Card for ${student.name}: Attendance ${report.attendance.summary.attendancePercent}% | Avg Test ${report.tests.summary.avgPercentage}% | Notes ${report.notesCompletion.summary.completionPercent}%. Attached PDF below.`,
    whatsappTemplateName:
      settings.whatsappByok?.monthlyPdfTemplateName || process.env.WHATSAPP_TEMPLATE_MONTHLY_PDF || undefined,
    whatsappTemplateParams: [
      student.name,
      report.period.label,
      `${report.attendance.summary.attendancePercent}%`,
      `${report.tests.summary.avgPercentage}%`,
      instName,
    ],
    whatsappDocumentUrl: rendered.signedUrl,
    whatsappDocumentFilename: rendered.fileName,
    attachmentFileName: rendered.fileName,
    pdfStoragePath: rendered.storagePath,
  });

  if (out.logs.length > 0) {
    instituteStore.appendNotificationLogs(out.logs);
    await instituteStore.flushNotificationLogsOnly().catch(() => false);
  }

  return {
    ok: out.sent > 0 || out.simulated > 0,
    monthKey: report.period.month,
    fileName: rendered.fileName,
    storagePath: rendered.storagePath,
    signedUrl: rendered.signedUrl,
    ...out,
  };
}

export async function runMonthlyPdfBatchForInstitute(
  institute: Institute,
  monthKey: string,
  opts: { forceResend?: boolean; channelOverride?: ParentNotificationChannel } = {}
): Promise<{
  monthKey: string;
  totalStudents: number;
  eligibleStudents: number;
  sent: number;
  simulated: number;
  skipped: number;
  failed: number;
}> {
  const settings = getEffectiveParentNotificationSettings(institute);
  const channel = opts.channelOverride || settings.monthlyReportPdf.channel;
  if (!opts.channelOverride && (!settings.enabled || channel === 'off')) {
    return { monthKey, totalStudents: 0, eligibleStudents: 0, sent: 0, simulated: 0, skipped: 0, failed: 0 };
  }

  const students = getActiveStudentsForInstitute(institute.id);
  let eligibleStudents = 0;
  let sent = 0, simulated = 0, skipped = 0, failed = 0;

  const targets: InstituteMember[] = [];
  for (const stu of students) {
    const needEmail = channel === 'email' || channel === 'both';
    const needWa = channel === 'whatsapp' || channel === 'both';
    const emailDone = !needEmail || instituteStore.hasDeliveredNotification(institute.id, stu.id, 'monthly_pdf', monthKey, 'email');
    const waDone = !needWa || instituteStore.hasDeliveredNotification(institute.id, stu.id, 'monthly_pdf', monthKey, 'whatsapp');
    if (!opts.forceResend && emailDone && waDone) {
      skipped++;
      continue;
    }

    const previewReport = buildStudentMonthlyReportData(institute, stu, { rawMonth: monthKey });
    const hasActivity =
      previewReport.attendance.summary.totalSessions > 0 ||
      previewReport.tests.summary.totalTests > 0 ||
      previewReport.activity.activeDaysCountInMonth > 0;
    if (!hasActivity && !opts.forceResend) {
      skipped++;
      continue;
    }
    eligibleStudents++;
    targets.push(stu);
  }

  if (targets.length === 0) {
    return {
      monthKey,
      totalStudents: students.length,
      eligibleStudents: 0,
      sent: 0,
      simulated: 0,
      skipped,
      failed: 0,
    };
  }

  await withPdfBrowser(async renderHtmlToPdf => {
    for (const stu of targets) {
      try {
        const res = await sendMonthlyPdfForStudent(institute, stu, monthKey, {
          channelOverride: channel,
          forceResend: opts.forceResend,
          renderHtmlToPdf,
        });
        sent += res.sent;
        simulated += res.simulated;
        skipped += res.skipped;
        failed += res.failed;
      } catch (err: any) {
        failed++;
        instituteStore.appendNotificationLogs([
          {
            id: genNotifId(),
            instituteId: institute.id,
            studentMemberId: stu.id,
            studentName: stu.name,
            channel: channel === 'whatsapp' ? 'whatsapp' : 'email',
            eventType: 'monthly_pdf',
            referenceKey: monthKey,
            recipient: stu.parentEmail || stu.parentPhone || '(unknown)',
            status: 'failed',
            subjectOrSummary: `Monthly PDF (${monthKey})`,
            errorMessage: err?.message || 'PDF generation failed.',
            createdAt: new Date().toISOString(),
          },
        ]);
      }
    }
  });

  await instituteStore.flushNotificationLogsOnly().catch(() => false);

  return {
    monthKey,
    totalStudents: students.length,
    eligibleStudents,
    sent,
    simulated,
    skipped,
    failed,
  };
}

export async function sendTestPreviewNotification(
  institute: Institute,
  opts: {
    eventType: ParentNotificationEventType;
    channel: 'email' | 'whatsapp' | 'both';
    email?: string;
    phone?: string;
    monthKey?: string;
  }
) {
  const settings = getEffectiveParentNotificationSettings(institute);
  const students = getActiveStudentsForInstitute(institute.id);
  const sampleStudent: InstituteMember = students[0] || ({
    id: 'sample-stu-preview',
    instituteId: institute.id,
    userId: 'sample-usr-preview',
    role: 'institute_student',
    name: 'Aarav Sharma (Preview)',
    loginId: `ELX-${institute.code || 'INST'}-STU-0001`,
    email: opts.email || institute.contactEmail || '',
    phone: opts.phone || '',
    parentName: 'Parent',
    parentEmail: opts.email || '',
    parentPhone: opts.phone || '',
    batchIds: [],
    status: 'active',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  } as any);

  const { dateIst, monthIst } = getIstDateTimeParts();
  const targetEmail = opts.email?.trim() || institute.contactEmail;
  const targetPhone = opts.phone?.trim() || institute.contactPhone || institute.branding?.whatsappNumber;
  const monthKey = opts.monthKey || monthIst;

  let emailSubject = `[Preview] ${institute.name} Parent Report`;
  let emailHtml = '';
  let emailAttachments: EmailAttachmentPayload[] | undefined;
  let whatsappText = `[${institute.name}] Test Preview notification.`;
  let whatsappDocUrl: string | null = null;
  let whatsappDocName: string | undefined;
  let pdfStoragePath: string | undefined;

  if (opts.eventType === 'monthly_pdf') {
    const report = buildStudentMonthlyReportData(institute, sampleStudent, { rawMonth: monthKey });
    const rendered = await renderAndCacheMonthlyReportPdf(report);
    emailSubject = `[Preview Monthly PDF] ${sampleStudent.name} — ${report.period.label}`;
    emailHtml = buildMonthlyPdfCoverEmailHtml(institute, report, 'Admin Preview');
    emailAttachments = [{ filename: rendered.fileName, content: rendered.pdfBuffer }];
    whatsappText = `[${institute.name}] Preview Monthly Report PDF (${report.period.label}) for ${sampleStudent.name}.`;
    whatsappDocUrl = rendered.signedUrl;
    whatsappDocName = rendered.fileName;
    pdfStoragePath = rendered.storagePath;
  } else if (opts.eventType === 'instant_absent') {
    emailSubject = `[Preview Absent Alert] ${sampleStudent.name}`;
    emailHtml = buildInstantAbsentEmailHtml({
      institute,
      studentName: sampleStudent.name,
      parentName: 'Parent',
      subject: 'Physics',
      batchName: 'Morning Batch',
      teacherName: 'Faculty',
      dateIst,
      timeLabel: '09:30 AM',
    });
    whatsappText = `[${institute.name}] Preview Absent Alert: ${sampleStudent.name} was marked ABSENT in Physics on ${dateIst}.`;
  } else if (opts.eventType === 'test_report') {
    emailSubject = `[Preview Test Report] ${sampleStudent.name}: 88%`;
    emailHtml = buildTestReportEmailHtml({
      institute,
      studentName: sampleStudent.name,
      parentName: 'Parent',
      examTitle: 'Sample Unit Test',
      subject: 'Physics',
      marksObtained: 88,
      totalMarks: 100,
      percentage: 88,
      correctCount: 22,
      incorrectCount: 2,
      unansweredCount: 1,
      rank: 3,
      totalParticipants: 30,
      weakTopics: ['Optics'],
    });
    whatsappText = `[${institute.name}] Preview Test Report: ${sampleStudent.name} scored 88/100 (88%) in Sample Unit Test.`;
  } else {
    emailSubject = `[Preview Daily Digest] ${sampleStudent.name} — ${dateIst}`;
    emailHtml = buildDailyDigestEmailHtml({
      institute,
      studentName: sampleStudent.name,
      parentName: 'Parent',
      dateIst,
      attendanceLines: [{ subject: 'Physics', batchName: 'Batch A', status: 'present', timeLabel: '09:00 AM' }],
      testLines: [{ title: 'Daily Quiz #1', subject: 'Physics', marksText: '18/20', percentage: 90 }],
    });
    whatsappText = `[${institute.name}] Preview Daily Update (${dateIst}) for ${sampleStudent.name}: Attendance 1/1; Tests: Daily Quiz #1 (90%).`;
  }

  const out = await dispatchParentMessage({
    institute,
    settings,
    studentMemberId: sampleStudent.id,
    studentName: `${sampleStudent.name} (Test Preview)`,
    parentEmail: targetEmail,
    parentPhone: targetPhone,
    channel: opts.channel,
    eventType: 'test_preview',
    referenceKey: `preview-${Date.now()}`,
    forceResend: true,
    emailSubject,
    emailHtml,
    emailAttachments,
    whatsappText,
    whatsappDocumentUrl: whatsappDocUrl,
    whatsappDocumentFilename: whatsappDocName,
    attachmentFileName: whatsappDocName,
    pdfStoragePath,
  });

  if (out.logs.length > 0) {
    instituteStore.appendNotificationLogs(out.logs);
    await instituteStore.flushNotificationLogsOnly().catch(() => false);
  }

  return {
    ...out,
    liveProviders: {
      emailConfigured: isEmailProviderConfigured(),
      whatsappConfigured: resolveWhatsAppCredentials(settings).configured,
    },
  };
}

export async function runScheduledParentNotifications(now: Date = new Date()) {
  const ist = getIstDateTimeParts(now);
  const prevMonthKey = getPreviousMonthKey(ist.monthIst);
  const institutes = instituteStore
    .getInstitutes()
    .filter(i => i.status === 'approved' || i.status === ('active' as any));

  const results: Array<{
    instituteId: string;
    instituteName: string;
    daily?: any;
    monthlyPdf?: any;
  }> = [];

  for (const inst of institutes) {
    const settings = getEffectiveParentNotificationSettings(inst);
    if (!settings.enabled) continue;

    const entry: { instituteId: string; instituteName: string; daily?: any; monthlyPdf?: any } = {
      instituteId: inst.id,
      instituteName: inst.name,
    };

    if (settings.dailyDigest.channel !== 'off' && ist.hour === settings.dailyDigest.sendHourIst) {
      try {
        entry.daily = await runDailyDigestForInstitute(inst, ist.dateIst);
      } catch (err: any) {
        entry.daily = { error: err?.message || 'Daily digest error' };
      }
    }

    if (
      settings.monthlyReportPdf.channel !== 'off' &&
      ist.day === settings.monthlyReportPdf.sendDayOfMonth &&
      ist.hour === settings.monthlyReportPdf.sendHourIst
    ) {
      try {
        entry.monthlyPdf = await runMonthlyPdfBatchForInstitute(inst, prevMonthKey);
      } catch (err: any) {
        entry.monthlyPdf = { error: err?.message || 'Monthly PDF batch error' };
      }
    }

    if (entry.daily || entry.monthlyPdf) {
      results.push(entry);
    }
  }

  return {
    ranAtIst: `${ist.dateIst} ${String(ist.hour).padStart(2, '0')}:00 IST`,
    prevMonthKey,
    processedInstitutes: results.length,
    results,
  };
}
