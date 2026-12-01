import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  XCircle,
  Radio,
  BookOpen,
  RefreshCw,
  Filter,
  Camera
} from 'lucide-react';

interface AttendanceEntry {
  id: string;
  sessionId: string;
  date: string;
  timestamp: string;
  subject: string;
  batchId: string;
  batchName: string;
  teacherId: string;
  teacherName: string;
  status: 'present' | 'flagged' | 'absent' | 'pending';
  verificationMethod?: string;
  distanceMeters?: number;
  faceConfidenceScore?: number;
}

interface SubjectStat {
  subject: string;
  total: number;
  present: number;
  absent: number;
  percentage: number;
}

interface StudentCalendarAttendancePanelProps {
  instituteId: string;
  timetable: any[];
  refreshKey?: number;
  themePrimary?: string;
  onOpenAttendanceModal?: () => void;
}

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const FULL_WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTimestampToLocalDateKey(ts: string, fallbackDate?: string): string {
  const d = new Date(ts);
  if (!Number.isNaN(d.getTime())) {
    return toLocalDateKey(d);
  }
  return fallbackDate || '';
}

function dayMatchesWeekdayIndex(dayOfWeekRaw: string | undefined, weekdayIndex: number): boolean {
  const clean = String(dayOfWeekRaw || '').trim().toLowerCase();
  if (!clean) return false;
  if (clean === 'daily' || clean === 'all' || clean === 'everyday' || clean === 'mon-sat') {
    return clean === 'mon-sat' ? weekdayIndex !== 0 : true;
  }
  const full = FULL_WEEKDAYS[weekdayIndex];
  const short = full.slice(0, 3);
  return clean === full || clean === short || clean.startsWith(short);
}

/**
 * Interactive Student Calendar combining Batch Timetable with Daily & Subject-wise Attendance Reports.
 */
