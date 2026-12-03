import { escapeHtml, normalizeHexColor } from '../reports/monthlyReportChartsPure';
import type { StudentMonthlyReportData } from '../../components/institute/reports/monthlyReportTypes';
import type { Institute } from '../instituteTypes';

export interface EmailAttachmentPayload {
  filename: string;
  content: Buffer | string;
}

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
  fromName?: string;
  replyTo?: string;
  attachments?: EmailAttachmentPayload[];
}

export interface SendEmailResult {
  ok: boolean;
  simulated?: boolean;
  messageId?: string;
  error?: string;
}

export function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_API_KEY.trim().length > 10);
}

export function isValidEmailAddress(email?: string): boolean {
  if (!email || typeof email !== 'string') return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export async function sendParentEmail(params: SendEmailParams): Promise<SendEmailResult> {
  const to = String(params.to || '').trim();
  if (!isValidEmailAddress(to)) {
    return { ok: false, error: 'Invalid parent email address.' };
  }

  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: true,
      simulated: true,
      messageId: `sim-email-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    };
  }

  const baseFrom = (process.env.RESEND_FROM_EMAIL || 'reports@elitelearnx.com').trim();
  const cleanFromName = String(params.fromName || 'EliteLearnX Reports')
    .replace(/[<>"]/g, '')
    .trim();
  const fromField = baseFrom.includes('<') ? baseFrom : `${cleanFromName} <${baseFrom}>`;

  const payload: Record<string, any> = {
    from: fromField,
    to: [to],
    subject: params.subject,
    html: params.html,
  };
  if (params.replyTo && isValidEmailAddress(params.replyTo)) {
    payload.reply_to = params.replyTo.trim();
  }
  if (Array.isArray(params.attachments) && params.attachments.length > 0) {
    payload.attachments = params.attachments.map(att => ({
      filename: att.filename,
      content: Buffer.isBuffer(att.content) ? att.content.toString('base64') : att.content,
    }));
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const data: any = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: data?.message || data?.error || `Email API HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      simulated: false,
      messageId: data?.id || `email-${Date.now()}`,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Failed to send email.',
    };
  }
}

function wrapBrandedEmailShell(institute: Institute, badge: string, title: string, bodyHtml: string): string {
  const primary = normalizeHexColor(institute.branding?.primaryColor, '#7C4DEF');
  const instName = institute.branding?.instituteName || institute.name || 'Institute';
  const contactLine = [institute.branding?.contactEmail || institute.contactEmail, institute.branding?.whatsappNumber]
    .filter(Boolean)
    .join(' • ');

  return `<!DOCTYPE html>
<html>
<body style="margin:0; padding:24px 12px; background:#F5F2EC; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#171613;">
  <div style="max-width:600px; margin:0 auto; background:#FFFFFF; border:1px solid #E5DACE; border-radius:18px; overflow:hidden;">
    <div style="background:${primary}; padding:18px 24px; color:#FFFFFF;">
      <div style="font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:0.6px; opacity:0.9;">${escapeHtml(badge)}</div>
      <div style="font-size:19px; font-weight:800; margin-top:3px;">${escapeHtml(instName)}</div>
      <div style="font-size:13px; margin-top:4px; opacity:0.95;">${escapeHtml(title)}</div>
    </div>
    <div style="padding:22px 24px; font-size:13.5px; line-height:1.6; color:#2D2A24;">
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px; background:#FAF7F2; border-top:1px solid #EDE6DC; font-size:11.5px; color:#6B665D; display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
      <span><strong>${escapeHtml(instName)}</strong>${contactLine ? ` — ${escapeHtml(contactLine)}` : ''}</span>
    </div>
  </div>
</body>
</html>`;
}

