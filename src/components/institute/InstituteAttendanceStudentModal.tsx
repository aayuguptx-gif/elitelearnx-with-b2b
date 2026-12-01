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

  // Camera & Anti-Proxy Liveness states
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'starting' | 'active' | 'error'>('idle');
  const [qrFacingMode, setQrFacingMode] = useState<'environment' | 'user'>('environment');
  const [useMobileCodeMode, setUseMobileCodeMode] = useState<boolean>(false);
  const [activeStep, setActiveStep] = useState<'enroll_face' | 'scan_qr' | 'snap_face' | 'verifying' | 'success'>('scan_qr');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [capturedFacePhoto, setCapturedFacePhoto] = useState<string | null>(null);
  const [neutralFacePhoto, setNeutralFacePhoto] = useState<string | null>(null);
  const [livenessSubStep, setLivenessSubStep] = useState<'neutral' | 'challenge'>('neutral');
  const [challengeData, setChallengeData] = useState<{
    challengeToken: string;
    instruction: string;
    expiresAt: number;
    method: string;
  } | null>(null);
  const [challengeRemainingSec, setChallengeRemainingSec] = useState<number>(60);
  const [isRequestingChallenge, setIsRequestingChallenge] = useState<boolean>(false);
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
  const qrHandledRef = useRef<boolean>(false);
  const qrScanInFlightRef = useRef<boolean>(false);
  const neutralSamplePixelsRef = useRef<Uint8ClampedArray | null>(null);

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

      // Fetch Geolocation (with indoor low-accuracy fallback)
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
          setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
          setGpsLoading(false);
        },
        () => {
          if (!isMounted) return;
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              if (!isMounted) return;
              setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
              setGpsLoading(false);
            },
            (err) => {
              if (!isMounted) return;
              console.warn('GPS error:', err);
              setGpsError('GPS Location permission denied. Please allow location access to verify physical presence.');
              setGpsLoading(false);
            },
            { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
          );
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
      );
    }

    loadSessionAndGps();

    return () => {
      isMounted = false;
      stopAllCameras();
    };
  }, [instituteId, batchId]);

  const retryGpsLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser.');
      setGpsLoading(false);
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsLoading(false);
      },
      () => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setGpsCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
            setGpsLoading(false);
          },
          (err) => {
            console.warn('GPS error:', err);
            setGpsError('GPS Location permission denied. Allow location access to verify physical presence.');
            setGpsLoading(false);
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 }
        );
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 30000 }
    );
  };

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

  // Attach MediaStream reliably for iOS Safari / Android Chrome / Desktop
  const attachStreamToVideo = (videoEl: HTMLVideoElement | null, stream: MediaStream | null) => {
    if (!videoEl || !stream) return;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.setAttribute('playsinline', 'true');
    videoEl.setAttribute('webkit-playsinline', 'true');
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    videoEl.play().catch(() => {});
  };

  // Request back or front camera with progressive mobile-safe fallbacks
  const requestCameraStream = async (preferredFacing: 'environment' | 'user'): Promise<MediaStream> => {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera API unavailable. Please open this page in HTTPS.');
    }

    if (preferredFacing === 'environment') {
      const attempts: MediaStreamConstraints[] = [
        { video: { facingMode: { exact: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false }
      ];
      for (const constraints of attempts) {
        try {
          return await navigator.mediaDevices.getUserMedia(constraints);
        } catch {
          // Try next constraint
        }
      }
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const rearCam = devices.find(
          d => d.kind === 'videoinput' && /back|rear|environment/i.test(d.label || '')
        );
        if (rearCam?.deviceId) {
          return await navigator.mediaDevices.getUserMedia({
            video: { deviceId: { exact: rearCam.deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: false
          });
        }
      } catch {
        // Ignore enumerateDevices fallback errors
      }
      return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    try {
      return await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
    } catch {
      return await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }
  };

  // Start Front Camera for One-Time Face Registration
  const startEnrollmentCamera = async () => {
    stopAllCameras();
    setCameraError(null);
    setCameraStatus('starting');
    try {
      const stream = await requestCameraStream('user');
      enrollStreamRef.current = stream;
      attachStreamToVideo(enrollVideoRef.current, stream);
      setCameraStatus('active');
    } catch (err: any) {
      console.warn('Enrollment camera error:', err);
      setCameraStatus('error');
      setCameraError('Unable to access front camera for Face ID registration.');
    }
  };

  // Capture & Submit One-Time Face ID Enrollment
  const handleCaptureFaceEnrollment = async () => {
    if (!enrollVideoRef.current) return;
    const capture = captureFaceFromVideo(enrollVideoRef.current);
    if (!capture) return;

    setErrorBanner(null);
    setIsEnrollingFace(true);
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/enroll-face`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({ facePhotoBase64: capture.dataUrl })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Face enrollment failed.');
      }

      setIsFaceEnrolled(true);
      setActiveStep('scan_qr');
      stopAllCameras();
      setTimeout(() => {
        initCameras(qrFacingMode, useMobileCodeMode);
      }, 250);
    } catch (err: any) {
      setErrorBanner(err.message || 'Error registering Face ID');
    } finally {
      setIsEnrollingFace(false);
    }
  };

  // Start single active camera stream (Back Camera QR on mobile, or Front Webcam on Laptop / Code Fallback)
  const initCameras = async (
    facingOverride: 'environment' | 'user' = qrFacingMode,
    forceCodeMode: boolean = useMobileCodeMode
  ) => {
    setCameraError(null);
    setCameraStatus('starting');
    qrHandledRef.current = false;
    stopAllCameras();

    try {
      if (!isMobileDevice || forceCodeMode) {
        // Laptop / Mac / Desktop OR Mobile 6-digit fallback: Front webcam only
        const frontStream = await requestCameraStream('user');
        frontStreamRef.current = frontStream;
        attachStreamToVideo(frontVideoRef.current, frontStream);
        setCameraStatus('active');
        return;
      }

      // Mobile Step 1: Open ONLY the Back Camera (iOS Safari stops the first track if two cameras open at once)
      const backStream = await requestCameraStream(facingOverride);
      backStreamRef.current = backStream;
      attachStreamToVideo(backVideoRef.current, backStream);
      setCameraStatus('active');

      // Start QR Scanner loop
      startQrScanning();
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setCameraStatus('error');
      setCameraError(
        err?.message?.includes('HTTPS')
          ? err.message
          : 'Camera access failed. Please allow camera permission and tap Retry Camera.'
      );
    }
  };

  // Switch cleanly from Back Camera to Front Camera for Face Snap (sequential mobile flow)
  const openFrontCameraForSnap = async () => {
    stopAllCameras();
    setCameraError(null);
    setCameraStatus('starting');
    // Allow iOS AVCaptureSession ~250ms to release the rear lens cleanly
    await new Promise(resolve => setTimeout(resolve, 250));
    try {
      const frontStream = await requestCameraStream('user');
      frontStreamRef.current = frontStream;
      attachStreamToVideo(frontVideoRef.current, frontStream);
      setCameraStatus('active');
    } catch (err) {
      console.warn('Front camera snap error:', err);
      setCameraStatus('error');
      setCameraError('Unable to open front camera for face verification. Please tap Retry.');
    }
  };

  // Continuous frame scanning for QR code
  const startQrScanning = () => {
    if (scanIntervalRef.current) {
      clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }
    qrScanInFlightRef.current = false;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    scanIntervalRef.current = setInterval(async () => {
      if (qrHandledRef.current || qrScanInFlightRef.current) return;
      const video = backVideoRef.current;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

      qrScanInFlightRef.current = true;
      try {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        if (!ctx) return;
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const rawValue = await detectQrFromCanvas(canvas);
        if (rawValue && !qrHandledRef.current) {
          const trimmed = rawValue.trim();
          try {
            const parsed = JSON.parse(trimmed);
            const sid = parsed.s || parsed.sid;
            const tok = parsed.t || parsed.tok;
            if (sid && tok) {
              handleQrCodeDetected({ sid, tok });
            }
          } catch {
            // Support compact "<sidSuffix>:<rollingToken>" format and bare rolling token
            if (trimmed.includes(':')) {
              const colonIdx = trimmed.indexOf(':');
              const sidSuffix = trimmed.slice(0, colonIdx).trim();
              const tok = trimmed.slice(colonIdx + 1).trim();
              if (tok.length >= 6) {
                const resolvedSid = activeSession?.id && (!sidSuffix || activeSession.id.endsWith(sidSuffix))
                  ? activeSession.id
                  : (activeSession?.id || sidSuffix);
                handleQrCodeDetected({ sid: resolvedSid, tok });
              }
            } else if (trimmed.length > 5) {
              handleQrCodeDetected({ sid: activeSession?.id, tok: trimmed });
            }
          }
        }
      } finally {
        qrScanInFlightRef.current = false;
      }
    }, 200);
  };

  // Step 1: Strictly validate live QR/code + GPS on server and receive randomized liveness challenge
  const requestLivenessChallenge = async (
    payload: { sid?: string; tok?: string; passcode?: string },
    method: 'sequential_camera' | 'laptop_webcam'
  ) => {
    if (!gpsCoords) {
      setErrorBanner('Real GPS location is required before verifying attendance. Please allow location access and tap Retry GPS.');
      qrHandledRef.current = false;
      return;
    }

    setErrorBanner(null);
    setIsRequestingChallenge(true);
    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/challenge`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          sessionId: payload.sid || activeSession?.id,
          token: payload.tok,
          passcode: payload.passcode,
          studentLat: gpsCoords.lat,
          studentLng: gpsCoords.lng
        })
      });
      const data = await res.json();
      if (data.alreadyMarked) {
        stopAllCameras();
        setVerificationResult(data.record);
        setActiveStep('success');
        return;
      }
      if (data.code === 'FACE_NOT_ENROLLED') {
        setIsFaceEnrolled(false);
        setActiveStep('enroll_face');
        startEnrollmentCamera();
        return;
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Invalid or expired live code.');
      }

      setChallengeData({
        challengeToken: data.challengeToken,
        instruction: data.challenge?.instruction || 'Hold up 2 fingers clearly next to your face',
        expiresAt: data.expiresAt || Date.now() + 35_000,
        method
      });
      setChallengeRemainingSec(data.expiresInSeconds || 60);
      setNeutralFacePhoto(null);
      neutralSamplePixelsRef.current = null;
      setLivenessSubStep('neutral');
      setActiveStep('snap_face');

      // On mobile back-cam QR scan, release rear lens and switch to front cam
      if (method === 'sequential_camera' && isMobileDevice && !useMobileCodeMode) {
        openFrontCameraForSnap();
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Live code verification failed. Please scan or enter the current live code.');
      if (payload.passcode) {
        setLaptopPasscodeInput('');
      }
      qrHandledRef.current = false;
    } finally {
      setIsRequestingChallenge(false);
    }
  };

  // Handle successful QR detection -> verify strictly on server -> open front cam for liveness
  const handleQrCodeDetected = (parsedPayload: any) => {
    if (qrHandledRef.current) return;
    qrHandledRef.current = true;
    requestLivenessChallenge(
      { sid: parsedPayload?.sid || activeSession?.id, tok: parsedPayload?.tok },
      'sequential_camera'
    );
  };

  const handleFlipQrCamera = () => {
    const nextFacing: 'environment' | 'user' = qrFacingMode === 'environment' ? 'user' : 'environment';
    setQrFacingMode(nextFacing);
    initCameras(nextFacing, false);
  };

  const handleToggleMobileCodeMode = () => {
    const nextMode = !useMobileCodeMode;
    setErrorBanner(null);
    setUseMobileCodeMode(nextMode);
    initCameras(qrFacingMode, nextMode);
  };

  const computeFrameDifferencePct = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
    if (!a || !b || a.length !== b.length || a.length === 0) return 100;
    let changed = 0;
    const step = 4;
    let total = 0;
    for (let i = 0; i < a.length; i += step) {
      const diff = Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      if (diff > 36) changed++;
      total++;
    }
    return total > 0 ? (changed / total) * 100 : 100;
  };

  // Capture resized face snapshot (max 384px) with real-time presence & motion buffer
  const captureFaceFromVideo = (
    videoEl: HTMLVideoElement
  ): { dataUrl: string; samplePixels: Uint8ClampedArray } | null => {
    const rawW = videoEl.videoWidth || 480;
    const rawH = videoEl.videoHeight || 480;
    const maxDim = 384;
    const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
    const width = Math.max(160, Math.round(rawW * scale));
    const height = Math.max(160, Math.round(rawH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, width, height);

    let imgData: ImageData;
    try {
      imgData = ctx.getImageData(0, 0, width, height);
      const data = imgData.data;
      let totalLuminance = 0;
      let skinTonePixels = 0;
      let sampledCount = 0;

      const startX = Math.floor(width * 0.2);
      const endX = Math.floor(width * 0.8);
      const startY = Math.floor(height * 0.15);
      const endY = Math.floor(height * 0.85);

      for (let y = startY; y < endY; y += 2) {
        for (let x = startX; x < endX; x += 2) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const b = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          totalLuminance += lum;
          sampledCount++;

          if (r > 50 && g > 35 && b > 20 && r > g && (r - g) > 8 && (r - b) > 8) {
            skinTonePixels++;
          }
        }
      }

      const avgLuminance = totalLuminance / (sampledCount || 1);
      const skinRatio = skinTonePixels / (sampledCount || 1);

      if (avgLuminance < 18) {
        setErrorBanner('Camera lens is covered or the room is pitch dark! Please ensure clear lighting.');
        return null;
      }

      if (skinRatio < 0.08) {
        setErrorBanner('No human face detected in camera view! Center your live face inside the oval frame.');
        return null;
      }
    } catch (e) {
      console.warn('Canvas pixel inspection error:', e);
      setErrorBanner('Unable to read camera frame. Please retry.');
      return null;
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setCapturedFacePhoto(dataUrl);
    return { dataUrl, samplePixels: imgData.data };
  };

  // Sub-step A: Capture Frame 1 (Neutral straight face) -> advance to randomized liveness action
  const handleCaptureNeutralFrame = () => {
    if (!frontVideoRef.current) return;
    setErrorBanner(null);
    const capture = captureFaceFromVideo(frontVideoRef.current);
    if (!capture) return;
    setNeutralFacePhoto(capture.dataUrl);
    neutralSamplePixelsRef.current = capture.samplePixels;
    setLivenessSubStep('challenge');
  };

  // Sub-step B: Capture Frame 2 (Challenge action) -> verify motion + submit 2-frame AI verification
  const handleChallengeSnapAndSubmit = () => {
    if (!frontVideoRef.current || !challengeData || !neutralFacePhoto) return;
    setErrorBanner(null);
    const capture = captureFaceFromVideo(frontVideoRef.current);
    if (!capture) return;

    if (neutralSamplePixelsRef.current) {
      const diffPct = computeFrameDifferencePct(neutralSamplePixelsRef.current, capture.samplePixels);
      if (diffPct < 2.2) {
        setErrorBanner(`Static image detected! Please visibly perform "${challengeData.instruction}" in front of the live camera.`);
        return;
      }
    }

    submitAttendanceVerification(challengeData.challengeToken, neutralFacePhoto, capture.dataUrl, challengeData.method);
  };

  // Code mode submit (Laptop / Mobile fallback) -> requests Step-1 Challenge first
  const handleLaptopSubmit = () => {
    const cleanCode = laptopPasscodeInput.trim().replace(/[\s-]/g, '');
    if (!cleanCode) {
      setErrorBanner('Please enter the 6-character live code shown on the teacher screen.');
      return;
    }
    requestLivenessChallenge(
      { sid: activeSession?.id, passcode: cleanCode },
      isMobileDevice ? 'sequential_camera' : 'laptop_webcam'
    );
  };

  // Submit Step 2 to Backend API (Single-use Challenge Token + GPS + Dual Liveness Frames)
  const submitAttendanceVerification = async (
    challengeToken: string,
    neutralBase64: string,
    challengeBase64: string,
    forcedMethod?: string
  ) => {
    if (!gpsCoords) {
      setErrorBanner('Real GPS location is required to verify attendance.');
      return;
    }

    setIsSubmitting(true);
    setErrorBanner(null);
    setActiveStep('verifying');

    try {
      const res = await fetch(`/api/institute/${instituteId}/attendance/student/verify`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          sessionId: activeSession?.id,
          challengeToken,
          studentLat: gpsCoords.lat,
          studentLng: gpsCoords.lng,
          neutralFaceBase64: neutralBase64,
          challengeFaceBase64: challengeBase64,
          verificationMethod: forcedMethod || 'sequential_camera',
          deviceInfo: navigator.userAgent
        })
      });

      const data = await res.json();
      if (data.code === 'FACE_NOT_ENROLLED') {
        setIsFaceEnrolled(false);
        setChallengeData(null);
        setActiveStep('enroll_face');
        startEnrollmentCamera();
        return;
      }
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Attendance verification failed.');
      }

      setVerificationResult(data.record);
      setChallengeData(null);
      setActiveStep('success');
      stopAllCameras();

      if (onAttendanceSuccess) {
        onAttendanceSuccess(data.record);
      }
    } catch (err: any) {
      setErrorBanner(err.message || 'Biometric Verification Failed. Please scan the current live QR/code again.');
      setChallengeData(null);
      setNeutralFacePhoto(null);
      neutralSamplePixelsRef.current = null;
      setLaptopPasscodeInput('');
      setActiveStep('scan_qr');
      initCameras(qrFacingMode, useMobileCodeMode);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Countdown timer for the 35s randomized liveness challenge
  useEffect(() => {
    if (!challengeData || activeStep !== 'snap_face') return;
    const timer = setInterval(() => {
      const secsLeft = Math.max(0, Math.ceil((challengeData.expiresAt - Date.now()) / 1000));
      setChallengeRemainingSec(secsLeft);
      if (secsLeft <= 0) {
        clearInterval(timer);
        setChallengeData(null);
        setNeutralFacePhoto(null);
        neutralSamplePixelsRef.current = null;
        setErrorBanner('Liveness challenge expired (60s). Please scan the current live QR/code again.');
        setActiveStep('scan_qr');
        initCameras(qrFacingMode, useMobileCodeMode);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [challengeData, activeStep]);

  // Trigger camera once session & geofence are confirmed and face is enrolled
  useEffect(() => {
    if (activeSession && isInsideGeofence !== false && !alreadyMarked && isFaceEnrolled && activeStep === 'scan_qr') {
      initCameras(qrFacingMode, useMobileCodeMode);
    }
  }, [activeSession, isInsideGeofence, alreadyMarked, isFaceEnrolled]);

  // Ensure active MediaStreams remain attached when conditionally rendered video elements mount
  useEffect(() => {
    if (activeStep === 'enroll_face' && enrollStreamRef.current) {
      attachStreamToVideo(enrollVideoRef.current, enrollStreamRef.current);
    } else if (activeStep === 'scan_qr') {
      if ((!isMobileDevice || useMobileCodeMode) && frontStreamRef.current) {
        attachStreamToVideo(frontVideoRef.current, frontStreamRef.current);
      } else if (isMobileDevice && !useMobileCodeMode && backStreamRef.current) {
        attachStreamToVideo(backVideoRef.current, backStreamRef.current);
      }
    } else if (activeStep === 'snap_face' && frontStreamRef.current) {
      attachStreamToVideo(frontVideoRef.current, frontStreamRef.current);
    }
  }, [activeStep, useMobileCodeMode, cameraStatus]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-4 bg-black/70 backdrop-blur-sm animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center font-bold shrink-0">
              <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
                Mark Live Attendance
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {studentName} • Biometric Camera Verification
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopAllCameras();
              onClose();
            }}
            aria-label="Close modal"
            className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-6 overflow-y-auto space-y-3.5 sm:space-y-4 flex-1">
          {/* Geolocation Check Banner */}
          <div className="p-3 rounded-2xl border transition-all text-xs flex items-center justify-between gap-2.5 bg-slate-50 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700">
            <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
              <MapPin
                className={`w-4 h-4 flex-shrink-0 mt-0.5 sm:mt-0 ${
                  isInsideGeofence === true
                    ? 'text-emerald-500'
                    : isInsideGeofence === false
                    ? 'text-rose-500'
                    : 'text-amber-500 animate-pulse'
                }`}
              />
              <div className="min-w-0 leading-snug">
                {gpsLoading ? (
                  <span className="text-slate-500">Verifying classroom location...</span>
                ) : isInsideGeofence === true ? (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Location Verified: Inside Institute ({distanceMeters}m)
                  </span>
                ) : isInsideGeofence === false ? (
                  <span className="font-semibold text-rose-600 dark:text-rose-400">
                    Outside Classroom: {distanceMeters}m away (Max: {activeSession?.allowedRadiusMeters || 80}m)
                  </span>
                ) : gpsError ? (
                  <span className="text-amber-600 dark:text-amber-400 font-medium">{gpsError}</span>
                ) : (
                  <span className="text-slate-500">GPS location active</span>
                )}
              </div>
            </div>
            {isInsideGeofence === true ? (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-400 shrink-0">
                PASS
              </span>
            ) : (!gpsLoading && (!gpsCoords || gpsError)) ? (
              <button
                type="button"
                onClick={retryGpsLocation}
                className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold shrink-0 cursor-pointer"
              >
                Retry GPS
              </button>
            ) : null}
          </div>

          {errorBanner && (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span className="font-medium leading-snug">{errorBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-rose-500 hover:text-rose-700 font-bold text-[11px] shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Mobile 2-Step Indicator */}
          {isMobileDevice && activeSession && isInsideGeofence !== false && isFaceEnrolled && !useMobileCodeMode && (activeStep === 'scan_qr' || activeStep === 'snap_face') && (
            <div className="grid grid-cols-2 gap-2 text-[11px] font-semibold">
              <div
                className={`px-2.5 py-1.5 rounded-xl border text-center truncate ${
                  activeStep === 'scan_qr'
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-400 text-indigo-700 dark:text-indigo-300'
                    : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 text-emerald-700 dark:text-emerald-400'
                }`}
              >
                1. Scan QR (Back Cam)
              </div>
              <div
                className={`px-2.5 py-1.5 rounded-xl border text-center truncate ${
                  activeStep === 'snap_face'
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-400 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400'
                }`}
              >
                2. Face Verify (Front Cam)
              </div>
            </div>
          )}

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

              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-indigo-500 shadow-inner aspect-[3/4] sm:aspect-[4/3] max-h-[46dvh] sm:max-h-none flex items-center justify-center">
                <video
                  ref={enrollVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-[54%] max-w-[180px] aspect-[3/4] border-2 border-dashed border-indigo-400 rounded-full shadow-[0_0_25px_rgba(99,102,241,0.4)]" />
                </div>

                <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none">
                  <span className="inline-block max-w-[92%] px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-indigo-200 text-[11px] font-semibold leading-tight">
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
                  <span className="text-slate-800 dark:text-slate-200">
                    {verificationResult?.distanceMeters ?? distanceMeters ?? 0} meters
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Biometric Match:</span>
                  <span className="text-emerald-600 font-bold">
                    Face &amp; Liveness Verified ({verificationResult?.faceConfidenceScore ?? 95}%)
                  </span>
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
            <div className="space-y-3.5 sm:space-y-4">
              {!isMobileDevice || useMobileCodeMode ? (
                /* ================= WEBCAM + 6-CHAR CODE MODE (LAPTOP / MOBILE FALLBACK) ================= */
                <div className="space-y-3.5 animate-fade-in">
                  <div className="p-2.5 sm:p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-700 dark:text-indigo-300 flex flex-wrap items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-semibold">
                      {isMobileDevice ? (
                        <Smartphone className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      ) : (
                        <Laptop className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                      {isMobileDevice ? 'Manual Code + Front Face Mode' : 'Laptop / Mac Mode Detected'}
                    </span>
                    <div className="flex items-center gap-2">
                      {isMobileDevice && (
                        <button
                          type="button"
                          onClick={handleToggleMobileCodeMode}
                          className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300 underline cursor-pointer"
                        >
                          Back to QR Scan
                        </button>
                      )}
                      <span className="text-[10px] bg-indigo-100 dark:bg-indigo-900 px-2 py-0.5 rounded font-bold">
                        {cameraStatus === 'starting' ? 'Starting...' : 'Webcam Active'}
                      </span>
                    </div>
                  </div>

                  {/* Webcam Video Feed */}
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-indigo-500 shadow-inner aspect-[3/4] sm:aspect-[4/3] max-h-[42dvh] sm:max-h-none flex items-center justify-center">
                    <video
                      ref={frontVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />

                    {/* Face Oval Reticle */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-[52%] max-w-[170px] aspect-[3/4] border-2 border-dashed border-indigo-400 rounded-full shadow-[0_0_25px_rgba(99,102,241,0.4)]" />
                    </div>

                    {cameraStatus === 'starting' && (
                      <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2 text-white text-xs">
                        <RefreshCw className="w-5 h-5 animate-spin text-indigo-400" />
                        <span>Starting front camera...</span>
                      </div>
                    )}

                    <div className="absolute bottom-2.5 inset-x-2.5 flex justify-center pointer-events-none">
                      <span className="inline-block max-w-[92%] px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-indigo-200 text-[11px] font-semibold leading-tight text-center">
                        Look straight at camera while entering the teacher screen code
                      </span>
                    </div>
                  </div>

                  {cameraError && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                      <span>{cameraError}</span>
                      <button
                        type="button"
                        onClick={() => initCameras(qrFacingMode, useMobileCodeMode)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {/* Code Input & Submit */}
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
                        className="w-full px-4 py-2.5 sm:py-3 text-center font-mono text-lg font-black tracking-widest rounded-xl border-2 border-indigo-300 dark:border-indigo-700 bg-white dark:bg-slate-800 text-indigo-900 dark:text-white uppercase outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={handleLaptopSubmit}
                      disabled={isSubmitting || isRequestingChallenge || !laptopPasscodeInput.trim() || !gpsCoords}
                      className="w-full py-3 sm:py-3.5 px-5 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {isRequestingChallenge ? 'Validating Live Code...' : 'Verify Code & Start Live Liveness Check'}
                    </button>
                  </div>
                </div>
              ) : (
                /* ================= SMARTPHONE BACK-CAMERA QR SCANNER (SEQUENTIAL) ================= */
                <div className="space-y-3.5">
                  <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-indigo-500/50 shadow-inner aspect-[3/4] sm:aspect-[4/3] max-h-[46dvh] sm:max-h-none flex items-center justify-center">
                    {/* Back Camera Video */}
                    <video
                      ref={backVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${qrFacingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                    />

                    {/* Flip Camera & Active Lens Pill */}
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 z-20">
                      <span className="px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-sm text-white text-[10px] font-bold border border-white/15 flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${cameraStatus === 'active' ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                        {qrFacingMode === 'environment' ? 'Back Camera' : 'Front Camera'}
                      </span>
                      <button
                        type="button"
                        onClick={handleFlipQrCamera}
                        className="px-2.5 py-1 rounded-full bg-black/70 hover:bg-black/85 backdrop-blur-sm text-white text-[10px] font-bold border border-white/20 flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Flip Camera
                      </button>
                    </div>

                    {/* Starting / Validating Overlay */}
                    {(cameraStatus === 'starting' || isRequestingChallenge) && (
                      <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-white text-xs z-10">
                        <RefreshCw className="w-6 h-6 animate-spin text-indigo-400" />
                        <span>{isRequestingChallenge ? 'QR Scanned! Validating live session...' : 'Activating back camera...'}</span>
                      </div>
                    )}

                    {/* Target QR Reticle Frame */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-[64%] max-w-[210px] aspect-square border-2 border-indigo-400 rounded-2xl relative animate-pulse shadow-[0_0_20px_rgba(99,102,241,0.4)]">
                        <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-indigo-400 -mt-1 -ml-1 rounded-tl" />
                        <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-indigo-400 -mt-1 -mr-1 rounded-tr" />
                        <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-indigo-400 -mb-1 -ml-1 rounded-bl" />
                        <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-indigo-400 -mb-1 -mr-1 rounded-br" />
                      </div>
                    </div>

                    {/* Clean Overlay Instruction Pill */}
                    <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none">
                      <span className="inline-block max-w-[92%] px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-white text-[11px] font-semibold border border-white/10 leading-tight text-center">
                        Point back camera at teacher QR code
                      </span>
                    </div>
                  </div>

                  {cameraError && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300 font-medium">
                      <span className="leading-snug">{cameraError}</span>
                      <button
                        type="button"
                        onClick={() => initCameras(qrFacingMode, false)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Retry Camera
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5 text-center">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      Step 1 of 2 • Front face scan next
                    </span>
                    <button
                      type="button"
                      onClick={handleToggleMobileCodeMode}
                      className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                    >
                      Can&apos;t scan? Enter 6-Digit Code
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= STEP: SNAP FACE & ACTIVE LIVENESS CHALLENGE ================= */}
          {activeStep === 'snap_face' && (
            <div className="space-y-3.5 animate-fade-in">
              {/* Server-Assigned Active Liveness Banner */}
              <div className="p-3 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 space-y-1">
                <div className="flex items-center justify-between text-[11px] font-bold text-indigo-700 dark:text-indigo-300">
                  <span className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {livenessSubStep === 'neutral'
                      ? 'Liveness Step 1 of 2: Straight Face Capture'
                      : 'Liveness Step 2 of 2: Perform Random Action'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white font-mono">
                    {challengeRemainingSec}s
                  </span>
                </div>
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {livenessSubStep === 'neutral'
                    ? 'First, look straight at the front camera without moving.'
                    : `Now perform live: ${challengeData?.instruction || 'Hold up 2 fingers clearly'}`}
                </p>
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-slate-950 border-2 border-emerald-500 shadow-inner aspect-[3/4] sm:aspect-[4/3] max-h-[46dvh] sm:max-h-none flex items-center justify-center">
                <video
                  ref={frontVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                {cameraStatus === 'starting' && (
                  <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 text-white text-xs z-10">
                    <RefreshCw className="w-6 h-6 animate-spin text-emerald-400" />
                    <span>Starting front camera...</span>
                  </div>
                )}

                {/* Face Oval Reticle */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-[54%] max-w-[180px] aspect-[3/4] border-2 border-dashed border-emerald-400 rounded-full shadow-[0_0_25px_rgba(16,185,129,0.4)]" />
                </div>

                <div className="absolute bottom-3 inset-x-3 flex justify-center pointer-events-none">
                  <span className="inline-block max-w-[92%] px-3 py-1 rounded-full bg-black/75 backdrop-blur-sm text-emerald-300 text-[11px] font-semibold border border-emerald-500/20 leading-tight text-center">
                    {livenessSubStep === 'neutral'
                      ? 'Look straight at camera (Frame 1/2)'
                      : challengeData?.instruction || 'Perform liveness action (Frame 2/2)'}
                  </span>
                </div>
              </div>

              {cameraError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-300">
                  <span>{cameraError}</span>
                  <button
                    type="button"
                    onClick={openFrontCameraForSnap}
                    className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {livenessSubStep === 'neutral' ? (
                <button
                  type="button"
                  onClick={handleCaptureNeutralFrame}
                  disabled={isSubmitting || cameraStatus === 'starting'}
                  className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 shadow-lg shadow-indigo-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Step 1: Capture Straight Face
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleChallengeSnapAndSubmit}
                  disabled={isSubmitting}
                  className="w-full py-3.5 px-6 rounded-xl font-bold text-white bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-all disabled:opacity-50 text-sm cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  {isSubmitting ? 'Running AI Anti-Spoof & Face Match...' : 'Step 2: Verify Liveness & Mark Present'}
                </button>
              )}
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
