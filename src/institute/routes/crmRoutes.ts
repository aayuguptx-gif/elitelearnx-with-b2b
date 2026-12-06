import type { Express, Request, Response } from 'express';
import { instituteStore } from '../instituteStore';
import type { AttendanceRecord, AttendanceSession, InstituteMember } from '../instituteTypes';
import { buildStudentMonthlyReportData } from '../reports/monthlyReportBuilder';
import type { InstituteSubRouterContext } from './routeContext';

function parsePositiveInt(raw: unknown, fallback: number, max = 1_000_000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(max, Math.floor(n));
}

export function registerCrmRoutes(app: Express, subCtx: InstituteSubRouterContext): void {
  const { authorizeInstituteAccess, genId, serverDb, sessions } = subCtx;
  // ============================================================================
  // INSTITUTE STUDENT & TEACHER 360 CRM ENDPOINTS (ISOLATED TO B2B)
  // ============================================================================

  // CRM Telemetry: Record member portal active usage heartbeat & last login
  app.post('/api/institute/:instituteId/crm/heartbeat', async (req: Request, res: Response) => {
    try {
      const { instituteId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      const deltaMinutes = Number(req.body?.deltaMinutes) || 2;
      const targetId = ctx.member?.id || ctx.userId;
      const updated = instituteStore.recordMemberPortalHeartbeat(targetId, instituteId, deltaMinutes);
      if (updated) {
        await instituteStore.flushMemberCrmMetaOnly();
      }
      const totalPortalMinutes = Number(updated?.totalPortalMinutes || 0);
      const activeDaysCount = Array.isArray(updated?.activePortalDays) ? updated.activePortalDays.length : 0;
      const avgDailyPortalMinutes = activeDaysCount > 0 ? Math.round(totalPortalMinutes / activeDaysCount) : totalPortalMinutes;

      return res.json({
        success: true,
        totalPortalMinutes,
        activeDaysCount,
        avgDailyPortalMinutes,
        lastLoginAt: updated?.lastLoginAt || null
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update portal telemetry.' });
    }
  });

  // CRM Update: Edit Student or Teacher metadata & batch/folder assignments
  app.patch('/api/institute/:instituteId/crm/members/:memberId', async (req: Request, res: Response) => {
    try {
      const { instituteId, memberId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshMemberCrmMetaFromSupabase();

      const members = instituteStore.getMembers();
      const idx = members.findIndex(
        m => m.instituteId === instituteId && m.status !== 'deleted' && (m.id === memberId || m.userId === memberId)
      );
      if (idx === -1) {
        return res.status(404).json({ success: false, error: 'Institute member not found.' });
      }
      const target = members[idx];

      // Strict tenant + teacher batch isolation: teachers may only edit students inside their own assigned batches
      const teacherAllowedBatchIds = new Set<string>(ctx.member?.batchIds || []);
      if (ctx.effectiveRole === 'teacher') {
        if (target.role !== 'institute_student') {
          return res.status(403).json({
            success: false,
            error: 'Teachers can only manage students in their assigned batches.'
          });
        }
        const targetBatches = Array.isArray(target.batchIds) ? target.batchIds : [];
        const sharesBatch = targetBatches.some(bId => teacherAllowedBatchIds.has(bId));
        if (!sharesBatch) {
          return res.status(403).json({
            success: false,
            error: 'Access Denied: This student is not enrolled in your assigned batches.'
          });
        }
      }

      const {
        name,
        email,
        phone,
        rollNumber,
        parentName,
        parentEmail,
        parentPhone,
        crmNotes,
        specialization,
        batchIds,
        folderIds
      } = req.body || {};

      const nowIso = new Date().toISOString();
      if (typeof name === 'string' && name.trim().length >= 2) target.name = name.trim();
      if (typeof email === 'string' && email.trim().length > 0) target.email = email.trim().toLowerCase();
      if (typeof phone === 'string') target.phone = phone.trim();
      if (typeof rollNumber === 'string') {
        target.rollNumber = rollNumber.trim();
        target.enrollmentRef = rollNumber.trim();
      }
      if (typeof parentName === 'string') target.parentName = parentName.trim();
      if (typeof parentEmail === 'string') target.parentEmail = parentEmail.trim().toLowerCase();
      if (typeof parentPhone === 'string') target.parentPhone = parentPhone.trim();
      if (typeof crmNotes === 'string') target.crmNotes = crmNotes.trim();
      if (typeof specialization === 'string' && target.role !== 'institute_student') {
        target.specialization = specialization.trim();
      }

      if (Array.isArray(batchIds)) {
        const cleanBatchIds = batchIds.filter((id: any) => typeof id === 'string' && id.trim().length > 0);
        if (ctx.effectiveRole === 'teacher') {
          // Preserve batches outside this teacher's scope and only update batches the teacher owns
          const externalBatches = (target.batchIds || []).filter(bId => !teacherAllowedBatchIds.has(bId));
          const updatedOwnBatches = cleanBatchIds.filter((bId: string) => teacherAllowedBatchIds.has(bId));
          target.batchIds = Array.from(new Set([...externalBatches, ...updatedOwnBatches]));
        } else {
          target.batchIds = Array.from(new Set(cleanBatchIds));
        }

        const batches = instituteStore.getBatches();
        for (const b of batches) {
          if (b.instituteId !== instituteId) continue;
          const shouldInclude = target.batchIds.includes(b.id);
          if (target.role === 'institute_student') {
            const has = b.studentIds.includes(target.userId);
            if (shouldInclude && !has) b.studentIds.push(target.userId);
            if (!shouldInclude && has) b.studentIds = b.studentIds.filter(id => id !== target.userId);
          } else if (target.role === 'teacher') {
            const has = b.teacherIds.includes(target.userId);
            if (shouldInclude && !has) b.teacherIds.push(target.userId);
            if (!shouldInclude && has) b.teacherIds = b.teacherIds.filter(id => id !== target.userId);
          }
          b.updatedAt = nowIso;
        }
        instituteStore.setBatches(batches);
      }

      if (Array.isArray(folderIds) && ctx.effectiveRole !== 'teacher' && target.role !== 'institute_student') {
        target.folderIds = Array.from(new Set(folderIds.filter((id: any) => typeof id === 'string' && id.trim().length > 0)));
      }

      target.updatedAt = nowIso;
      members[idx] = target;
      instituteStore.setMembers(members);
      instituteStore.reconcileBatchesAfterHydrate();

      // Sync matching B2C user display name/email without clearing passwordHash
      let userSynced = false;
      const users = serverDb.getUsers();
      const uIdx = users.findIndex((u: any) => u.id === target.userId);
      if (uIdx !== -1) {
        if (target.name) users[uIdx].name = target.name;
        if (target.email && target.email.includes('@')) users[uIdx].email = target.email;
        serverDb.setUsers(users);
        userSynced = true;
      }

      await Promise.all([
        instituteStore.flushCriticalSync(),
        instituteStore.flushMemberCrmMetaOnly(),
        ...(userSynced ? [serverDb.flushCriticalSync()] : [])
      ]);

      return res.json({ success: true, member: target });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update CRM member profile.' });
    }
  });

  // CRM Student 360 Dossier: Metadata + Test Reports + Individual Attendance Calendar + Usage Analytics
  app.get('/api/institute/:instituteId/crm/students/:memberId', async (req: Request, res: Response) => {
    try {
      const { instituteId, memberId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase()
      ]);

      const members = instituteStore.getMembers();
      const student = members.find(
        m =>
          m.instituteId === instituteId &&
          m.status !== 'deleted' &&
          m.role === 'institute_student' &&
          (m.id === memberId || m.userId === memberId)
      );
      if (!student) {
        return res.status(404).json({ success: false, error: 'Student not found in this institute.' });
      }

      const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const studentBatchIds = new Set<string>(student.batchIds || []);
      for (const b of allBatches) {
        if ((b.studentIds || []).includes(student.userId)) studentBatchIds.add(b.id);
      }

      if (ctx.effectiveRole === 'teacher') {
        const teacherBatchIds = new Set<string>(ctx.member?.batchIds || []);
        const sharesBatch = Array.from(studentBatchIds).some(bId => teacherBatchIds.has(bId));
        if (!sharesBatch) {
          return res.status(403).json({
            success: false,
            error: 'Access Denied: Student is not in your assigned batches.'
          });
        }
      }

      const assignedBatches = allBatches.filter(b => studentBatchIds.has(b.id));
      const batchMap = new Map<string, string>(allBatches.map(b => [b.id, b.name]));
      const studentTimetable = instituteStore
        .getTimetable()
        .filter(t => t.instituteId === instituteId && studentBatchIds.has(t.batchId));

      // Test Reports
      const allExams = instituteStore.getExams().filter(e => e.instituteId === instituteId && e.status !== 'archived');
      const examMap = new Map(allExams.map(e => [e.id, e]));
      const candidateStudentIds = new Set<string>(
        [student.id, student.userId, student.loginId].filter(Boolean) as string[]
      );
      const allAttempts = instituteStore
        .getExamAttempts()
        .filter(
          att =>
            att.instituteId === instituteId &&
            (candidateStudentIds.has(att.studentUserId) ||
              (att.studentLoginId && student.loginId && att.studentLoginId.toLowerCase() === student.loginId.toLowerCase()))
        )
        .map(att => {
          const exam = examMap.get(att.examId);
          return {
            id: att.id,
            examId: att.examId,
            examTitle: exam?.title || att.examTitle || 'Institute Test',
            subject: exam?.subject || att.examSubject || 'General',
            roomCode: exam?.roomCode || att.roomCode || '',
            score: att.score,
            marksObtained: att.marksObtained ?? att.score,
            totalMarks: att.totalMarksPossible || exam?.totalMarks || att.totalQuestions,
            totalQuestions: att.totalQuestions,
            percentage: att.percentage,
            correctCount: att.correctCount,
            incorrectCount: att.incorrectCount ?? att.wrongCount ?? 0,
            unansweredCount: att.unansweredCount,
            totalTimeSeconds: att.totalTimeSeconds || 0,
            submittedAt: att.submittedAt || att.admittedAt,
            status: att.status
          };
        })
        .sort((a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime());

      const avgTestPercentage =
        allAttempts.length > 0
          ? Math.round(allAttempts.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / allAttempts.length)
          : 0;
      const bestTestPercentage =
        allAttempts.length > 0 ? Math.max(...allAttempts.map(a => Number(a.percentage || 0))) : 0;

      // Individual Attendance History (reusing the same unified session+record builder)
      const rawRecords = Array.from(candidateStudentIds).flatMap(id => instituteStore.getAttendanceRecordsForStudent(id));
      const uniqueRecords = Array.from(
        new Map(rawRecords.filter(r => r.instituteId === instituteId).map(r => [r.id, r])).values()
      );
      const recordBySessionId = new Map<string, AttendanceRecord>();
      for (const r of uniqueRecords) if (r.sessionId) recordBySessionId.set(r.sessionId, r);

      const allSessions = instituteStore.listAttendanceSessions(instituteId);
      const sessionMap = new Map<string, AttendanceSession>(allSessions.map(s => [s.id, s]));
      const nowMs = Date.now();
      const relevantSessions = allSessions.filter(s => studentBatchIds.has(s.batchId) || recordBySessionId.has(s.id));

      const entries: any[] = [];
      const coveredRecIds = new Set<string>();
      for (const sess of relevantSessions) {
        const rec = recordBySessionId.get(sess.id);
        const tsIso = rec?.timestamp || sess.createdAt;
        const tsDate = new Date(tsIso);
        const isoDate = !Number.isNaN(tsDate.getTime()) ? tsDate.toISOString().slice(0, 10) : '';
        const isOpen = sess.status === 'active' && (!sess.expiresAt || new Date(sess.expiresAt).getTime() > nowMs);
        if (rec) coveredRecIds.add(rec.id);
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
          status: rec ? rec.status : isOpen ? 'pending' : 'absent',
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
      for (const rec of uniqueRecords) {
        if (coveredRecIds.has(rec.id)) continue;
        const sess = sessionMap.get(rec.sessionId);
        const tsDate = new Date(rec.timestamp);
        const isoDate = !Number.isNaN(tsDate.getTime()) ? tsDate.toISOString().slice(0, 10) : '';
        entries.push({
          id: rec.id,
          sessionId: rec.sessionId,
          date: isoDate,
          timestamp: rec.timestamp,
          subject: rec.subject || sess?.subject || rec.batchName || batchMap.get(rec.batchId) || 'General',
          batchId: rec.batchId,
          batchName: rec.batchName || sess?.batchName || batchMap.get(rec.batchId) || 'General',
          teacherId: rec.teacherId || sess?.teacherId || '',
          teacherName: rec.teacherName || sess?.teacherName || 'Faculty',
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

      const subjectSet = new Set<string>();
      for (const e of entries) if (e.subject?.trim()) subjectSet.add(e.subject.trim());
      for (const t of studentTimetable) if (t.subject?.trim()) subjectSet.add(t.subject.trim());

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
        if (!bySubject.has(key)) bySubject.set(key, { subject: e.subject || 'General', total: 0, present: 0, absent: 0 });
        const bkt = bySubject.get(key)!;
        bkt.total += 1;
        if (isPresent) bkt.present += 1;
        else bkt.absent += 1;
      }
      const subjectStats = Array.from(bySubject.values())
        .map(s => ({ ...s, percentage: s.total > 0 ? Math.round((s.present / s.total) * 100) : 0 }))
        .sort((a, b) => a.subject.localeCompare(b.subject));

      // Learning Assignments & Progress
      const assignments = instituteStore
        .getAssignments()
        .filter(
          a =>
            a.instituteId === instituteId &&
            a.status === 'active' &&
            ((Array.isArray(a.studentUserIds) && a.studentUserIds.some(id => candidateStudentIds.has(id))) ||
              (Array.isArray(a.batchIds) && a.batchIds.some(bId => studentBatchIds.has(bId))))
        );
      const masterMap = new Map(instituteStore.getMasterContents().filter(m => m.instituteId === instituteId).map(m => [m.id, m]));
      const progressByAssign = new Map(
        instituteStore
          .getStudentProgress()
          .filter(p => p.instituteId === instituteId && candidateStudentIds.has(p.studentUserId))
          .map(p => [p.assignmentId, p])
      );
      const learningItems = assignments.map(a => {
        const mc = masterMap.get(a.masterContentId);
        const prog = progressByAssign.get(a.id);
        return {
          assignmentId: a.id,
          title: mc?.title || 'Assigned Note',
          subject: mc?.subject || 'General',
          completionStatus: prog?.completionStatus || 'not_started',
          completedAt: prog?.completedAt,
          assignedAt: a.createdAt
        };
      });

      const totalPortalMinutes = Number(student.totalPortalMinutes || 0);
      const activeDaysCount = Array.isArray(student.activePortalDays) ? student.activePortalDays.length : 0;
      const avgDailyPortalMinutes = activeDaysCount > 0 ? Math.round(totalPortalMinutes / activeDaysCount) : totalPortalMinutes;

      return res.json({
        success: true,
        student: {
          ...student,
          batchIds: Array.from(studentBatchIds),
          totalPortalMinutes,
          activeDaysCount,
          avgDailyPortalMinutes,
          lastLoginAt: student.lastLoginAt || null
        },
        batches: assignedBatches,
        timetable: studentTimetable,
        testReports: allAttempts,
        testSummary: {
          totalTests: allAttempts.length,
          avgPercentage: avgTestPercentage,
          bestPercentage: bestTestPercentage
        },
        attendance: {
          entries,
          summary: {
            totalSessions,
            presentCount,
            absentCount,
            attendancePercent: totalSessions > 0 ? Math.round((presentCount / totalSessions) * 100) : 0
          },
          subjectStats,
          subjects: Array.from(subjectSet).sort((a, b) => a.localeCompare(b))
        },
        learningProgress: {
          totalAssigned: learningItems.length,
          completedCount: learningItems.filter(i => i.completionStatus === 'completed').length,
          inProgressCount: learningItems.filter(i => i.completionStatus === 'in_progress').length,
          items: learningItems
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load student CRM dossier.' });
    }
  });

  // CRM Manual Attendance Status Override (Teacher on assigned batch or Institute/Platform Admin + mandatory Remark)
  app.post('/api/institute/:instituteId/crm/students/:memberId/attendance/manual-override', async (req: Request, res: Response) => {
    try {
      const { instituteId, memberId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshAttendanceAndFacesFromSupabase();

      const members = instituteStore.getMembers();
      const student = members.find(
        m =>
          m.instituteId === instituteId &&
          m.status !== 'deleted' &&
          m.role === 'institute_student' &&
          (m.id === memberId || m.userId === memberId)
      );
      if (!student) {
        return res.status(404).json({ success: false, error: 'Student not found in this institute.' });
      }

      const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const studentBatchIds = new Set<string>(student.batchIds || []);
      for (const b of allBatches) {
        if ((b.studentIds || []).includes(student.userId)) studentBatchIds.add(b.id);
      }

      if (ctx.effectiveRole === 'teacher') {
        const teacherBatchIds = new Set<string>(ctx.member?.batchIds || []);
        for (const b of allBatches) {
          if ((b.teacherIds || []).includes(ctx.userId)) teacherBatchIds.add(b.id);
        }
        const sharesBatch = Array.from(studentBatchIds).some(bId => teacherBatchIds.has(bId));
        if (!sharesBatch) {
          return res.status(403).json({
            success: false,
            error: 'Access Denied: You can only update attendance for students in your assigned batches.'
          });
        }
      }

      const rawSessionId = String(req.body?.sessionId || '').trim();
      const rawStatus = String(req.body?.status || '').trim().toLowerCase();
      const cleanRemark = String(req.body?.remark || '').trim().replace(/\s+/g, ' ');

      if (!rawSessionId) {
        return res.status(400).json({ success: false, error: 'sessionId is required.' });
      }
      if (rawStatus !== 'present' && rawStatus !== 'absent') {
        return res.status(400).json({ success: false, error: 'Status must be either present or absent.' });
      }
      if (cleanRemark.length < 3 || cleanRemark.length > 500) {
        return res.status(400).json({
          success: false,
          error: 'Please provide a valid remark/reason (3 to 500 characters) explaining why attendance was changed manually.'
        });
      }

      const candidateStudentIds = new Set<string>(
        [student.id, student.userId, student.loginId].filter(Boolean) as string[]
      );

      const sessionObj = instituteStore
        .listAttendanceSessions(instituteId)
        .find(s => s.id === rawSessionId);

      const existing = instituteStore
        .getAttendanceRecordsForSession(rawSessionId)
        .find(r => r.instituteId === instituteId && candidateStudentIds.has(r.studentId));

      if (!sessionObj && !existing) {
        return res.status(404).json({
          success: false,
          error: 'Attendance session or record not found for manual update.'
        });
      }

      const batchMap = new Map<string, string>(allBatches.map(b => [b.id, b.name]));
      const nowIso = new Date().toISOString();
      const updaterName =
        ctx.member?.name ||
        ctx.userObj?.name ||
        (ctx.effectiveRole === 'teacher' ? 'Teacher' : 'Institute Admin');

      const resolvedBatchId = existing?.batchId || sessionObj?.batchId || Array.from(studentBatchIds)[0] || '';
      const resolvedBatchName =
        existing?.batchName || sessionObj?.batchName || batchMap.get(resolvedBatchId) || 'General';
      const resolvedSubject =
        existing?.subject || sessionObj?.subject || resolvedBatchName || 'General';
      const resolvedTimestamp = existing?.timestamp || sessionObj?.createdAt || nowIso;

      const updatedRecord: AttendanceRecord = {
        id: existing?.id || genId('att'),
        sessionId: rawSessionId,
        instituteId,
        batchId: resolvedBatchId,
        batchName: resolvedBatchName,
        subject: resolvedSubject,
        teacherId: existing?.teacherId || sessionObj?.teacherId || ctx.userId,
        teacherName: existing?.teacherName || sessionObj?.teacherName || updaterName,
        studentId: existing?.studentId || student.id || student.userId,
        studentName: existing?.studentName || student.name || 'Student',
        studentLoginId: existing?.studentLoginId || student.loginId || '',
        timestamp: resolvedTimestamp,
        status: rawStatus as 'present' | 'absent',
        verificationMethod: 'manual_override',
        studentLat: existing?.studentLat || 0,
        studentLng: existing?.studentLng || 0,
        distanceMeters: existing?.distanceMeters || 0,
        faceVerified: existing?.faceVerified || false,
        faceConfidenceScore: existing?.faceConfidenceScore || 0,
        capturedFacePhotoUrl: existing?.capturedFacePhotoUrl || '',
        deviceInfo: existing?.deviceInfo || '',
        ipAddress: existing?.ipAddress || '',
        isManualOverride: true,
        manualRemark: cleanRemark,
        manualUpdatedById: ctx.userId,
        manualUpdatedByName: updaterName,
        manualUpdatedByRole: ctx.effectiveRole,
        manualUpdatedAt: nowIso,
        previousStatus: existing?.status || 'absent'
      };

      instituteStore.recordAttendance(updatedRecord);
      await instituteStore.flushAttendanceAndFacesOnly();

      return res.json({
        success: true,
        message: `Attendance updated to ${rawStatus.toUpperCase()} manually.`,
        record: updatedRecord
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update attendance manually.' });
    }
  });

  // Student Monthly Comprehensive Report (Admin, Teacher, and Student)
  app.get('/api/institute/:instituteId/reports/student-monthly', async (req: Request, res: Response) => {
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
      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase()
      ]);
      const autoCount = instituteStore.autoSubmitExpiredExamAttempts();
      if (autoCount > 0) {
        await instituteStore.flushExamReportsToSupabase();
      }

      const members = instituteStore.getMembers();
      let student: InstituteMember | undefined;

      if (ctx.effectiveRole === 'institute_student') {
        student =
          (ctx.member && ctx.member.instituteId === instituteId && ctx.member.status !== 'deleted'
            ? ctx.member
            : undefined) ||
          members.find(
            m =>
              m.instituteId === instituteId &&
              m.status !== 'deleted' &&
              m.role === 'institute_student' &&
              (m.userId === ctx.userId || m.id === ctx.userId)
          );
      } else {
        const requestedId = String(req.query.studentMemberId || '').trim();
        if (!requestedId) {
          return res.status(400).json({ success: false, error: 'studentMemberId query parameter is required.' });
        }
        student = members.find(
          m =>
            m.instituteId === instituteId &&
            m.status !== 'deleted' &&
            m.role === 'institute_student' &&
            (m.id === requestedId || m.userId === requestedId)
        );
      }

      if (!student) {
        return res.status(404).json({ success: false, error: 'Student not found in this institute.' });
      }

      const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const studentBatchIds = new Set<string>(student.batchIds || []);
      for (const b of allBatches) {
        if ((b.studentIds || []).includes(student.userId)) studentBatchIds.add(b.id);
      }

      if (ctx.effectiveRole === 'teacher') {
        const teacherBatchIds = new Set<string>(ctx.member?.batchIds || []);
        const sharesBatch = Array.from(studentBatchIds).some(bId => teacherBatchIds.has(bId));
        if (!sharesBatch) {
          return res.status(403).json({
            success: false,
            error: 'Access Denied: Student is not in your assigned batches.'
          });
        }
      }

      const payload = buildStudentMonthlyReportData(ctx.institute, student, {
        rawMonth: String(req.query.month || ''),
        forStudentViewer: ctx.effectiveRole === 'institute_student'
      });

      return res.json(payload);
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to generate student monthly report.'
      });
    }
  });

  // CRM Teacher 360 Dossier: Metadata + Batches + Folders + Notes Created/Assigned + Tests Created
  app.get('/api/institute/:instituteId/crm/teachers/:memberId', async (req: Request, res: Response) => {
    try {
      const { instituteId, memberId } = req.params;
      const ctx = await authorizeInstituteAccess(req, res, instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase()
      ]);

      const members = instituteStore.getMembers();
      const teacher = members.find(
        m =>
          m.instituteId === instituteId &&
          m.status !== 'deleted' &&
          m.role === 'teacher' &&
          (m.id === memberId || m.userId === memberId)
      );
      if (!teacher) {
        return res.status(404).json({ success: false, error: 'Teacher not found in this institute.' });
      }

      const teacherIds = new Set<string>([teacher.id, teacher.userId].filter(Boolean) as string[]);
      const teacherNameLower = (teacher.name || '').trim().toLowerCase();

      const allBatches = instituteStore.getBatches().filter(b => b.instituteId === instituteId);
      const teacherBatchIds = new Set<string>(teacher.batchIds || []);
      for (const b of allBatches) {
        if ((b.teacherIds || []).some(id => teacherIds.has(id))) teacherBatchIds.add(b.id);
      }
      const assignedBatches = allBatches
        .filter(b => teacherBatchIds.has(b.id))
        .map(b => ({
          ...b,
          studentCount: members.filter(
            m => m.instituteId === instituteId && m.role === 'institute_student' && m.status !== 'deleted' && (m.batchIds || []).includes(b.id)
          ).length
        }));
      const batchMap = new Map(allBatches.map(b => [b.id, b.name]));

      const allMasterContents = instituteStore
        .getMasterContents()
        .filter(c => c.instituteId === instituteId && c.status !== 'archived');
      const allFolders = instituteStore
        .getFolders()
        .filter(f => f.instituteId === instituteId && f.status !== 'archived')
        .map(f => ({
          ...f,
          noteCount: allMasterContents.filter(c => c.folderId === f.id).length
        }));

      const teacherFolderIds = new Set<string>(teacher.folderIds || []);
      const foldersAssigned = allFolders.filter(f => teacherFolderIds.has(f.id));
      const foldersCreated = allFolders.filter(
        f =>
          teacherIds.has(f.createdByUserId) ||
          (f.createdBy && f.createdBy.trim().toLowerCase() === teacherNameLower)
      );

      const notesCreated = allMasterContents
        .filter(
          c =>
            teacherIds.has(c.createdByUserId) ||
            (c.createdByName && c.createdByName.trim().toLowerCase() === teacherNameLower)
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const masterMap = new Map(allMasterContents.map(m => [m.id, m]));
      const allProgress = instituteStore.getStudentProgress().filter(p => p.instituteId === instituteId);
      const notesAssigned = instituteStore
        .getAssignments()
        .filter(
          a =>
            a.instituteId === instituteId &&
            a.status === 'active' &&
            teacherIds.has(a.assignedByUserId)
        )
        .map(a => {
          const mc = masterMap.get(a.masterContentId);
          const completedCount = allProgress.filter(
            p => p.assignmentId === a.id && p.completionStatus === 'completed'
          ).length;
          return {
            id: a.id,
            masterContentId: a.masterContentId,
            title: mc?.title || 'Study Material',
            subject: mc?.subject || 'General',
            batchNames: (a.batchIds || []).map(bId => batchMap.get(bId) || bId),
            studentCount: (a.studentUserIds || []).length,
            completedCount,
            dueDate: a.dueDate,
            createdAt: a.createdAt
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const allAttempts = instituteStore.getExamAttempts().filter(att => att.instituteId === instituteId);
      const testsCreated = instituteStore
        .getExams()
        .filter(
          e =>
            e.instituteId === instituteId &&
            e.status !== 'archived' &&
            (teacherIds.has(e.createdByUserId) ||
              (e.createdByName && e.createdByName.trim().toLowerCase() === teacherNameLower))
        )
        .map(e => {
          const attempts = allAttempts.filter(att => att.examId === e.id);
          const avgScorePercent =
            attempts.length > 0
              ? Math.round(attempts.reduce((sum, a) => sum + Number(a.percentage || 0), 0) / attempts.length)
              : 0;
          return {
            id: e.id,
            title: e.title,
            subject: e.subject || 'General',
            roomCode: e.roomCode,
            questionCount: e.actualQuestionCount || e.requestedQuestionCount || (e.questions || []).length,
            durationMinutes: e.durationMinutes,
            status: e.status,
            attemptsCount: attempts.length,
            avgScorePercent,
            createdAt: e.createdAt
          };
        })
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const attendanceSessions = instituteStore
        .listAttendanceSessions(instituteId)
        .filter(
          s =>
            teacherIds.has(s.teacherId) ||
            (s.teacherName && s.teacherName.trim().toLowerCase() === teacherNameLower)
        )
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      const totalPortalMinutes = Number(teacher.totalPortalMinutes || 0);
      const activeDaysCount = Array.isArray(teacher.activePortalDays) ? teacher.activePortalDays.length : 0;
      const avgDailyPortalMinutes = activeDaysCount > 0 ? Math.round(totalPortalMinutes / activeDaysCount) : totalPortalMinutes;

      return res.json({
        success: true,
        teacher: {
          ...teacher,
          batchIds: Array.from(teacherBatchIds),
          totalPortalMinutes,
          activeDaysCount,
          avgDailyPortalMinutes,
          lastLoginAt: teacher.lastLoginAt || null
        },
        batches: assignedBatches,
        foldersCreated,
        foldersAssigned,
        notesCreated,
        notesAssigned,
        testsCreated,
        attendanceSessionsCount: attendanceSessions.length,
        metrics: {
          batchesCount: assignedBatches.length,
          foldersCreatedCount: foldersCreated.length,
          foldersAssignedCount: foldersAssigned.length,
          notesCreatedCount: notesCreated.length,
          notesAssignedCount: notesAssigned.length,
          testsCreatedCount: testsCreated.length,
          attendanceSessionsCount: attendanceSessions.length
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load teacher CRM dossier.' });
    }
  });


  // Historical Paginated Wallet Ledger (direct DB query for >500 ledger records)
  app.get('/api/institute/:instituteId/wallet/transactions', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      const page = parsePositiveInt(req.query.page, 1);
      const limit = parsePositiveInt(req.query.limit, 50, 200);
      const result = await instituteStore.queryHistoricalWalletTransactions(ctx.institute.id, { page, limit });

      return res.json({
        success: true,
        transactions: result.items,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load wallet transactions.' });
    }
  });

  // Historical Paginated Exam Attempts (direct DB query for >2000 attempts, tenant & student scoped)
  app.get('/api/institute/:instituteId/reports/attempts', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      const page = parsePositiveInt(req.query.page, 1);
      const limit = parsePositiveInt(req.query.limit, 50, 200);
      const examId = typeof req.query.examId === 'string' && req.query.examId.trim() ? req.query.examId.trim() : undefined;
      const requestedStudentId =
        typeof req.query.studentUserId === 'string' && req.query.studentUserId.trim()
          ? req.query.studentUserId.trim()
          : undefined;

      // Students may only query their own historical attempts
      const studentUserId = ctx.effectiveRole === 'institute_student' ? ctx.userId : requestedStudentId;

      const result = await instituteStore.queryHistoricalExamAttempts(ctx.institute.id, {
        examId,
        studentUserId,
        page,
        limit
      });

      let responseAttempts: any[] = result.items;
      if (ctx.effectiveRole === 'institute_student') {
        const examMap = new Map(
          instituteStore
            .getExams()
            .filter(e => e.instituteId === ctx.institute.id)
            .map(e => [e.id, e])
        );

        responseAttempts = result.items.map(att => {
          const exam = examMap.get(att.examId);
          const canSeeResults = exam
            ? (exam.resultReleaseMode === 'manual' ? Boolean(exam.resultsReleased) : exam.resultsReleased !== false)
            : ((att as any).resultReleaseMode === 'manual' ? false : true);

          if (canSeeResults) return att;

          return {
            id: att.id,
            instituteId: att.instituteId,
            examId: att.examId,
            examVersion: att.examVersion,
            studentUserId: att.studentUserId,
            studentName: att.studentName,
            studentLoginId: att.studentLoginId,
            loginId: att.loginId,
            batchId: att.batchId,
            admittedAt: att.admittedAt,
            submittedAt: att.submittedAt,
            status: att.status,
            totalQuestions: att.totalQuestions,
            totalMarks: (att as any).totalMarks,
            totalMarksPossible: att.totalMarksPossible,
            resultsPending: true
          };
        });
      }

      return res.json({
        success: true,
        attempts: responseAttempts,
        pagination: {
          page: result.page,
          limit: result.limit,
          total: result.total,
          totalPages: result.totalPages
        }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load exam attempts.' });
    }
  });

}