export default function StudentCalendarAttendancePanel({
  instituteId,
  timetable = [],
  refreshKey = 0,
  themePrimary = '#7C4DEF',
  onOpenAttendanceModal
}: StudentCalendarAttendancePanelProps) {
  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toLocalDateKey(today), [today]);

  const [selectedDate, setSelectedDate] = useState<string>(todayKey);
  const [viewYear, setViewYear] = useState<number>(today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(today.getMonth()); // 0-indexed
  const [subjectFilter, setSubjectFilter] = useState<string>('all');
  const [dateScope, setDateScope] = useState<'all' | 'month' | 'day'>('all');

  const [loading, setLoading] = useState<boolean>(false);
  const [entries, setEntries] = useState<AttendanceEntry[]>([]);
  const [apiSubjects, setApiSubjects] = useState<string[]>([]);
  const [apiSummary, setApiSummary] = useState<{
    totalSessions: number;
    presentCount: number;
    absentCount: number;
    attendancePercent: number;
  }>({ totalSessions: 0, presentCount: 0, absentCount: 0, attendancePercent: 0 });
  const [apiSubjectStats, setApiSubjectStats] = useState<SubjectStat[]>([]);

  const fetchHistory = async () => {
    if (!instituteId) return;
    setLoading(true);
    try {
      const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
      const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/history`, {
        headers: {
          'Content-Type': 'application/json',
          ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {})
        },
        cache: 'no-store'
      });
      const data = await res.json();
      if (data.success) {
        const normalized: AttendanceEntry[] = (Array.isArray(data.entries) ? data.entries : []).map((e: any) => ({
          ...e,
          date: parseTimestampToLocalDateKey(e.timestamp, e.date)
        }));
        setEntries(normalized);
        setApiSubjects(Array.isArray(data.subjects) ? data.subjects : []);
        if (data.summary) setApiSummary(data.summary);
        if (Array.isArray(data.subjectStats)) setApiSubjectStats(data.subjectStats);
      }
    } catch (err) {
      console.warn('Failed to fetch student attendance history:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, [instituteId, refreshKey]);

  const allSubjects = useMemo(() => {
    const s = new Set<string>();
    apiSubjects.forEach(item => item?.trim() && s.add(item.trim()));
    timetable.forEach((t: any) => t?.subject?.trim() && s.add(t.subject.trim()));
    entries.forEach(e => e?.subject?.trim() && s.add(e.subject.trim()));
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [apiSubjects, timetable, entries]);

  // Subject stats merging API history with timetable subjects so every subject always appears
  const mergedSubjectStats: SubjectStat[] = useMemo(() => {
    const map = new Map<string, SubjectStat>();
    for (const subj of allSubjects) {
      map.set(subj.toLowerCase(), { subject: subj, total: 0, present: 0, absent: 0, percentage: 0 });
    }
    for (const st of apiSubjectStats) {
      map.set(st.subject.trim().toLowerCase(), st);
    }
    return Array.from(map.values()).sort((a, b) => a.subject.localeCompare(b.subject));
  }, [allSubjects, apiSubjectStats]);

  // Group entries by local YYYY-MM-DD (respecting selected Subject filter for calendar dots)
  const entriesByDateForCalendar = useMemo(() => {
    const map = new Map<string, AttendanceEntry[]>();
    for (const e of entries) {
      if (
        subjectFilter !== 'all' &&
        e.subject.trim().toLowerCase() !== subjectFilter.trim().toLowerCase()
      ) {
        continue;
      }
      const key = e.date;
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    }
    return map;
  }, [entries, subjectFilter]);

  const monthKeyPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  // Build calendar cells for current month view
  const calendarDays = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstOfMonth.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ dateKey: string; dayNum: number; weekday: number } | null> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d);
      cells.push({
        dateKey: toLocalDateKey(dt),
        dayNum: d,
        weekday: dt.getDay()
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    if (!y || !m || !d) return today;
    return new Date(y, m - 1, d);
  }, [selectedDate, today]);

  const selectedWeekdayIndex = selectedDateObj.getDay();
  const selectedWeekdayName = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][
    selectedWeekdayIndex
  ];

  // Recurring timetable slots matching the selected calendar day (filtered by subject if active)
  const selectedDayTimetable = useMemo(() => {
    return timetable
      .filter((t: any) => dayMatchesWeekdayIndex(t.dayOfWeek, selectedWeekdayIndex))
      .filter((t: any) =>
        subjectFilter === 'all'
          ? true
          : String(t.subject || '').trim().toLowerCase() === subjectFilter.trim().toLowerCase()
      )
      .sort((a: any, b: any) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
  }, [timetable, selectedWeekdayIndex, subjectFilter]);

  const selectedDayAttendanceEntries = useMemo(() => {
    return entriesByDateForCalendar.get(selectedDate) || [];
  }, [entriesByDateForCalendar, selectedDate]);

  // Extra sessions held on selectedDate that aren't already listed in selectedDayTimetable
  const extraSessionsOnSelectedDate = useMemo(() => {
    const ttSubjSet = new Set(
      selectedDayTimetable.map((t: any) => String(t.subject || '').trim().toLowerCase())
    );
    return selectedDayAttendanceEntries.filter(
      e => !ttSubjSet.has(e.subject.trim().toLowerCase())
    );
  }, [selectedDayTimetable, selectedDayAttendanceEntries]);

  // Filtered daily report entries according to Subject + Date Scope
  const filteredReportEntries = useMemo(() => {
    return entries.filter(e => {
      if (
        subjectFilter !== 'all' &&
        e.subject.trim().toLowerCase() !== subjectFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (dateScope === 'day' && e.date !== selectedDate) return false;
      if (dateScope === 'month' && !e.date.startsWith(monthKeyPrefix)) return false;
      return true;
    });
  }, [entries, subjectFilter, dateScope, selectedDate, monthKeyPrefix]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear(y => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth(m => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear(y => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth(m => m + 1);
    }
  };

  const handleJumpToDate = (newDateKey: string) => {
    if (!newDateKey) return;
    setSelectedDate(newDateKey);
    const [y, m] = newDateKey.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  };

  const renderStatusBadge = (status: AttendanceEntry['status']) => {
    if (status === 'present') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DCEDE2] dark:bg-emerald-950/60 text-[#065F46] dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800 whitespace-nowrap">
          <CheckCircle2 className="w-3 h-3" />
          PRESENT
        </span>
      );
    }
    if (status === 'pending') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-300/60 dark:border-indigo-800 whitespace-nowrap">
          <Radio className="w-3 h-3 animate-pulse" />
          LIVE NOW
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#FBE8E6] dark:bg-rose-950/50 text-[#B42318] dark:text-rose-300 border border-rose-300/60 dark:border-rose-800 whitespace-nowrap">
        <XCircle className="w-3 h-3" />
        ABSENT
      </span>
    );
  };

  return (
    <section className="p-4 sm:p-6 rounded-3xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] shadow-xs space-y-5 overflow-hidden">
      {/* Header & Overall Attendance KPI */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E5DACE]/70 dark:border-[#2E2E2E] pb-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-sm"
            style={{ backgroundColor: themePrimary }}
          >
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#171613] dark:text-white leading-tight">
              Class Calendar, Timetable &amp; Attendance Report
            </h2>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
              Tap any date to view your class schedule and filter daily / subject-wise attendance records
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] text-xs flex items-center gap-2">
            <span className="text-[#625F58] dark:text-[#A19D95]">Overall:</span>
            <span className="font-black text-[#171613] dark:text-white">
              {apiSummary.attendancePercent}%
            </span>
            <span className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
              ({apiSummary.presentCount}/{apiSummary.totalSessions})
            </span>
          </div>
          <button
            type="button"
            onClick={fetchHistory}
            aria-label="Refresh attendance history"
            className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FAF8F5] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Interactive Calendar + Selected Day Timetable & Live Attendance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Calendar Grid */}
        <div className="lg:col-span-6 p-3.5 sm:p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#171613] dark:text-white">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  handleJumpToDate(todayKey);
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] text-[#7C4DEF] dark:text-[#C3B1FF] cursor-pointer hover:bg-[#EFEAFF]/50"
              >
                Today
              </button>
              <button
                type="button"
                onClick={handlePrevMonth}
                aria-label="Previous Month"
                className="p-1.5 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#A19D95] cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNextMonth}
                aria-label="Next Month"
                className="p-1.5 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] text-[#625F58] dark:text-[#A19D95] cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase text-[#625F58] dark:text-[#A19D95]">
            {WEEKDAY_LABELS.map(d => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarDays.map((cell, idx) => {
              if (!cell) {
                return <div key={`empty-${idx}`} className="h-10 sm:h-11" />;
              }
              const isSelected = cell.dateKey === selectedDate;
              const isToday = cell.dateKey === todayKey;
              const dayEntries = entriesByDateForCalendar.get(cell.dateKey) || [];
              const hasClasses = timetable.some(
                (t: any) =>
                  dayMatchesWeekdayIndex(t.dayOfWeek, cell.weekday) &&
                  (subjectFilter === 'all' ||
                    String(t.subject || '').trim().toLowerCase() === subjectFilter.trim().toLowerCase())
              );
              const anyPresent = dayEntries.some(e => e.status === 'present');
              const anyAbsent = dayEntries.some(e => e.status === 'absent');
              const anyPending = dayEntries.some(e => e.status === 'pending');

              let dotColor = '';
              if (anyPresent && anyAbsent) dotColor = 'bg-amber-500';
              else if (anyPresent) dotColor = 'bg-emerald-500';
              else if (anyAbsent) dotColor = 'bg-rose-500';
              else if (anyPending) dotColor = 'bg-indigo-500 animate-pulse';

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateKey)}
                  className={`h-10 sm:h-11 rounded-xl flex flex-col items-center justify-center relative text-xs font-bold transition-all cursor-pointer border ${
                    isSelected
                      ? 'text-white border-transparent shadow-sm'
                      : isToday
                      ? 'bg-white dark:bg-[#1E1E1E] border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF]'
                      : 'bg-white/80 dark:bg-[#1E1E1E]/80 border-[#E5DACE]/60 dark:border-[#343434] text-[#171613] dark:text-[#F3F1EC] hover:border-[#7C4DEF]/50'
                  }`}
                  style={isSelected ? { backgroundColor: themePrimary } : undefined}
                >
                  <span>{cell.dayNum}</span>
                  <div className="flex items-center gap-0.5 mt-0.5 h-1.5">
                    {dotColor && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : dotColor}`} />}
                    {!dotColor && hasClasses && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          isSelected ? 'bg-white/80' : 'bg-[#7C4DEF]/45'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] text-[#625F58] dark:text-[#A19D95]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> Present
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-rose-500" /> Absent
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> Partial
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#7C4DEF]/50" /> Scheduled Class
            </span>
          </div>
        </div>

        {/* Selected Date Timetable & Attendance Status */}
        <div className="lg:col-span-6 p-3.5 sm:p-4 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex flex-col justify-between space-y-3">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DACE]/70 dark:border-[#343434] pb-2.5">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">
                  {selectedWeekdayName} Schedule
                </div>
                <h3 className="text-sm font-bold text-[#171613] dark:text-white">
                  {selectedDateObj.toLocaleDateString([], {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  })}
                </h3>
              </div>
              <span className="text-[11px] font-semibold text-[#625F58] dark:text-[#A19D95] px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838]">
                {selectedDayTimetable.length + extraSessionsOnSelectedDate.length} Class
                {selectedDayTimetable.length + extraSessionsOnSelectedDate.length === 1 ? '' : 'es'}
              </span>
            </div>

            {selectedDayTimetable.length === 0 && extraSessionsOnSelectedDate.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#625F58] dark:text-[#A19D95] space-y-1.5">
                <Clock className="w-6 h-6 mx-auto text-[#A19D95]" />
                <p className="font-semibold">No classes or attendance logged on {selectedWeekdayName}.</p>
                <p className="text-[11px]">Select another calendar day or change your Subject filter.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                {selectedDayTimetable.map((slot: any) => {
                  const slotSubjLower = String(slot.subject || '').trim().toLowerCase();
                  const matchingEntry = selectedDayAttendanceEntries.find(
                    e =>
                      e.subject.trim().toLowerCase() === slotSubjLower ||
                      e.subject.trim().toLowerCase().includes(slotSubjLower)
                  );

                  return (
                    <div
                      key={slot.id}
                      className="p-3 rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-bold text-[#171613] dark:text-white truncate">
                          {slot.subject}
                        </p>
                        <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                          {slot.startTime} - {slot.endTime} • {slot.teacherName || 'Faculty'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {matchingEntry ? (
                          matchingEntry.status === 'pending' && onOpenAttendanceModal ? (
                            <button
                              type="button"
                              onClick={onOpenAttendanceModal}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                            >
                              <Camera className="w-3 h-3" />
                              Mark Live
                            </button>
                          ) : (
                            renderStatusBadge(matchingEntry.status)
                          )
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F0EFEC] dark:bg-[#2C2C2C] text-[#625F58] dark:text-[#A19D95]">
                            Scheduled
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {extraSessionsOnSelectedDate.map(entry => (
                  <div
                    key={entry.id}
                    className="p-3 rounded-xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#383838] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-[#171613] dark:text-white truncate">
                        {entry.subject}
                      </p>
                      <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                        {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} •{' '}
                        {entry.teacherName || 'Faculty'}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {entry.status === 'pending' && onOpenAttendanceModal ? (
                        <button
                          type="button"
                          onClick={onOpenAttendanceModal}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-bold cursor-pointer"
                        >
                          <Camera className="w-3 h-3" />
                          Mark Live
                        </button>
                      ) : (
                        renderStatusBadge(entry.status)
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subject-Wise Attendance Summary Cards (Always Available) */}
      {mergedSubjectStats.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-[#7C4DEF]" />
              Subject-Wise Attendance Summary
            </h3>
            {subjectFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setSubjectFilter('all')}
                className="text-[11px] font-bold text-[#7C4DEF] dark:text-[#C3B1FF] hover:underline cursor-pointer"
              >
                Show All Subjects
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {mergedSubjectStats.map(st => {
              const isSelected =
                subjectFilter.trim().toLowerCase() === st.subject.trim().toLowerCase();
              return (
                <button
                  key={st.subject}
                  type="button"
                  onClick={() => setSubjectFilter(isSelected ? 'all' : st.subject)}
                  className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'bg-[#EFEAFF] dark:bg-[#7C4DEF]/20 border-[#7C4DEF]'
                      : 'bg-[#FCF8F5] dark:bg-[#242424] border-[#E5DACE] dark:border-[#343434] hover:border-[#7C4DEF]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#171613] dark:text-white truncate">
                      {st.subject}
                    </span>
                    <span className="text-[11px] font-black text-[#7C4DEF] dark:text-[#C3B1FF] shrink-0">
                      {st.percentage}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-[#E5DACE] dark:bg-[#383838] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${st.percentage}%`, backgroundColor: themePrimary }}
                    />
                  </div>
                  <div className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                    {st.present} Present / {st.total} Classes
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Always-Available Daily Attendance Report with Subject & Date Filters */}
      <div className="space-y-3 pt-1">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h3 className="text-xs sm:text-sm font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
            <Filter className="w-4 h-4 text-[#7C4DEF]" />
            Daily Attendance Report
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#F0EFEC] dark:bg-[#2C2C2C] text-[#625F58] dark:text-[#A19D95]">
              {filteredReportEntries.length}
            </span>
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            {/* Subject Filter Dropdown */}
            <select
              value={subjectFilter}
              onChange={e => setSubjectFilter(e.target.value)}
              aria-label="Filter report by Subject"
              className="px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#242424] text-xs text-[#171613] dark:text-white outline-none"
            >
              <option value="all">All Subjects</option>
              {allSubjects.map(subj => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>

            {/* Date Picker */}
            <input
              type="date"
              value={selectedDate}
              onChange={e => {
                handleJumpToDate(e.target.value);
                setDateScope('day');
              }}
              aria-label="Jump to Date"
              className="px-2.5 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#242424] text-xs text-[#171613] dark:text-white outline-none"
            />

            {/* Date Scope Toggle */}
            <div className="inline-flex rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FCF8F5] dark:bg-[#242424] p-0.5 text-[11px] font-semibold">
              {(['all', 'month', 'day'] as const).map(scope => (
                <button
                  key={scope}
                  type="button"
                  onClick={() => setDateScope(scope)}
                  className={`px-2.5 py-1 rounded-lg cursor-pointer transition-colors ${
                    dateScope === scope
                      ? 'text-white shadow-xs'
                      : 'text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white'
                  }`}
                  style={dateScope === scope ? { backgroundColor: themePrimary } : undefined}
                >
                  {scope === 'all' ? 'All Dates' : scope === 'month' ? 'This Month' : 'Selected Day'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredReportEntries.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] text-center text-xs text-[#625F58] dark:text-[#A19D95]">
            No attendance records match the current Subject / Date filter.
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="sm:hidden space-y-2">
              {filteredReportEntries.map(entry => (
                <div
                  key={entry.id}
                  className="p-3 rounded-2xl bg-[#FCF8F5] dark:bg-[#242424] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#171613] dark:text-white truncate">
                      {entry.subject}
                    </p>
                    <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                      {new Date(entry.timestamp).toLocaleDateString([], {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric'
                      })}{' '}
                      • {new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                    <p className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                      Teacher: {entry.teacherName || 'Faculty'}
                    </p>
                  </div>
                  <div className="shrink-0">{renderStatusBadge(entry.status)}</div>
                </div>
              ))}
            </div>

            {/* Desktop / Tablet Table */}
            <div className="hidden sm:block overflow-x-auto rounded-2xl border border-[#E5DACE] dark:border-[#343434]">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#FCF8F5] dark:bg-[#242424]">
                  <tr className="border-b border-[#E5DACE] dark:border-[#343434] text-[#625F58] dark:text-[#A19D95] text-[10px] uppercase font-bold">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Subject / Class</th>
                    <th className="py-2.5 px-3">Teacher</th>
                    <th className="py-2.5 px-3">Time</th>
                    <th className="py-2.5 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DACE]/60 dark:divide-[#2E2E2E]">
                  {filteredReportEntries.map(entry => (
                    <tr key={entry.id} className="hover:bg-[#FCF8F5]/80 dark:hover:bg-[#242424]/60">
                      <td className="py-2.5 px-3 font-medium text-[#171613] dark:text-white whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleDateString([], {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-[#7C4DEF] dark:text-[#C3B1FF]">
                        {entry.subject}
                      </td>
                      <td className="py-2.5 px-3 text-[#625F58] dark:text-[#A19D95]">
                        {entry.teacherName || 'Faculty'}
                      </td>
                      <td className="py-2.5 px-3 text-[#625F58] dark:text-[#A19D95] whitespace-nowrap">
                        {new Date(entry.timestamp).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit'
                        })}
                      </td>
                      <td className="py-2.5 px-3 text-right">{renderStatusBadge(entry.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
