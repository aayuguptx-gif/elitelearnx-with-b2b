import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  User,
  ClipboardList,
  Calendar as CalendarIcon,
  Clock,
  CheckCircle2,
  XCircle,
  Radio,
  Save,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Phone,
  Mail,
  BookOpen,
  Award,
  Activity,
  Eye,
  FileBarChart2,
  Pencil
} from 'lucide-react';
import StudentMonthlyReportPanel from '../reports/StudentMonthlyReportPanel';

interface StudentCrmDrawerProps {
  instituteId: string;
  studentMemberId: string;
  allBatches: any[];
  effectiveRole: string;
  themePrimary?: string;
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onClose: () => void;
  onSaved?: () => void;
  onOpenFullReport?: (examId: string, studentUserId?: string) => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTsToLocalDateKey(ts: string, fallback?: string): string {
  const d = new Date(ts);
  return !Number.isNaN(d.getTime()) ? toLocalDateKey(d) : fallback || '';
}

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(Number(mins || 0)));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
}

function formatLastLogin(iso: string | null | undefined): string {
  if (!iso) return 'Never logged in';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never logged in';
  const diffMin = Math.round((Date.now() - d.getTime()) / 60000);
  if (diffMin < 2) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function StudentCrmDrawer({
  instituteId,
  studentMemberId,
  allBatches,
  effectiveRole,
  themePrimary = '#7C4DEF',
  apiFetch,
  onClose,
  onSaved,
  onOpenFullReport
}: StudentCrmDrawerProps) {
  const [subTab, setSubTab] = useState<'profile' | 'tests' | 'attendance' | 'usage' | 'monthly_report'>('profile');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [savedMsg, setSavedMsg] = useState<string>('');
  const [dossier, setDossier] = useState<any | null>(null);

  // Editable CRM fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [rollNumber, setRollNumber] = useState('');
  const [parentName, setParentName] = useState('');
  const [parentEmail, setParentEmail] = useState('');
  const [parentPhone, setParentPhone] = useState('');
  const [crmNotes, setCrmNotes] = useState('');
  const [batchIds, setBatchIds] = useState<string[]>([]);

  // Calendar & Test Filter states
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);
  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth());
  const [attSubjectFilter, setAttSubjectFilter] = useState<string>('all');
  const [testSubjectFilter, setTestSubjectFilter] = useState<string>('all');

  // Manual attendance status override states
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [overrideStatus, setOverrideStatus] = useState<'present' | 'absent'>('present');
  const [overrideRemark, setOverrideRemark] = useState<string>('');
  const [overrideError, setOverrideError] = useState<string>('');
  const [savingOverride, setSavingOverride] = useState<boolean>(false);

  const loadDossier = async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await apiFetch(`/api/institute/${instituteId}/crm/students/${studentMemberId}`);
      if (data?.success && data.student) {
        setDossier(data);
        setName(data.student.name || '');
        setEmail(data.student.email || '');
        setPhone(data.student.phone || '');
        setRollNumber(data.student.rollNumber || data.student.enrollmentRef || '');
        setParentName(data.student.parentName || '');
        setParentEmail(data.student.parentEmail || '');
        setParentPhone(data.student.parentPhone || '');
        setCrmNotes(data.student.crmNotes || '');
        setBatchIds(Array.isArray(data.student.batchIds) ? data.student.batchIds : []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to load student CRM profile.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDossier();
  }, [instituteId, studentMemberId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg('');
    setSavedMsg('');
    try {
      await apiFetch(`/api/institute/${instituteId}/crm/members/${studentMemberId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          email,
          phone,
          rollNumber,
          parentName,
          parentEmail,
          parentPhone,
          crmNotes,
          batchIds
        })
      });
      setSavedMsg('Student CRM profile saved cleanly.');
      await loadDossier();
      if (onSaved) onSaved();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update student metadata.');
    } finally {
      setSaving(false);
    }
  };

  const canManualEditAttendance =
    effectiveRole === 'teacher' ||
    effectiveRole === 'institute_admin' ||
    effectiveRole === 'platform_admin';

  const startManualOverride = (entry: any) => {
    setEditingEntryId(entry.id);
    setOverrideStatus(entry.status === 'present' ? 'absent' : 'present');
    setOverrideRemark(entry.manualRemark || '');
    setOverrideError('');
  };

  const handleSaveManualOverride = async (entry: any) => {
    const cleanRemark = overrideRemark.trim();
    if (cleanRemark.length < 3) {
      setOverrideError('Please enter a remark/reason (minimum 3 characters).');
      return;
    }
    setSavingOverride(true);
    setOverrideError('');
    setSavedMsg('');
    try {
      await apiFetch(`/api/institute/${instituteId}/crm/students/${studentMemberId}/attendance/manual-override`, {
        method: 'POST',
        body: JSON.stringify({
          sessionId: entry.sessionId,
          status: overrideStatus,
          remark: cleanRemark
        })
      });
      setEditingEntryId(null);
      setOverrideRemark('');
      setSavedMsg(`Attendance updated to ${overrideStatus.toUpperCase()} with remark.`);
      await loadDossier();
      onSaved?.();
    } catch (err: any) {
      setOverrideError(err?.message || 'Could not save manual attendance update.');
    } finally {
      setSavingOverride(false);
    }
  };

  const student = dossier?.student;
  const rawAttendanceEntries = Array.isArray(dossier?.attendance?.entries) ? dossier.attendance.entries : [];
  const normalizedEntries = useMemo(
    () =>
      rawAttendanceEntries.map((e: any) => ({
        ...e,
        date: parseTsToLocalDateKey(e.timestamp, e.date)
      })),
    [rawAttendanceEntries]
  );

  const entriesByDate = useMemo(() => {
    const map = new Map<string, any[]>();
    for (const e of normalizedEntries) {
      if (attSubjectFilter !== 'all' && String(e.subject || '').trim().toLowerCase() !== attSubjectFilter.trim().toLowerCase()) {
        continue;
      }
      if (!e.date) continue;
      if (!map.has(e.date)) map.set(e.date, []);
      map.get(e.date)!.push(e);
    }
    return map;
  }, [normalizedEntries, attSubjectFilter]);

  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startW = first.getDay();
    const total = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateKey: string; dayNum: number; weekday: number } | null> = [];
    for (let i = 0; i < startW; i++) cells.push(null);
    for (let d = 1; d <= total; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      cells.push({ dateKey: toLocalDateKey(dt), dayNum: d, weekday: dt.getDay() });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    return y && m && d ? new Date(y, m - 1, d) : today;
  }, [selectedDate, today]);
  const selectedDayEntries = entriesByDate.get(selectedDate) || [];

  const testReports = Array.isArray(dossier?.testReports) ? dossier.testReports : [];
  const testSubjects: string[] = Array.from(
    new Set<string>(testReports.map((t: any) => String(t.subject || 'General')).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  const filteredTestReports = testReports.filter((t: any) =>
    testSubjectFilter === 'all' ? true : String(t.subject || 'General') === testSubjectFilter
  );

  // For teachers, dashboardData.batches already contains ONLY their assigned batches
  const editableBatchIdsSet = new Set(allBatches.map((b: any) => b.id));

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs animate-fade-in">
      <div className="w-full max-w-3xl bg-[#FCF8F5] dark:bg-[#141414] text-[#171613] dark:text-[#F3F1EC] h-full shadow-2xl border-l border-[#E5DACE] dark:border-[#2E2E2E] flex flex-col">
        {/* Drawer Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#F7F2E9] dark:bg-[#1C1C1C] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 rounded-2xl text-white font-bold flex items-center justify-center shrink-0 shadow-xs text-sm"
              style={{ backgroundColor: themePrimary }}
            >
              {(student?.name || 'S')[0].toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold truncate">
                  {student?.name || 'Student CRM Profile'}
                </h2>
                {student?.loginId && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#E9DFFF] dark:bg-[#7C4DEF]/25 text-[#7C4DEF] dark:text-[#C3B1FF]">
                    {student.loginId}
                  </span>
                )}
                {student?.status && (
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${
                      student.status === 'active'
                        ? 'bg-[#DCEDE2] text-[#065F46] dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-[#FBE8E6] text-[#B42318]'
                    }`}
                  >
                    {student.status}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#625F58] dark:text-[#A19D95] truncate">
                Student 360° CRM • Metadata, Test Reports, Individual Attendance &amp; Portal Activity
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('monthly_report')}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
              style={{ backgroundColor: themePrimary }}
              title="Open Monthly Report & Download PDF"
            >
              <FileBarChart2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Monthly PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Student CRM Drawer"
              className="p-2 rounded-xl bg-white dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-[#625F58] hover:text-[#171613] dark:hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Sub-Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-white dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'profile', label: 'Profile & Parent CRM', icon: User },
            { id: 'tests', label: `Test Reports (${testReports.length})`, icon: ClipboardList },
            { id: 'attendance', label: 'Attendance Calendar', icon: CalendarIcon },
            { id: 'usage', label: 'Portal Time & Learning', icon: Activity },
            { id: 'monthly_report', label: 'Monthly Report', icon: FileBarChart2 }
          ].map(tab => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors border ${
                  active
                    ? 'text-white border-transparent shadow-xs'
                    : 'bg-[#FCF8F5] dark:bg-[#242424] border-[#E5DACE] dark:border-[#343434] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                }`}
                style={active ? { backgroundColor: themePrimary } : undefined}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-xs text-[#625F58]">
              <RefreshCw className="w-6 h-6 animate-spin text-[#7C4DEF]" />
              <span>Loading student 360° CRM dossier...</span>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div className="p-3 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs font-medium">
                  {errorMsg}
                </div>
              )}
              {savedMsg && (
                <div className="p-3 rounded-xl bg-[#DCEDE2] text-[#065F46] text-xs font-semibold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{savedMsg}</span>
                </div>
              )}

              {/* Top 4 KPI Summary Strip */}
              {subTab !== 'monthly_report' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                    Attendance
                  </span>
                  <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {dossier?.attendance?.summary?.attendancePercent ?? 0}%
                  </p>
                  <p className="text-[10px] text-[#625F58]">
                    {dossier?.attendance?.summary?.presentCount ?? 0}/{dossier?.attendance?.summary?.totalSessions ?? 0} classes
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                    Avg Test Score
                  </span>
                  <p className="text-xl font-black text-[#7C4DEF] mt-0.5">
                    {dossier?.testSummary?.avgPercentage ?? 0}%
                  </p>
                  <p className="text-[10px] text-[#625F58]">
                    {dossier?.testSummary?.totalTests ?? 0} tests • Best {dossier?.testSummary?.bestPercentage ?? 0}%
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                    Avg Portal Use
                  </span>
                  <p className="text-xl font-black text-[#171613] dark:text-white mt-0.5">
                    {formatDurationMinutes(student?.avgDailyPortalMinutes || 0)}
                    <span className="text-[11px] font-medium text-[#625F58]"> /day</span>
                  </p>
                  <p className="text-[10px] text-[#625F58]">
                    Total {formatDurationMinutes(student?.totalPortalMinutes || 0)} ({student?.activeDaysCount || 0}d)
                  </p>
                </div>
                <div className="p-3.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E]">
                  <span className="text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
                    Last Login
                  </span>
                  <p className="text-sm font-bold text-[#171613] dark:text-white mt-1 truncate">
                    {formatLastLogin(student?.lastLoginAt)}
                  </p>
                  <p className="text-[10px] text-[#625F58] truncate">
                    {student?.lastLoginAt ? new Date(student.lastLoginAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Pending first login'}
                  </p>
                </div>
              </div>
              )}

              {/* TAB 1: PROFILE & METADATA */}
              {subTab === 'profile' && (
                <form
                  onSubmit={handleSaveProfile}
                  className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4 text-xs"
                >
                  <div className="flex items-center justify-between border-b border-[#E5DACE]/70 dark:border-[#2E2E2E] pb-2.5">
                    <h3 className="text-sm font-bold">Student &amp; Parent Metadata</h3>
                    <span className="text-[10px] text-[#625F58]">
                      {effectiveRole === 'teacher' ? 'Batch Teacher Edit Access' : 'Full Institute Admin Access'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={name}
                        onChange={e => setName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Student Email</label>
                      <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Student Phone Number</label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A19D95]" />
                        <input
                          type="tel"
                          value={phone}
                          onChange={e => setPhone(e.target.value)}
                          placeholder="+91 98765 43210"
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Roll / Enrollment Ref</label>
                      <input
                        type="text"
                        value={rollNumber}
                        onChange={e => setRollNumber(e.target.value)}
                        placeholder="ROLL-2026-01"
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Parent / Guardian Name</label>
                      <input
                        type="text"
                        value={parentName}
                        onChange={e => setParentName(e.target.value)}
                        placeholder="Guardian Full Name"
                        className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Parent Phone Number</label>
                      <div className="relative">
                        <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A19D95]" />
                        <input
                          type="tel"
                          value={parentPhone}
                          onChange={e => setParentPhone(e.target.value)}
                          placeholder="+91 98765 00000"
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">Parent Email Address</label>
                      <div className="relative">
                        <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#A19D95]" />
                        <input
                          type="email"
                          value={parentEmail}
                          onChange={e => setParentEmail(e.target.value)}
                          placeholder="parent@example.com"
                          className="w-full pl-8 pr-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Assigned Batches */}
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-bold uppercase text-[#625F58]">
                      Assigned Batch(es)
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {allBatches
                        .filter((b: any) => b.status !== 'archived')
                        .map((b: any) => {
                          const selected = batchIds.includes(b.id);
                          const disabled = effectiveRole === 'teacher' && !editableBatchIdsSet.has(b.id);
                          return (
                            <button
                              key={b.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => {
                                if (selected) {
                                  if (batchIds.length <= 1) return; // keep at least 1 batch
                                  setBatchIds(batchIds.filter(id => id !== b.id));
                                } else {
                                  setBatchIds([...batchIds, b.id]);
                                }
                              }}
                              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                                  : 'bg-[#FCF8F5] dark:bg-[#252525] border-[#E5DACE] dark:border-[#383838] text-[#625F58]'
                              } disabled:opacity-50`}
                            >
                              {selected ? '✓ ' : '+ '}
                              {b.name}
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-[#625F58] mb-1">
                      CRM Remarks / Counselor Notes
                    </label>
                    <textarea
                      rows={3}
                      value={crmNotes}
                      onChange={e => setCrmNotes(e.target.value)}
                      placeholder="Performance remarks, parent call notes, scholarship details..."
                      className="w-full px-3 py-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] outline-none"
                    />
                  </div>

                  <div className="flex justify-end pt-1">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-5 py-2.5 rounded-xl text-white font-bold text-xs flex items-center gap-2 cursor-pointer shadow-sm disabled:opacity-50"
                      style={{ backgroundColor: themePrimary }}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Saving CRM Profile...' : 'Save CRM Metadata'}</span>
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 2: ALL TEST REPORTS */}
              {subTab === 'tests' && (
                <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Award className="w-4 h-4 text-[#7C4DEF]" />
                      <span>Student Test Reports ({filteredTestReports.length})</span>
                    </h3>
                    {testSubjects.length > 0 && (
                      <select
                        value={testSubjectFilter}
                        onChange={e => setTestSubjectFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] text-xs outline-none"
                      >
                        <option value="all">All Subjects</option>
                        {testSubjects.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {filteredTestReports.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#625F58]">
                      No exam or quiz attempts recorded for this student yet.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {filteredTestReports.map((rep: any) => (
                        <div
                          key={rep.id}
                          className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-[#171613] dark:text-white">{rep.examTitle}</span>
                              <span className="px-2 py-0.5 rounded bg-[#E9DFFF] dark:bg-[#7C4DEF]/25 text-[#7C4DEF] dark:text-[#C3B1FF] text-[10px] font-bold">
                                {rep.subject}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#625F58]">
                              Score: <strong>{rep.marksObtained ?? rep.score}/{rep.totalMarks || rep.totalQuestions}</strong>
                              {rep.correctCount !== undefined ? ` (${rep.correctCount}/${rep.totalQuestions} correct)` : ''} • Submitted{' '}
                              {rep.submittedAt ? new Date(rep.submittedAt).toLocaleString() : '-'}
                            </p>
                          </div>
                          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0 flex-wrap">
                            <div className="w-20 sm:w-24 h-2 rounded-full bg-[#E5DACE] dark:bg-[#383838] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  rep.percentage >= 70
                                    ? 'bg-emerald-500'
                                    : rep.percentage >= 40
                                    ? 'bg-amber-500'
                                    : 'bg-rose-500'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, rep.percentage || 0))}%` }}
                              />
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded-lg text-xs font-black ${
                                rep.percentage >= 70
                                  ? 'bg-[#DCEDE2] text-[#065F46]'
                                  : rep.percentage >= 40
                                  ? 'bg-[#FEF0C7] text-[#B54708]'
                                  : 'bg-[#FBE8E6] text-[#B42318]'
                              }`}
                            >
                              {rep.percentage}%
                            </span>
                            {onOpenFullReport && rep.examId && (
                              <button
                                type="button"
                                onClick={() => onOpenFullReport(rep.examId, student?.userId || student?.id)}
                                className="px-3 py-1.5 rounded-xl text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shadow-xs hover:opacity-95 transition-opacity"
                                style={{ backgroundColor: themePrimary }}
                                title="View complete question-by-question scorecard, solutions & PDF"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>View Full Report</span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: INDIVIDUAL STUDENT ATTENDANCE CALENDAR */}
              {subTab === 'attendance' && (
                <div className="space-y-4">
                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold">Individual Attendance Calendar</h3>
                      <select
                        value={attSubjectFilter}
                        onChange={e => setAttSubjectFilter(e.target.value)}
                        className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] text-xs outline-none"
                      >
                        <option value="all">All Subjects</option>
                        {(dossier?.attendance?.subjects || []).map((subj: string) => (
                          <option key={subj} value={subj}>{subj}</option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Monthly Grid */}
                      <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">
                            {MONTH_NAMES[viewMonth]} {viewYear}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (viewMonth === 0) {
                                  setViewYear(y => y - 1);
                                  setViewMonth(11);
                                } else setViewMonth(m => m - 1);
                              }}
                              className="p-1 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                if (viewMonth === 11) {
                                  setViewYear(y => y + 1);
                                  setViewMonth(0);
                                } else setViewMonth(m => m + 1);
                              }}
                              className="p-1 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] cursor-pointer"
                            >
                              <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#625F58]">
                          {WEEKDAY_LABELS.map(d => <div key={d}>{d}</div>)}
                        </div>
                        <div className="grid grid-cols-7 gap-1">
                          {calendarDays.map((cell, idx) => {
                            if (!cell) return <div key={`e-${idx}`} className="h-9" />;
                            const isSel = cell.dateKey === selectedDate;
                            const dayList = entriesByDate.get(cell.dateKey) || [];
                            const anyP = dayList.some(x => x.status === 'present');
                            const anyA = dayList.some(x => x.status === 'absent');
                            const anyLive = dayList.some(x => x.status === 'pending');
                            let dot = '';
                            if (anyP && anyA) dot = 'bg-amber-500';
                            else if (anyP) dot = 'bg-emerald-500';
                            else if (anyA) dot = 'bg-rose-500';
                            else if (anyLive) dot = 'bg-indigo-500';

                            return (
                              <button
                                key={cell.dateKey}
                                type="button"
                                onClick={() => setSelectedDate(cell.dateKey)}
                                className={`h-9 rounded-lg flex flex-col items-center justify-center text-[11px] font-bold cursor-pointer border ${
                                  isSel
                                    ? 'text-white border-transparent'
                                    : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE]/60 dark:border-[#343434]'
                                }`}
                                style={isSel ? { backgroundColor: themePrimary } : undefined}
                              >
                                <span>{cell.dayNum}</span>
                                <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSel && dot ? 'bg-white' : dot}`} />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Selected Date Detail */}
                      <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] space-y-2.5">
                        <div className="text-xs font-bold border-b border-[#E5DACE]/70 dark:border-[#343434] pb-2">
                          {selectedDateObj.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                        </div>
                        {selectedDayEntries.length === 0 ? (
                          <p className="text-xs text-[#625F58] py-6 text-center">No attendance logged on this date.</p>
                        ) : (
                          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-0.5">
                            {selectedDayEntries.map((entry: any) => {
                              const isEditing = editingEntryId === entry.id;
                              const isManual = Boolean(entry.isManualOverride || entry.verificationMethod === 'manual_override');
                              return (
                                <div
                                  key={entry.id}
                                  className="p-2.5 rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] space-y-2 text-xs"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <p className="font-bold truncate">{entry.subject}</p>
                                        {isManual && (
                                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[9px] font-extrabold uppercase tracking-wide">
                                            Manual
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-[#625F58]">
                                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {entry.teacherName || 'Faculty'}
                                      </p>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${
                                          entry.status === 'present'
                                            ? 'bg-[#DCEDE2] text-[#065F46]'
                                            : entry.status === 'pending'
                                            ? 'bg-indigo-100 text-indigo-700'
                                            : 'bg-[#FBE8E6] text-[#B42318]'
                                        }`}
                                      >
                                        {entry.status === 'present' ? <CheckCircle2 className="w-3 h-3" /> : entry.status === 'pending' ? <Radio className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                                        {String(entry.status).toUpperCase()}
                                      </span>
                                      {canManualEditAttendance && entry.sessionId && !isEditing && (
                                        <button
                                          type="button"
                                          onClick={() => startManualOverride(entry)}
                                          className="px-2 py-1 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#252525] hover:border-[#7C4DEF] text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                          title="Manually change attendance status with remark"
                                        >
                                          <Pencil className="w-3 h-3 text-[#7C4DEF]" />
                                          <span>Edit</span>
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {isManual && entry.manualRemark && !isEditing && (
                                    <div className="p-2 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-800/50 text-[11px] space-y-0.5">
                                      <p className="font-semibold text-amber-900 dark:text-amber-200">
                                        Remark: {entry.manualRemark}
                                      </p>
                                      <p className="text-[10px] text-amber-800/80 dark:text-amber-300/80">
                                        Updated manually by {entry.manualUpdatedByName || 'Staff'}
                                        {entry.manualUpdatedAt
                                          ? ` • ${new Date(entry.manualUpdatedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                                          : ''}
                                      </p>
                                    </div>
                                  )}

                                  {isEditing && (
                                    <div className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#7C4DEF]/40 space-y-2.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-bold uppercase text-[#625F58]">
                                          Manual Status Update
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => setOverrideStatus('present')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                              overrideStatus === 'present'
                                                ? 'bg-emerald-600 text-white border-emerald-600'
                                                : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#383838] text-[#625F58]'
                                            }`}
                                          >
                                            Present
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setOverrideStatus('absent')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                              overrideStatus === 'absent'
                                                ? 'bg-rose-600 text-white border-rose-600'
                                                : 'bg-white dark:bg-[#1E1E1E] border-[#E5DACE] dark:border-[#383838] text-[#625F58]'
                                            }`}
                                          >
                                            Absent
                                          </button>
                                        </div>
                                      </div>

                                      <div className="space-y-1.5">
                                        <label className="block text-[10px] font-bold uppercase text-[#625F58]">
                                          Remark / Reason (Required) *
                                        </label>
                                        <div className="flex flex-wrap gap-1">
                                          {[
                                            'Verified in class (camera/phone issue)',
                                            'Marked absent by mistake',
                                            'Approved medical/official leave'
                                          ].map(preset => (
                                            <button
                                              key={preset}
                                              type="button"
                                              onClick={() => setOverrideRemark(preset)}
                                              className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] hover:border-[#7C4DEF] text-[10px] text-[#625F58] dark:text-[#D5D1C8] cursor-pointer"
                                            >
                                              {preset}
                                            </button>
                                          ))}
                                        </div>
                                        <textarea
                                          rows={2}
                                          value={overrideRemark}
                                          onChange={e => setOverrideRemark(e.target.value)}
                                          placeholder="Explain why you changed this attendance manually..."
                                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#1E1E1E] text-xs outline-none focus:border-[#7C4DEF]"
                                        />
                                        {overrideError && (
                                          <p className="text-[11px] text-rose-600 font-semibold">{overrideError}</p>
                                        )}
                                      </div>

                                      <div className="flex items-center justify-end gap-2">
                                        <button
                                          type="button"
                                          disabled={savingOverride}
                                          onClick={() => {
                                            setEditingEntryId(null);
                                            setOverrideError('');
                                          }}
                                          className="px-3 py-1 rounded-lg border border-[#E5DACE] dark:border-[#383838] bg-white dark:bg-[#1E1E1E] text-[11px] font-semibold cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                        <button
                                          type="button"
                                          disabled={savingOverride}
                                          onClick={() => handleSaveManualOverride(entry)}
                                          className="px-3 py-1 rounded-lg text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                                          style={{ backgroundColor: themePrimary }}
                                        >
                                          {savingOverride ? 'Saving...' : 'Save Status & Remark'}
                                        </button>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Subject-wise breakdown */}
                    {(dossier?.attendance?.subjectStats || []).length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                        {dossier.attendance.subjectStats.map((st: any) => (
                          <div
                            key={st.subject}
                            className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-xs"
                          >
                            <div className="flex justify-between font-bold">
                              <span className="truncate">{st.subject}</span>
                              <span className="text-[#7C4DEF]">{st.percentage}%</span>
                            </div>
                            <p className="text-[10px] text-[#625F58] mt-0.5">
                              {st.present}/{st.total} Present
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 4: PORTAL USAGE & LEARNING PROGRESS */}
              {subTab === 'usage' && (
                <div className="space-y-4">
                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs">
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#7C4DEF]" />
                      <span>Portal Usage Telemetry</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434]">
                        <span className="text-[10px] uppercase font-bold text-[#625F58]">Last Login</span>
                        <p className="text-sm font-bold mt-1">
                          {student?.lastLoginAt ? new Date(student.lastLoginAt).toLocaleString() : 'Never logged in'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434]">
                        <span className="text-[10px] uppercase font-bold text-[#625F58]">Avg Daily Usage</span>
                        <p className="text-sm font-bold text-[#7C4DEF] mt-1">
                          {formatDurationMinutes(student?.avgDailyPortalMinutes || 0)} / day
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434]">
                        <span className="text-[10px] uppercase font-bold text-[#625F58]">Total Portal Time</span>
                        <p className="text-sm font-bold mt-1">
                          {formatDurationMinutes(student?.totalPortalMinutes || 0)} across {student?.activeDaysCount || 0} active day(s)
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-[#7C4DEF]" />
                        <span>Assigned Notes Progress</span>
                      </h3>
                      <span className="text-[11px] font-bold text-[#7C4DEF]">
                        {dossier?.learningProgress?.completedCount ?? 0}/{dossier?.learningProgress?.totalAssigned ?? 0} Completed
                      </span>
                    </div>
                    {(dossier?.learningProgress?.items || []).length === 0 ? (
                      <p className="text-xs text-[#625F58] py-4 text-center">No study materials assigned yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {dossier.learningProgress.items.map((item: any) => (
                          <div
                            key={item.assignmentId}
                            className="p-2.5 rounded-xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-bold truncate">{item.title}</p>
                              <p className="text-[10px] text-[#625F58]">{item.subject}</p>
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                                item.completionStatus === 'completed'
                                  ? 'bg-[#DCEDE2] text-[#065F46]'
                                  : item.completionStatus === 'in_progress'
                                  ? 'bg-[#FEF0C7] text-[#B54708]'
                                  : 'bg-[#F0EFEC] text-[#625F58]'
                              }`}
                            >
                              {String(item.completionStatus || 'not_started').replace('_', ' ')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: MONTHLY REPORT & BRANDED PDF */}
              {subTab === 'monthly_report' && (
                <StudentMonthlyReportPanel
                  instituteId={instituteId}
                  studentMemberId={studentMemberId}
                  canEditRemark={true}
                  themePrimary={themePrimary}
                  apiFetch={apiFetch}
                  onOpenFullReport={onOpenFullReport}
                  onRemarkSaved={() => {
                    loadDossier();
                    if (onSaved) onSaved();
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