export function buildDailyDigestEmailHtml(opts: {
  institute: Institute;
  studentName: string;
  parentName?: string;
  dateIst: string;
  attendanceLines: Array<{ subject: string; batchName: string; status: string; timeLabel: string }>;
  testLines: Array<{ title: string; subject: string; marksText: string; percentage: number }>;
}): string {
  const { institute, studentName, parentName, dateIst, attendanceLines, testLines } = opts;
  const greeting = parentName ? `Dear ${escapeHtml(parentName)},` : 'Dear Parent/Guardian,';

  const attHtml =
    attendanceLines.length === 0
      ? `<p style="color:#6B665D; font-size:12.5px; margin:6px 0;">No attendance sessions recorded today.</p>`
      : `<table style="width:100%; border-collapse:collapse; margin-top:8px;">
          ${attendanceLines
            .map(a => {
              const isPresent = a.status === 'present';
              const isFlagged = a.status === 'flagged';
              const pillBg = isPresent ? '#DCFCE7' : isFlagged ? '#FEF3C7' : '#FEE2E2';
              const pillFg = isPresent ? '#166534' : isFlagged ? '#92400E' : '#991B1B';
              return `<tr style="border-bottom:1px solid #F0EAE0;">
                <td style="padding:8px 4px; font-size:12.5px;"><strong>${escapeHtml(a.subject)}</strong> <span style="color:#78716C;">(${escapeHtml(a.batchName)} • ${escapeHtml(a.timeLabel)})</span></td>
                <td style="padding:8px 4px; text-align:right;"><span style="display:inline-block; padding:2px 9px; border-radius:9999px; background:${pillBg}; color:${pillFg}; font-size:11px; font-weight:700; text-transform:uppercase;">${escapeHtml(a.status)}</span></td>
              </tr>`;
            })
            .join('')}
        </table>`;

  const testsHtml =
    testLines.length === 0
      ? ''
      : `<div style="margin-top:18px;">
          <div style="font-size:12px; font-weight:800; text-transform:uppercase; color:#6B665D; letter-spacing:0.4px;">Today's Test Results</div>
          <table style="width:100%; border-collapse:collapse; margin-top:8px;">
            ${testLines
              .map(
                t => `<tr style="border-bottom:1px solid #F0EAE0;">
                  <td style="padding:8px 4px; font-size:12.5px;"><strong>${escapeHtml(t.title)}</strong> <span style="color:#78716C;">(${escapeHtml(t.subject)})</span></td>
                  <td style="padding:8px 4px; text-align:right; font-size:12.5px; font-weight:700;">${escapeHtml(t.marksText)} (${t.percentage}%)</td>
                </tr>`
              )
              .join('')}
          </table>
        </div>`;

  return wrapBrandedEmailShell(
    institute,
    `Daily Update • ${dateIst}`,
    `Daily Summary for ${studentName}`,
    `
      <p style="margin:0 0 12px 0;">${greeting}</p>
      <p style="margin:0 0 16px 0;">Here is <strong>${escapeHtml(studentName)}</strong>'s daily academic &amp; attendance update for <strong>${escapeHtml(dateIst)}</strong>.</p>
      <div style="font-size:12px; font-weight:800; text-transform:uppercase; color:#6B665D; letter-spacing:0.4px;">Attendance Summary</div>
      ${attHtml}
      ${testsHtml}
    `
  );
}

export function buildInstantAbsentEmailHtml(opts: {
  institute: Institute;
  studentName: string;
  parentName?: string;
  subject: string;
  batchName: string;
  teacherName: string;
  dateIst: string;
  timeLabel: string;
}): string {
  const greeting = opts.parentName ? `Dear ${escapeHtml(opts.parentName)},` : 'Dear Parent/Guardian,';
  return wrapBrandedEmailShell(
    opts.institute,
    'Instant Attendance Alert',
    `Absent Notification • ${opts.studentName}`,
    `
      <p style="margin:0 0 12px 0;">${greeting}</p>
      <div style="padding:14px 16px; border-radius:12px; background:#FEF2F2; border:1px solid #FECACA; color:#991B1B; margin-bottom:14px;">
        <strong>${escapeHtml(opts.studentName)}</strong> was marked <strong>ABSENT</strong> in today's class session.
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:13px;">
        <tr><td style="padding:5px 0; color:#6B665D;">Subject:</td><td style="padding:5px 0; font-weight:700;">${escapeHtml(opts.subject)}</td></tr>
        <tr><td style="padding:5px 0; color:#6B665D;">Batch:</td><td style="padding:5px 0; font-weight:700;">${escapeHtml(opts.batchName)}</td></tr>
        <tr><td style="padding:5px 0; color:#6B665D;">Faculty:</td><td style="padding:5px 0; font-weight:700;">${escapeHtml(opts.teacherName)}</td></tr>
        <tr><td style="padding:5px 0; color:#6B665D;">Date &amp; Time:</td><td style="padding:5px 0; font-weight:700;">${escapeHtml(opts.dateIst)} • ${escapeHtml(opts.timeLabel)}</td></tr>
      </table>
      <p style="margin:14px 0 0 0; font-size:12.5px; color:#6B665D;">Please contact the institute office if this absence was pre-informed.</p>
    `
  );
}

