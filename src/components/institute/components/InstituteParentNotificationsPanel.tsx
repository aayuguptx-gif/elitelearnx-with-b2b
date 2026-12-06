import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Mail,
  MessageCircle,
  FileText,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Send,
  RefreshCw,
  ChevronDown,
  Shield,
  Users,
  Sparkles,
} from 'lucide-react';
import { hexToRgba } from '../../../utils/brandTheme';

type ChannelOption = 'off' | 'email' | 'whatsapp' | 'both';
type EventType = 'daily_digest' | 'instant_absent' | 'test_report' | 'monthly_pdf' | 'test_preview';

interface ParentNotificationSettingsState {
  enabled: boolean;
  fallbackToEmail: boolean;
  dailyDigest: { channel: ChannelOption; sendHourIst: number };
  instantAbsent: { channel: ChannelOption };
  testReport: {
    channel: ChannelOption;
    autoSendOnSubmit: boolean;
    autoSendOnRelease: boolean;
  };
  monthlyReportPdf: {
    channel: ChannelOption;
    sendDayOfMonth: number;
    sendHourIst: number;
  };
  emailSenderName?: string;
  replyToEmail?: string;
  whatsappByok?: {
    phoneNumberId?: string;
    accessToken?: string;
    hasAccessToken?: boolean;
    dailyTemplateName?: string;
    absentTemplateName?: string;
    testTemplateName?: string;
    monthlyPdfTemplateName?: string;
    languageCode?: string;
  };
}

interface NotificationLogItem {
  id: string;
  studentName: string;
  channel: 'email' | 'whatsapp';
  eventType: EventType;
  referenceKey: string;
  recipient: string;
  status: 'sent' | 'simulated' | 'failed' | 'skipped';
  subjectOrSummary: string;
  attachmentFileName?: string;
  errorMessage?: string;
  createdAt: string;
}

const CHANNEL_CHOICES: Array<{ id: ChannelOption; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'email', label: 'Email' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'both', label: 'Both' },
];

const HOUR_OPTIONS = Array.from({ length: 17 }, (_, i) => {
  const hr = i + 6; // 6 AM to 10 PM IST
  const ampm = hr >= 12 ? 'PM' : 'AM';
  const h12 = hr > 12 ? hr - 12 : hr;
  return { value: hr, label: `${h12}:00 ${ampm} IST` };
});

function getDefaultPrevMonthKey(): string {
  const now = new Date();
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
}

