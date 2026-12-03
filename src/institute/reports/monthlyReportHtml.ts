import {
  buildDonutChartSvg,
  buildHorizontalBarChartSvg,
  buildMonthlyCalendarGridHtml,
  buildTestTrendChartSvg,
  buildWeeklyActivityBarChartSvg,
  escapeHtml,
  normalizeHexColor,
} from './monthlyReportChartsPure';
import type { StudentMonthlyReportData } from '../../components/institute/reports/monthlyReportTypes';

export interface MonthlyReportHtmlOptions {
  teacherRemark?: string;
  chartImages?: Record<string, string>;
  logoDataUrl?: string | null;
  isPrintWindow?: boolean;
}

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(Number(mins || 0)));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

function getStandingLabel(report: StudentMonthlyReportData): {
  label: string;
  bg: string;
  color: string;
  border: string;
} {
  const att = report.attendance.summary.attendancePercent;
  const test = report.tests.summary.avgPercentage;
  const notes = report.notesCompletion.summary.completionPercent;

  const weights: number[] = [];
  if (report.attendance.summary.totalSessions > 0) weights.push(att);
  if (report.tests.summary.releasedCount > 0) weights.push(test);
  if (report.notesCompletion.summary.totalAssigned > 0) weights.push(notes);

  const composite =
    weights.length > 0 ? Math.round(weights.reduce((a, b) => a + b, 0) / weights.length) : 0;

  if (weights.length === 0) {
    return { label: 'Active Member', bg: '#EDE9FE', color: '#5B21B6', border: '#C4B5FD' };
  }
  if (composite >= 80) {
    return { label: 'Excellent Standing', bg: '#DCFCE7', color: '#166534', border: '#86EFAC' };
  }
  if (composite >= 60) {
    return { label: 'Good Progress', bg: '#EDE9FE', color: '#5B21B6', border: '#C4B5FD' };
  }
  if (composite >= 40) {
    return { label: 'Steady Effort', bg: '#FEF3C7', color: '#92400E', border: '#FCD34D' };
  }
  return { label: 'Needs Attention', bg: '#FEE2E2', color: '#991B1B', border: '#FCA5A5' };
}

export function buildMonthlyReportChartSvgs(report: StudentMonthlyReportData) {
  const primary = normalizeHexColor(report.institute?.branding?.primaryColor, '#7C4DEF');

  const attSum = report.attendance.summary;
  const attendanceDonutSvg = buildDonutChartSvg(
    [
      { label: 'Present', value: attSum.presentCount, color: '#10B981' },
      { label: 'Absent', value: attSum.absentCount, color: '#EF4444' },
      { label: 'Flagged', value: attSum.flaggedCount, color: '#F59E0B' },
    ],
    `${attSum.attendancePercent}%`,
    'ATTENDANCE'
  );

  const testSum = report.tests.summary;
  const accuracyDonutSvg = buildDonutChartSvg(
    [
      { label: 'Correct', value: testSum.totalCorrect, color: '#10B981' },
      { label: 'Incorrect', value: testSum.totalIncorrect, color: '#EF4444' },
      { label: 'Skipped', value: testSum.totalUnanswered, color: '#9CA3AF' },
    ],
    `${testSum.overallAccuracy}%`,
    'ACCURACY'
  );

  const notesSum = report.notesCompletion.summary;
  const notesDonutSvg = buildDonutChartSvg(
    [
      { label: 'Completed', value: notesSum.completedCount, color: '#10B981' },
      { label: 'In Progress', value: notesSum.inProgressCount, color: '#F59E0B' },
      { label: 'Pending', value: notesSum.notStartedCount, color: '#CBD5E1' },
    ],
    `${notesSum.completionPercent}%`,
    'NOTES DONE'
  );

  const testTrendSvg = buildTestTrendChartSvg(
    report.tests.items,
    testSum.avgPercentage,
    primary
  );

  const weeklyActivitySvg = buildWeeklyActivityBarChartSvg(
    report.activity.weeklyActiveDays,
    primary
  );

  const subjectScoresSvg = buildHorizontalBarChartSvg(
    report.tests.subjectStats.map(s => ({
      label: s.subject,
      value: s.avgPercentage,
      subtext: `${s.testCount} test${s.testCount === 1 ? '' : 's'}`,
      color: primary,
    })),
    primary,
    'No subject test scores recorded this month'
  );

  const subjectAttendanceSvg = buildHorizontalBarChartSvg(
    report.attendance.subjectStats.map(s => ({
      label: s.subject,
      value: s.percentage,
      subtext: `${s.present}/${s.total}`,
      color: '#10B981',
    })),
    '#10B981',
    'No subject attendance sessions recorded this month'
  );

  return {
    attendanceDonutSvg,
    accuracyDonutSvg,
    notesDonutSvg,
    testTrendSvg,
    weeklyActivitySvg,
    subjectScoresSvg,
    subjectAttendanceSvg,
  };
}