export function buildTestReportEmailHtml(opts: {
  institute: Institute;
  studentName: string;
  parentName?: string;
  examTitle: string;
  subject: string;
  marksObtained: number;
  totalMarks: number;
  percentage: number;
  correctCount: number;
  incorrectCount: number;
  unansweredCount: number;
  rank?: number | null;
  totalParticipants?: number;
  weakTopics?: string[];
}): string {
  const greeting = opts.parentName ? `Dear ${escapeHtml(opts.parentName)},` : 'Dear Parent/Guardian,';
  const weakHtml =
    Array.isArray(opts.weakTopics) && opts.weakTopics.length > 0
      ? `<p style="margin:12px 0 0 0; font-size:12.5px;"><strong>Focus Areas:</strong> ${escapeHtml(opts.weakTopics.slice(0, 5).join(', '))}</p>`
      : '';
  return wrapBrandedEmailShell(
    opts.institute,
    'Test Scorecard Released',
    `${opts.examTitle} — ${opts.studentName}`,
    `
      <p style="margin:0 0 12px 0;">${greeting}</p>
      <p style="margin:0 0 14px 0;">Test results for <strong>${escapeHtml(opts.studentName)}</strong> have been published:</p>
      <div style="padding:14px 16px; border-radius:12px; background:#FAF7F2; border:1px solid #E5DACE;">
        <div style="font-size:15px; font-weight:800; color:#171613;">${escapeHtml(opts.examTitle)} (${escapeHtml(opts.subject)})</div>
        <div style="font-size:24px; font-weight:900; margin:6px 0; color:#171613;">${opts.percentage}% <span style="font-size:13px; font-weight:600; color:#6B665D;">(${opts.marksObtained}/${opts.totalMarks} Marks)</span></div>
        <div style="font-size:12.5px; color:#4A4741;">
          Correct: <strong style="color:#15803D;">${opts.correctCount}</strong> &nbsp;•&nbsp;
          Wrong: <strong style="color:#B91C1C;">${opts.incorrectCount}</strong> &nbsp;•&nbsp;
          Skipped: <strong>${opts.unansweredCount}</strong>
          ${opts.rank ? ` &nbsp;•&nbsp; Batch Rank: <strong>#${opts.rank}/${opts.totalParticipants || '-'}</strong>` : ''}
        </div>
      </div>
      ${weakHtml}
    `
  );
}

export function buildMonthlyPdfCoverEmailHtml(
  institute: Institute,
  report: StudentMonthlyReportData,
  parentName?: string
): string {
  const greeting = parentName ? `Dear ${escapeHtml(parentName)},` : 'Dear Parent/Guardian,';
  return wrapBrandedEmailShell(
    institute,
    `Monthly Progress PDF • ${report.period.label}`,
    `${report.student.name}'s Monthly Report Card`,
    `
      <p style="margin:0 0 12px 0;">${greeting}</p>
      <p style="margin:0 0 14px 0;">Please find attached the official <strong>${escapeHtml(report.period.label)} Monthly Performance Report PDF</strong> for <strong>${escapeHtml(report.student.name)}</strong>.</p>
      <table style="width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 14px -8px;">
        <tr>
          <td style="padding:12px; border-radius:12px; background:#ECFDF5; border:1px solid #A7F3D0; text-align:center;">
            <div style="font-size:10px; font-weight:800; color:#047857; text-transform:uppercase;">Attendance</div>
            <div style="font-size:20px; font-weight:900; color:#065F46;">${report.attendance.summary.attendancePercent}%</div>
          </td>
          <td style="padding:12px; border-radius:12px; background:#F5F3FF; border:1px solid #DDD6FE; text-align:center;">
            <div style="font-size:10px; font-weight:800; color:#5B21B6; text-transform:uppercase;">Avg Test Score</div>
            <div style="font-size:20px; font-weight:900; color:#4C1D95;">${report.tests.summary.avgPercentage}%</div>
          </td>
          <td style="padding:12px; border-radius:12px; background:#EFF6FF; border:1px solid #BFDBFE; text-align:center;">
            <div style="font-size:10px; font-weight:800; color:#1D4ED8; text-transform:uppercase;">Notes Done</div>
            <div style="font-size:20px; font-weight:900; color:#1E40AF;">${report.notesCompletion.summary.completionPercent}%</div>
          </td>
        </tr>
      </table>
      ${
        report.student.teacherRemark
          ? `<div style="padding:12px 14px; border-radius:10px; background:#FAF7F2; border:1px solid #E5DACE; font-size:12.5px;"><strong>Teacher Remark:</strong> ${escapeHtml(report.student.teacherRemark)}</div>`
          : ''
      }
      <p style="margin:14px 0 0 0; font-size:12px; color:#6B665D;">Full attendance calendar, test scorecard breakdown, subject analytics &amp; faculty sign-off are included in the attached A4 PDF.</p>
    `
  );
}
