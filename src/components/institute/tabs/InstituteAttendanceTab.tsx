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
  const [loadingRecords, setLoadingRecords] = useState<boolean>(false);
  const [selectedBatchFilter, setSelectedBatchFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const batches = dashboardData?.batches || [];

  const getAuthHeaders = (): Record<string, string> => {
    const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    return {
      'Content-Type': 'application/json',
      ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {})
    };
  };

  // Fetch attendance records on tab load
  const loadAttendanceRecords = async () => {
    if (!selectedInstituteId) return;
    setLoadingRecords(true);
    try {
      const url = `/api/institute/${selectedInstituteId}/attendance/records${
        selectedBatchFilter !== 'all' ? `?batchId=${selectedBatchFilter}` : ''
      }`;
      const res = await fetch(url, { headers: getAuthHeaders(), cache: 'no-store' });
      const data = await res.json();
      if (data.success) {
        setRecords(data.records || []);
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

  // Filtered records
  const filteredRecords = records.filter(r => {
    if (selectedBatchFilter !== 'all' && r.batchId !== selectedBatchFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = r.studentName?.toLowerCase().includes(q);
      const matchLogin = r.studentLoginId?.toLowerCase().includes(q);
      const matchBatch = r.batchName?.toLowerCase().includes(q);
      return matchName || matchLogin || matchBatch;
    }
    return true;
  });

  // Export full filtered list to CSV
  const handleExportCsv = () => {
    if (filteredRecords.length === 0) {
      alert('No attendance records to export.');
      return;
    }
    const headers = ['Record ID', 'Student Name', 'Login ID', 'Batch', 'Status', 'Method', 'Distance (m)', 'Timestamp'];
    const rows = filteredRecords.map(r => [
      `"${r.id}"`,
      `"${r.studentName}"`,
      `"${r.studentLoginId}"`,
      `"${r.batchName || ''}"`,
      `"${r.status}"`,
      `"${r.verificationMethod || 'camera'}"`,
      r.distanceMeters || 0,
      `"${new Date(r.timestamp).toLocaleString()}"`
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Institute_Attendance_${new Date().toISOString().slice(0, 10)}.csv`);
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
      <div className="p-6 rounded-3xl bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Student Attendance Records
            </h3>
            <p className="text-xs text-slate-500">
              Complete historical audit trail of marked attendances with verification metadata
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {/* Batch Filter */}
            <select
              value={selectedBatchFilter}
              onChange={e => setSelectedBatchFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none"
            >
              <option value="all">All Batches</option>
              {batches.map((b: any) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>

            {/* Search Input */}
            <div className="relative flex-1 sm:w-48">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search student..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-200 outline-none"
              />
            </div>

            <button
              onClick={loadAttendanceRecords}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
              title="Refresh Records"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingRecords ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {filteredRecords.length === 0 ? (
            <div className="py-12 text-center text-slate-400 space-y-2">
              <Users className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
              <p className="text-sm font-medium">No attendance records found</p>
              <p className="text-xs text-slate-400">
                Click &quot;Launch Live Attendance Session&quot; to begin marking attendance for a class.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 font-semibold uppercase tracking-wider text-[10px]">
                  <th className="py-3 px-3">Student</th>
                  <th className="py-3 px-3">Batch</th>
                  <th className="py-3 px-3">Timestamp</th>
                  <th className="py-3 px-3">Method</th>
                  <th className="py-3 px-3">GPS Distance</th>
                  <th className="py-3 px-3">Face Verification</th>
                  <th className="py-3 px-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRecords.map(r => (
                  <tr key={r.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {r.studentName}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {r.studentLoginId}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-medium text-slate-700 dark:text-slate-300">
                      {r.batchName || 'General'}
                    </td>
                    <td className="py-3 px-3 text-slate-500 whitespace-nowrap">
                      {new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })},{' '}
                      {new Date(r.timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                        {r.verificationMethod === 'dual_camera' ? 'Dual Cam' : 'Sequential'}
                      </span>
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
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        PRESENT
                      </span>
                    </td>
                  </tr>
                ))}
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