export function buildMonthlyReportDocumentHtml(
  report: StudentMonthlyReportData,
  opts: MonthlyReportHtmlOptions = {}
): string {
  const branding = report.institute?.branding || ({} as StudentMonthlyReportData['institute']['branding']);
  const primary = normalizeHexColor(branding.primaryColor, '#7C4DEF');
  const secondary = normalizeHexColor(branding.secondaryColor, '#6337D6');
  const instituteDisplayName = branding.instituteName || report.institute?.name || 'Institute';
  const tagline = branding.tagline || 'Academic Performance & Progress Report';

  const svgs = buildMonthlyReportChartSvgs(report);
  const renderChart = (key: keyof typeof svgs, alt: string, maxWidthPx?: number) => {
    const imgSrc = opts.chartImages?.[key];
    if (imgSrc) {
      return `<img src="${imgSrc}" alt="${escapeHtml(alt)}" style="display:block; width:100%; ${maxWidthPx ? `max-width:${maxWidthPx}px;` : ''} height:auto; margin:0 auto; border:0;" />`;
    }
    return `<div style="width:100%; ${maxWidthPx ? `max-width:${maxWidthPx}px;` : ''} margin:0 auto;">${svgs[key]}</div>`;
  };

  const logoSrc = opts.logoDataUrl ?? (opts.isPrintWindow ? branding.logoUrl : null);
  const logoHtml = logoSrc
    ? `<img src="${escapeHtml(logoSrc)}" alt="${escapeHtml(instituteDisplayName)}" style="width:52px; height:52px; border-radius:12px; object-fit:contain; background:#FFFFFF; border:1px solid rgba(255,255,255,0.4); padding:3px;" />`
    : `<div style="width:52px; height:52px; border-radius:12px; background:rgba(255,255,255,0.2); border:1px solid rgba(255,255,255,0.4); color:#FFFFFF; display:flex; align-items:center; justify-content:center; font-size:22px; font-weight:800;">${escapeHtml(instituteDisplayName[0] || 'I')}</div>`;

  const standing = getStandingLabel(report);
  const batchNames =
    report.student.batches.length > 0
      ? report.student.batches.map(b => b.name).join(', ')
      : 'Not Assigned';

  const attSum = report.attendance.summary;
  const testSum = report.tests.summary;
  const notesSum = report.notesCompletion.summary;
  const act = report.activity;

  const calendarGridHtml = buildMonthlyCalendarGridHtml(
    report.period.year,
    report.period.monthIndex,
    report.attendance.dailyStatus || {},
    new Set(act.activeDaysInMonth || []),
    primary
  );

  const testRowsHtml =
    report.tests.items.length === 0
      ? `<tr><td colspan="7" style="padding:14px; text-align:center; font-size:11px; color:#6B7280;">No tests attempted in ${escapeHtml(report.period.label)}.</td></tr>`
      : report.tests.items
          .map(t => {
            const pctBadgeBg = !t.resultsReleased
              ? '#F3F4F6'
              : Number(t.percentage || 0) >= 80
              ? '#DCFCE7'
              : Number(t.percentage || 0) >= 60
              ? '#EDE9FE'
              : Number(t.percentage || 0) >= 40
              ? '#FEF3C7'
              : '#FEE2E2';
            const pctBadgeColor = !t.resultsReleased
              ? '#4B5563'
              : Number(t.percentage || 0) >= 80
              ? '#166534'
              : Number(t.percentage || 0) >= 60
              ? '#5B21B6'
              : Number(t.percentage || 0) >= 40
              ? '#92400E'
              : '#991B1B';

            return `<tr style="border-bottom:1px solid #E5E7EB; page-break-inside:avoid; break-inside:avoid;">
              <td style="padding:7px 8px; font-size:10.5px; color:#4B5563; white-space:nowrap;">${escapeHtml(t.date || '-')}</td>
              <td style="padding:7px 8px; font-size:11px; font-weight:700; color:#111827;">${escapeHtml(t.examTitle)}</td>
              <td style="padding:7px 8px; font-size:10.5px; color:#4B5563;">${escapeHtml(t.subject)}</td>
              <td style="padding:7px 8px; font-size:10.5px; font-weight:600; color:#111827; text-align:center;">${
                t.resultsReleased ? `${t.marksObtained ?? 0} / ${t.totalMarks}` : 'Pending'
              }</td>
              <td style="padding:7px 8px; text-align:center;">
                <span style="display:inline-block; padding:2px 7px; border-radius:9999px; background:${pctBadgeBg}; color:${pctBadgeColor}; font-size:10px; font-weight:800;">
                  ${t.resultsReleased && t.percentage !== null ? `${t.percentage}%` : 'Locked'}
                </span>
              </td>
              <td style="padding:7px 8px; font-size:10px; color:#4B5563; text-align:center; white-space:nowrap;">${
                t.resultsReleased
                  ? `<span style="color:#15803D; font-weight:700;">${t.correctCount ?? 0}</span> / <span style="color:#B91C1C; font-weight:700;">${t.incorrectCount ?? 0}</span> / <span>${t.unansweredCount ?? 0}</span>`
                  : '-'
              }</td>
              <td style="padding:7px 8px; font-size:10.5px; font-weight:700; color:${primary}; text-align:center;">${
                t.rank ? `#${t.rank}/${t.totalParticipants}` : '-'
              }</td>
            </tr>`;
          })
          .join('');

  const weakTopicsHtml =
    report.tests.weakTopics.length > 0
      ? `<div style="margin-top:10px; padding:10px 12px; border-radius:10px; background:#FFFBEB; border:1px solid #FDE68A; page-break-inside:avoid;">
          <div style="font-size:10.5px; font-weight:800; color:#92400E; margin-bottom:6px; text-transform:uppercase; letter-spacing:0.4px;">Priority Focus Areas (Weak Topics)</div>
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${report.tests.weakTopics
              .map(
                wt =>
                  `<span style="display:inline-block; padding:3px 9px; border-radius:9999px; background:#FEF3C7; border:1px solid #FCD34D; color:#92400E; font-size:10px; font-weight:700;">${escapeHtml(wt.topic)} (${wt.count})</span>`
              )
              .join('')}
          </div>
        </div>`
      : '';

  const noteItems = report.notesCompletion.items.slice(0, 40);
  const noteRowsHtml =
    noteItems.length === 0
      ? `<tr><td colspan="5" style="padding:14px; text-align:center; font-size:11px; color:#6B7280;">No study materials assigned for this period.</td></tr>`
      : noteItems
          .map(item => {
            const stBg =
              item.completionStatus === 'completed'
                ? '#DCFCE7'
                : item.completionStatus === 'in_progress'
                ? '#FEF3C7'
                : '#F3F4F6';
            const stFg =
              item.completionStatus === 'completed'
                ? '#166534'
                : item.completionStatus === 'in_progress'
                ? '#92400E'
                : '#4B5563';
            const stLabel =
              item.completionStatus === 'completed'
                ? 'Completed'
                : item.completionStatus === 'in_progress'
                ? 'In Progress'
                : 'Not Started';

            return `<tr style="border-bottom:1px solid #E5E7EB; page-break-inside:avoid; break-inside:avoid;">
              <td style="padding:6px 8px; font-size:10.5px; font-weight:700; color:#111827;">${escapeHtml(item.title)}</td>
              <td style="padding:6px 8px; font-size:10px; color:#4B5563;">${escapeHtml(item.subject)}</td>
              <td style="padding:6px 8px; font-size:10px; color:#4B5563; text-transform:capitalize;">${escapeHtml(String(item.contentType || 'note').replace('_', ' '))}</td>
              <td style="padding:6px 8px; text-align:center;">
                <span style="display:inline-block; padding:2px 8px; border-radius:9999px; background:${stBg}; color:${stFg}; font-size:9.5px; font-weight:800;">${stLabel}</span>
              </td>
              <td style="padding:6px 8px; font-size:10px; color:#4B5563; text-align:right; white-space:nowrap;">${
                item.completedAt ? escapeHtml(new Date(item.completedAt).toLocaleDateString()) : '-'
              }</td>
            </tr>`;
          })
          .join('');

  const extraNotesBanner =
    report.notesCompletion.items.length > 40
      ? `<div style="font-size:10px; color:#6B7280; margin-top:6px; text-align:right;">Showing first 40 of ${report.notesCompletion.items.length} assigned items.</div>`
      : '';

  const remarkText =
    (typeof opts.teacherRemark === 'string' ? opts.teacherRemark : report.student.teacherRemark || '').trim() ||
    'No additional teacher remark recorded for this month.';

  const generatedDateStr = new Date(report.generatedAt || Date.now()).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const footerContacts = [
    branding.address ? `Address: ${branding.address}` : '',
    branding.contactEmail ? `Email: ${branding.contactEmail}` : '',
    branding.whatsappNumber ? `WhatsApp: ${branding.whatsappNumber}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  return `
    <div style="font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color:#111827; background:#FFFFFF; width:100%; max-width:730px; padding:8px; margin:0 auto; box-sizing:border-box;">
      <!-- 1. INSTITUTE BRANDED HEADER -->
      <div style="border-radius:14px; overflow:hidden; border:1px solid #E5E7EB; margin-bottom:14px; page-break-inside:avoid; break-inside:avoid;">
        <div style="background:linear-gradient(135deg, ${primary}, ${secondary}); color:#FFFFFF; padding:16px 20px; display:flex; justify-content:space-between; align-items:center; gap:14px;">
          <div style="display:flex; align-items:center; gap:12px; min-width:0;">
            ${logoHtml}
            <div style="min-width:0;">
              <div style="font-size:19px; font-weight:800; line-height:1.2; color:#FFFFFF;">${escapeHtml(instituteDisplayName)}</div>
              <div style="font-size:11px; color:rgba(255,255,255,0.9); margin-top:2px;">${escapeHtml(tagline)}</div>
            </div>
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div style="display:inline-block; background:rgba(255,255,255,0.2); border:1px solid rgba(255,255,255,0.35); color:#FFFFFF; font-size:9.5px; font-weight:800; padding:3px 9px; border-radius:9999px; letter-spacing:0.6px; text-transform:uppercase;">
              Monthly Performance Report
            </div>
            <div style="font-size:15px; font-weight:800; margin-top:5px; color:#FFFFFF;">${escapeHtml(report.period.label)}</div>
            <div style="font-size:9.5px; color:rgba(255,255,255,0.85);">Generated: ${escapeHtml(generatedDateStr)}</div>
          </div>
        </div>

        <!-- 2. STUDENT PROFILE BANNER -->
        <div style="background:#FAFAFC; padding:12px 20px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; border-top:1px solid #E5E7EB;">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="font-size:16px; font-weight:800; color:#111827;">${escapeHtml(report.student.name)}</span>
              <span style="font-family:monospace; font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:6px; background:#EDE9FE; color:${secondary};">${escapeHtml(report.student.loginId)}</span>
              ${
                report.student.rollNumber
                  ? `<span style="font-size:10.5px; font-weight:700; padding:2px 8px; border-radius:6px; background:#F3F4F6; color:#374151;">Roll: ${escapeHtml(report.student.rollNumber)}</span>`
                  : ''
              }
            </div>
            <div style="font-size:11px; color:#4B5563; margin-top:4px;">
              <strong>Batch:</strong> ${escapeHtml(batchNames)}
              ${report.student.email ? ` &nbsp;•&nbsp; <strong>Email:</strong> ${escapeHtml(report.student.email)}` : ''}
              ${report.student.phone ? ` &nbsp;•&nbsp; <strong>Phone:</strong> ${escapeHtml(report.student.phone)}` : ''}
            </div>
          </div>
          <div style="padding:5px 12px; border-radius:9999px; background:${standing.bg}; color:${standing.color}; border:1px solid ${standing.border}; font-size:10.5px; font-weight:800;">
            ${escapeHtml(standing.label)}
          </div>
        </div>
      </div>

      <!-- 3. 4 KPI SUMMARY CARDS -->
      <table style="width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 14px -8px; table-layout:fixed; page-break-inside:avoid; break-inside:avoid;">
        <tr>
          <td style="width:25%; vertical-align:top; padding:12px; border-radius:12px; background:#ECFDF5; border:1px solid #A7F3D0;">
            <div style="font-size:9.5px; font-weight:800; color:#047857; text-transform:uppercase;">Attendance</div>
            <div style="font-size:22px; font-weight:900; color:#065F46; margin-top:2px;">${attSum.attendancePercent}%</div>
            <div style="font-size:10px; color:#047857; margin-top:2px;">${attSum.presentCount} of ${attSum.totalSessions} classes</div>
          </td>
          <td style="width:25%; vertical-align:top; padding:12px; border-radius:12px; background:#F5F3FF; border:1px solid #DDD6FE;">
            <div style="font-size:9.5px; font-weight:800; color:${secondary}; text-transform:uppercase;">Avg Test Score</div>
            <div style="font-size:22px; font-weight:900; color:${primary}; margin-top:2px;">${testSum.avgPercentage}%</div>
            <div style="font-size:10px; color:#4C1D95; margin-top:2px;">${testSum.totalTests} tests • Best ${testSum.bestPercentage}%</div>
          </td>
          <td style="width:25%; vertical-align:top; padding:12px; border-radius:12px; background:#EFF6FF; border:1px solid #BFDBFE;">
            <div style="font-size:9.5px; font-weight:800; color:#1D4ED8; text-transform:uppercase;">Notes Complete</div>
            <div style="font-size:22px; font-weight:900; color:#1E40AF; margin-top:2px;">${notesSum.completionPercent}%</div>
            <div style="font-size:10px; color:#1D4ED8; margin-top:2px;">${notesSum.completedCount} of ${notesSum.totalAssigned} assigned</div>
          </td>
          <td style="width:25%; vertical-align:top; padding:12px; border-radius:12px; background:#FFFBEB; border:1px solid #FDE68A;">
            <div style="font-size:9.5px; font-weight:800; color:#B45309; text-transform:uppercase;">Portal Activity</div>
            <div style="font-size:22px; font-weight:900; color:#92400E; margin-top:2px;">${act.activeDaysCountInMonth}d</div>
            <div style="font-size:10px; color:#B45309; margin-top:2px;">${formatDurationMinutes(act.avgDailyPortalMinutes)} avg/day • ${act.totalXpMonth} XP</div>
          </td>
        </tr>
      </table>

      <!-- 4. THREE PIE / DONUT CHARTS -->
      <table style="width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 14px -8px; table-layout:fixed; page-break-inside:avoid; break-inside:avoid;">
        <tr>
          <td style="width:33.33%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF; text-align:center;">
            <div style="font-size:11px; font-weight:800; color:#111827; margin-bottom:6px;">Attendance Breakdown</div>
            ${renderChart('attendanceDonutSvg', 'Attendance Pie Chart', 142)}
            <div style="margin-top:6px; font-size:9.5px; color:#4B5563; line-height:1.5;">
              <span style="margin-right:6px;"><strong style="color:#10B981;">●</strong> Present (${attSum.presentCount})</span>
              <span style="margin-right:6px;"><strong style="color:#EF4444;">●</strong> Absent (${attSum.absentCount})</span>
              ${attSum.flaggedCount > 0 ? `<span><strong style="color:#F59E0B;">●</strong> Flagged (${attSum.flaggedCount})</span>` : ''}
            </div>
          </td>

          <td style="width:33.33%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF; text-align:center;">
            <div style="font-size:11px; font-weight:800; color:#111827; margin-bottom:6px;">Question Accuracy</div>
            ${renderChart('accuracyDonutSvg', 'Accuracy Pie Chart', 142)}
            <div style="margin-top:6px; font-size:9.5px; color:#4B5563; line-height:1.5;">
              <span style="margin-right:6px;"><strong style="color:#10B981;">●</strong> Correct (${testSum.totalCorrect})</span>
              <span style="margin-right:6px;"><strong style="color:#EF4444;">●</strong> Wrong (${testSum.totalIncorrect})</span>
              <span><strong style="color:#9CA3AF;">●</strong> Skip (${testSum.totalUnanswered})</span>
            </div>
          </td>

          <td style="width:33.33%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF; text-align:center;">
            <div style="font-size:11px; font-weight:800; color:#111827; margin-bottom:6px;">Notes Completion</div>
            ${renderChart('notesDonutSvg', 'Notes Completion Pie Chart', 142)}
            <div style="margin-top:6px; font-size:9.5px; color:#4B5563; line-height:1.5;">
              <span style="margin-right:6px;"><strong style="color:#10B981;">●</strong> Done (${notesSum.completedCount})</span>
              <span style="margin-right:6px;"><strong style="color:#F59E0B;">●</strong> Active (${notesSum.inProgressCount})</span>
              <span><strong style="color:#94A3B8;">●</strong> Pending (${notesSum.notStartedCount})</span>
            </div>
          </td>
        </tr>
      </table>

      <!-- 5. TEST SCORE TREND & WEEKLY ACTIVITY CHARTS -->
      <table style="width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 14px -8px; table-layout:fixed; page-break-inside:avoid; break-inside:avoid;">
        <tr>
          <td style="width:57%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <span style="font-size:11.5px; font-weight:800; color:#111827;">Monthly Test Score Trend</span>
              <span style="font-size:9.5px; font-weight:700; color:${primary};">${testSum.releasedCount} Evaluated</span>
            </div>
            ${renderChart('testTrendSvg', 'Monthly Test Score Trend')}
          </td>

          <td style="width:43%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
              <span style="font-size:11.5px; font-weight:800; color:#111827;">Weekly Portal Activity</span>
              <span style="font-size:9.5px; font-weight:700; color:#6B7280;">Total: ${formatDurationMinutes(act.estimatedMonthPortalMinutes)} est.</span>
            </div>
            ${renderChart('weeklyActivitySvg', 'Weekly Portal Activity')}
          </td>
        </tr>
      </table>

      <!-- 6. SUBJECT-WISE ANALYTICS -->
      <table style="width:100%; border-collapse:separate; border-spacing:8px 0; margin:0 -8px 14px -8px; table-layout:fixed; page-break-inside:avoid; break-inside:avoid;">
        <tr>
          <td style="width:50%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF;">
            <div style="font-size:11.5px; font-weight:800; color:#111827; margin-bottom:6px;">Subject-Wise Test Performance</div>
            ${renderChart('subjectScoresSvg', 'Subject Test Performance')}
          </td>
          <td style="width:50%; vertical-align:top; border:1px solid #E5E7EB; border-radius:12px; padding:12px; background:#FFFFFF;">
            <div style="font-size:11.5px; font-weight:800; color:#111827; margin-bottom:6px;">Subject-Wise Attendance %</div>
            ${renderChart('subjectAttendanceSvg', 'Subject Attendance')}
          </td>
        </tr>
      </table>

      <!-- 7. MONTHLY ATTENDANCE CALENDAR GRID -->
      <div style="border:1px solid #E5E7EB; border-radius:12px; padding:14px; background:#FFFFFF; margin-bottom:14px; page-break-inside:avoid; break-inside:avoid;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-size:12px; font-weight:800; color:#111827;">Attendance &amp; Activity Calendar — ${escapeHtml(report.period.label)}</span>
          <span style="font-size:10px; font-weight:700; color:#4B5563;">${act.activeDaysCountInMonth} Active Portal Day(s)</span>
        </div>
        ${calendarGridHtml}
      </div>

      <!-- 8. MONTHLY TESTS BREAKDOWN TABLE -->
      <div style="border:1px solid #E5E7EB; border-radius:12px; padding:14px; background:#FFFFFF; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-size:12px; font-weight:800; color:#111827;">Monthly Test Scorecard Summary</span>
          <span style="font-size:10px; font-weight:700; color:${primary};">${testSum.totalTests} Test(s) • ${testSum.totalExamMinutes}m Exam Time</span>
        </div>
        <table style="width:100%; border-collapse:collapse;">
          <thead>
            <tr style="background:#F9FAFB; border-bottom:1px solid #E5E7EB;">
              <th style="padding:7px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Date</th>
              <th style="padding:7px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Test Title</th>
              <th style="padding:7px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Subject</th>
              <th style="padding:7px 8px; text-align:center; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Marks</th>
              <th style="padding:7px 8px; text-align:center; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Score %</th>
              <th style="padding:7px 8px; text-align:center; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">C / W / U</th>
              <th style="padding:7px 8px; text-align:center; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Rank</th>
            </tr>
          </thead>
          <tbody>
            ${testRowsHtml}
          </tbody>
        </table>
        ${weakTopicsHtml}
      </div>

      <!-- 9. NOTES & STUDY MATERIAL COMPLETION TABLE -->
      <div style="border:1px solid #E5E7EB; border-radius:12px; padding:14px; background:#FFFFFF; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <span style="font-size:12px; font-weight:800; color:#111827;">Notes &amp; Study Material Completion</span>
          <span style="font-size:10px; font-weight:700; color:#1D4ED8;">${notesSum.completedCount}/${notesSum.totalAssigned} Completed (${notesSum.completedThisMonthCount} this month)</span>
        </div>
        <table style="width:100%; border-collapse:collapse;">
          <thead>
            <tr style="background:#F9FAFB; border-bottom:1px solid #E5E7EB;">
              <th style="padding:6px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Material Title</th>
              <th style="padding:6px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Subject</th>
              <th style="padding:6px 8px; text-align:left; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Type</th>
              <th style="padding:6px 8px; text-align:center; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Status</th>
              <th style="padding:6px 8px; text-align:right; font-size:9.5px; font-weight:800; color:#6B7280; text-transform:uppercase;">Completed On</th>
            </tr>
          </thead>
          <tbody>
            ${noteRowsHtml}
          </tbody>
        </table>
        ${extraNotesBanner}
      </div>

      <!-- 10. TEACHER REMARK & SIGN-OFF CARD -->
      <div style="border:1px solid #E5E7EB; border-radius:12px; padding:14px 16px; background:#FAFAFC; margin-bottom:14px; page-break-inside:avoid; break-inside:avoid;">
        <div style="font-size:11.5px; font-weight:800; color:${secondary}; text-transform:uppercase; letter-spacing:0.4px; margin-bottom:6px;">
          Teacher / Faculty Remark
        </div>
        <div style="font-size:11.5px; line-height:1.55; color:#1F2937; white-space:pre-wrap; background:#FFFFFF; border:1px solid #E5E7EB; border-radius:8px; padding:10px 12px;">
          ${escapeHtml(remarkText)}
        </div>
        <div style="display:flex; justify-content:space-between; align-items:flex-end; margin-top:18px; padding-top:10px;">
          <div style="font-size:10px; color:#6B7280;">
            Verified Digital Monthly Report • ${escapeHtml(report.period.label)}
          </div>
          <div style="text-align:center; min-width:170px;">
            <div style="border-top:1px solid #9CA3AF; padding-top:4px; font-size:10px; font-weight:700; color:#374151;">
              Faculty / Authorized Signatory
            </div>
          </div>
        </div>
      </div>

      <!-- 11. BRANDED FOOTER -->
      <div style="border-top:2px solid ${primary}; padding-top:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; font-size:9.5px; color:#6B7280;">
        <div>
          <strong style="color:#111827;">${escapeHtml(instituteDisplayName)}</strong>
          ${footerContacts ? ` &nbsp;|&nbsp; ${escapeHtml(footerContacts)}` : ''}
        </div>
        ${
          report.institute?.removeWatermark
            ? ''
            : `<div style="font-weight:700; color:${primary};">Powered by EliteLearnX</div>`
        }
      </div>
    </div>
  `;
}

export function buildMonthlyReportStandaloneHtmlPage(
  report: StudentMonthlyReportData,
  opts: { teacherRemark?: string } = {}
): string {
  const bodyHtml = buildMonthlyReportDocumentHtml(report, {
    teacherRemark: opts.teacherRemark,
    isPrintWindow: true,
  });

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Monthly Report - ${escapeHtml(report.student.name)} (${escapeHtml(report.period.label)})</title>
    <style>
      @page {
        size: A4;
        margin: 8mm;
      }
      * {
        box-sizing: border-box;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
        background: #FFFFFF;
        color: #111827;
        margin: 0;
        padding: 0;
      }
    </style>
  </head>
  <body>
    ${bodyHtml}
  </body>
</html>`;
}
