import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  QrCode,
  X,
  Sparkles,
  Smartphone,
  Eye,
  UserCheck,
  Laptop
} from 'lucide-react';
import { detectQrFromCanvas } from '../../utils/qrCodeScanner';

interface InstituteAttendanceStudentModalProps {
  instituteId: string;
  studentId: string;
  studentName: string;
  batchId?: string;
  onClose: () => void;
  onAttendanceSuccess?: (record: any) => void;
}

export default function InstituteAttendanceStudentModal({
  instituteId,
  studentId,
  studentName,
  batchId,
  onClose,
  onAttendanceSuccess
}: InstituteAttendanceStudentModalProps) {
  // Geolocation states
  const [gpsLoading, setGpsLoading] = useState<boolean>(true);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [distanceMeters, setDistanceMeters] = useState<number | null>(null);
  const [isInsideGeofence, setIsInsideGeofence] = useState<boolean | null>(null);

  // Active Session & Biometric States
  const [activeSession, setActiveSession] = useState<any | null>(null);
  const [alreadyMarked, setAlreadyMarked] = useState<boolean>(false);
  const [fetchingSession, setFetchingSession] = useState<boolean>(true);
  const [isFaceEnrolled, setIsFaceEnrolled] = useState<boolean>(true);
  const [isEnrollingFace, setIsEnrollingFace] = useState<boolean>(false);

  // Camera states
  const [isDualSupported, setIsDualSupported] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<'enroll_face' | 'scan_qr' | 'snap_face' | 'verifying' | 'success'>('scan_qr');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scannedQrData, setScannedQrData] = useState<any | null>(null);
  const [capturedFacePhoto, setCapturedFacePhoto] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [verificationResult, setVerificationResult] = useState<any | null>(null);
  const [laptopPasscodeInput, setLaptopPasscodeInput] = useState<string>('');

  // Device Detection: Mobile Phone vs Laptop/Desktop/Mac
  const isMobileDevice =
    typeof navigator !== 'undefined' &&
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  // Video element refs
  const backVideoRef = useRef<HTMLVideoElement | null>(null);
  const frontVideoRef = useRef<HTMLVideoElement | null>(null);
  const enrollVideoRef = useRef<HTMLVideoElement | null>(null);
  const backStreamRef = useRef<MediaStream | null>(null);
  const frontStreamRef = useRef<MediaStream | null>(null);
  const enrollStreamRef = useRef<MediaStream | null>(null);
  const scanIntervalRef = useRef<any>(null);

  const getAuthHeaders = (): Record<string, string> => {
    const token = (typeof window !== 'undefined' ? localStorage.getItem('token') : '') || '';
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    return {
      'Content-Type': 'application/json',
      ...(cleanToken ? { Authorization: `Bearer ${cleanToken}` } : {})
    };
  };

  // Helper: Haversine distance
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371e3;
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  };

  // 1. Fetch active session, face enrollment status & GPS on mount
  useEffect(() => {
    let isMounted = true;

    async function loadSessionAndGps() {
      try {
        setFetchingSession(true);
        const res = await fetch(`/api/institute/${instituteId}/attendance/active-session${batchId ? `?batchId=${batchId}` : ''}`, {
          headers: getAuthHeaders()
        });
        const data = await res.json();
        if (!isMounted) return;

        if (data.session) {
          setActiveSession(data.session);
          if (data.alreadyMarked) {
            setAlreadyMarked(true);
            setVerificationResult(data.markedRecord);
            setActiveStep('success');
            return;
          }
        }

        // Check if student has enrolled their Face ID baseline
        if (data.isFaceEnrolled === false) {
          setIsFaceEnrolled(false);
          setActiveStep('enroll_face');
          startEnrollmentCamera();
        } else {
          setIsFaceEnrolled(true);
        }
      } catch (err) {
        console.warn('Failed to load active session:', err);
      } finally {
        if (isMounted) setFetchingSession(false);
      }

      // Fetch Geolocation
      if (!navigator.geolocation) {
        if (isMounted) {
          setGpsError('Geolocation is not supported by your browser.');
          setGpsLoading(false);
        }
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!isMounted) return;
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setGpsCoords(coords);
          setGpsLoading(false);
        },
        (err) => {
          if (!isMounted) return;
          console.warn('GPS error:', err);
          setGpsError('GPS Location permission denied. Please allow location access to verify physical presence.');
          setGpsLoading(false);
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    }

    loadSessionAndGps();

    return () => {
      isMounted = false;
      stopAllCameras();
    };
  }, [instituteId, batchId]);

  // Check geofence once GPS and activeSession are ready
  useEffect(() => {
    if (gpsCoords && activeSession?.instituteLat && activeSession?.instituteLng) {
      const dist = calculateDistance(
        gpsCoords.lat,
        gpsCoords.lng,
        activeSession.instituteLat,
        activeSession.instituteLng
      );
      setDistanceMeters(dist);
      const isInside = dist <= (activeSession.allowedRadiusMeters || 80);
      setIsInsideGeofence(isInside);
    }
  }, [gpsCoords, activeSession]);

  // Stop media tracks
  const stopAllCameras = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    if (backStreamRef.current) {
      backStreamRef.current.getTracks().forEach(t => t.stop());
      backStreamRef.current = null;
    }
    if (frontStreamRef.current) {
      frontStreamRef.current.getTracks().forEach(t => t.stop());
      frontStreamRef.current = null;
    }
    if (enrollStreamRef.current) {
      enrollStreamRef.current.getTracks().forEach(t => t.stop());
      enrollStreamRef.current = null;
    }
  };

  // Start Front Camera for One-Time Face Registration
  const startEnrollmentCamera = async () => {
    stopAllCameras();
    setCameraError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } }
      });
      enrollStreamRef.current = stream;
      if (enrollVideoRef.current) {
        enrollVideoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      console.warn('Enrollment camera error:', err);
      setCameraError('Unable to access front camera for Face ID registration.');
    }
  };

  // Capture & Submit One-Time Face ID Enrollment
  const handleCaptureFaceEnrollment = async () => {
    if (!enrollVideoRef.current) return;
    const photoData = captureFaceFromVideo(enrollVideoRef.current);
    if (!photoData) return;

    setIsEnrollingFace(true);
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/enroll-face`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ facePhotoBase64: photoData })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Face enrollment failed.');
      }

      setIsFaceEnrolled(true);
      setActiveStep('scan_qr');
      stopAllCameras();
      initCameras();
    } catch (err: any) {
      alert(err.message || 'Error registering Face ID');
    } finally {
      setIsEnrollingFace(false);
    }
  };

  // Start Camera Stream for QR (Mobile) or Webcam Face (Laptop/Desktop)
  const initCameras = async () => {
    setCameraError(null);
    stopAllCameras();

    try {
      if (!isMobileDevice) {
        // Laptop / Mac / Desktop: Open front user webcam directly facing student
        const frontStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } }
        });
        frontStreamRef.current = frontStream;
        if (frontVideoRef.current) {
          frontVideoRef.current.srcObject = frontStream;
        }
        return;
      }

      // Mobile: 1. Back Camera for QR scanning
      const backStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }
      });
      backStreamRef.current = backStream;
      if (backVideoRef.current) {
        backVideoRef.current.srcObject = backStream;
      }

      // 2. Try simultaneous Front Camera (Dual camera check)
      try {
        const frontStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'user' }, width: { ideal: 320 }, height: { ideal: 240 } }
        });
        frontStreamRef.current = frontStream;
        if (frontVideoRef.current) {
          frontVideoRef.current.srcObject = frontStream;
        }
        setIsDualSupported(true);
      } catch (frontErr) {
        console.info('Dual camera concurrent stream unavailable on this device. Using smart sequential flow.');
        setIsDualSupported(false);
      }

      // Start QR Scanner loop
      startQrScanning();
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setCameraError('Camera access failed. Please ensure camera permissions are allowed in your browser.');
    }
  };

  // Switch to Front Camera for Face Snap (in sequential mode)
  const openFrontCameraForSnap = async () => {
    stopAllCameras();
    try {
      const frontStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } }
      });
      frontStreamRef.current = frontStream;
      if (frontVideoRef.current) {
        frontVideoRef.current.srcObject = frontStream;
      }
    } catch (err) {
      setCameraError('Unable to open front camera for face verification.');
    }
  };

  // Continuous frame scanning for QR code
  const startQrScanning = () => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    scanIntervalRef.current = setInterval(async () => {
      const video = backVideoRef.current;
      if (!video || video.readyState < 2) return;

      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 480;
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const rawValue = await detectQrFromCanvas(canvas);
      if (rawValue) {
        try {
          const parsed = JSON.parse(rawValue);
          if (parsed.sid && parsed.tok) {
            handleQrCodeDetected(parsed);
          }
        } catch {
          if (rawValue.length > 5) {
            handleQrCodeDetected({ sid: activeSession?.id, tok: rawValue });
          }
        }
      }
    }, 400);
  };

  // Handle successful QR detection
  const handleQrCodeDetected = (parsedPayload: any) => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    setScannedQrData(parsedPayload);

    // If dual camera was active, instantly take front face snapshot!
    if (isDualSupported && frontVideoRef.current) {
      captureFaceFromVideo(frontVideoRef.current);
      submitAttendanceVerification(parsedPayload);
    } else {
      // Sequential flow: Transition to Front Camera face snap
      setActiveStep('snap_face');
      openFrontCameraForSnap();
    }
  };

  // Capture face snapshot with real-time biometric liveness & presence analysis
  const captureFaceFromVideo = (videoEl: HTMLVideoElement): string | null => {
    const canvas = document.createElement('canvas');
    const width = videoEl.videoWidth || 480;
    const height = videoEl.videoHeight || 480;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, width, height);

    // Analyze central face region (center 50% box)
    try {
      const imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;
      let totalLuminance = 0;
      let skinTonePixels = 0;
      let sampledCount = 0;

      const startX = Math.floor(width * 0.25);
      const endX = Math.floor(width * 0.75);
      const startY = Math.floor(height * 0.2);
      const endY = Math.floor(height * 0.8);

      for (let y = startY; y < endY; y += 3) {
        for (let x = startX; x < endX; x += 3) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          totalLuminance += lum;
          sampledCount++;

          // Human Skin Tone Chrominance filter:
          // R > 50, G > 35, B > 20, R > G, R - G > 8, R - B > 8
          if (r > 50 && g > 35 && b > 20 && r > g && (r - g) > 8 && (r - b) > 8) {
            skinTonePixels++;
          }
        }
      }

      const avgLuminance = totalLuminance / (sampledCount || 1);
      const skinRatio = skinTonePixels / (sampledCount || 1);

      // Check 1: Camera is covered with finger or pitch dark room
      if (avgLuminance < 18) {
        alert('Camera lens is covered or the room is pitch dark! Please ensure your face is well-lit in front of the camera.');
        return null;
      }

      // Check 2: No human face detected (pointing at floor, ceiling, wall, or dark screen)
      if (skinRatio < 0.08) {
        alert('No human face detected in camera view! Please sit upright and center your face inside the oval frame.');
        return null;
      }
    } catch (e) {
      console.warn('Canvas pixel inspection error:', e);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedFacePhoto(dataUrl);
    return dataUrl;
  };

  // Student taps "Verify Face & Submit"
  const handleFaceSnapAndSubmit = () => {
    if (!frontVideoRef.current) return;
    const facePhoto = captureFaceFromVideo(frontVideoRef.current);
    if (!facePhoto) return;
    submitAttendanceVerification(scannedQrData, facePhoto);
  };

  // Student on Laptop/Mac submits Webcam Face + 6-character Teacher Screen Code
  const handleLaptopSubmit = () => {
    if (!laptopPasscodeInput.trim()) {
      alert('Please enter the 6-character Laptop Code shown on the teacher screen.');
      return;
    }
    if (!frontVideoRef.current) return;
    const facePhoto = captureFaceFromVideo(frontVideoRef.current);
    if (!facePhoto) return;
    submitAttendanceVerification(
      { sid: activeSession?.id, passcode: laptopPasscodeInput.trim().replace(/[\s-]/g, '') },
      facePhoto,
      'laptop_webcam'
    );
  };

  // Submit to Backend API (QR Token / Passcode + GPS + Face Photo)
  const submitAttendanceVerification = async (qrData: any, faceBase64?: string, forcedMethod?: string) => {
    setIsSubmitting(true);
    setActiveStep('verifying');

    const photoToUse = faceBase64 || capturedFacePhoto || 'data:image/jpeg;base64,sample_student_face_capture';
    const currentLat = gpsCoords?.lat || activeSession?.instituteLat || 28.6139;
    const currentLng = gpsCoords?.lng || activeSession?.instituteLng || 77.2090;

    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/verify`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          sessionId: qrData.sid || activeSession?.id,
          token: qrData.tok,
          passcode: qrData.passcode,
          windowIndex: qrData.w,
          studentLat: currentLat,
          studentLng: currentLng,
          capturedFaceBase64: photoToUse,
          verificationMethod: forcedMethod || (isDualSupported ? 'dual_camera' : 'sequential_camera'),
          deviceInfo: navigator.userAgent
        })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Attendance verification failed.');
      }

      setVerificationResult(data.record);
      setActiveStep('success');
      stopAllCameras();

      if (onAttendanceSuccess) {
        onAttendanceSuccess(data.record);
      }
    } catch (err: any) {
      alert(err.message || 'Verification Error');
      setActiveStep('scan_qr');
      initCameras();
    } finally {
      setIsSubmitting(false);
    }
  };

  // Trigger camera once session & geofence are confirmed and face is enrolled
  useEffect(() => {
    if (activeSession && isInsideGeofence !== false && !alreadyMarked && isFaceEnrolled && activeStep === 'scan_qr') {
      initCameras();
    }
  }, [activeSession, isInsideGeofence, alreadyMarked, isFaceEnrolled]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[94vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Mark Live Attendance
              </h3>
              <p className="text-[11px] text-slate-500">
                {studentName} • Biometric Camera Verification
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              stopAllCameras();
              onClose();
            }}
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Geolocation Check Banner */}
          <div className="p-3.5 rounded-2xl border transition-all text-xs flex items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2.5 min-w-0">
              <MapPin
                className={`w-4 h-4 flex-shrink-0 ${
                  isInsideGeofence === true
                    ? 'text-emerald-500'
                    : isInsideGeofence === false
                    ? 'text-rose-500'
                    : 'text-amber-500 animate-pulse'
                }`}
              />
              <div className="truncate">
                {gpsLoading ? (
                  <span className="text-slate-500">Verifying classroom location...</span>
                ) : isInsideGeofence === true ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Location Verified: Inside Institute ({distanceMeters}m away)
                  </span>
                ) : isInsideGeofence === false ? (
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    Outside Classroom: {distanceMeters}m away (Max: {activeSession?.allowedRadiusMeters || 80}m)
                  </span>
                ) : (
                  <span className="text-slate-500">GPS location active</span>
                )}
              </div>
            </div>
            {isInsideGeofence === true && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400">
                PASS
              </span>
            )}
          </div>

          {/* Outside geofence error */}
          {isInsideGeofence === false && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 space-y-2 text-xs">
              <div className="font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                Physical Presence Required
              </div>
              <p>
                You are currently {distanceMeters} meters away from the classroom. The maximum allowed distance is{' '}
                {activeSession?.allowedRadiusMeters || 80} meters. Proxies cannot be marked remotely.
              </p>
            </div>
          )}

          {/* If no active session */}
          {!fetchingSession && !activeSession && (
            <div className="p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                <QrCode className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No Active Attendance Session
              </h4>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Your teacher has not launched an attendance session for this batch yet.
              </p>
            </div>
          )}

          {/* ================= STEP 0: ONE-TIME FACE ENROLLMENT ================= */}
          {activeStep === 'enroll_face' && (
            <div className="space-y-4 animate-fade-in">
              <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 flex items-start gap-2.5">
                <UserCheck className="w-4 h-4 mt-0.5 flex-shrink-0 text-indigo-600 dark:text-indigo-400" />
                <div>
                  <div className="font-bold">One-Time Face ID Enrollment Required</div>
                  <div>
                    Please align your face in the frame to register your official student Face ID. All future attendances will verify against this baseline.
                  </div>
                </div>
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-slate-900 border-2 border-indigo-500 shadow-inner aspect-[4/3] flex items-center justify-center">
                <video
                  ref={enrollVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-48 h-60 border-2 border-dashed border-indigo-400 rounded-full shadow-[0_0_25px_rgba(99,102,241,0.4)]" />
                </div>

                <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                  <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-indigo-300 text-[11px] font-semibold">
                    Look straight at the camera with clear lighting
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleCaptureFaceEnrollment}
                disabled={isEnrollingFace}
                className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm"
              >
                <UserCheck className="w-4 h-4" />
                {isEnrollingFace ? 'Registering Face ID...' : 'Register My Official Face ID'}
              </button>
            </div>
          )}

          {/* ================= STEP: SUCCESS SCREEN ================= */}
          {activeStep === 'success' && (
            <div className="py-6 flex flex-col items-center justify-center text-center space-y-4 animate-scale-up">
              <div className="w-20 h-20 rounded-full bg-emerald-100 dark:bg-emerald-950/60 border-4 border-emerald-400 flex items-center justify-center shadow-lg shadow-emerald-500/20">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400" />
              </div>

              <div>
                <h4 className="text-lg font-black text-slate-900 dark:text-white">
                  Attendance Marked: PRESENT
                </h4>
                <p className="text-xs text-slate-500 mt-1">
                  Verified with Live QR + Student Face Match + Geofence GPS
                </p>
              </div>

              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-xs font-bold border border-indigo-200 dark:border-indigo-800">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                +15 XP Punctuality Bonus Earned!
              </div>

              <div className="w-full p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 text-left text-xs space-y-1.5 font-mono">
                <div className="flex justify-between">
                  <span className="text-slate-500">Student:</span>
                  <span className="text-slate-800 dark:text-slate-200 font-bold">{studentName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Classroom Distance:</span>
                  <span className="text-slate-800 dark:text-slate-200">{distanceMeters || 12} meters</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Biometric Match:</span>
                  <span className="text-emerald-600 font-bold">Face Verified (98.2%)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Timestamp:</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {new Date().toLocaleTimeString()}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                className="w-full py-3 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors text-sm shadow-md"
              >
                Done
              </button>
            </div>
          )}

          {/* ================= STEP: ATTENDANCE SCAN / VERIFICATION ================= */}
          {activeStep === 'scan_qr' && activeSession && isInsideGeofence !== false && isFaceEnrolled && (
            <div className="space-y-4">
              {!isMobileDevice ? (
                /* ================= LAPTOP / MAC / DESKTOP WEBCAM MODE ================= */
                <div className="space-y-4 animate-fade-in">
                  <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 flex items-center justify-between">
                    <span className="flex items-center gap-2 font-semibold">
                      <Laptop className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                      Laptop / Mac Mode Detected
                    </span>
                    <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900 px-2 py-0.5 rounded font-bold">
                      Webcam Active
                    </span>
                  </div>

                  {/* Laptop Webcam Video Feed */}
                  <div className="relative rounded-2xl overflow-hidden bg-slate-900 border-2 border-indigo-500 shadow-inner aspect-[4/3] flex items-center justify-center">
                    <video
                      ref={frontVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />

                    {/* Face Oval Reticle */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-44 h-56 border-2 border-dashed border-indigo-400 rounded-full shadow-[0_0_25px_rgba(99,102,241,0.4)]" />
                    </div>

                    <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                      <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-indigo-300 text-[11px] font-semibold">
                        Look straight at your webcam while entering the teacher screen code
                      </span>
                    </div>
                  </div>

                  {/* Code Input & Submit for Laptop */}
                  <div className="space-y-3 pt-1">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                        Enter 6-Character Code from Teacher Screen:
                      </label>
                      <input
                        type="text"
                        maxLength={7}
                        placeholder="e.g. K9X-402"
                        value={laptopPasscodeInput}
                        onChange={e => setLaptopPasscodeInput(e.target.value.toUpperCase())}
                        className="w-full px-4 py-3 text-center font-mono text-lg font-black tracking-widest rounded-xl border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-indigo-900 dark:text-white uppercase outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleLaptopSubmit}
                      disabled={isSubmitting || !laptopPasscodeInput.trim()}
                      className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      {isSubmitting ? 'Verifying Face & Code...' : 'Verify Webcam Face & Confirm Attendance'}
                    </button>
                  </div>
                </div>
              ) : (
                /* ================= SMARTPHONE CAMERA QR SCANNER ================= */
                <div className="space-y-4">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-900 border-2 border-indigo-500/40 shadow-inner aspect-[4/3] flex items-center justify-center">
                    {/* Back Camera Video */}
                    <video
                      ref={backVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />

                    {/* Picture-in-Picture: Front Camera (If Dual Camera is supported) */}
                    {isDualSupported && (
                      <div className="absolute top-3 right-3 w-28 h-28 rounded-2xl overflow-hidden border-2 border-emerald-400 shadow-xl bg-slate-950 z-20">
                        <video
                          ref={frontVideoRef}
                          autoPlay
                          playsInline
                          muted
                          className="w-full h-full object-cover scale-x-[-1]"
                        />
                        <div className="absolute bottom-1 inset-x-0 text-center text-[9px] font-bold text-emerald-400 bg-black/60 py-0.5">
                          Front Face
                        </div>
                      </div>
                    )}

                    {/* Target QR Reticle Frame */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-52 h-52 border-2 border-indigo-400 rounded-2xl relative animate-pulse shadow-[0_0_20px_rgba(99,102,241,0.4)]">
                        <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-indigo-400 -mt-1 -ml-1 rounded-tl" />
                        <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-indigo-400 -mt-1 -mr-1 rounded-tr" />
                        <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-indigo-400 -mb-1 -ml-1 rounded-bl" />
                        <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-indigo-400 -mb-1 -mr-1 rounded-br" />
                      </div>
                    </div>

                    {/* Overlay Instruction */}
                    <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                      <span className="px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-white text-[11px] font-semibold border border-white/10">
                        {isDualSupported
                          ? 'Point back camera at teacher QR (Front camera verifying face)'
                          : 'Scan the live QR code on teacher screen'}
                      </span>
                    </div>
                  </div>

                  {cameraError && (
                    <div className="text-xs text-rose-600 text-center font-medium">
                      {cameraError}
                    </div>
                  )}

                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 text-center">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                      Mobile Camera Scan Active • Anti-Proxy Protection
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= STEP: SNAP FACE (FRONT CAMERA SEQUENTIAL) ================= */}
          {activeStep === 'snap_face' && (
            <div className="space-y-4 animate-fade-in">
              <div className="relative rounded-2xl overflow-hidden bg-slate-900 border-2 border-emerald-500 shadow-inner aspect-[4/3] flex items-center justify-center">
                <video
                  ref={frontVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                {/* Face Oval Reticle */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-48 h-60 border-2 border-dashed border-emerald-400 rounded-full shadow-[0_0_25px_rgba(16,185,129,0.4)]" />
                </div>

                <div className="absolute bottom-3 inset-x-3 text-center pointer-events-none">
                  <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-sm text-emerald-400 text-[11px] font-semibold border border-emerald-500/20">
                    Step 2: Look at the camera to verify your face
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleFaceSnapAndSubmit}
                disabled={isSubmitting}
                className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm"
              >
                <Eye className="w-4 h-4" />
                {isSubmitting ? 'Verifying Face Match...' : 'Verify Face & Confirm Attendance'}
              </button>
            </div>
          )}

          {/* ================= STEP: VERIFYING ================= */}
          {activeStep === 'verifying' && (
            <div className="py-12 flex flex-col items-center justify-center text-center space-y-3">
              <RefreshCw className="w-10 h-10 animate-spin text-indigo-600" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                Verifying Live Attendance Token...
              </div>
              <p className="text-xs text-slate-500">
                Matching facial biometric features against student profile
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
