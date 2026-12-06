import type { Express, Request, Response } from 'express';
import { instituteStore } from '../instituteStore';
import {
  validateBodySync,
  notificationPreviewBodySchema,
  notificationSettingsBodySchema
} from '../../utils/requestValidation';
import { detectPdfEngineReadiness } from '../notifications/serverPdfRenderer';
import { isEmailProviderConfigured } from '../notifications/emailProvider';
import { normalizeIndianWhatsAppPhone, resolveWhatsAppCredentials } from '../notifications/whatsappProvider';
import {
  getEffectiveParentNotificationSettings,
  getIstDateTimeParts,
  getPreviousMonthKey,
  maskParentNotificationSettingsForClient,
  runDailyDigestForInstitute,
  runMonthlyPdfBatchForInstitute,
  runScheduledParentNotifications,
  sendMonthlyPdfForStudent,
  sendTestPreviewNotification,
  sendTestReportAlertsForExam
} from '../notifications/parentNotificationService';
import type {
  ParentNotificationChannel,
  ParentNotificationEventType,
  ParentNotificationSettings
} from '../instituteTypes';
import { purgeAbandonedTempUploads } from '../../server/routes/extractionAndChatRoutes';
import type { InstituteSubRouterContext } from './routeContext';

export function registerParentNotificationRoutes(app: Express, subCtx: InstituteSubRouterContext): void {
  const { authorizeInstituteAccess } = subCtx;
  // ==========================================================================
  // 14. PARENT NOTIFICATIONS & AUTOMATED REPORTS (EMAIL / WHATSAPP / MONTHLY PDF)
  // ==========================================================================

  app.get('/api/institute/:instituteId/notifications/settings', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id);
      const settings = getEffectiveParentNotificationSettings(ctx.institute);
      const activeStudents = instituteStore
        .getMembers()
        .filter(
          m =>
            m.instituteId === ctx.institute.id &&
            m.role === 'institute_student' &&
            m.status === 'active'
        );

      const withParentEmail = activeStudents.filter(s => Boolean(s.parentEmail && s.parentEmail.includes('@'))).length;
      const withParentWhatsapp = activeStudents.filter(s => Boolean(normalizeIndianWhatsAppPhone(s.parentPhone))).length;
      const withAnyContact = activeStudents.filter(
        s => Boolean(s.parentEmail && s.parentEmail.includes('@')) || Boolean(normalizeIndianWhatsAppPhone(s.parentPhone))
      ).length;

      return res.json({
        success: true,
        settings: maskParentNotificationSettingsForClient(settings),
        providers: {
          emailConfigured: isEmailProviderConfigured(),
          whatsappConfigured: resolveWhatsAppCredentials(settings).configured,
          whatsappSource: resolveWhatsAppCredentials(settings).source,
          pdfEngine: detectPdfEngineReadiness()
        },
        coverage: {
          totalActiveStudents: activeStudents.length,
          withParentEmail,
          withParentWhatsapp,
          withAnyContact,
          missingBoth: Math.max(0, activeStudents.length - withAnyContact)
        },
        recentLogs: instituteStore.getNotificationLogs(ctx.institute.id).slice(0, 60)
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load notification settings.' });
    }
  });

  app.put('/api/institute/:instituteId/notifications/settings', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;
      if (!validateBodySync(req, res, notificationSettingsBodySchema)) return;

      const body = req.body || {};
      const existing = getEffectiveParentNotificationSettings(ctx.institute);
      const validChannel = (v: any, fb: ParentNotificationChannel): ParentNotificationChannel =>
        v === 'off' || v === 'email' || v === 'whatsapp' || v === 'both' ? v : fb;

      const incomingByok = body.whatsappByok || {};
      const incomingToken = String(incomingByok.accessToken || '').trim();
      const preservedToken =
        incomingToken && !incomingToken.startsWith('••')
          ? incomingToken
          : existing.whatsappByok?.accessToken || '';

      const updated: ParentNotificationSettings = {
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled,
        fallbackToEmail:
          body.fallbackToEmail !== undefined ? Boolean(body.fallbackToEmail) : existing.fallbackToEmail,
        dailyDigest: {
          channel: validChannel(body.dailyDigest?.channel, existing.dailyDigest.channel),
          sendHourIst: Math.max(6, Math.min(22, Number(body.dailyDigest?.sendHourIst ?? existing.dailyDigest.sendHourIst)))
        },
        instantAbsent: {
          channel: validChannel(body.instantAbsent?.channel, existing.instantAbsent.channel)
        },
        testReport: {
          channel: validChannel(body.testReport?.channel, existing.testReport.channel),
          autoSendOnSubmit:
            body.testReport?.autoSendOnSubmit !== undefined
              ? Boolean(body.testReport.autoSendOnSubmit)
              : existing.testReport.autoSendOnSubmit,
          autoSendOnRelease:
            body.testReport?.autoSendOnRelease !== undefined
              ? Boolean(body.testReport.autoSendOnRelease)
              : existing.testReport.autoSendOnRelease
        },
        monthlyReportPdf: {
          channel: validChannel(body.monthlyReportPdf?.channel, existing.monthlyReportPdf.channel),
          sendDayOfMonth: Math.max(
            1,
            Math.min(28, Number(body.monthlyReportPdf?.sendDayOfMonth ?? existing.monthlyReportPdf.sendDayOfMonth))
          ),
          sendHourIst: Math.max(
            6,
            Math.min(22, Number(body.monthlyReportPdf?.sendHourIst ?? existing.monthlyReportPdf.sendHourIst))
          )
        },
        emailSenderName:
          body.emailSenderName !== undefined ? String(body.emailSenderName).trim() : existing.emailSenderName,
        replyToEmail:
          body.replyToEmail !== undefined ? String(body.replyToEmail).trim() : existing.replyToEmail,
        whatsappByok: {
          phoneNumberId:
            incomingByok.phoneNumberId !== undefined
              ? String(incomingByok.phoneNumberId).trim()
              : existing.whatsappByok?.phoneNumberId || '',
          accessToken: preservedToken,
          dailyTemplateName:
            incomingByok.dailyTemplateName !== undefined
              ? String(incomingByok.dailyTemplateName).trim()
              : existing.whatsappByok?.dailyTemplateName || '',
          absentTemplateName:
            incomingByok.absentTemplateName !== undefined
              ? String(incomingByok.absentTemplateName).trim()
              : existing.whatsappByok?.absentTemplateName || '',
          testTemplateName:
            incomingByok.testTemplateName !== undefined
              ? String(incomingByok.testTemplateName).trim()
              : existing.whatsappByok?.testTemplateName || '',
          monthlyPdfTemplateName:
            incomingByok.monthlyPdfTemplateName !== undefined
              ? String(incomingByok.monthlyPdfTemplateName).trim()
              : existing.whatsappByok?.monthlyPdfTemplateName || '',
          languageCode:
            incomingByok.languageCode !== undefined
              ? String(incomingByok.languageCode || 'en').trim()
              : existing.whatsappByok?.languageCode || 'en'
        }
      };

      const institutes = instituteStore.getInstitutes();
      const targetInst = institutes.find(i => i.id === ctx.institute.id) || ctx.institute;
      targetInst.featureFlags = {
        ...(targetInst.featureFlags || {}),
        parentNotifications: updated
      };
      targetInst.updatedAt = new Date().toISOString();
      instituteStore.setInstitutes(institutes);
      await instituteStore.flushCriticalSync();

      return res.json({
        success: true,
        settings: maskParentNotificationSettingsForClient(updated),
        providers: {
          emailConfigured: isEmailProviderConfigured(),
          whatsappConfigured: resolveWhatsAppCredentials(updated).configured,
          whatsappSource: resolveWhatsAppCredentials(updated).source,
          pdfEngine: detectPdfEngineReadiness()
        },
        message: 'Parent notification settings saved.'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save notification settings.' });
    }
  });

  app.get('/api/institute/:instituteId/notifications/logs', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id);
      let logs = instituteStore.getNotificationLogs(ctx.institute.id);

      const eventType = String(req.query.eventType || '').trim();
      const channel = String(req.query.channel || '').trim();
      const status = String(req.query.status || '').trim();
      const limit = Math.max(1, Math.min(250, Number(req.query.limit || 100)));

      if (eventType && eventType !== 'all') logs = logs.filter(l => l.eventType === eventType);
      if (channel && channel !== 'all') logs = logs.filter(l => l.channel === channel);
      if (status && status !== 'all') logs = logs.filter(l => l.status === status);

      const total = logs.length;
      const pageRaw = req.query.page !== undefined ? Number(req.query.page) : 1;
      const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
      const offset = (page - 1) * limit;
      const slicedLogs = logs.slice(offset, offset + limit);
      const totalPages = Math.max(1, Math.ceil(total / limit));

      return res.json({
        success: true,
        logs: slicedLogs,
        total,
        pagination: {
          page,
          limit,
          total,
          totalPages
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load logs.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/test-preview', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;
      if (!validateBodySync(req, res, notificationPreviewBodySchema)) return;

      const eventType = (String(req.body?.eventType || 'daily_digest') as ParentNotificationEventType);
      const channel = (['email', 'whatsapp', 'both'].includes(req.body?.channel)
        ? req.body.channel
        : 'email') as 'email' | 'whatsapp' | 'both';

      const result = await sendTestPreviewNotification(ctx.institute, {
        eventType,
        channel,
        email: req.body?.email ? String(req.body.email).trim() : undefined,
        phone: req.body?.phone ? String(req.body.phone).trim() : undefined,
        monthKey: req.body?.month ? String(req.body.month).trim() : undefined
      });

      return res.json({
        success: true,
        ...result,
        message:
          result.sent > 0
            ? 'Live test preview sent!'
            : result.simulated > 0
            ? 'Preview generated in Dry-Run mode (add Resend/WhatsApp API keys for live delivery).'
            : 'Preview completed with warnings — check recipient address/number.'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send test preview.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-daily-now', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const dateIst = req.body?.dateIst ? String(req.body.dateIst).trim() : getIstDateTimeParts().dateIst;
      const channelOverride = req.body?.channelOverride as ParentNotificationChannel | undefined;
      const forceResend = Boolean(req.body?.forceResend);

      const summary = await runDailyDigestForInstitute(ctx.institute, dateIst, {
        channelOverride,
        forceResend
      });

      return res.json({
        success: true,
        summary,
        message: `Daily digest processed for ${summary.eligibleStudents} active student(s) on ${summary.dateIst}.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to run daily digest.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-monthly-pdf', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const studentMemberId = req.body?.studentMemberId ? String(req.body.studentMemberId).trim() : '';
      if (!studentMemberId && ctx.effectiveRole === 'teacher') {
        return res.status(403).json({
          success: false,
          error: 'Only Institute Admins can batch-send Monthly PDFs to all students.'
        });
      }

      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const rawMonth = req.body?.month ? String(req.body.month).trim() : '';
      const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)
        ? rawMonth
        : getPreviousMonthKey(getIstDateTimeParts().monthIst);
      const channelOverride = req.body?.channelOverride as ParentNotificationChannel | undefined;
      const forceResend = Boolean(req.body?.forceResend);

      if (studentMemberId) {
        const student = instituteStore
          .getMembers()
          .find(
            m =>
              m.instituteId === ctx.institute.id &&
              m.role === 'institute_student' &&
              m.status !== 'deleted' &&
              (m.id === studentMemberId || m.userId === studentMemberId)
          );
        if (!student) {
          return res.status(404).json({ success: false, error: 'Student not found.' });
        }
        if (ctx.effectiveRole === 'teacher') {
          const teacherBatches = new Set(ctx.member?.batchIds || []);
          const sharesBatch = (student.batchIds || []).some(bId => teacherBatches.has(bId));
          if (!sharesBatch) {
            return res.status(403).json({ success: false, error: 'Student is not in your assigned batches.' });
          }
        }

        const singleResult = await sendMonthlyPdfForStudent(ctx.institute, student, monthKey, {
          channelOverride,
          forceResend: req.body?.forceResend === undefined ? true : Boolean(req.body.forceResend),
          teacherRemarkOverride:
            typeof req.body?.teacherRemark === 'string' ? req.body.teacherRemark : undefined
        });

        return res.json({
          success: true,
          mode: 'single',
          result: singleResult,
          message:
            singleResult.sent > 0
              ? `Monthly PDF sent to ${student.name}'s parent!`
              : singleResult.simulated > 0
              ? `Monthly PDF (${singleResult.fileName}) generated & logged in Preview Mode.`
              : `Could not deliver (${singleResult.logs[0]?.errorMessage || 'missing parent email/phone'}).`
        });
      }

      const summary = await runMonthlyPdfBatchForInstitute(ctx.institute, monthKey, {
        channelOverride,
        forceResend
      });

      return res.json({
        success: true,
        mode: 'batch',
        summary,
        message: `Monthly PDFs processed for ${summary.eligibleStudents}/${summary.totalStudents} student(s) (${monthKey}).`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send Monthly PDF.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-test-report', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const examId = String(req.body?.examId || '').trim();
      if (!examId) {
        return res.status(400).json({ success: false, error: 'examId is required.' });
      }
      const exam = instituteStore.getExams().find(e => e.id === examId && e.instituteId === ctx.institute.id);
      if (!exam) {
        return res.status(404).json({ success: false, error: 'Exam not found.' });
      }

      await Promise.all([
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const summary = await sendTestReportAlertsForExam(ctx.institute, exam, {
        studentMemberId: req.body?.studentMemberId ? String(req.body.studentMemberId).trim() : undefined,
        channelOverride: req.body?.channelOverride as ParentNotificationChannel | undefined,
        forceResend: Boolean(req.body?.forceResend)
      });

      return res.json({
        success: true,
        summary,
        message: `Test report notifications processed for ${summary.totalAttempts} submission(s).`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send test report alerts.' });
    }
  });

  const handleCronParentNotifications = async (req: Request, res: Response) => {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const authHeader = String(req.headers.authorization || '').trim();
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ success: false, error: 'Unauthorized cron invocation.' });
    }

    try {
      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase()
      ]);

      const [result, tempUploadsCleanup] = await Promise.all([
        runScheduledParentNotifications(new Date()),
        purgeAbandonedTempUploads().catch(() => ({ scanned: 0, deleted: 0 }))
      ]);
      return res.json({ success: true, ...result, tempUploadsCleanup });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Cron execution failed.' });
    }
  };

  app.post('/api/cron/parent-notifications', handleCronParentNotifications);
  app.get('/api/cron/parent-notifications', handleCronParentNotifications);
}
