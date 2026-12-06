import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import { instituteStore } from '../instituteStore';
import type { AttendanceRecord, AttendanceSession } from '../instituteTypes';
import {
  getEffectiveParentNotificationSettings,
  sendInstantAbsentAlertsForSession
} from '../notifications/parentNotificationService';
import {
  computeRollingQrToken,
  computeRollingPasscode,
  verifyStrictLiveSessionCode,
  pickRandomLivenessChallenge,
  signLivenessChallenge,
  verifyLivenessChallengeToken,
  markChallengeConsumed,
  verifyFaceEnrollmentWithAI,
  verifyAttendanceFaceWithAI
} from '../../utils/faceBiometrics';
import type { InstituteSubRouterContext } from './routeContext';

export function registerAttendanceRoutes(app: Express, subCtx: InstituteSubRouterContext): void {
  const { authorizeInstituteAccess, genId, awardUserXpAndStreak } = subCtx;
  // ============================================================================
  // ANTI-PROXY ATTENDANCE ENDPOINTS (DUAL-CAMERA, GEOFENCE, DYNAMIC QR)
  // ============================================================================

  function calculateDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371e3; // meters
    const phi1 = (lat1 * Math.PI) / 180;
    const phi2 = (lat2 * Math.PI) / 180;
    const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
    const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
      Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }

  // 1. Teacher/Admin: Start Live Attendance Session with Geofence & Rotating QR Seed
  app.post('/api/institute/:instituteId/attendance/session/start', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const {
        batchId,
        subject,
        instituteLat,
        instituteLng,
        allowedRadiusMeters = 80,
        qrRotationIntervalSeconds = 60
      } = req.body;

      if (!batchId) {
        return res.status(400).json({ success: false, error: 'batchId is required.' });
      }

      const batch = instituteStore.getBatches().find(b => b.instituteId === instituteId && b.id === batchId);
      if (!batch) {
        return res.status(404).json({ success: false, error: 'Batch not found.' });
      }

      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const now = new Date();
      const secretToken = crypto.randomBytes(16).toString('hex');
      const session: AttendanceSession = {
        id: `att-sess-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        instituteId,
        teacherId: ctx.userId,
        teacherName: ctx.member?.name || ctx.userObj?.name || 'Teacher',
        batchId,
        batchName: batch.name,
        subject: subject || batch.name || 'General Session',
        status: 'active',
        instituteLat: Number(instituteLat) || 28.6139,
        instituteLng: Number(instituteLng) || 77.2090,
        allowedRadiusMeters: Number(allowedRadiusMeters) || 80,
        qrRotationIntervalSeconds: Math.max(15, Math.min(120, Number(qrRotationIntervalSeconds) || 60)),
        secretToken,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 45 * 60 * 1000).toISOString() // 45 min session
      };

      const saved = instituteStore.createAttendanceSession(session);
      const synced = await instituteStore.flushAttendanceAndFacesOnly();
      if (!synced) {
        console.warn('[Attendance] Session start failed to sync to cloud immediately.');
      }
      return res.json({ success: true, session: saved });
    } catch (err: any) {
      console.error('[Attendance] Start session error:', err);
      return res.status(500).json({ success: false, error: err.message || 'Failed to start session.' });
    }
  });

  // 2. Teacher: Get Dynamic Rolling QR Code & Live Attendees
  app.get('/api/institute/:instituteId/attendance/session/:sessionId/live-qr', async (req: Request, res: Response) => {
    try {
      const { instituteId, sessionId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const session = instituteStore.getAttendanceSession(sessionId);
      if (!session || session.instituteId !== instituteId) {
        return res.status(404).json({ success: false, error: 'Attendance session not found.' });
      }

      // Check if session has expired
      if (session.status === 'active' && session.expiresAt && new Date(session.expiresAt).getTime() < Date.now()) {
        instituteStore.endAttendanceSession(sessionId);
        session.status = 'ended';
        await instituteStore.flushAttendanceAndFacesOnly();
      }

      const rotationSec = Math.max(15, Math.min(120, Number(session.qrRotationIntervalSeconds || 60)));
      const nowMs = Date.now();
      const windowIndex = Math.floor(nowMs / (rotationSec * 1000));
      const remainingSeconds = rotationSec - (Math.floor(nowMs / 1000) % rotationSec);

      // Compute rolling HMAC token & 6-character rotating passcode for currentWindow
      const rollingToken = computeRollingQrToken(session.id, session.secretToken, windowIndex);
      const rollingPasscode = computeRollingPasscode(session.id, session.secretToken, windowIndex);

      // Ultra-compact QR payload (23 bytes -> crisp Version 2 25x25 QR code with larger modules)
      const qrPayload = `${session.id.slice(-6)}:${rollingToken}`;

      const attendees = instituteStore.getAttendanceRecordsForSession(sessionId);
      const totalBatchStudents = instituteStore
        .getMembers()
        .filter(m => m.instituteId === instituteId && m.role === 'institute_student' && m.status !== 'deleted' && Array.isArray(m.batchIds) && m.batchIds.includes(session.batchId))
        .length;

      return res.json({
        success: true,
        session,
        qrPayload,
        passcode: rollingPasscode,
        windowIndex,
        remainingSeconds,
        rotationInterval: rotationSec,
        attendeesCount: attendees.length,
        totalBatchStudents,
        attendees: attendees.slice(0, 50)
      });
    } catch (err: any) {
      console.error('[Attendance] Live QR error:', err);
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch live QR.' });
    }
  });

  // 3. Teacher/Admin: End Attendance Session
  app.post('/api/institute/:instituteId/attendance/session/:sessionId/end', async (req: Request, res: Response) => {
    try {
      const { instituteId, sessionId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshAttendanceAndFacesFromSupabase();
      const ended = instituteStore.endAttendanceSession(sessionId);
      if (!ended) {
        return res.status(404).json({ success: false, error: 'Session not found.' });
      }
      await instituteStore.flushAttendanceAndFacesOnly();

      const notifCfg = getEffectiveParentNotificationSettings(ctx.institute);
      if (notifCfg.enabled && notifCfg.instantAbsent.channel !== 'off') {
        sendInstantAbsentAlertsForSession(ctx.institute, ended).catch(() => {});
      }

      return res.json({ success: true, session: ended, message: 'Attendance session successfully ended.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to end session.' });
    }
  });

  // 4. Student: Get Active Session for their enrolled batch
  app.get('/api/institute/:instituteId/attendance/active-session', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const freshMember = ctx.member
        ? (instituteStore.getMembers().find(m => m.id === ctx.member!.id) || ctx.member)
        : ctx.member;

      const batchId = req.query.batchId as string;
      let targetBatchId = batchId;

      if (!targetBatchId && freshMember && Array.isArray(freshMember.batchIds) && freshMember.batchIds.length > 0) {
        targetBatchId = freshMember.batchIds[0];
      }

      if (!targetBatchId) {
        return res.json({ success: true, session: null, message: 'No batch specified.' });
      }

      const session = instituteStore.getActiveAttendanceSessionForBatch(targetBatchId);
      if (!session) {
        return res.json({ success: true, session: null });
      }

      // Check if this student already marked
      const existing = instituteStore
        .getAttendanceRecordsForSession(session.id)
        .find(r => r.studentId === ctx.userId || (freshMember && r.studentId === freshMember.id));

      const isFaceEnrolled = Boolean(freshMember?.registeredFacePhoto);

      return res.json({
        success: true,
        session: {
          id: session.id,
          batchId: session.batchId,
          batchName: session.batchName,
          subject: session.subject,
          teacherName: session.teacherName,
          instituteLat: session.instituteLat,
          instituteLng: session.instituteLng,
          allowedRadiusMeters: session.allowedRadiusMeters,
          status: session.status
        },
        alreadyMarked: Boolean(existing),
        markedRecord: existing || null,
        isFaceEnrolled
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch active session.' });
    }
  });

  // 4B. Student: Enroll One-Time Biometric Face ID (Locked once enrolled + AI Anti-Spoof Checked)
  app.post('/api/institute/:instituteId/attendance/student/enroll-face', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshAttendanceAndFacesFromSupabase();
      const freshEnrollMember = ctx.member
        ? (instituteStore.getMembers().find(m => m.id === ctx.member!.id) || ctx.member)
        : ctx.member;

      if (ctx.effectiveRole === 'institute_student' && freshEnrollMember?.registeredFacePhoto) {
        return res.status(403).json({
          success: false,
          error: 'Your Face ID is already enrolled and locked. Contact your Institute Admin to reset it.'
        });
      }

      const { facePhotoBase64 } = req.body;
      if (!facePhotoBase64 || typeof facePhotoBase64 !== 'string' || facePhotoBase64.length < 200) {
        return res.status(400).json({ success: false, error: 'Valid live face selfie capture is required.' });
      }

      const enrollmentCheck = await verifyFaceEnrollmentWithAI(facePhotoBase64);
      if (!enrollmentCheck.verified) {
        return res.status(400).json({
          success: false,
          spoofDetected: Boolean(enrollmentCheck.spoofDetected),
          error: enrollmentCheck.reason || 'Face ID enrollment rejected. Please show your real live face clearly.'
        });
      }

      const targetMemberId = ctx.member?.id || ctx.userId;
      const updated = instituteStore.updateMemberFaceProfile(targetMemberId, facePhotoBase64);
      if (!updated) {
        return res.status(404).json({ success: false, error: 'Student member record not found.' });
      }
      const synced = await instituteStore.flushAttendanceAndFacesOnly();
      if (!synced) {
        return res.status(500).json({ success: false, error: 'Could not persist Face ID to cloud database. Please retry.' });
      }

      return res.json({
        success: true,
        message: 'Face ID successfully verified, enrolled, and locked to your student account!',
        faceEnrolledAt: updated.faceEnrolledAt
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to enroll face.' });
    }
  });

  // 4C. Admin/Teacher: Reset Student Face ID (allows re-enrollment by genuine student)
  app.post('/api/institute/:instituteId/attendance/student/:memberId/reset-face', async (req: Request, res: Response) => {
    try {
      const { instituteId, memberId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshAttendanceAndFacesFromSupabase();
      const resetMember = instituteStore.resetMemberFaceProfile(memberId);
      if (!resetMember || resetMember.instituteId !== instituteId) {
        return res.status(404).json({ success: false, error: 'Student member record not found.' });
      }
      await instituteStore.flushAttendanceAndFacesOnly();

      return res.json({
        success: true,
        message: `Face ID reset for ${resetMember.name}. Student will be asked to enroll live on next attendance.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to reset student Face ID.' });
    }
  });

  // 5A. Student: Step 1 - Strictly Validate Live QR/Code (currentWindow ONLY) + Geofence -> Issue Random Liveness Challenge
  app.post('/api/institute/:instituteId/attendance/student/challenge', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const { sessionId, token, passcode, studentLat, studentLng } = req.body;
      if (!sessionId || (!token && !passcode)) {
        return res.status(400).json({ success: false, error: 'Session ID and live QR token or 6-character code are required.' });
      }

      const session = instituteStore.getAttendanceSession(sessionId);
      if (!session || session.instituteId !== instituteId) {
        return res.status(404).json({ success: false, error: 'Attendance session not found.' });
      }

      const member = ctx.member
        ? (instituteStore.getMembers().find(m => m.id === ctx.member!.id) || ctx.member)
        : ctx.member;
      const studentId = member ? member.id : ctx.userId;

      if (ctx.effectiveRole === 'institute_student' && member) {
        const belongsToBatch = Array.isArray(member.batchIds) && member.batchIds.includes(session.batchId);
        if (!belongsToBatch) {
          return res.status(403).json({
            success: false,
            error: `You are not enrolled in batch "${session.batchName}". Attendance denied.`
          });
        }
      }

      if (!member?.registeredFacePhoto) {
        return res.status(400).json({
          success: false,
          code: 'FACE_NOT_ENROLLED',
          error: 'Please enroll your official Face ID before marking attendance.'
        });
      }

      const existingRecords = instituteStore.getAttendanceRecordsForSession(session.id);
      const alreadyMarked = existingRecords.find(r => r.studentId === studentId || r.studentId === ctx.userId);
      if (alreadyMarked) {
        return res.json({
          success: true,
          alreadyMarked: true,
          message: 'Your attendance is already marked for this session!',
          record: alreadyMarked
        });
      }

      // Strict currentWindow-only verification (NO grace for old/expired codes)
      const codeCheck = verifyStrictLiveSessionCode(session, token, passcode);
      if (!codeCheck.valid) {
        return res.status(400).json({
          success: false,
          code: 'EXPIRED_OR_INVALID_CODE',
          error: codeCheck.error || 'Invalid or Expired QR/Code! Please scan the current live screen.'
        });
      }

      // Geofence verification
      if (
        studentLat === undefined || studentLng === undefined ||
        isNaN(Number(studentLat)) || isNaN(Number(studentLng)) ||
        !session.instituteLat || !session.instituteLng
      ) {
        return res.status(400).json({
          success: false,
          error: 'Real GPS location is required to verify physical presence inside the classroom.'
        });
      }

      const distanceMeters = calculateDistanceMeters(
        Number(studentLat),
        Number(studentLng),
        session.instituteLat,
        session.instituteLng
      );
      if (distanceMeters > session.allowedRadiusMeters) {
        return res.status(400).json({
          success: false,
          error: `Location Verification Failed! You are ${distanceMeters}m away from the classroom (Max: ${session.allowedRadiusMeters}m).`,
          distanceMeters,
          allowedRadiusMeters: session.allowedRadiusMeters
        });
      }

      const challenge = pickRandomLivenessChallenge();
      const signed = signLivenessChallenge({
        sessionId: session.id,
        instituteId,
        studentId,
        secretToken: session.secretToken,
        challenge
      });

      return res.json({
        success: true,
        challengeToken: signed.token,
        challenge: {
          id: challenge.id,
          instruction: challenge.instruction
        },
        expiresAt: signed.payload.expiresAt,
        expiresInSeconds: 60,
        distanceMeters
      });
    } catch (err: any) {
      console.error('[Attendance] Challenge issue error:', err);
      return res.status(500).json({ success: false, error: err.message || 'Failed to initialize liveness challenge.' });
    }
  });

  // 5B. Student: Step 2 - Verify Single-Use Liveness Challenge + 3-Image AI Biometric Anti-Spoof & Mark Attendance
  app.post('/api/institute/:instituteId/attendance/student/verify', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      const {
        sessionId,
        challengeToken,
        studentLat,
        studentLng,
        neutralFaceBase64,
        challengeFaceBase64,
        verificationMethod = 'sequential_camera',
        deviceInfo
      } = req.body;

      if (!sessionId || !challengeToken) {
        return res.status(400).json({
          success: false,
          error: 'Live liveness challenge verification is required. Please scan the live QR/code again.'
        });
      }

      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const session = instituteStore.getAttendanceSession(sessionId);
      if (!session || session.instituteId !== instituteId) {
        return res.status(404).json({ success: false, error: 'Attendance session not found.' });
      }

      if (session.status !== 'active' || (session.expiresAt && new Date(session.expiresAt).getTime() < Date.now())) {
        return res.status(400).json({ success: false, error: 'This attendance session has already ended or expired.' });
      }

      const member = ctx.member
        ? (instituteStore.getMembers().find(m => m.id === ctx.member!.id) || ctx.member)
        : ctx.member;
      const studentId = member ? member.id : ctx.userId;
      const studentName = member?.name || ctx.userObj?.name || 'Student';
      const studentLoginId = member?.loginId || ctx.userObj?.email || studentId;

      if (ctx.effectiveRole === 'institute_student' && member) {
        const belongsToBatch = Array.isArray(member.batchIds) && member.batchIds.includes(session.batchId);
        if (!belongsToBatch) {
          return res.status(403).json({
            success: false,
            error: `You are not enrolled in batch "${session.batchName}". Attendance denied.`
          });
        }
      }

      // Duplicate attendance check
      const existingRecords = instituteStore.getAttendanceRecordsForSession(session.id);
      const alreadyMarked = existingRecords.find(r => r.studentId === studentId || r.studentId === ctx.userId);
      if (alreadyMarked) {
        return res.json({
          success: true,
          alreadyMarked: true,
          message: 'Your attendance is already marked for this session!',
          record: alreadyMarked
        });
      }

      // Verify single-use signed challenge token (35s TTL, bound to student + session)
      const challengeCheck = verifyLivenessChallengeToken({
        token: challengeToken,
        secretToken: session.secretToken,
        expectedSessionId: session.id,
        expectedInstituteId: instituteId,
        expectedStudentId: studentId
      });
      if (!challengeCheck.valid || !challengeCheck.payload) {
        return res.status(400).json({
          success: false,
          code: 'CHALLENGE_INVALID_OR_EXPIRED',
          error: challengeCheck.error || 'Liveness challenge expired. Please scan the live QR/code again.'
        });
      }

      // Geofence Location Verification
      if (
        studentLat === undefined || studentLng === undefined ||
        isNaN(Number(studentLat)) || isNaN(Number(studentLng)) ||
        !session.instituteLat || !session.instituteLng
      ) {
        return res.status(400).json({
          success: false,
          error: 'Real GPS Location is required to verify physical presence inside the institute.'
        });
      }

      const distanceMeters = calculateDistanceMeters(
        Number(studentLat),
        Number(studentLng),
        session.instituteLat,
        session.instituteLng
      );
      if (distanceMeters > session.allowedRadiusMeters) {
        return res.status(400).json({
          success: false,
          error: `Location Verification Failed! You are ${distanceMeters}m away from the classroom (Max: ${session.allowedRadiusMeters}m).`,
          distanceMeters,
          allowedRadiusMeters: session.allowedRadiusMeters
        });
      }

      // Require enrolled baseline Face ID (never auto-enroll on /verify)
      const registeredRefFace = member?.registeredFacePhoto;
      if (!registeredRefFace) {
        return res.status(400).json({
          success: false,
          code: 'FACE_NOT_ENROLLED',
          error: 'Student Face ID is not enrolled. Please register your official Face ID first.'
        });
      }

      if (
        !neutralFaceBase64 || typeof neutralFaceBase64 !== 'string' ||
        !challengeFaceBase64 || typeof challengeFaceBase64 !== 'string'
      ) {
        return res.status(400).json({
          success: false,
          error: 'Both live camera verification frames (straight + liveness action) are required.'
        });
      }

      // Consume challenge strictly before/on verification attempt so spoof attempts cannot reuse tokens
      markChallengeConsumed(challengeCheck.payload.challengeId, challengeCheck.payload.expiresAt);

      // Run Real AI Multimodal Biometric + Active Liveness + Anti-Spoof Inspection
      const faceMatch = await verifyAttendanceFaceWithAI({
        referenceBase64: registeredRefFace,
        neutralBase64: neutralFaceBase64,
        challengeBase64: challengeFaceBase64,
        challengeInstruction: challengeCheck.payload.instruction
      });

      if (!faceMatch.verified) {
        return res.status(400).json({
          success: false,
          spoofDetected: Boolean(faceMatch.spoofDetected),
          error: faceMatch.reason || 'Biometric Face Verification Failed! Camera face does not match student profile.',
          faceConfidenceScore: faceMatch.confidenceScore
        });
      }

      // Record Attendance
      const record: AttendanceRecord = {
        id: `att-rec-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`,
        sessionId: session.id,
        instituteId,
        batchId: session.batchId,
        batchName: session.batchName,
        subject: session.subject,
        teacherId: session.teacherId,
        teacherName: session.teacherName,
        studentId,
        studentName,
        studentLoginId,
        timestamp: new Date().toISOString(),
        status: 'present',
        verificationMethod:
          verificationMethod === 'laptop_webcam'
            ? 'laptop_webcam'
            : verificationMethod === 'dual_camera'
            ? 'dual_camera'
            : 'sequential_camera',
        studentLat: Number(studentLat),
        studentLng: Number(studentLng),
        distanceMeters,
        faceVerified: true,
        faceConfidenceScore: faceMatch.confidenceScore,
        capturedFacePhotoUrl: challengeFaceBase64.slice(0, 500) + '...',
        deviceInfo: deviceInfo || req.headers['user-agent'] || 'Mobile Browser',
        ipAddress: req.ip || (req.headers['x-forwarded-for'] as string) || ''
      };

      const saved = instituteStore.recordAttendance(record);
      const synced = await instituteStore.flushAttendanceAndFacesOnly();
      if (!synced) {
        return res.status(500).json({
          success: false,
          error: 'Could not save attendance to cloud database. Please retry in a moment.'
        });
      }

      // Award Punctuality XP (+15 XP)
      let xpAwarded = 15;
      try {
        await awardUserXpAndStreak(ctx.userId, 15, 'attendance_punctuality', req, {
          sessionId: session.id,
          batchName: session.batchName
        });
      } catch (e) {
        console.warn('[Attendance] XP award non-fatal notice:', e);
      }

      return res.json({
        success: true,
        record: saved,
        distanceMeters,
        faceVerified: true,
        faceConfidenceScore: faceMatch.confidenceScore,
        xpAwarded,
        message: 'Attendance Verified & Marked Successfully! (+15 XP Punctuality Bonus)'
      });
    } catch (err: any) {
      console.error('[Attendance] Student verify error:', err);
      return res.status(500).json({ success: false, error: err.message || 'Failed to verify attendance.' });
    }
  });

  // 6. Teacher/Admin: List Attendance Records with multi-dimensional filtering (date, class/subject, teacher, batch)
  app.get('/api/institute/:instituteId/attendance/records', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const batchId = typeof req.query.batchId === 'string' && req.query.batchId !== 'all' ? req.query.batchId.trim() : '';
      const sessionId = typeof req.query.sessionId === 'string' ? req.query.sessionId.trim() : '';
      const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom.trim() : '';
      const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo.trim() : '';
      const subjectFilter = typeof req.query.subject === 'string' && req.query.subject !== 'all' ? req.query.subject.trim().toLowerCase() : '';
      const teacherFilter = typeof req.query.teacherId === 'string' && req.query.teacherId !== 'all' ? req.query.teacherId.trim().toLowerCase() : '';

      const allSessions = instituteStore.listAttendanceSessions(instituteId);
      const sessionMap = new Map<string, AttendanceSession>(allSessions.map(s => [s.id, s]));
      const instBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const batchMap = new Map<string, string>(instBatches.map(b => [b.id, b.name]));
      const instTimetable = instituteStore.getTimetable().filter(t => t.instituteId === instituteId);
      const instTeachers = instituteStore
        .getMembers()
        .filter(m => m.instituteId === instituteId && m.status !== 'deleted' && (m.role === 'teacher' || m.role === 'institute_admin'));

      const rawRecords = sessionId
        ? instituteStore.getAttendanceRecordsForSession(sessionId)
        : instituteStore.listAttendanceRecords(instituteId, batchId || undefined);

      const enrichedRecords = rawRecords.map(r => {
        const sess = sessionMap.get(r.sessionId);
        const tsDate = r.timestamp ? new Date(r.timestamp) : null;
        const isoDate = tsDate && !Number.isNaN(tsDate.getTime()) ? tsDate.toISOString().slice(0, 10) : '';
        return {
          ...r,
          batchName: r.batchName || sess?.batchName || batchMap.get(r.batchId) || 'General',
          subject: r.subject || sess?.subject || r.batchName || batchMap.get(r.batchId) || 'General',
          teacherId: r.teacherId || sess?.teacherId || '',
          teacherName: r.teacherName || sess?.teacherName || 'Faculty',
          date: isoDate
        };
      });

      const filteredRecords = enrichedRecords.filter(r => {
        if (batchId && r.batchId !== batchId) return false;
        if (dateFilter && r.date !== dateFilter) return false;
        if (dateFrom && r.date && r.date < dateFrom) return false;
        if (dateTo && r.date && r.date > dateTo) return false;
        if (subjectFilter) {
          const recSubj = (r.subject || '').toLowerCase();
          if (recSubj !== subjectFilter && !recSubj.includes(subjectFilter)) return false;
        }
        if (teacherFilter) {
          const tId = (r.teacherId || '').toLowerCase();
          const tName = (r.teacherName || '').toLowerCase();
          if (tId !== teacherFilter && tName !== teacherFilter && !tName.includes(teacherFilter)) return false;
        }
        return true;
      });

      filteredRecords.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      // Collect rich filter dropdown options from sessions, records, timetable, and staff
      const subjectSet = new Set<string>();
      for (const s of allSessions) if (s.subject?.trim()) subjectSet.add(s.subject.trim());
      for (const r of enrichedRecords) if (r.subject?.trim()) subjectSet.add(r.subject.trim());
      for (const t of instTimetable) if (t.subject?.trim()) subjectSet.add(t.subject.trim());

      const teacherMap = new Map<string, { id: string; name: string }>();
      for (const m of instTeachers) {
        const key = m.userId || m.id;
        if (key && m.name) teacherMap.set(key, { id: key, name: m.name });
      }
      for (const s of allSessions) {
        if (s.teacherId && s.teacherName) {
          if (!teacherMap.has(s.teacherId)) teacherMap.set(s.teacherId, { id: s.teacherId, name: s.teacherName });
        } else if (s.teacherName) {
          const key = s.teacherName.trim().toLowerCase();
          if (!teacherMap.has(key)) teacherMap.set(key, { id: s.teacherName.trim(), name: s.teacherName.trim() });
        }
      }
      for (const r of enrichedRecords) {
        if (r.teacherId && r.teacherName && !teacherMap.has(r.teacherId)) {
          teacherMap.set(r.teacherId, { id: r.teacherId, name: r.teacherName });
        }
      }
      for (const t of instTimetable) {
        if (t.teacherName?.trim()) {
          const existing = Array.from(teacherMap.values()).some(x => x.name.toLowerCase() === t.teacherName!.trim().toLowerCase());
          if (!existing) {
            teacherMap.set(`tt:${t.teacherName.trim().toLowerCase()}`, { id: t.teacherName.trim(), name: t.teacherName.trim() });
          }
        }
      }

      return res.json({
        success: true,
        count: filteredRecords.length,
        records: filteredRecords,
        filterOptions: {
          subjects: Array.from(subjectSet).sort((a, b) => a.localeCompare(b)),
          teachers: Array.from(teacherMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
          batches: instBatches.map(b => ({ id: b.id, name: b.name }))
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch attendance records.' });
    }
  });

  // 7. Student: Complete Daily + Subject-wise Attendance History & Analytics
  app.get('/api/institute/:instituteId/attendance/student/history', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const candidateStudentIds = new Set<string>(
        [ctx.member?.id, ctx.member?.userId, ctx.userId].filter(Boolean) as string[]
      );
      const studentBatchIds = new Set<string>(ctx.member?.batchIds || []);

      const rawStudentRecords = Array.from(candidateStudentIds).flatMap(id =>
        instituteStore.getAttendanceRecordsForStudent(id)
      );
      const uniqueRecords = Array.from(
        new Map(rawStudentRecords.filter(r => r.instituteId === instituteId).map(r => [r.id, r])).values()
      );
      const recordBySessionId = new Map<string, AttendanceRecord>();
      for (const r of uniqueRecords) {
        if (r.sessionId) recordBySessionId.set(r.sessionId, r);
      }

      const allInstSessions = instituteStore.listAttendanceSessions(instituteId);
      const sessionMap = new Map<string, AttendanceSession>(allInstSessions.map(s => [s.id, s]));
      const instBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const batchMap = new Map<string, string>(instBatches.map(b => [b.id, b.name]));
      const studentTimetable = instituteStore
        .getTimetable()
        .filter(t => t.instituteId === instituteId && (studentBatchIds.size === 0 || studentBatchIds.has(t.batchId)));

      const uniqueEnrichedRecords = uniqueRecords
        .map(r => {
          const sess = sessionMap.get(r.sessionId);
          return {
            ...r,
            batchName: r.batchName || sess?.batchName || batchMap.get(r.batchId) || 'General',
            subject: r.subject || sess?.subject || r.batchName || batchMap.get(r.batchId) || 'General',
            teacherId: r.teacherId || sess?.teacherId || '',
            teacherName: r.teacherName || sess?.teacherName || 'Faculty'
          };
        })
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      const nowMs = Date.now();
      const relevantSessions = allInstSessions.filter(
        s => studentBatchIds.has(s.batchId) || recordBySessionId.has(s.id)
      );

      interface StudentAttendanceEntry {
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
        isManualOverride?: boolean;
        manualRemark?: string;
        manualUpdatedByName?: string;
        manualUpdatedByRole?: string;
        manualUpdatedAt?: string;
        previousStatus?: string;
      }

      const entries: StudentAttendanceEntry[] = [];
      const coveredRecordIds = new Set<string>();

      for (const sess of relevantSessions) {
        const rec = recordBySessionId.get(sess.id);
        const tsIso = rec?.timestamp || sess.createdAt;
        const tsDate = tsIso ? new Date(tsIso) : new Date();
        const isoDate = !Number.isNaN(tsDate.getTime()) ? tsDate.toISOString().slice(0, 10) : '';
        const isStillOpen =
          sess.status === 'active' &&
          (!sess.expiresAt || new Date(sess.expiresAt).getTime() > nowMs);

        if (rec) {
          coveredRecordIds.add(rec.id);
        }

        entries.push({
          id: rec?.id || `sess-entry-${sess.id}`,
          sessionId: sess.id,
          date: isoDate,
          timestamp: tsIso,
          subject: rec?.subject || sess.subject || sess.batchName || batchMap.get(sess.batchId) || 'General',
          batchId: sess.batchId,
          batchName: rec?.batchName || sess.batchName || batchMap.get(sess.batchId) || 'General',
          teacherId: rec?.teacherId || sess.teacherId || '',
          teacherName: rec?.teacherName || sess.teacherName || 'Faculty',
          status: rec ? rec.status : isStillOpen ? 'pending' : 'absent',
          verificationMethod: rec?.verificationMethod,
          distanceMeters: rec?.distanceMeters,
          faceConfidenceScore: rec?.faceConfidenceScore,
          isManualOverride: Boolean(rec?.isManualOverride || rec?.verificationMethod === 'manual_override'),
          manualRemark: rec?.manualRemark,
          manualUpdatedByName: rec?.manualUpdatedByName,
          manualUpdatedByRole: rec?.manualUpdatedByRole,
          manualUpdatedAt: rec?.manualUpdatedAt,
          previousStatus: rec?.previousStatus
        });
      }

      for (const rec of uniqueEnrichedRecords) {
        if (coveredRecordIds.has(rec.id)) continue;
        const tsDate = rec.timestamp ? new Date(rec.timestamp) : new Date();
        const isoDate = !Number.isNaN(tsDate.getTime()) ? tsDate.toISOString().slice(0, 10) : '';
        entries.push({
          id: rec.id,
          sessionId: rec.sessionId,
          date: isoDate,
          timestamp: rec.timestamp,
          subject: rec.subject,
          batchId: rec.batchId,
          batchName: rec.batchName,
          teacherId: rec.teacherId,
          teacherName: rec.teacherName,
          status: rec.status,
          verificationMethod: rec.verificationMethod,
          distanceMeters: rec.distanceMeters,
          faceConfidenceScore: rec.faceConfidenceScore,
          isManualOverride: Boolean(rec.isManualOverride || rec.verificationMethod === 'manual_override'),
          manualRemark: rec.manualRemark,
          manualUpdatedByName: rec.manualUpdatedByName,
          manualUpdatedByRole: rec.manualUpdatedByRole,
          manualUpdatedAt: rec.manualUpdatedAt,
          previousStatus: rec.previousStatus
        });
      }

      entries.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

      // Collect all subjects from history entries + student timetable before filtering
      const subjectSet = new Set<string>();
      for (const e of entries) if (e.subject?.trim()) subjectSet.add(e.subject.trim());
      for (const t of studentTimetable) if (t.subject?.trim()) subjectSet.add(t.subject.trim());

      // Optional query filters
      const subjectFilter = typeof req.query.subject === 'string' && req.query.subject !== 'all' ? req.query.subject.trim().toLowerCase() : '';
      const dateFilter = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const monthFilter = typeof req.query.month === 'string' ? req.query.month.trim() : '';

      const filteredEntries = entries.filter(e => {
        if (subjectFilter && e.subject.toLowerCase() !== subjectFilter && !e.subject.toLowerCase().includes(subjectFilter)) {
          return false;
        }
        if (dateFilter && e.date !== dateFilter) return false;
        if (monthFilter && !e.date.startsWith(monthFilter)) return false;
        return true;
      });

      // Overall summary & subject-wise stats (based on finalized/marked entries, excluding live 'pending')
      let totalSessions = 0;
      let presentCount = 0;
      let absentCount = 0;
      const bySubject = new Map<string, { subject: string; total: number; present: number; absent: number }>();

      for (const subj of subjectSet) {
        bySubject.set(subj.toLowerCase(), { subject: subj, total: 0, present: 0, absent: 0 });
      }

      for (const e of entries) {
        if (e.status === 'pending') continue;
        totalSessions += 1;
        const isPresent = e.status === 'present';
        if (isPresent) presentCount += 1;
        else absentCount += 1;

        const key = (e.subject || 'General').trim().toLowerCase();
        if (!bySubject.has(key)) {
          bySubject.set(key, { subject: e.subject || 'General', total: 0, present: 0, absent: 0 });
        }
        const bucket = bySubject.get(key)!;
        bucket.total += 1;
        if (isPresent) bucket.present += 1;
        else bucket.absent += 1;
      }

      const subjectStats = Array.from(bySubject.values())
        .map(s => ({
          ...s,
          percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0
        }))
        .sort((a, b) => a.subject.localeCompare(b.subject));

      const summary = {
        totalSessions,
        presentCount,
        absentCount,
        attendancePercent: totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0
      };

      return res.json({
        success: true,
        count: filteredEntries.length,
        records: uniqueEnrichedRecords,
        entries: filteredEntries,
        summary,
        subjectStats,
        subjects: Array.from(subjectSet).sort((a, b) => a.localeCompare(b))
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to fetch student history.' });
    }
  });

}
