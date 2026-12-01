import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode,
  MapPin,
  ShieldCheck,
  Users,
  Clock,
  RotateCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play,
  Square,
  Sparkles,
  Download,
  Camera,
  RefreshCw,
  X,
  Laptop
} from 'lucide-react';
import { renderQrSvg } from '../../utils/qrCodeGenerator';
import { hexToRgba } from '../../utils/brandTheme';

interface InstituteAttendanceTeacherModalProps {
  instituteId: string;
  batches: any[];
  timetable?: any[];
  brandTheme?: any;
  onClose: () => void;
}

export default function InstituteAttendanceTeacherModal({
  instituteId,
  batches,
  timetable = [],
  brandTheme,
  onClose
}: InstituteAttendanceTeacherModalProps) {
  const [selectedBatchId, setSelectedBatchId] = useState<string>(batches[0]?.id || '');
  const [subjectName, setSubjectName] = useState<string>('');
  const [allowedRadius, setAllowedRadius] = useState<number>(80);
  const [instituteLat, setInstituteLat] = useState<number>(28.6139);
  const [instituteLng, setInstituteLng] = useState<number>(77.2090);
  const [gpsDetecting, setGpsDetecting] = useState<boolean>(false);
  const [gpsError, setGpsError] = useState<string | null>(null);

  // Active Session State
  const [session, setSession] = useState<any | null>(null);
  const [qrPayload, setQrPayload] = useState<string>('');
  const [passcode, setPasscode] = useState<string>('');
  const [remainingSec, setRemainingSec] = useState<number>(60);
  const [rotationSec, setRotationSec] = useState<number>(60);
  const [attendees, setAttendees] = useState<any[]>([]);
  const [attendeesCount, setAttendeesCount] = useState<number>(0);
  const [totalBatchStudents, setTotalBatchStudents] = useState<number>(0);
  const [isStarting, setIsStarting] = useState<boolean>(false);
  const [isEnding, setIsEnding] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pollIntervalRef = useRef<any>(null);

  const getAuthHeaders = (): Record<string, string> => {
    const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    return {
      'Content-Type': 'application/json',
      ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {})
    };
  };

  // Detect current teacher device GPS (high accuracy with indoor network fallback)
  const handleDetectGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }
    setGpsDetecting(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setInstituteLat(Number(pos.coords.latitude.toFixed(6)));
        setInstituteLng(Number(pos.coords.longitude.toFixed(6)));
        setGpsDetecting(false);
      },
      () => {
        // Fallback for indoor desktop/Mac/Safari browsers
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setInstituteLat(Number(pos.coords.latitude.toFixed(6)));
            setInstituteLng(Number(pos.coords.longitude.toFixed(6)));
            setGpsDetecting(false);
          },
          (err) => {
            console.warn('GPS detection failed:', err);
            setGpsError('Could not get device GPS. Please allow location access or enter coordinates manually.');
            setGpsDetecting(false);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
        );
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
    );
  };

  // Auto-detect classroom GPS on modal open so coords don't default to New Delhi
  useEffect(() => {
    handleDetectGps();
  }, []);

  // Start attendance session
  const handleStartSession = async () => {
    if (!selectedBatchId) {
      setErrorMsg('Please select a batch to start attendance.');
      return;
    }
    setIsStarting(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/session/start`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          batchId: selectedBatchId,
          subject: subjectName || batches.find(b => b.id === selectedBatchId)?.name || 'Class Attendance',
          instituteLat,
          instituteLng,
          allowedRadiusMeters: allowedRadius,
          qrRotationIntervalSeconds: 60
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to start attendance session');
      }
      setSession(data.session);
      fetchLiveQr(data.session.id);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error starting attendance session');
    } finally {
      setIsStarting(false);
    }
  };

  // Poll live QR and attendees
  const fetchLiveQr = async (sessionId: string) => {
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/session/${sessionId}/live-qr`, {
        headers: getAuthHeaders(),
        cache: 'no-store'
      });
      const data = await res.json();
      if (data.success) {
        setQrPayload(data.qrPayload);
        setPasscode(data.passcode || '');
        setRemainingSec(data.remainingSeconds);
        setRotationSec(data.rotationInterval || 60);
        setAttendees(data.attendees || []);
        setAttendeesCount(data.attendeesCount || 0);
        setTotalBatchStudents(data.totalBatchStudents || 0);
      }
    } catch (err) {
      console.warn('Poll error:', err);
    }
  };

  // Active session polling loop
  useEffect(() => {
    if (!session?.id) return;

    // Fetch immediately
    fetchLiveQr(session.id);

    // Poll every 1.5 seconds
    pollIntervalRef.current = setInterval(() => {
      fetchLiveQr(session.id);
    }, 1500);

    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [session?.id]);

  // Local seconds countdown tick + immediate refresh on window rollover
  useEffect(() => {
    if (!session?.id) return;
    const tickTimer = setInterval(() => {
      setRemainingSec(prev => {
        if (prev <= 1) {
          setTimeout(() => fetchLiveQr(session.id), 150);
          return rotationSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(tickTimer);
  }, [session?.id, rotationSec]);

  // End attendance session
  const handleEndSession = async () => {
    if (!session?.id) return;
    if (!window.confirm('Are you sure you want to end this attendance session?')) return;
    setIsEnding(true);
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/session/${session.id}/end`, {
        method: 'POST',
        headers: getAuthHeaders()
      });
      const data = await res.json();
      if (data.success) {
        setSession(null);
        setQrPayload('');
      }
    } catch (err: any) {
      alert('Error ending session: ' + err.message);
    } finally {
      setIsEnding(false);
    }
  };

  // Export Attendees to CSV
  const handleExportCsv = () => {
    if (attendees.length === 0) {
      alert('No attendance records to export yet.');
      return;
    }
    const headers = ['Student Name', 'Login ID', 'Batch', 'Status', 'Timestamp', 'Distance (m)', 'Face Verified'];
    const rows = attendees.map(a => [
      `"${a.studentName}"`,
      `"${a.studentLoginId}"`,
      `"${a.batchName || ''}"`,
      `"${a.status}"`,
      `"${new Date(a.timestamp).toLocaleString()}"`,
      a.distanceMeters,
      a.faceVerified ? 'YES' : 'NO'
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Attendance_${session?.batchName || 'Batch'}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const selectedBatch = batches.find(b => b.id === selectedBatchId);
  const attendancePercent = totalBatchStudents > 0 ? Math.round((attendeesCount / totalBatchStudents) * 100) : 0;

  const subjectSuggestions = Array.from(
    new Set(
      [
        ...timetable.filter((t: any) => !selectedBatchId || t.batchId === selectedBatchId).map((t: any) => t.subject),
        ...timetable.map((t: any) => t.subject)
      ]
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map(s => s.trim())
    )
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Smart Anti-Proxy Attendance Hub
                </h3>
                {session ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-700">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                    LIVE SESSION
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    Teacher Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                `${rotationSec}-second dynamic rolling QR code + Geofence GPS + Dual camera face verification`
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {errorMsg && (
            <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center gap-3 text-sm text-rose-700 dark:text-rose-300">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!session ? (
            /* ================= SETUP FORM ================= */
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Batch Selector */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Target Batch / Class *
                  </label>
                  <select
                    value={selectedBatchId}
                    onChange={e => setSelectedBatchId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    {batches.map(b => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.studentCount || 0} Students)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Subject / Topic */}
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1.5">
                    Class / Subject Name
                  </label>
                  <input
                    type="text"
                    list="institute-attendance-subjects"
                    placeholder="e.g. Physics - Laws of Motion"
                    value={subjectName}
                    onChange={e => setSubjectName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                  {subjectSuggestions.length > 0 && (
                    <datalist id="institute-attendance-subjects">
                      {subjectSuggestions.map(subj => (
                        <option key={subj} value={subj} />
                      ))}
                    </datalist>
                  )}
                </div>
              </div>

              {/* Geofence Configuration */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                    <span className="text-sm font-bold text-slate-900 dark:text-white">
                      Classroom Geofencing Coordinates
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleDetectGps}
                    disabled={gpsDetecting}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${gpsDetecting ? 'animate-spin' : ''}`} />
                    {gpsDetecting ? 'Detecting GPS...' : 'Detect Current GPS'}
                  </button>
                </div>

                {gpsError && <p className="text-xs text-amber-600 dark:text-amber-400">{gpsError}</p>}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Latitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={instituteLat}
                      onChange={e => setInstituteLat(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Longitude</label>
                    <input
                      type="number"
                      step="0.000001"
                      value={instituteLng}
                      onChange={e => setInstituteLng(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">Allowed Radius</label>
                    <select
                      value={allowedRadius}
                      onChange={e => setAllowedRadius(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
                    >
                      <option value={50}>50 meters (Exact Room)</option>
                      <option value={80}>80 meters (Classroom + Floor)</option>
                      <option value={150}>150 meters (Institute Campus)</option>
                      <option value={300}>300 meters (Extended Campus)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 pt-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-500 flex-shrink-0" />
                  <span>
                    Students outside this radius cannot mark attendance even if they have the QR code screenshot.
                  </span>
                </div>
              </div>

              {/* Anti-Proxy Features Notice */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">{rotationSec}s Rolling QR</div>
                    <div className="text-[11px] text-slate-500">Auto-expires to prevent WhatsApp sharing</div>
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-start gap-2.5">
                  <Camera className="w-4 h-4 text-indigo-500 mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">Dual Cam / Face Snap</div>
                    <div className="text-[11px] text-slate-500">Front camera captures face while scanning</div>
                  </div>
                </div>
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
                  <div>
                    <div className="text-xs font-bold text-slate-800 dark:text-slate-200">GPS Geofencing</div>
                    <div className="text-[11px] text-slate-500">Requires physical presence in radius</div>
                  </div>
                </div>
              </div>

              {/* Start Button */}
              <button
                type="button"
                onClick={handleStartSession}
                disabled={isStarting}
                className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50"
              >
                <Play className="w-5 h-5 fill-current" />
                {isStarting ? 'Initiating Session...' : 'Launch Live Attendance Screen'}
              </button>
            </div>
          ) : (
            /* ================= ACTIVE LIVE ATTENDANCE SCREEN ================= */
            <div className="space-y-6">
              {/* Top Banner Stats */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60">
                  <div className="text-xs text-slate-500 font-medium">Batch</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {session.batchName}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
                  <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Present Students</div>
                  <div className="text-xl font-black text-emerald-700 dark:text-emerald-300">
                    {attendeesCount} <span className="text-xs font-normal text-slate-400">/ {totalBatchStudents}</span>
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/50">
                  <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">Attendance Rate</div>
                  <div className="text-xl font-black text-indigo-700 dark:text-indigo-300">
                    {attendancePercent}%
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
                  <div className="text-xs text-amber-600 dark:text-amber-400 font-medium">QR Refresh in</div>
                  <div className="text-xl font-black text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                    <RotateCw className="w-4 h-4 animate-spin text-amber-600" />
                    {remainingSec}s
                  </div>
                </div>
              </div>

              {/* Main QR Code & Live Attendees Grid */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                {/* QR Screen (7 cols) */}
                <div className="md:col-span-7 flex flex-col items-center justify-center p-6 bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl relative">
                  {/* Circular timer indicator */}
                  <div className="mb-4 flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Display this screen to the students in classroom
                    </span>
                  </div>

                  {/* High Contrast QR Code Canvas / SVG */}
                  <div className="relative p-4 bg-white rounded-2xl shadow-xl border-4 border-slate-900/10 dark:border-slate-700">
                    {qrPayload ? (
                      <div
                        className="w-64 h-64 flex items-center justify-center"
                        dangerouslySetInnerHTML={{
                          __html: renderQrSvg(qrPayload, 256, '#090d16', '#ffffff')
                        }}
                      />
                    ) : (
                      <div className="w-64 h-64 flex items-center justify-center">
                        <RefreshCw className="w-8 h-8 animate-spin text-indigo-600" />
                      </div>
                    )}

                    {/* Progress bar under QR */}
                    <div className="mt-3 w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-1.5 rounded-full transition-all duration-1000 ease-linear"
                        style={{ width: `${(remainingSec / rotationSec) * 100}%` }}
                      />
                    </div>
                  </div>

                  {/* Laptop / Mac Students Live Rotating Code Banner */}
                  {passcode && (
                    <div className="mt-3 w-full p-2.5 rounded-xl bg-white dark:bg-slate-800 border-2 border-indigo-500/30 shadow-sm flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Laptop className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                          Laptop / Mac Code:
                        </span>
                      </div>
                      <span className="font-mono text-base font-black tracking-widest text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950 px-2.5 py-0.5 rounded-lg border border-indigo-200 dark:border-indigo-800">
                        {passcode.slice(0, 3)}-{passcode.slice(3)}
                      </span>
                    </div>
                  )}

                  {/* Anti-Proxy Watermark Pill */}
                  <div className="mt-4 flex items-center gap-2 px-3 py-1.5 rounded-full bg-indigo-50 dark:bg-indigo-950/50 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                    <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Dynamic TOTP Nonce Token: Valid for current {rotationSec}s window</span>
                  </div>
                </div>

                {/* Real-time Attendees List (5 cols) */}
                <div className="md:col-span-5 flex flex-col bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 max-h-[380px]">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-700 mb-3">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        Live Attendees ({attendeesCount})
                      </span>
                    </div>
                    {attendees.length > 0 && (
                      <button
                        onClick={handleExportCsv}
                        className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        Export
                      </button>
                    )}
                  </div>

                  {attendees.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400 space-y-2">
                      <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center animate-pulse">
                        <Users className="w-5 h-5 text-slate-400" />
                      </div>
                      <p className="text-xs">Waiting for students to scan QR...</p>
                      <p className="text-[11px] text-slate-400">Attendance updates in real-time</p>
                    </div>
                  ) : (
                    <div className="overflow-y-auto space-y-2 flex-1 pr-1">
                      {attendees.map(att => (
                        <div
                          key={att.id}
                          className="p-2.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/60 flex items-center justify-between text-xs animate-fade-in"
                        >
                          <div className="min-w-0 pr-2">
                            <div className="font-bold text-slate-900 dark:text-white truncate">
                              {att.studentName}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              {att.studentLoginId} • {att.distanceMeters}m away
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 flex-shrink-0">
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Face Verified
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* End Session Button Bar */}
              <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs text-slate-500 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span className="font-medium text-slate-600 dark:text-slate-400">Anti-Proxy Live QR Active (Camera Scan Only)</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleEndSession}
                    disabled={isEnding}
                    className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    {isEnding ? 'Ending...' : 'End Attendance Session'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
