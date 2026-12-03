import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BookOpen,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  Eye,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Save,
  Send,
  TrendingUp,
} from 'lucide-react';
import {
  buildMonthlyCalendarGridHtml,
  normalizeHexColor,
} from './monthlyReportCharts';
import {
  buildMonthlyReportChartSvgs,
  downloadStudentMonthlyReportPdf,
  printStudentMonthlyReport,
} from './monthlyReportPdf';
import type { StudentMonthlyReportData } from './monthlyReportTypes';

interface StudentMonthlyReportPanelProps {
  instituteId: string;
  studentMemberId?: string;
  canEditRemark: boolean;
  themePrimary?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onOpenFullReport?: (examId: string, studentUserId?: string) => void;
  onRemarkSaved?: () => void;
}

const MONTH_OPTIONS = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];

function getDefaultMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

function shiftMonthKey(monthKey: string, delta: number): string {
  const [yStr, mStr] = monthKey.split('-');
  const d = new Date(Number(yStr), Number(mStr) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthChipLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const idx = Number(mStr) - 1;
  const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${shortMonths[idx] || mStr} ${yStr}`;
}

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(Number(mins || 0)));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

export default function StudentMonthlyReportPanel({
  instituteId,
  studentMemberId,
  canEditRemark,
  themePrimary = '#7C4DEF',
  apiFetch,
  onOpenFullReport,
  onRemarkSaved,
}: StudentMonthlyReportPanelProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(getDefaultMonthKey);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [report, setReport] = useState<StudentMonthlyReportData | null>(null);

  const [remarkDraft, setRemarkDraft] = useState<string>('');
  const [savingRemark, setSavingRemark] = useState<boolean>(false);
  const [remarkFeedback, setRemarkFeedback] = useState<string>('');
  const [pdfExporting, setPdfExporting] = useState<boolean>(false);
  const [pdfFeedback, setPdfFeedback] = useState<string>('');
  const [sendMenuOpen, setSendMenuOpen] = useState<boolean>(false);
  const [sendChannel, setSendChannel] = useState<'default' | 'email' | 'whatsapp' | 'both'>('default');
  const [sendingToParent, setSendingToParent] = useState<boolean>(false);
  const [sendParentError, setSendParentError] = useState<string>('');

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const yrs: number[] = [];
    for (let y = currentYear - 2; y <= currentYear + 1; y++) {
      yrs.push(y);
    }
    return yrs;
  }, [currentYear]);

  const [selectedYearStr, selectedMonthNumStr] = selectedMonth.split('-');

  const fetchReport = useCallback(async () => {
    if (!instituteId) return;
    if (canEditRemark && !studentMemberId) return;

    setLoading(true);
    setErrorMsg('');
    try {
      const params = new URLSearchParams({ month: selectedMonth });
      if (studentMemberId) {
        params.set('studentMemberId', studentMemberId);
      }
      const data = await apiFetch(
        `/api/institute/${instituteId}/reports/student-monthly?${params.toString()}`
      );
      if (data?.success) {
        setReport(data);
        setRemarkDraft(data.student?.teacherRemark || '');
      } else {
        setErrorMsg(data?.error || 'Could not load monthly report.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load monthly report.');
    } finally {
      setLoading(false);
    }
  }, [instituteId, studentMemberId, selectedMonth, canEditRemark, apiFetch]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleSaveRemark = async () => {
    if (!canEditRemark || !studentMemberId) return;
    setSavingRemark(true);
    setRemarkFeedback('');
    try {
      await apiFetch(`/api/institute/${instituteId}/crm/members/${studentMemberId}`, {
        method: 'PATCH',
        body: JSON.stringify({ crmNotes: remarkDraft }),
      });
      setRemarkFeedback('Teacher remark saved & synced to monthly PDF.');
      setReport(prev =>
        prev
          ? {
              ...prev,
              student: { ...prev.student, teacherRemark: remarkDraft },
            }
          : prev
      );
      if (onRemarkSaved) onRemarkSaved();
    } catch (err: any) {
      setRemarkFeedback(err?.message || 'Failed to save remark.');
    } finally {
      setSavingRemark(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!report || pdfExporting) return;
    setPdfFeedback('');
    const result = await downloadStudentMonthlyReportPdf(report, {
      teacherRemark: canEditRemark ? remarkDraft : report.student.teacherRemark,
      onStatusChange: st => {
        setPdfExporting(st.exporting);
        if (st.fallbackPrint) {
          setPdfFeedback('Opened print view so you can save a sharp A4 PDF.');
        }
      },
    });
    if (result.ok && !result.fallbackUsed) {
      setPdfFeedback('Monthly report PDF downloaded successfully.');
    }
  };

  const handlePrint = () => {
    if (!report) return;
    printStudentMonthlyReport(report, {
      teacherRemark: canEditRemark ? remarkDraft : report.student.teacherRemark,
    });
  };

  const handleSendPdfToParent = async () => {
    if (!report || !studentMemberId || sendingToParent) return;
    setSendingToParent(true);
    setPdfFeedback('');
    setSendParentError('');
    try {
      const payload: Record<string, any> = {
        studentMemberId,
        month: selectedMonth,
        teacherRemark: canEditRemark ? remarkDraft : report.student.teacherRemark,
        forceResend: true,
      };
      if (sendChannel !== 'default') {
        payload.channelOverride = sendChannel;
      }
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/send-monthly-pdf`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res?.success) {
        setPdfFeedback(res.message || 'Monthly report PDF dispatched to parent.');
        setSendMenuOpen(false);
      } else {
        setSendParentError(res?.error || 'Could not send Monthly PDF to parent.');
      }
    } catch (err: any) {
      setSendParentError(err?.message || 'Failed to send Monthly PDF to parent.');
    } finally {
      setSendingToParent(false);
    }
  };

  const brandColor = normalizeHexColor(
    report?.institute?.branding?.primaryColor || themePrimary,
    '#7C4DEF'
  );
  const secondaryBrandColor = normalizeHexColor(
    report?.institute?.branding?.secondaryColor,
    '#6337D6'
  );

  const chartSvgs = useMemo(() => {
    if (!report) return null;
    return buildMonthlyReportChartSvgs(report);
  }, [report]);

  const calendarHtml = useMemo(() => {
    if (!report) return '';
    return buildMonthlyCalendarGridHtml(
      report.period.year,
      report.period.monthIndex,
      report.attendance.dailyStatus || {},
      new Set(report.activity.activeDaysInMonth || []),
      brandColor
    );
  }, [report, brandColor]);

  const availableMonths = (report?.period?.availableMonths || []).slice(0, 6);

  return (
    <div className="space-y-4">
      {/* Control Bar: Month Picker + Export Actions */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* Month / Year Picker */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, -1))}
              className="p-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] cursor-pointer text-[#171613] dark:text-white"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <select
              value={selectedMonthNumStr}
              onChange={e => setSelectedMonth(`${selectedYearStr}-${e.target.value}`)}
              aria-label="Select Report Month"
              className="px-2.5 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-xs font-bold text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
            >
              {MONTH_OPTIONS.map(m => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              value={selectedYearStr}
              onChange={e => setSelectedMonth(`${e.target.value}-${selectedMonthNumStr}`)}
              aria-label="Select Report Year"
              className="px-2.5 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-xs font-bold text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
            >
              {yearOptions.map(y => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setSelectedMonth(prev => shiftMonthKey(prev, 1))}
              className="p-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] cursor-pointer text-[#171613] dark:text-white"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={fetchReport}
              disabled={loading}
              className="px-2.5 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#7C4DEF] ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={loading || !report}
              className="px-3 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5 text-[#7C4DEF]" />
              <span>Print</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={loading || !report || pdfExporting}
              className="px-3.5 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
              style={{ backgroundColor: brandColor }}
            >
              {pdfExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{pdfExporting ? 'Generating PDF...' : 'Download Monthly PDF'}</span>
            </button>

            {canEditRemark && studentMemberId && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSendMenuOpen(v => !v)}
                  disabled={loading || !report || sendingToParent}
                  className="px-3 py-1.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {sendingToParent ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: brandColor }} />
                  ) : (
                    <Send className="w-3.5 h-3.5" style={{ color: brandColor }} />
                  )}
                  <span>{sendingToParent ? 'Sending PDF...' : 'Send PDF to Parent'}</span>
                </button>

                {sendMenuOpen && (
                  <div className="absolute right-0 mt-1.5 z-30 w-64 p-3 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#343434] shadow-lg space-y-2.5 text-xs">
                    <div className="font-bold text-[#171613] dark:text-white">
                      Send {formatMonthChipLabel(selectedMonth)} PDF to Parent
                    </div>
                    <select
                      value={sendChannel}
                      onChange={e => setSendChannel(e.target.value as any)}
                      className="w-full px-2.5 py-1.5 rounded-xl bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#363636] text-xs font-semibold"
                    >
                      <option value="default">Use Institute Default</option>
                      <option value="email">Email (PDF Attachment)</option>
                      <option value="whatsapp">WhatsApp (PDF Document)</option>
                      <option value="both">Both Email &amp; WhatsApp</option>
                    </select>
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSendMenuOpen(false)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#625F58] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSendPdfToParent}
                        disabled={sendingToParent}
                        style={{ backgroundColor: brandColor }}
                        className="px-3 py-1 rounded-lg text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                      >
                        {sendingToParent ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                        <span>Send Now</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Active Months Quick Chips */}
        {availableMonths.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap pt-1 border-t border-[#F0EAE2] dark:border-[#2C2C2C]">
            <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95] mr-1">
              Quick Months:
            </span>
            {availableMonths.map(mk => {
              const active = mk === selectedMonth;
              return (
                <button
                  key={mk}
                  type="button"
                  onClick={() => setSelectedMonth(mk)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                    active
                      ? 'text-white border-transparent'
                      : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#D5D1C8] hover:border-[#7C4DEF]'
                  }`}
                  style={active ? { backgroundColor: brandColor } : undefined}
                >
                  {formatMonthChipLabel(mk)}
                </button>
              );
            })}
          </div>
        )}

        {pdfFeedback && (
          <div className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{pdfFeedback}</span>
          </div>
        )}
        {sendParentError && (
          <div className="px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sendParentError}</span>
          </div>
        )}
      </div>

      {/* Loading / Error States */}
      {loading && !report ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-xs text-[#625F58]">
          <Loader2 className="w-6 h-6 animate-spin text-[#7C4DEF]" />
          <span>Compiling monthly report charts &amp; analytics...</span>
        </div>
      ) : errorMsg ? (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      ) : report && chartSvgs ? (
        <div className="space-y-4">
          {/* Branded Header Preview Card */}
          <div className="rounded-2xl overflow-hidden border border-[#E5DACE] dark:border-[#2E2E2E] bg-white dark:bg-[#1E1E1E]">
            <div
              className="px-4 sm:px-5 py-4 text-white flex flex-wrap items-center justify-between gap-3"
              style={{
                background: `linear-gradient(135deg, ${brandColor}, ${secondaryBrandColor})`,
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                {report.institute.branding?.logoUrl ? (
                  <img
                    src={report.institute.branding.logoUrl}
                    alt={report.institute.branding.instituteName || report.institute.name}
                    className="w-11 h-11 rounded-xl object-contain bg-white p-1 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white/20 border border-white/30 flex items-center justify-center font-extrabold text-lg shrink-0">
                    {(report.institute.branding?.instituteName || report.institute.name || 'I')[0]}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-extrabold truncate">
                    {report.institute.branding?.instituteName || report.institute.name}
                  </h3>
                  <p className="text-[11px] text-white/85 truncate">
                    {report.institute.branding?.tagline || 'Monthly Student Performance Report'}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold uppercase tracking-wider">
                  Monthly Report
                </span>
                <p className="text-sm font-extrabold mt-1">{report.period.label}</p>
              </div>
            </div>

            {/* Student Detail Strip (NO Parent Details) */}
            <div className="px-4 sm:px-5 py-3 bg-[#FCF8F5] dark:bg-[#242424] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-extrabold text-[#171613] dark:text-white">
                    {report.student.name}
                  </span>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/25 text-[#6337D6] dark:text-[#C3B1FF]">
                    {report.student.loginId}
                  </span>
                  {report.student.rollNumber && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-[#F0EFEC] dark:bg-[#333333] text-[#625F58] dark:text-[#D5D1C8]">
                      Roll: {report.student.rollNumber}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Batch:{' '}
                  <strong className="text-[#171613] dark:text-white">
                    {report.student.batches.length > 0
                      ? report.student.batches.map(b => b.name).join(', ')
                      : 'Not Assigned'}
                  </strong>
                  {report.student.email ? ` • ${report.student.email}` : ''}
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838]">
                {report.activity.totalXpMonth} XP this month
              </span>
            </div>
          </div>

          {/* 4 KPI Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                Attendance %
              </span>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                {report.attendance.summary.attendancePercent}%
              </p>
              <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                {report.attendance.summary.presentCount}/{report.attendance.summary.totalSessions} classes
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                Avg Test Score
              </span>
              <p className="text-xl font-black text-[#7C4DEF] dark:text-[#C3B1FF] mt-0.5">
                {report.tests.summary.avgPercentage}%
              </p>
              <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                {report.tests.summary.totalTests} tests • Best {report.tests.summary.bestPercentage}%
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                Notes Completed
              </span>
              <p className="text-xl font-black text-blue-600 dark:text-blue-400 mt-0.5">
                {report.notesCompletion.summary.completionPercent}%
              </p>
              <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                {report.notesCompletion.summary.completedCount}/{report.notesCompletion.summary.totalAssigned} materials
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                Portal Activity
              </span>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-0.5">
                {report.activity.activeDaysCountInMonth}d
              </p>
              <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                {formatDurationMinutes(report.activity.avgDailyPortalMinutes)} avg/day
              </p>
            </div>
          </div>

          {/* 3 Pie / Donut Charts */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col items-center">
              <h4 className="text-xs font-bold mb-2">Attendance Pie Chart</h4>
              <div
                className="bg-white rounded-xl p-1"
                dangerouslySetInnerHTML={{ __html: chartSvgs.attendanceDonutSvg }}
              />
              <div className="flex flex-wrap justify-center gap-2.5 text-[10px] mt-2 text-[#625F58] dark:text-[#A19D95]">
                <span><strong className="text-emerald-500">●</strong> Present ({report.attendance.summary.presentCount})</span>
                <span><strong className="text-rose-500">●</strong> Absent ({report.attendance.summary.absentCount})</span>
                {report.attendance.summary.flaggedCount > 0 && (
                  <span><strong className="text-amber-500">●</strong> Flagged ({report.attendance.summary.flaggedCount})</span>
                )}
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col items-center">
              <h4 className="text-xs font-bold mb-2">Test Accuracy Pie Chart</h4>
              <div
                className="bg-white rounded-xl p-1"
                dangerouslySetInnerHTML={{ __html: chartSvgs.accuracyDonutSvg }}
              />
              <div className="flex flex-wrap justify-center gap-2.5 text-[10px] mt-2 text-[#625F58] dark:text-[#A19D95]">
                <span><strong className="text-emerald-500">●</strong> Correct ({report.tests.summary.totalCorrect})</span>
                <span><strong className="text-rose-500">●</strong> Wrong ({report.tests.summary.totalIncorrect})</span>
                <span><strong className="text-gray-400">●</strong> Skip ({report.tests.summary.totalUnanswered})</span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col items-center">
              <h4 className="text-xs font-bold mb-2">Notes Completion Pie</h4>
              <div
                className="bg-white rounded-xl p-1"
                dangerouslySetInnerHTML={{ __html: chartSvgs.notesDonutSvg }}
              />
              <div className="flex flex-wrap justify-center gap-2.5 text-[10px] mt-2 text-[#625F58] dark:text-[#A19D95]">
                <span><strong className="text-emerald-500">●</strong> Done ({report.notesCompletion.summary.completedCount})</span>
                <span><strong className="text-amber-500">●</strong> In Prog ({report.notesCompletion.summary.inProgressCount})</span>
                <span><strong className="text-slate-400">●</strong> Pending ({report.notesCompletion.summary.notStartedCount})</span>
              </div>
            </div>
          </div>

          {/* Test Trend Line Graph & Weekly Portal Activity Bar Chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-7 p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#7C4DEF]" />
                  <span>Test Score Trend Graph</span>
                </h4>
                <span className="text-[10px] font-bold text-[#7C4DEF]">
                  {report.tests.summary.releasedCount} Evaluated
                </span>
              </div>
              <div
                className="bg-white rounded-xl overflow-hidden [&>svg]:w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: chartSvgs.testTrendSvg }}
              />
            </div>

            <div className="lg:col-span-5 p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#7C4DEF]" />
                  <span>Weekly Portal Activity</span>
                </h4>
                <span className="text-[10px] text-[#625F58]">
                  ~{formatDurationMinutes(report.activity.estimatedMonthPortalMinutes)} est.
                </span>
              </div>
              <div
                className="bg-white rounded-xl overflow-hidden [&>svg]:w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: chartSvgs.weeklyActivitySvg }}
              />
            </div>
          </div>

          {/* Subject-wise Bar Charts */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <h4 className="text-xs font-bold mb-2">Subject-Wise Test Score %</h4>
              <div
                className="bg-white rounded-xl overflow-hidden [&>svg]:w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: chartSvgs.subjectScoresSvg }}
              />
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
              <h4 className="text-xs font-bold mb-2">Subject-Wise Attendance %</h4>
              <div
                className="bg-white rounded-xl overflow-hidden [&>svg]:w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: chartSvgs.subjectAttendanceSvg }}
              />
            </div>
          </div>

          {/* Monthly Attendance Calendar Grid */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
            <div className="flex items-center justify-between mb-2.5">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <CalendarIcon className="w-3.5 h-3.5 text-[#7C4DEF]" />
                <span>Attendance &amp; Activity Calendar ({report.period.label})</span>
              </h4>
              <span className="text-[10px] font-semibold text-[#625F58]">
                {report.activity.activeDaysCountInMonth} Active Day(s)
              </span>
            </div>
            <div
              className="bg-white rounded-xl p-2"
              dangerouslySetInnerHTML={{ __html: calendarHtml }}
            />
          </div>

          {/* Monthly Tests Table & Weak Topics */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <ClipboardList className="w-3.5 h-3.5 text-[#7C4DEF]" />
                <span>Monthly Tests ({report.tests.items.length})</span>
              </h4>
              <span className="text-[10px] font-semibold text-[#625F58]">
                {report.tests.summary.totalExamMinutes}m total test time
              </span>
            </div>

            {report.tests.items.length === 0 ? (
              <p className="text-xs text-[#625F58] py-4 text-center">
                No tests recorded in {report.period.label}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-[#E5DACE] dark:border-[#2E2E2E] text-[10px] uppercase text-[#625F58] dark:text-[#A19D95]">
                      <th className="py-2 px-2 text-left">Date</th>
                      <th className="py-2 px-2 text-left">Test</th>
                      <th className="py-2 px-2 text-left">Subject</th>
                      <th className="py-2 px-2 text-center">Marks</th>
                      <th className="py-2 px-2 text-center">Score %</th>
                      <th className="py-2 px-2 text-center">Rank</th>
                      {onOpenFullReport && <th className="py-2 px-2 text-right">Solutions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {report.tests.items.map(t => (
                      <tr
                        key={t.attemptId}
                        className="border-b border-[#F0EAE2] dark:border-[#2A2A2A] last:border-b-0"
                      >
                        <td className="py-2 px-2 text-[#625F58] whitespace-nowrap">{t.date || '-'}</td>
                        <td className="py-2 px-2 font-bold text-[#171613] dark:text-white">
                          {t.examTitle}
                        </td>
                        <td className="py-2 px-2 text-[#625F58]">{t.subject}</td>
                        <td className="py-2 px-2 text-center font-semibold">
                          {t.resultsReleased ? `${t.marksObtained ?? 0}/${t.totalMarks}` : 'Pending'}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#F4EEFF] dark:bg-[#7C4DEF]/20 text-[#6337D6] dark:text-[#C3B1FF]">
                            {t.resultsReleased && t.percentage !== null ? `${t.percentage}%` : 'Locked'}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-center font-bold text-[#7C4DEF]">
                          {t.rank ? `#${t.rank}/${t.totalParticipants}` : '-'}
                        </td>
                        {onOpenFullReport && (
                          <td className="py-2 px-2 text-right">
                            {t.resultsReleased ? (
                              <button
                                type="button"
                                onClick={() => onOpenFullReport(t.examId, report.student.userId)}
                                className="px-2 py-1 rounded-lg bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Eye className="w-3 h-3 text-[#7C4DEF]" />
                                <span>View</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-[#625F58]">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {report.tests.weakTopics.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60">
                <span className="text-[10px] font-extrabold uppercase text-amber-800 dark:text-amber-300 block mb-1.5">
                  Weak Topics to Focus On
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {report.tests.weakTopics.map(wt => (
                    <span
                      key={wt.topic}
                      className="px-2.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 text-[10px] font-bold"
                    >
                      {wt.topic} ({wt.count})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Notes & Study Material Completion List */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-[#7C4DEF]" />
                <span>Notes &amp; Material Completion</span>
              </h4>
              <span className="text-[11px] font-bold text-[#7C4DEF]">
                {report.notesCompletion.summary.completedCount}/{report.notesCompletion.summary.totalAssigned} Completed
              </span>
            </div>

            {report.notesCompletion.items.length === 0 ? (
              <p className="text-xs text-[#625F58] py-3 text-center">
                No study materials assigned for this period.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {report.notesCompletion.items.map(item => (
                  <div
                    key={item.assignmentId}
                    className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold truncate">{item.title}</p>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                        {item.subject} • {item.contentType.replace('_', ' ')}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                        item.completionStatus === 'completed'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : item.completionStatus === 'in_progress'
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {item.completionStatus.replace('_', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Teacher Remark Card (Editable for Admin/Teacher, Read-only for Student) */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#7C4DEF]" />
                <span>Teacher / Faculty Remark</span>
              </h4>
              {canEditRemark && (
                <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                  Included directly in the Monthly PDF
                </span>
              )}
            </div>

            {canEditRemark ? (
              <div className="space-y-2">
                <textarea
                  value={remarkDraft}
                  onChange={e => {
                    setRemarkDraft(e.target.value);
                    if (remarkFeedback) setRemarkFeedback('');
                  }}
                  rows={3}
                  placeholder="Write monthly performance feedback, strengths, or next-month goals for this student..."
                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#242424] px-3 py-2 text-xs text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                />
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                    {remarkFeedback}
                  </span>
                  <button
                    type="button"
                    onClick={handleSaveRemark}
                    disabled={savingRemark}
                    className="px-3.5 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingRemark ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    <span>{savingRemark ? 'Saving...' : 'Save Remark'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs text-[#171613] dark:text-[#F3F1EC] whitespace-pre-wrap">
                {(report.student.teacherRemark || '').trim() ||
                  'No additional teacher remark recorded for this month yet.'}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
