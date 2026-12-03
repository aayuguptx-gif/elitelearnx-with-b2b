import React, { useState, useEffect } from 'react';
import {
  QrCode,
  Users,
  MapPin,
  ShieldCheck,
  Calendar,
  Clock,
  Play,
  Download,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Search,
  Filter,
  Eye,
  Camera
} from 'lucide-react';
import { type InstitutePortalContext } from '../portalTypes';
import InstituteAttendanceTeacherModal from '../InstituteAttendanceTeacherModal';

export default function InstituteAttendanceTab({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    activeTab,
    selectedInstituteId,
    dashboardData,
    effectiveRole,
    themePrimary = '#4f46e5'
  } = ctx;

  const [showTeacherModal, setShowTeacherModal] = useState<boolean>(false);
  const [records, setRecords] = useState<any[]>([]);
  const [filterOptions, setFilterOptions] = useState<{
    subjects: string[];
    teachers: { id: string; name: string }[];
    batches: { id: string; name: string }[];
  }>({ subjects: [], teachers: [], batches: [] });
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('all');
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('all');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const batches = dashboardData?.batches || [];
  const members = dashboardData?.members || [];
  const timetable = dashboardData?.timetable || [];

  const getLocalDateKey = (isoOrDate: string) => {
    const d = new Date(isoOrDate);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const todayLocalKey = getLocalDateKey(new Date().toISOString());

  const getAuthHeaders = (): Record<string, string> => {
    const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    return {
      'Content-Type': 'application/json',
      ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {})
    };
  };

  // Fetch attendance records on tab load (filtering applied cleanly with local timezone accuracy)
  const loadAttendanceRecords = async () => {
    if (!selectedInstituteId) return;
    setLoadingRecords(true);
    try {
      const url = `/api/institute/${selectedInstituteId}/attendance/records${
        selectedBatchFilter !== 'all' ? `?batchId=${encodeURIComponent(selectedBatchFilter)}` : ''
      }`;
      const res = await fetch(url, { headers: getAuthHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setRecords(data.records || []);
        if (data.filterOptions) {
          setFilterOptions({
            subjects: Array.isArray(data.filterOptions.subjects) ? data.filterOptions.subjects : [],
            teachers: Array.isArray(data.filterOptions.teachers) ? data.filterOptions.teachers : [],
            batches: Array.isArray(data.filterOptions.batches) ? data.filterOptions.batches : []
          });
        }
      }
    } catch (err) {
      console.warn('Failed to load attendance records:', err);
    } finally {
      setLoadingRecords(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'attendance') {
      loadAttendanceRecords();
    }
  }, [activeTab, selectedInstituteId, selectedBatchFilter]);

  useEffect(() => {
    if (activeTab !== 'attendance' || !selectedInstituteId || showTeacherModal) return;
    const timer = setInterval(() => {
      loadAttendanceRecords();
    }, 8000);
    return () => clearInterval(timer);
  }, [activeTab, selectedInstituteId, selectedBatchFilter, showTeacherModal]);

  if (activeTab !== 'attendance') return null;

  const availableSubjects = Array.from(
    new Set([
      ...filterOptions.subjects,
      ...timetable.map((t: any) => t.subject).filter(Boolean),
      ...records.map(r => r.subject).filter(Boolean)
    ])
  ).sort((a, b) => a.localeCompare(b));

  const teacherOptionMap = new Map<string, { id: string; name: string }>();
  for (const t of filterOptions.teachers) {
    if (t?.name) teacherOptionMap.set(t.id || t.name.toLowerCase(), { id: t.id || t.name, name: t.name });
  }
  for (const m of members) {
    if (m?.status !== 'deleted' && (m?.role === 'teacher' || m?.role === 'institute_admin') && m?.name) {
      const key = m.userId || m.id || m.name.toLowerCase();
      if (!teacherOptionMap.has(key)) teacherOptionMap.set(key, { id: key, name: m.name });
    }
  }
  const availableTeachers = Array.from(teacherOptionMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Filtered records across Date, Class/Subject, Teacher, Batch, and Search
  const filteredRecords = records.filter(r => {
    if (selectedBatchFilter !== 'all' && r.batchId !== selectedBatchFilter) return false;
    if (selectedDateFilter) {
      const localDay = getLocalDateKey(r.timestamp);
      if (localDay !== selectedDateFilter && r.date !== selectedDateFilter) return false;
    }
    if (selectedSubjectFilter !== 'all') {
      const recSubj = (r.subject || r.batchName || '').trim().toLowerCase();
      if (recSubj !== selectedSubjectFilter.trim().toLowerCase()) return false;
    }
    if (selectedTeacherFilter !== 'all') {
      const filterObj = availableTeachers.find(t => t.id === selectedTeacherFilter);
      const targetId = selectedTeacherFilter.toLowerCase();
      const targetName = (filterObj?.name || '').trim().toLowerCase();
      const recTeacherId = (r.teacherId || '').toLowerCase();
      const recTeacherName = (r.teacherName || '').trim().toLowerCase();
      const idMatch = recTeacherId && recTeacherId === targetId;
      const nameMatch = targetName && recTeacherName === targetName;
      if (!idMatch && !nameMatch) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = r.studentName?.toLowerCase().includes(q);
      const matchLogin = r.studentLoginId?.toLowerCase().includes(q);
      const matchBatch = r.batchName?.toLowerCase().includes(q);
      const matchSubject = r.subject?.toLowerCase().includes(q);
      const matchTeacher = r.teacherName?.toLowerCase().includes(q);
      const matchRemark = r.manualRemark?.toLowerCase().includes(q);
      const matchUpdater = r.manualUpdatedByName?.toLowerCase().includes(q);
      return matchName || matchLogin || matchBatch || matchSubject || matchTeacher || matchRemark || matchUpdater;
    }
    return true;
  });

  const hasActiveFilters =
    selectedBatchFilter !== 'all' ||
    Boolean(selectedDateFilter) ||
    selectedSubjectFilter !== 'all' ||
    selectedTeacherFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const clearAllFilters = () => {
    setSelectedBatchFilter('all');
    setSelectedDateFilter('');
    setSelectedSubjectFilter('all');
    setSelectedTeacherFilter('all');
    setSearchQuery('');
  };

  const uniqueStudentsCount = new Set(filteredRecords.map(r => r.studentId || r.studentLoginId)).size;
  const uniqueSubjectsCount = new Set(filteredRecords.map(r => r.subject || r.batchName).filter(Boolean)).size;
  const uniqueTeachersCount = new Set(filteredRecords.map(r => r.teacherName || r.teacherId).filter(Boolean)).size;

  // Export full filtered list to CSV
  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      alert('No attendance records to export.');
      return;
    }
    const headers = [
      'Record ID',
      'Date',
      'Class / Subject',
      'Teacher',
      'Batch',
      'Student Name',
      'Login ID',
      'Status',
      'Method',
      'Manual Override',
      'Manual Remark',
      'Updated By',
      'Updated At',
      'Distance (m)',
      'Face Confidence (%)',
      'Timestamp'
    ];
    const rows = filteredRecords.map(r => [
      `"${r.id}"`,
      `"${getLocalDateKey(r.timestamp)}"`,
      `"${r.subject || r.batchName || 'General'}"`,
      `"${r.teacherName || 'Faculty'}"`,
      `"${r.batchName || ''}"`,
      `"${r.studentName}"`,
      `"${r.studentLoginId}"`,
      `"${r.status}"`,
      `"${r.verificationMethod || 'camera'}"`,
      `"${r.isManualOverride || r.verificationMethod === 'manual_override' ? 'Yes' : 'No'}"`,
      `"${String(r.manualRemark || '').replace(/"/g, '""')}"`,
      `"${String(r.manualUpdatedByName || '').replace(/"/g, '""')}"`,
      `"${r.manualUpdatedAt ? new Date(r.manualUpdatedAt).toLocaleString() : ''}"`,
      r.distanceMeters || 0,
      r.faceConfidenceScore || '',
      `"${new Date(r.timestamp).toLocaleString()}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Institute_Attendance_${selectedDateFilter || new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Top Banner & Launch Action */}
      <div className="p-6 rounded-3xl bg-gradient-to-r from-indigo-900 via-indigo-800 to-purple-900 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-10 flex items-center justify-center pointer-events-none">
          <QrCode className="w-80 h-80" />
        </div>

        <div className="relative z-10 max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-semibold text-indigo-200 border border-white/10">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Anti-Proxy Security Suite • 100% Punctuality Guarantee</span>
          </div>

          <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
            Smart Attendance Control Hub
          </h2>

          <p className="text-sm text-indigo-100/90 leading-relaxed">
            Generate rotating dynamic metadata QR codes from this panel. Students must scan the live screen while front camera verifies facial liveness and GPS confirms physical classroom presence.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowTeacherModal(true)}
              className="px-6 py-3 rounded-2xl bg-white text-indigo-900 font-bold text-sm shadow-lg hover:bg-indigo-50 transition-all flex items-center gap-2 transform active:scale-95"
            >
              <Play className="w-4 h-4 fill-current text-indigo-600" />
              Launch Live Attendance Session
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm backdrop-blur-md border border-white/20 transition-all flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              Export Attendance Log
            </button>
          </div>
        </div>
      </div>

      {/* 3 Pillars Overview */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            60s Dynamic Rolling QR
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            QR refreshes automatically using cryptographically signed TOTP nonces. Screen photo captures sent over chat expire in 60 seconds.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <Camera className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Dual Camera Face Verification
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Back camera scans teacher's live QR while front camera captures the student's face with liveness detection to prevent impersonation.
          </p>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-slate-800 shadow-sm space-y-2">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <MapPin className="w-5 h-5" />
          </div>
          <h4 className="text-sm font-bold text-slate-900 dark:text-white">
            Classroom Geofencing
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Enforces strict Haversine radius validation (50–100m). Any attempt from outside the institute premises is automatically rejected.
          </p>
        </div>
      </div>

      {/* Attendance Logs Table Section */}
      <div className="p-4 sm:p-6 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Filter className="w-4 h-4 text-indigo-500" />
              Student Attendance Records
            </h3>
            <p className="text-xs text-slate-500">
              Filter attendance logs by Date, Class / Subject, Teacher, or Batch
            </p>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-3 py-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
              >
                Clear Filters
              </button>
            )}
            <button
              type="button"
              onClick={loadAttendanceRecords}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors cursor-pointer"
              title="Refresh Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRecords ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Multi-Filter Controls: Date, Class/Subject, Teacher, Batch, Search */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {/* Date Filter */}
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={selectedDateFilter}
              onChange={e => setSelectedDateFilter(e.target.value)}
              aria-label="Filter by Date"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
            <button
              type="button"
              onClick={() => setSelectedDateFilter(selectedDateFilter === todayLocalKey ? '' : todayLocalKey)}
              className={`px-2.5 py-2 rounded-xl border text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                selectedDateFilter === todayLocalKey
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
              }`}
              title="Toggle Today's Attendance"
            >
              Today
            </button>
          </div>

          {/* Class / Subject Filter */}
          <select
            value={selectedSubjectFilter}
            onChange={e => setSelectedSubjectFilter(e.target.value)}
            aria-label="Filter by Class or Subject"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
          >
            <option value="all">All Classes / Subjects</option>
            {availableSubjects.map(subj => (
              <option key={subj} value={subj}>
                {subj}
              </option>
            ))}
          </select>

          {/* Teacher Filter */}
          <select
            value={selectedTeacherFilter}
            onChange={e => setSelectedTeacherFilter(e.target.value)}
            aria-label="Filter by Teacher"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
          >
            <option value="all">All Teachers</option>
            {availableTeachers.map(t => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>

          {/* Batch Filter */}
          <select
            value={selectedBatchFilter}
            onChange={e => setSelectedBatchFilter(e.target.value)}
            aria-label="Filter by Batch"
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
          >
            <option value="all">All Batches</option>
            {batches.map((b: any) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search student, class, teacher..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>
        </div>

        {/* Filtered Analytics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <div className="text-[10px] font-bold uppercase text-slate-500">Filtered Entries</div>
            <div className="text-lg font-black text-slate-900 dark:text-white">{filteredRecords.length}</div>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50">
            <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Unique Students</div>
            <div className="text-lg font-black text-emerald-700 dark:text-emerald-300">{uniqueStudentsCount}</div>
          </div>
          <div className="p-3 rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50">
            <div className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-400">Classes / Subjects</div>
            <div className="text-lg font-black text-indigo-700 dark:text-indigo-300">{uniqueSubjectsCount}</div>
          </div>
          <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50">
            <div className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-400">Teachers</div>
            <div className="text-lg font-black text-amber-700 dark:text-amber-300">{uniqueTeachersCount}</div>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {filteredRecords.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium">No attendance records found</p>
              <p className="text-xs text-slate-400">
                {hasActiveFilters
                  ? 'Try adjusting or clearing your Date, Class, Teacher, or Batch filters.'
                  : 'Click "Launch Live Attendance Session" to begin marking attendance for a class.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-3">Student</th>
                  <th className="py-3 px-3">Class / Subject</th>
                  <th className="py-3 px-3">Teacher</th>
                  <th className="py-3 px-3">Batch</th>
                  <th className="py-3 px-3">Date &amp; Time</th>
                  <th className="py-3 px-3">Method</th>
                  <th className="py-3 px-3">Remark / Audit</th>
                  <th className="py-3 px-3">GPS</th>
                  <th className="py-3 px-3">Face Match</th>
                  <th className="py-3 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map(r => {
                  const isManual = Boolean(r.isManualOverride || r.verificationMethod === 'manual_override');
                  const statusUpper = String(r.status || 'present').toLowerCase();
                  return (
                  <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {r.studentName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {r.studentLoginId}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-semibold text-indigo-700 dark:text-indigo-300">
                      {r.subject || r.batchName || 'General'}
                    </td>
                    <td className="py-3 px-3 text-slate-700 dark:text-slate-300">
                      {r.teacherName || 'Faculty'}
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">
                      {r.batchName || 'General'}
                    </td>
                    <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                      {new Date(r.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })} •{' '}
                      {new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </td>
                    <td className="py-3 px-3">
                      {isManual ? (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap">
                          Manual Override
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                          {r.verificationMethod === 'laptop_webcam'
                            ? 'Webcam'
                            : r.verificationMethod === 'dual_camera'
                            ? 'Dual Cam'
                            : 'Sequential'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 max-w-[240px]">
                      {isManual && r.manualRemark ? (
                        <div className="space-y-0.5">
                          <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200 leading-snug">
                            {r.manualRemark}
                          </p>
                          {r.manualUpdatedByName && (
                            <p className="text-[10px] text-slate-400">
                              By {r.manualUpdatedByName}
                              {r.manualUpdatedAt
                                ? ` • ${new Date(r.manualUpdatedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}`
                                : ''}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300 font-medium">
                        <MapPin className="w-3 h-3 text-emerald-500" />
                        {r.distanceMeters || 0}m
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {r.faceVerified ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Match ({r.faceConfidenceScore || 97}%)
                        </span>
                      ) : (
                        <span className="text-slate-400">{isManual ? 'Manual' : 'Pending'}</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-bold ${
                          statusUpper === 'present'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : statusUpper === 'flagged'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        }`}
                      >
                        {statusUpper.toUpperCase()}
                      </span>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Teacher Dynamic QR Live Modal */}
      {showTeacherModal && (
        <InstituteAttendanceTeacherModal
          instituteId={selectedInstituteId}
          batches={batches}
          timetable={timetable}
          brandTheme={{ primaryColor: themePrimary }}
          onClose={() => {
            setShowTeacherModal(false);
            loadAttendanceRecords();
          }}
        />
      )}
    </div>
  );
}