export default function InstituteParentNotificationsPanel({
  instituteId,
  themePrimary = '#7C4DEF',
  apiFetch,
}: {
  instituteId: string;
  themePrimary?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [settings, setSettings] = useState<ParentNotificationSettingsState>({
    enabled: false,
    fallbackToEmail: true,
    dailyDigest: { channel: 'email', sendHourIst: 19 },
    instantAbsent: { channel: 'whatsapp' },
    testReport: { channel: 'both', autoSendOnSubmit: false, autoSendOnRelease: true },
    monthlyReportPdf: { channel: 'both', sendDayOfMonth: 2, sendHourIst: 9 },
    emailSenderName: '',
    replyToEmail: '',
    whatsappByok: { languageCode: 'en' },
  });

  const [providers, setProviders] = useState<{
    emailConfigured: boolean;
    whatsappConfigured: boolean;
    whatsappSource?: string;
    pdfEngine?: { ready: boolean; mode: string };
  }>({ emailConfigured: false, whatsappConfigured: false });

  const [coverage, setCoverage] = useState({
    totalActiveStudents: 0,
    withParentEmail: 0,
    withParentWhatsapp: 0,
    withAnyContact: 0,
    missingBoth: 0,
  });

  const [logs, setLogs] = useState<NotificationLogItem[]>([]);
  const [logEventFilter, setLogEventFilter] = useState<string>('all');
  const [logStatusFilter, setLogStatusFilter] = useState<string>('all');
  const [refreshingLogs, setRefreshingLogs] = useState(false);

  const [showByok, setShowByok] = useState(false);
  const [waFieldsEditable, setWaFieldsEditable] = useState(false);
  const [previewEvent, setPreviewEvent] = useState<EventType>('daily_digest');
  const [previewChannel, setPreviewChannel] = useState<'email' | 'whatsapp' | 'both'>('email');
  const [previewEmail, setPreviewEmail] = useState('');
  const [previewPhone, setPreviewPhone] = useState('');
  const [sendingPreview, setSendingPreview] = useState(false);

  const [runningDaily, setRunningDaily] = useState(false);
  const [runningMonthly, setRunningMonthly] = useState(false);
  const [batchMonthKey, setBatchMonthKey] = useState<string>(getDefaultPrevMonthKey);

  const loadSettings = useCallback(async () => {
    if (!instituteId) return;
    setLoading(true);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/settings`);
      if (res?.success) {
        if (res.settings) setSettings(res.settings);
        if (res.providers) setProviders(res.providers);
        if (res.coverage) setCoverage(res.coverage);
        if (Array.isArray(res.recentLogs)) setLogs(res.recentLogs);
      }
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Failed to load parent notification settings.' });
    } finally {
      setLoading(false);
    }
  }, [instituteId, apiFetch]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const refreshLogs = async (eventFilter = logEventFilter, statusFilter = logStatusFilter) => {
    if (!instituteId) return;
    setRefreshingLogs(true);
    try {
      const qs = new URLSearchParams({ limit: '60' });
      if (eventFilter !== 'all') qs.set('eventType', eventFilter);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/logs?${qs.toString()}`);
      if (res?.success && Array.isArray(res.logs)) {
        setLogs(res.logs);
      }
    } catch (_) {} finally {
      setRefreshingLogs(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/settings`, {
        method: 'PUT',
        body: JSON.stringify(settings),
      });
      if (res?.settings) setSettings(res.settings);
      if (res?.providers) setProviders(res.providers);
      setFeedback({ kind: 'success', text: res?.message || 'Parent notification preferences saved.' });
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Could not save notification settings.' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (nextEnabled: boolean) => {
    const nextSettings = { ...settings, enabled: nextEnabled };
    setSettings(nextSettings);
    setSaving(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/settings`, {
        method: 'PUT',
        body: JSON.stringify(nextSettings),
      });
      if (res?.settings) setSettings(res.settings);
      if (res?.providers) setProviders(res.providers);
      setFeedback({
        kind: 'success',
        text: nextEnabled
          ? 'Parent notifications turned ON — automatic & event-based alerts are active.'
          : 'Parent notifications turned OFF — all automatic & scheduled alerts are paused.',
      });
    } catch (err: any) {
      setSettings(settings);
      setFeedback({ kind: 'error', text: err?.message || 'Could not update parent notifications status.' });
    } finally {
      setSaving(false);
    }
  };

  const handleSendDailyNow = async () => {
    setRunningDaily(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/send-daily-now`, {
        method: 'POST',
        body: JSON.stringify({ channelOverride: settings.dailyDigest.channel }),
      });
      const s = res?.summary;
      setFeedback({
        kind: 'success',
        text:
          res?.message +
          (s ? ` (Sent: ${s.sent}, Preview: ${s.simulated}, Skipped: ${s.skipped}, Failed: ${s.failed})` : ''),
      });
      await refreshLogs();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Failed to run daily digest.' });
    } finally {
      setRunningDaily(false);
    }
  };

  const handleSendMonthlyBatch = async () => {
    setRunningMonthly(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/send-monthly-pdf`, {
        method: 'POST',
        body: JSON.stringify({
          month: batchMonthKey,
          channelOverride: settings.monthlyReportPdf.channel,
        }),
      });
      const s = res?.summary;
      setFeedback({
        kind: 'success',
        text:
          res?.message +
          (s ? ` (Sent: ${s.sent}, Preview: ${s.simulated}, Skipped: ${s.skipped}, Failed: ${s.failed})` : ''),
      });
      await refreshLogs();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Failed to send Monthly PDFs.' });
    } finally {
      setRunningMonthly(false);
    }
  };

  const handleSendPreview = async () => {
    setSendingPreview(true);
    setFeedback(null);
    try {
      const res = await apiFetch(`/api/institute/${instituteId}/notifications/test-preview`, {
        method: 'POST',
        body: JSON.stringify({
          eventType: previewEvent,
          channel: previewChannel,
          email: previewEmail || undefined,
          phone: previewPhone || undefined,
          month: batchMonthKey,
        }),
      });
      setFeedback({ kind: 'success', text: res?.message || 'Preview processed.' });
      await refreshLogs();
    } catch (err: any) {
      setFeedback({ kind: 'error', text: err?.message || 'Preview send failed.' });
    } finally {
      setSendingPreview(false);
    }
  };

  const renderChannelSelector = (
    value: ChannelOption,
    onSelect: (ch: ChannelOption) => void
  ) => (
    <div className="inline-flex rounded-xl border border-[#E5DACE] dark:border-[#363636] bg-[#FAF7F2] dark:bg-[#191919] p-0.5 flex-wrap">
      {CHANNEL_CHOICES.map(ch => {
        const active = value === ch.id;
        return (
          <button
            key={ch.id}
            type="button"
            onClick={() => onSelect(ch.id)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
              active
                ? 'text-white shadow-xs'
                : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
            }`}
            style={active ? { backgroundColor: ch.id === 'off' ? '#6B7280' : themePrimary } : {}}
          >
            {ch.label}
          </button>
        );
      })}
    </div>
  );

  if (loading) {
    return (
      <div className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-center gap-2 text-xs text-[#625F58] dark:text-[#A19D95]">
        <Loader2 className="w-4 h-4 animate-spin" style={{ color: themePrimary }} />
        <span>Loading Parent Alerts &amp; Automated Monthly PDF configuration...</span>
      </div>
    );
  }

  return (
    <section className="rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] p-4 sm:p-6 space-y-5 shadow-xs">
      {/* Header + Master Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F0E8DD] dark:border-[#2C2C2C]">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: hexToRgba(themePrimary, 0.12) }}
          >
            <BellRing className="w-5 h-5" style={{ color: themePrimary }} />
          </div>
          <div>
            <h3 className="text-base font-black text-[#171613] dark:text-white">
              Parent Notifications &amp; Automated Reports
            </h3>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">
              Choose Email, WhatsApp, or Both for daily attendance, test scores, instant absent alerts, and CRM Monthly Report PDFs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <button
            type="button"
            role="switch"
            aria-checked={settings.enabled}
            disabled={saving}
            onClick={() => handleToggleEnabled(!settings.enabled)}
            className={`inline-flex items-center gap-2.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer transition-all disabled:opacity-60 ${
              settings.enabled
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                : 'bg-[#FAF7F2] dark:bg-[#242424] border-[#E5DACE] dark:border-[#363636] text-[#625F58] dark:text-[#A19D95]'
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                settings.enabled ? 'bg-emerald-600' : 'bg-[#CFC8BC] dark:bg-[#4A4A4A]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                  settings.enabled ? 'translate-x-4.5' : 'translate-x-1'
                }`}
              />
            </span>
            <span>{settings.enabled ? 'Send Notifications: ON' : 'Send Notifications: OFF'}</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            style={{ backgroundColor: themePrimary }}
            className="px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs disabled:opacity-60"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save Rules'}</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.kind === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="underline text-[11px] cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Provider Readiness & Parent Contact Coverage */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-[#FAF7F2] dark:bg-[#181818] border border-[#EDE6DC] dark:border-[#2C2C2C] flex flex-wrap items-center gap-2 text-[11px]">
          <span className="font-bold text-[#625F58] dark:text-[#A19D95] mr-1">Channels:</span>
          <span
            className={`px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
              providers.emailConfigured
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <Mail className="w-3 h-3" />
            Email: {providers.emailConfigured ? 'Live (Resend)' : 'Preview Mode'}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
              providers.whatsappConfigured
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            <MessageCircle className="w-3 h-3" />
            WhatsApp: {providers.whatsappConfigured ? `Live (${providers.whatsappSource === 'byok' ? 'BYOK' : 'Cloud'})` : 'Preview Mode'}
          </span>
          <span
            className={`px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
              providers.pdfEngine?.ready
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                : 'bg-gray-200 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
            }`}
          >
            <FileText className="w-3 h-3" />
            CRM PDF: {providers.pdfEngine?.mode || 'auto'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#FAF7F2] dark:bg-[#181818] border border-[#EDE6DC] dark:border-[#2C2C2C] flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="inline-flex items-center gap-1.5 font-bold text-[#171613] dark:text-white">
            <Users className="w-3.5 h-3.5" style={{ color: themePrimary }} />
            Parent Contacts ({coverage.totalActiveStudents} Students):
          </span>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#343434] font-semibold">
              Email: <strong>{coverage.withParentEmail}</strong>
            </span>
            <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#343434] font-semibold">
              WhatsApp: <strong>{coverage.withParentWhatsapp}</strong>
            </span>
            {coverage.missingBoth > 0 && (
              <span className="text-amber-700 dark:text-amber-300 font-bold">
                {coverage.missingBoth} missing both
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Fallback Option */}
      <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#232323] border border-[#EDE6DC] dark:border-[#303030] cursor-pointer text-xs">
        <span>
          <strong className="text-[#171613] dark:text-white">Smart Email Fallback:</strong>{' '}
          <span className="text-[#625F58] dark:text-[#A19D95]">
            If a parent&apos;s WhatsApp number is missing or fails delivery, automatically send via Email instead.
          </span>
        </span>
        <input
          type="checkbox"
          checked={settings.fallbackToEmail}
          onChange={e => setSettings(prev => ({ ...prev, fallbackToEmail: e.target.checked }))}
          className="w-4 h-4 accent-emerald-600 shrink-0 cursor-pointer"
        />
      </label>

      {!settings.enabled && (
        <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300 text-xs font-semibold flex items-center justify-between gap-2 flex-wrap">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Parent notifications are currently OFF — automatic Daily, Absent, Test, and Monthly PDF alerts are paused.</span>
          </span>
          <button
            type="button"
            onClick={() => handleToggleEnabled(true)}
            disabled={saving}
            className="px-3 py-1 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold cursor-pointer"
          >
            Turn ON Now
          </button>
        </div>
      )}

      {/* 4 Notification Rule Cards */}
      <div className={`grid grid-cols-1 lg:grid-cols-2 gap-3.5 transition-opacity ${settings.enabled ? '' : 'opacity-65'}`}>
        {/* Rule 1: Daily Digest */}
        <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#323232] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-[#171613] dark:text-white flex items-center gap-1.5">
                <CalendarClock className="w-4 h-4" style={{ color: themePrimary }} />
                Daily Attendance &amp; Test Digest
              </h4>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                Sends 1 combined evening update of today&apos;s classes &amp; test scores (skips holidays).
              </p>
            </div>
            {renderChannelSelector(settings.dailyDigest.channel, ch =>
              setSettings(prev => ({ ...prev, dailyDigest: { ...prev.dailyDigest, channel: ch } }))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE4D8] dark:border-[#2F2F2F]">
            <label className="flex items-center gap-2 text-[11px] font-semibold text-[#4A4741] dark:text-[#CFCAC0]">
              <span>Schedule:</span>
              <select
                value={settings.dailyDigest.sendHourIst}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    dailyDigest: { ...prev.dailyDigest, sendHourIst: Number(e.target.value) },
                  }))
                }
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#191919] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold"
              >
                {HOUR_OPTIONS.map(h => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={handleSendDailyNow}
              disabled={runningDaily}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold text-[#171613] dark:text-white hover:bg-[#F5EFE6] dark:hover:bg-[#2A2A2A] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {runningDaily ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" style={{ color: themePrimary }} />}
              <span>{runningDaily ? 'Sending...' : "Send Today's Digest"}</span>
            </button>
          </div>
        </div>

        {/* Rule 2: Instant Absent Alert */}
        <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#323232] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-[#171613] dark:text-white flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-rose-500" />
                Instant Absent Alert
              </h4>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                Immediately notifies parents of absent students as soon as faculty ends an attendance session.
              </p>
            </div>
            {renderChannelSelector(settings.instantAbsent.channel, ch =>
              setSettings(prev => ({ ...prev, instantAbsent: { channel: ch } }))
            )}
          </div>
          <p className="text-[11px] text-[#7D786F] dark:text-[#9A958B] pt-2 border-t border-[#ECE4D8] dark:border-[#2F2F2F]">
            Triggered automatically when live QR/Biometric session ends. Duplicate alerts per session are prevented.
          </p>
        </div>

        {/* Rule 3: Instant Test Report */}
        <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#323232] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-[#171613] dark:text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" style={{ color: themePrimary }} />
                Test Scorecard Alert
              </h4>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                Sends marks, percentage, accuracy &amp; batch rank directly to parents when results are released.
              </p>
            </div>
            {renderChannelSelector(settings.testReport.channel, ch =>
              setSettings(prev => ({ ...prev, testReport: { ...prev.testReport, channel: ch } }))
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-[#ECE4D8] dark:border-[#2F2F2F] text-[11px] font-semibold text-[#4A4741] dark:text-[#CFCAC0]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.testReport.autoSendOnRelease}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    testReport: { ...prev.testReport, autoSendOnRelease: e.target.checked },
                  }))
                }
                className="accent-emerald-600 cursor-pointer"
              />
              <span>Auto-send when results released</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.testReport.autoSendOnSubmit}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    testReport: { ...prev.testReport, autoSendOnSubmit: e.target.checked },
                  }))
                }
                className="accent-emerald-600 cursor-pointer"
              />
              <span>Auto-send on immediate submit</span>
            </label>
          </div>
        </div>

        {/* Rule 4: Automatic Monthly CRM Report PDF */}
        <div className="p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#323232] space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-[#171613] dark:text-white flex items-center gap-1.5">
                <FileText className="w-4 h-4" style={{ color: themePrimary }} />
                Automatic Monthly CRM Report PDF
              </h4>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] mt-0.5">
                Automatically renders your branded CRM Monthly Report A4 PDF (charts, calendar &amp; remarks) and delivers via Email/WhatsApp.
              </p>
            </div>
            {renderChannelSelector(settings.monthlyReportPdf.channel, ch =>
              setSettings(prev => ({ ...prev, monthlyReportPdf: { ...prev.monthlyReportPdf, channel: ch } }))
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECE4D8] dark:border-[#2F2F2F]">
            <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold">
              <span>Day:</span>
              <select
                value={settings.monthlyReportPdf.sendDayOfMonth}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    monthlyReportPdf: { ...prev.monthlyReportPdf, sendDayOfMonth: Number(e.target.value) },
                  }))
                }
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#191919] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold"
              >
                {[1, 2, 3, 4, 5, 10, 15].map(d => (
                  <option key={d} value={d}>
                    {d}{d === 1 ? 'st' : d === 2 ? 'nd' : d === 3 ? 'rd' : 'th'} of month
                  </option>
                ))}
              </select>
              <select
                value={settings.monthlyReportPdf.sendHourIst}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    monthlyReportPdf: { ...prev.monthlyReportPdf, sendHourIst: Number(e.target.value) },
                  }))
                }
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#191919] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold"
              >
                {HOUR_OPTIONS.map(h => (
                  <option key={h.value} value={h.value}>
                    {h.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="month"
                value={batchMonthKey}
                onChange={e => setBatchMonthKey(e.target.value)}
                className="px-2 py-1 rounded-lg bg-white dark:bg-[#191919] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold"
              />
              <button
                type="button"
                onClick={handleSendMonthlyBatch}
                disabled={runningMonthly}
                className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#383838] text-[11px] font-bold text-[#171613] dark:text-white hover:bg-[#F5EFE6] dark:hover:bg-[#2A2A2A] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {runningMonthly ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" style={{ color: themePrimary }} />}
                <span>{runningMonthly ? 'Generating PDFs...' : 'Send Batch PDFs'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Send Test Preview Box */}
      <div className="p-4 rounded-2xl bg-[#FAF7F2] dark:bg-[#181818] border border-[#EDE6DC] dark:border-[#2C2C2C] space-y-3">
        <div className="text-xs font-black text-[#171613] dark:text-white flex items-center gap-1.5">
          <Send className="w-3.5 h-3.5" style={{ color: themePrimary }} />
          Send Sample / Live Test Preview
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <select
            value={previewEvent}
            onChange={e => setPreviewEvent(e.target.value as EventType)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#222222] border border-[#E5DACE] dark:border-[#343434] text-xs font-semibold"
          >
            <option value="daily_digest">Daily Digest</option>
            <option value="instant_absent">Instant Absent Alert</option>
            <option value="test_report">Test Report Alert</option>
            <option value="monthly_pdf">Monthly CRM Report PDF</option>
          </select>

          <select
            value={previewChannel}
            onChange={e => setPreviewChannel(e.target.value as any)}
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#222222] border border-[#E5DACE] dark:border-[#343434] text-xs font-semibold"
          >
            <option value="email">Via Email</option>
            <option value="whatsapp">Via WhatsApp</option>
            <option value="both">Via Both</option>
          </select>

          <input
            type="email"
            value={previewEmail}
            onChange={e => setPreviewEmail(e.target.value)}
            placeholder="Test email (default: institute email)"
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#222222] border border-[#E5DACE] dark:border-[#343434] text-xs"
          />

          <input
            type="tel"
            value={previewPhone}
            onChange={e => setPreviewPhone(e.target.value)}
            placeholder="Test WhatsApp (+91...)"
            className="px-3 py-2 rounded-xl bg-white dark:bg-[#222222] border border-[#E5DACE] dark:border-[#343434] text-xs"
          />

          <button
            type="button"
            onClick={handleSendPreview}
            disabled={sendingPreview}
            style={{ backgroundColor: themePrimary }}
            className="px-4 py-2 rounded-xl text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {sendingPreview ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{sendingPreview ? 'Sending...' : 'Send Preview'}</span>
          </button>
        </div>
      </div>

      {/* Optional Email Sender & WhatsApp BYOK Settings */}
      <div className="rounded-xl border border-[#EDE6DC] dark:border-[#2C2C2C] overflow-hidden">
        <button
          type="button"
          onClick={() => setShowByok(v => !v)}
          className="w-full px-4 py-2.5 bg-[#FAF7F2] dark:bg-[#191919] flex items-center justify-between text-xs font-bold text-[#171613] dark:text-white cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Shield className="w-3.5 h-3.5" style={{ color: themePrimary }} />
            Custom Email Sender &amp; Official WhatsApp Cloud API (Optional BYOK)
          </span>
          <ChevronDown className={`w-4 h-4 transition-transform ${showByok ? 'rotate-180' : ''}`} />
        </button>

        {showByok && (
          <div className="p-4 bg-white dark:bg-[#1E1E1E] border-t border-[#EDE6DC] dark:border-[#2C2C2C] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Email Sender Name</label>
              <input
                type="text"
                name="email_sender_display_name"
                autoComplete="off"
                data-lpignore="true"
                data-form-type="other"
                value={settings.emailSenderName || ''}
                onChange={e => setSettings(prev => ({ ...prev, emailSenderName: e.target.value }))}
                placeholder="e.g., Allen Career Desk"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Reply-To Email</label>
              <input
                type="email"
                name="email_reply_to_custom"
                autoComplete="off"
                data-lpignore="true"
                data-form-type="other"
                value={settings.replyToEmail || ''}
                onChange={e => setSettings(prev => ({ ...prev, replyToEmail: e.target.value }))}
                placeholder="support@institute.com"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Meta Phone Number ID</label>
              <input
                type="text"
                name="wa_meta_phone_number_id"
                autoComplete="off"
                data-lpignore="true"
                data-form-type="other"
                readOnly={!waFieldsEditable}
                onFocus={() => setWaFieldsEditable(true)}
                onPointerDown={() => setWaFieldsEditable(true)}
                value={settings.whatsappByok?.phoneNumberId || ''}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    whatsappByok: { ...(prev.whatsappByok || {}), phoneNumberId: e.target.value },
                  }))
                }
                placeholder="Leave blank to use platform key"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Meta Permanent Access Token</label>
              <input
                type="password"
                name="wa_meta_access_token"
                autoComplete="new-password"
                data-lpignore="true"
                data-form-type="other"
                readOnly={!waFieldsEditable}
                onFocus={() => setWaFieldsEditable(true)}
                onPointerDown={() => setWaFieldsEditable(true)}
                value={settings.whatsappByok?.accessToken || ''}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    whatsappByok: { ...(prev.whatsappByok || {}), accessToken: e.target.value },
                  }))
                }
                placeholder={settings.whatsappByok?.hasAccessToken ? 'Saved (enter new token to replace)' : 'EAAG...'}
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Monthly PDF Template Name</label>
              <input
                type="text"
                name="wa_meta_monthly_template"
                autoComplete="off"
                data-lpignore="true"
                data-form-type="other"
                value={settings.whatsappByok?.monthlyPdfTemplateName || ''}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    whatsappByok: { ...(prev.whatsappByok || {}), monthlyPdfTemplateName: e.target.value },
                  }))
                }
                placeholder="e.g., monthly_student_report_pdf"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Daily Digest Template Name</label>
              <input
                type="text"
                name="wa_meta_daily_template"
                autoComplete="off"
                data-lpignore="true"
                data-form-type="other"
                value={settings.whatsappByok?.dailyTemplateName || ''}
                onChange={e =>
                  setSettings(prev => ({
                    ...prev,
                    whatsappByok: { ...(prev.whatsappByok || {}), dailyTemplateName: e.target.value },
                  }))
                }
                placeholder="e.g., daily_parent_digest"
                className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#343434] bg-[#FAF7F2] dark:bg-[#171717]"
              />
            </div>
          </div>
        )}
      </div>

      {/* Delivery Logs Table */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black text-[#171613] dark:text-white">
            Recent Parent Delivery Logs ({logs.length})
          </h4>
          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={logEventFilter}
              onChange={e => {
                setLogEventFilter(e.target.value);
                refreshLogs(e.target.value, logStatusFilter);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#343434] text-[11px] font-semibold"
            >
              <option value="all">All Events</option>
              <option value="daily_digest">Daily Digest</option>
              <option value="instant_absent">Absent Alert</option>
              <option value="test_report">Test Report</option>
              <option value="monthly_pdf">Monthly PDF</option>
              <option value="test_preview">Test Preview</option>
            </select>
            <select
              value={logStatusFilter}
              onChange={e => {
                setLogStatusFilter(e.target.value);
                refreshLogs(logEventFilter, e.target.value);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#343434] text-[11px] font-semibold"
            >
              <option value="all">All Status</option>
              <option value="sent">Sent</option>
              <option value="simulated">Preview</option>
              <option value="failed">Failed</option>
              <option value="skipped">Skipped</option>
            </select>
            <button
              type="button"
              onClick={() => refreshLogs()}
              disabled={refreshingLogs}
              className="p-1.5 rounded-lg bg-[#FAF7F2] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#343434] cursor-pointer"
              title="Refresh Delivery Logs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingLogs ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#FAF7F2] dark:bg-[#181818] border border-[#EDE6DC] dark:border-[#2C2C2C] text-center text-xs text-[#625F58] dark:text-[#A19D95]">
            No parent notifications dispatched yet. Use &ldquo;Send Preview&rdquo; or enable rules above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-[#EDE6DC] dark:border-[#2C2C2C]">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-[#FAF7F2] dark:bg-[#191919] border-b border-[#EDE6DC] dark:border-[#2C2C2C] text-[#625F58] dark:text-[#A19D95] uppercase text-[10px]">
                  <th className="py-2 px-3">Student</th>
                  <th className="py-2 px-3">Event</th>
                  <th className="py-2 px-3">Channel</th>
                  <th className="py-2 px-3">Recipient</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2ECE3] dark:divide-[#2A2A2A]">
                {logs.slice(0, 25).map(l => {
                  const statusCls =
                    l.status === 'sent'
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : l.status === 'simulated'
                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                      : l.status === 'failed'
                      ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                      : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
                  return (
                    <tr key={l.id} className="hover:bg-[#FCF9F4] dark:hover:bg-[#232323]">
                      <td className="py-2 px-3 font-bold text-[#171613] dark:text-white whitespace-nowrap">{l.studentName}</td>
                      <td className="py-2 px-3 capitalize whitespace-nowrap">{l.eventType.replace('_', ' ')}</td>
                      <td className="py-2 px-3 uppercase font-semibold">{l.channel}</td>
                      <td className="py-2 px-3 font-mono text-[10px]">{l.recipient}</td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] uppercase ${statusCls}`}>
                          {l.status === 'simulated' ? 'preview' : l.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-[#625F58] dark:text-[#A19D95] max-w-[240px] truncate" title={l.errorMessage || l.subjectOrSummary}>
                        {l.errorMessage || l.attachmentFileName || l.subjectOrSummary}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
