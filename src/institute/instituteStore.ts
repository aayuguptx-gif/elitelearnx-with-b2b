import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { supabase, supabaseAdmin, USE_SUPABASE } from '../lib/supabase';
import { sanitizeDeep } from '../utils/textSanitizer';
import type {
  Institute,
  InstituteAssignment,
  InstituteBatch,
  InstituteDatabaseState,
  InstituteExamAttempt,
  InstituteFolder,
  InstituteMasterContent,
  InstituteMember,
  InstituteNotice,
  InstituteScheduledExam,
  InstituteStudentProgress,
  InstituteTimetableEntry,
  InstituteWalletTransaction,
  InstituteSystemSettings,
  ShuffledStudentQuestionView,
  ExamQuestionItem,
  AttendanceSession,
  AttendanceRecord
} from './instituteTypes';

const INSTITUTE_DB_PATH = path.join(process.cwd(), 'data', 'institute_db.json');

const defaultInstituteState: InstituteDatabaseState = {
  institutes: [],
  members: [],
  batches: [],
  folders: [],
  masterContents: [],
  assignments: [],
  studentProgress: [],
  exams: [],
  examAttempts: [],
  notices: [],
  timetable: [],
  walletTransactions: [],
  attendanceSessions: [],
  attendanceRecords: [],
  systemSettings: {
    defaultMinStudentsToActivateBatch: 20,
    defaultPricePerStudentPerMonthInr: 200
  }
};

function sanitizeForPostgres<T>(val: T): T {
  return sanitizeDeep(val);
}

/**
 * Serializes an InstituteExamAttempt into the Postgres `institute_exam_attempts` row shape.
 * Rounds integer SQL columns (`score`, `accuracy_percent`) safely while storing the complete
 * lossless test report inside the `answers` JSONB column (`_v: 2`) so decimal marks,
 * question-by-question solutions, topic performance, and exam snapshots never get lost.
 */
export function serializeAttemptToSupabaseRow(
  ea: InstituteExamAttempt,
  exam?: InstituteScheduledExam
): Record<string, any> {
  const exactMarks = Number(ea.marksObtained ?? ea.score ?? 0);
  const roundedScore = Math.round(Number.isFinite(exactMarks) ? exactMarks : 0);
  const exactPct = Number(ea.percentage ?? ea.accuracyPercent ?? 0);
  const roundedPct = Math.round(Number.isFinite(exactPct) ? exactPct : 0);
  const totalMarksVal = Math.round(
    Number(ea.totalMarksPossible ?? ea.totalMarks ?? exam?.totalMarks ?? ea.totalQuestions ?? 100)
  );
  const wrongVal = Number(ea.incorrectCount ?? ea.wrongCount ?? 0);

  const selectedAnswers =
    ea.selectedOptionKeyByQuestion && Object.keys(ea.selectedOptionKeyByQuestion).length > 0
      ? ea.selectedOptionKeyByQuestion
      : (ea.answers && typeof ea.answers === 'object' && !(ea.answers as any)._v
          ? ea.answers
          : (ea.selectedOptionKeyByQuestion || {}));

  const packedAnswers = {
    _v: 2,
    selectedAnswers,
    questionOrder: Array.isArray(ea.questionOrder) ? ea.questionOrder : [],
    optionPermutationByQuestion: ea.optionPermutationByQuestion || {},
    timeSpentByQuestionSeconds: ea.timeSpentByQuestionSeconds || {},
    questionResults: Array.isArray(ea.questionResults) ? ea.questionResults : [],
    topicPerformance: ea.topicPerformance || {},
    markedForReview: ea.markedForReview || {},
    totalTimeSeconds: Number(ea.totalTimeSeconds || 0),
    incorrectCount: wrongVal,
    marksObtained: Number.isFinite(exactMarks) ? exactMarks : 0,
    totalMarksPossible: Number(ea.totalMarksPossible ?? ea.totalMarks ?? exam?.totalMarks ?? ea.totalQuestions ?? 0),
    totalQuestions: Number(ea.totalQuestions || exam?.actualQuestionCount || 0),
    batchId: ea.batchId || null,
    roomCode: ea.roomCode || exam?.roomCode || '',
    admittedAt: ea.admittedAt || ea.createdAt || new Date().toISOString(),
    deadlineAt: ea.deadlineAt || '',
    examVersion: Number(ea.examVersion || exam?.version || 1),
    submissionIdempotencyKey: ea.submissionIdempotencyKey || '',
    examTitle: ea.examTitle || exam?.title || '',
    examSubject: ea.examSubject || exam?.subject || '',
    examTopic: ea.examTopic || exam?.topic || '',
    marksPerQuestion: ea.marksPerQuestion ?? exam?.marksPerQuestion ?? 1,
    negativeMarksPerQuestion: ea.negativeMarksPerQuestion ?? exam?.negativeMarksPerQuestion ?? 0,
    examScheduledStartAt: ea.examScheduledStartAt || exam?.scheduledStartAt || '',
    resultsReleased: ea.resultsReleased ?? exam?.resultsReleased ?? true,
    resultReleaseMode: ea.resultReleaseMode || exam?.resultReleaseMode || 'immediate'
  };

  return {
    id: String(ea.id),
    exam_id: String(ea.examId),
    institute_id: String(ea.instituteId),
    student_user_id: String(ea.studentUserId),
    student_name: ea.studentName || '',
    login_id: ea.studentLoginId || ea.loginId || '',
    score: roundedScore,
    total_marks: Number.isFinite(totalMarksVal) ? totalMarksVal : 100,
    accuracy_percent: roundedPct,
    correct_count: Number(ea.correctCount || 0),
    wrong_count: wrongVal,
    unanswered_count: Number(ea.unansweredCount || 0),
    answers: packedAnswers,
    weak_topics: Array.isArray(ea.weakTopics) ? ea.weakTopics : [],
    xp_awarded: Number(ea.xpAwarded || 0),
    status: ea.status || 'submitted',
    submitted_at: ea.submittedAt || null,
    created_at: ea.createdAt || ea.admittedAt || new Date().toISOString()
  };
}

/**
 * Deserializes a Postgres `institute_exam_attempts` row back into a full `InstituteExamAttempt`,
 * transparently unpacking `_v: 2` lossless JSONB metadata while supporting legacy rows.
 */
export function deserializeAttemptFromSupabaseRow(att: any): InstituteExamAttempt {
  const rawAns = att?.answers && typeof att.answers === 'object' ? att.answers : {};
  const isV2 = rawAns._v === 2;
  const selectedAnswers = isV2 ? (rawAns.selectedAnswers || {}) : rawAns;
  const wrongVal = isV2 ? Number(rawAns.incorrectCount ?? att.wrong_count ?? 0) : Number(att.wrong_count || 0);
  const marksVal = isV2
    ? Number(rawAns.marksObtained ?? att.score ?? 0)
    : Number(att.score || att.marks_obtained || 0);
  const totalQ = isV2
    ? Number(rawAns.totalQuestions ?? att.total_questions ?? 0)
    : Number(att.total_questions || (Number(att.correct_count || 0) + wrongVal + Number(att.unanswered_count || 0)));
  const totalMarksVal = isV2
    ? Number(rawAns.totalMarksPossible ?? att.total_marks ?? totalQ)
    : Number(att.total_marks || att.total_marks_possible || totalQ);

  return {
    id: String(att.id),
    instituteId: String(att.institute_id),
    examId: String(att.exam_id),
    examVersion: isV2 ? Number(rawAns.examVersion || 1) : 1,
    studentUserId: String(att.student_user_id || att.student_id || ''),
    studentName: att.student_name || '',
    studentLoginId: att.login_id || '',
    loginId: att.login_id || '',
    batchId: isV2 ? (rawAns.batchId || att.batch_id || null) : (att.batch_id || null),
    roomCode: isV2 ? (rawAns.roomCode || '') : '',
    admittedAt: isV2 ? (rawAns.admittedAt || att.created_at) : (att.admitted_at || att.created_at),
    deadlineAt: isV2 ? (rawAns.deadlineAt || '') : '',
    submittedAt: att.submitted_at || undefined,
    status: att.status || 'submitted',
    questionOrder: isV2 && Array.isArray(rawAns.questionOrder) ? rawAns.questionOrder : [],
    optionPermutationByQuestion:
      isV2 && rawAns.optionPermutationByQuestion && typeof rawAns.optionPermutationByQuestion === 'object'
        ? rawAns.optionPermutationByQuestion
        : {},
    selectedOptionKeyByQuestion:
      selectedAnswers && typeof selectedAnswers === 'object' ? selectedAnswers : {},
    timeSpentByQuestionSeconds:
      isV2 && rawAns.timeSpentByQuestionSeconds && typeof rawAns.timeSpentByQuestionSeconds === 'object'
        ? rawAns.timeSpentByQuestionSeconds
        : {},
    score: Number.isFinite(marksVal) ? marksVal : 0,
    marksObtained: Number.isFinite(marksVal) ? marksVal : 0,
    totalMarks: totalMarksVal,
    totalMarksPossible: totalMarksVal,
    totalQuestions: totalQ,
    percentage: Number(att.accuracy_percent ?? att.percentage ?? 0),
    accuracyPercent: Number(att.accuracy_percent ?? att.percentage ?? 0),
    correctCount: Number(att.correct_count || 0),
    incorrectCount: wrongVal,
    wrongCount: wrongVal,
    unansweredCount: Number(att.unanswered_count || 0),
    answers: selectedAnswers && typeof selectedAnswers === 'object' ? selectedAnswers : {},
    weakTopics: Array.isArray(att.weak_topics) ? att.weak_topics : [],
    markedForReview:
      isV2 && rawAns.markedForReview && typeof rawAns.markedForReview === 'object'
        ? rawAns.markedForReview
        : {},
    totalTimeSeconds: isV2 ? Number(rawAns.totalTimeSeconds || 0) : 0,
    questionResults: isV2 && Array.isArray(rawAns.questionResults) ? rawAns.questionResults : [],
    topicPerformance:
      isV2 && rawAns.topicPerformance && typeof rawAns.topicPerformance === 'object'
        ? rawAns.topicPerformance
        : {},
    xpAwarded: Number(att.xp_awarded || 0),
    submissionIdempotencyKey: isV2 ? (rawAns.submissionIdempotencyKey || undefined) : undefined,
    createdAt: att.created_at,
    examTitle: isV2 ? (rawAns.examTitle || undefined) : undefined,
    examSubject: isV2 ? (rawAns.examSubject || undefined) : undefined,
    examTopic: isV2 ? (rawAns.examTopic || undefined) : undefined,
    marksPerQuestion: isV2 ? rawAns.marksPerQuestion : undefined,
    negativeMarksPerQuestion: isV2 ? rawAns.negativeMarksPerQuestion : undefined,
    examScheduledStartAt: isV2 ? (rawAns.examScheduledStartAt || undefined) : undefined,
    resultsReleased: isV2 ? rawAns.resultsReleased : undefined,
    resultReleaseMode: isV2 ? rawAns.resultReleaseMode : undefined
  };
}

export class InstituteDataStore {
  private data: InstituteDatabaseState = JSON.parse(JSON.stringify(defaultInstituteState));
  private lastMtime = 0;
  private syncDebounceTimer: any = null;
  private activeFlushPromise: Promise<void> | null = null;
  private pendingFlushAfterActive = false;
  private attendanceFlushPromise: Promise<boolean> | null = null;
  private pendingAttendanceFlushAfterActive = false;
  private crmMetaFlushPromise: Promise<boolean> | null = null;
  private pendingCrmMetaFlushAfterActive = false;
  private examReportsFlushPromise: Promise<boolean> | null = null;
  private pendingExamReportsFlushAfterActive = false;
  private pendingResetFaceMemberIds: Set<string> = new Set();
  private pendingDeletedInstituteIds: Set<string> = new Set();
  private pendingDeletedAttemptIds: Set<string> = new Set();
  private pendingDeletedExamIds: Set<string> = new Set();
  public hydratedFromSupabase = false;

  constructor() {
    this.load();
  }

  private getSupabaseClient() {
    if (!USE_SUPABASE) return null;
    return supabaseAdmin || supabase;
  }

  public triggerSupabaseBackgroundSync() {
    if (!USE_SUPABASE) return;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
    }
    this.syncDebounceTimer = setTimeout(() => {
      this.flushSupabaseSync().catch((err) => {
        console.warn('[InstituteStore Sync] Background flush warning:', err?.message || err);
      });
    }, 350);
  }

  public async flushCriticalSync(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        await this.flushSupabaseSync();
        return true;
      } catch (err: any) {
        if (attempt >= maxRetries) {
          console.error('[InstituteStore Sync] Critical flush failed after retries:', err?.message || err);
          return false;
        }
        await new Promise((r) => setTimeout(r, 150 * Math.pow(2, attempt)));
      }
    }
    return false;
  }

  public async flushSupabaseSync(): Promise<void> {
    if (!USE_SUPABASE) return;
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    if (this.activeFlushPromise) {
      this.pendingFlushAfterActive = true;
      await this.activeFlushPromise;
      return;
    }

    this.activeFlushPromise = (async () => {
      const client = this.getSupabaseClient();
      if (!client) return;
      await this._executeFlushSupabaseSync(client);
    })();

    try {
      await this.activeFlushPromise;
    } finally {
      this.activeFlushPromise = null;
      if (this.pendingFlushAfterActive) {
        this.pendingFlushAfterActive = false;
        await this.flushSupabaseSync();
      }
    }
  }

  private async _executeFlushSupabaseSync(client: any): Promise<void> {

      // 1. Sync Institutes
      if (Array.isArray(this.data.institutes) && this.data.institutes.length > 0) {
        try {
          const rows = this.data.institutes.map(i => {
            const cleanedPricing: any = { ...(i.pricing || {}) };
            if (typeof i.minStudentsToActivateBatch === 'number' && i.minStudentsToActivateBatch > 0) {
              cleanedPricing.minStudentsToActivateBatch = Math.floor(i.minStudentsToActivateBatch);
            } else {
              delete cleanedPricing.minStudentsToActivateBatch;
            }
            return {
              id: String(i.id),
              name: String(i.name || ''),
              code: String(i.code || '').toUpperCase(),
              type: i.type || 'coaching',
              status: i.status || 'pending',
              is_verified: Boolean(i.isVerified),
              owner_user_id: String(i.ownerUserId || ''),
              owner_name: i.ownerName || '',
              contact_email: String(i.contactEmail || ''),
              contact_phone: i.contactPhone || '',
              city: i.city || '',
              state: i.state || '',
              branding: i.branding || {},
              pricing: cleanedPricing,
              onboarding: i.onboarding || {},
              onboarding_completed: Boolean(i.onboardingCompleted),
              feature_flags: i.featureFlags || {},
              default_student_password: i.defaultStudentPassword || '',
              default_teacher_password: i.defaultTeacherPassword || '',
              wallet_balance_inr: Number(i.walletBalanceInr || 0),
              seat_limit: Number(i.seatLimit || 500),
              allow_student_b2c_generation: Boolean(i.pricing?.allowStudentB2cGeneration),
              rejection_reason: i.rejectionReason || null,
              approved_at: i.approvedAt || null,
              approved_by: i.approvedBy || null,
              rejected_at: i.rejectedAt || null,
              rejected_by: i.rejectedBy || null,
              submitted_at: i.submittedAt || i.createdAt || new Date().toISOString(),
              created_at: i.createdAt || new Date().toISOString(),
              updated_at: i.updatedAt || new Date().toISOString()
            };
          });
          await client.from('institutes').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing institutes:', (e as any)?.message || e);
        }
      }

      // 2. Sync Batches (Classes & Sections)
      if (Array.isArray(this.data.batches) && this.data.batches.length > 0) {
        try {
          const rows = this.data.batches.map(b => ({
            id: String(b.id),
            institute_id: String(b.instituteId),
            name: String(b.name || ''),
            code: b.code || '',
            grade_or_course: b.gradeOrCourse || '',
            subject: b.subject || b.courseOrSubject || '',
            academic_year: b.academicYear || '2026-27',
            schedule_summary: b.scheduleSummary || '',
            teacher_ids: Array.isArray(b.teacherIds) ? b.teacherIds : [],
            student_count: Array.isArray(b.studentIds) ? b.studentIds.length : Number(b.studentCount || 0),
            // 0 acts as explicit sentinel for "inherit institute/global threshold" under NOT NULL schemas
            min_students_to_activate: (typeof b.minStudentsToActivate === 'number' && b.minStudentsToActivate > 0)
              ? Math.floor(b.minStudentsToActivate)
              : 0,
            archived: b.status === 'archived' || Boolean(b.archived),
            created_at: b.createdAt || new Date().toISOString(),
            updated_at: b.updatedAt || new Date().toISOString()
          }));
          await client.from('institute_batches').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing batches:', (e as any)?.message || e);
        }
      }

      // 3. Sync Members (Admin, Teachers, Students)
      if (Array.isArray(this.data.members) && this.data.members.length > 0) {
        try {
          const seenAdminPerInst = new Set<string>();
          const dedupedForSync = [...this.data.members].sort((a, b) => {
            if (a.id.startsWith('mem-admin-') && !b.id.startsWith('mem-admin-')) return 1;
            if (!a.id.startsWith('mem-admin-') && b.id.startsWith('mem-admin-')) return -1;
            return 0;
          }).filter(m => {
            if (m.role === 'institute_admin') {
              const key = `${m.instituteId}_institute_admin`;
              if (seenAdminPerInst.has(key)) return false;
              seenAdminPerInst.add(key);
            }
            return true;
          });
          const rows = dedupedForSync.map(m => ({
            id: String(m.id),
            institute_id: String(m.instituteId),
            user_id: String(m.userId),
            role: m.role || 'institute_student',
            status: m.status || 'active',
            login_id: String(m.loginId || ''),
            roll_number: m.rollNumber || m.enrollmentRef || '',
            full_name: String(m.name || 'Member'),
            email: String(m.email || ''),
            phone: m.phone || '',
            parent_phone: m.parentPhone || '',
            batch_ids: Array.isArray(m.batchIds) ? m.batchIds : [],
            folder_ids: Array.isArray(m.folderIds) ? m.folderIds : [],
            plan_duration_months: m.planDurationMonths || 3,
            must_reset_password: Boolean(m.mustResetPassword),
            created_at: m.createdAt || new Date().toISOString(),
            updated_at: m.updatedAt || new Date().toISOString()
          }));
          await client.from('institute_members').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing members:', (e as any)?.message || e);
        }
      }

      // 4. Sync Folders (Subject & Chapter Hierarchy)
      if (Array.isArray(this.data.folders) && this.data.folders.length > 0) {
        try {
          const rows = this.data.folders.map(f => ({
            id: String(f.id),
            institute_id: String(f.instituteId),
            name: String(f.name || 'Untitled Folder'),
            subject: f.subject || null,
            parent_folder_id: f.parentFolderId || null,
            created_by: f.createdBy || null,
            created_at: f.createdAt || new Date().toISOString()
          }));
          await client.from('institute_folders').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing folders:', (e as any)?.message || e);
        }
      }

      // 5. Sync Master Contents (Canonical Study Notes & Vault)
      if (Array.isArray(this.data.masterContents) && this.data.masterContents.length > 0) {
        try {
          const validFolderIds = new Set((this.data.folders || []).map(f => f.id));
          const rows = this.data.masterContents.map(mc => ({
            id: String(mc.id),
            institute_id: String(mc.instituteId),
            folder_id: mc.folderId && validFolderIds.has(mc.folderId) ? mc.folderId : null,
            title: String(mc.title || ''),
            subject: mc.subject || '',
            topic: mc.topic || '',
            language: mc.language || 'English',
            content_type: mc.contentType || 'notes',
            version: Number(mc.version || 1),
            version_history: Array.isArray(mc.versionHistory) ? mc.versionHistory : [],
            source_note_id: mc.sourceNoteId || null,
            payload: mc.contentPayload || mc.payload || {},
            status: mc.status || 'published',
            ai_generation_count: Number(mc.aiGenerationCount || 1),
            credits_charged: Number(mc.creditsCharged || 1),
            created_by: String(mc.createdByUserId || mc.createdBy || ''),
            created_by_name: mc.createdByName || '',
            created_at: mc.createdAt || new Date().toISOString(),
            updated_at: mc.updatedAt || new Date().toISOString()
          }));
          await client.from('institute_master_contents').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing masterContents:', (e as any)?.message || e);
        }
      }

      // 6. Sync Assignments (Batch Distribution Links)
      if (Array.isArray(this.data.assignments) && this.data.assignments.length > 0) {
        try {
          const rows = this.data.assignments.map(a => ({
            id: String(a.id),
            institute_id: String(a.instituteId),
            master_content_id: String(a.masterContentId || a.id),
            master_content_version: Number(a.masterContentVersion || 1),
            batch_ids: Array.isArray(a.batchIds) ? a.batchIds : [],
            student_user_ids: Array.isArray(a.studentUserIds) ? a.studentUserIds : [],
            due_date: a.dueDate || null,
            instructions: a.instructions || '',
            published: Boolean(a.published !== false),
            assigned_by: String(a.assignedByUserId || a.assignedBy || ''),
            assigned_by_name: a.assignedByName || '',
            created_at: a.createdAt || new Date().toISOString()
          }));
          await client.from('institute_assignments').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing assignments:', (e as any)?.message || e);
        }
      }

      // 7. Sync Student Progress (Private Annotations & Progress)
      if (Array.isArray(this.data.studentProgress) && this.data.studentProgress.length > 0) {
        try {
          const rows = this.data.studentProgress.map(p => ({
            id: String(p.id),
            institute_id: String(p.instituteId),
            student_user_id: String(p.studentUserId),
            assignment_id: String(p.assignmentId),
            master_content_id: String(p.masterContentId),
            status: p.status || 'not_started',
            progress_percent: Number(p.progressPercent || 0),
            personal_notes: p.personalNotes || '',
            added_to_workspace: Boolean(p.addedToWorkspace),
            workspace_note_id: p.workspaceNoteId || null,
            last_accessed_at: p.lastAccessedAt || new Date().toISOString(),
            completed_at: p.completedAt || null,
            created_at: p.createdAt || new Date().toISOString(),
            updated_at: p.updatedAt || new Date().toISOString()
          }));
          await client.from('institute_student_progress').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing studentProgress:', (e as any)?.message || e);
        }
      }

      // 8. Sync Scheduled Exams
      if (Array.isArray(this.data.exams) && this.data.exams.length > 0) {
        try {
          const rows = this.data.exams.map(e => ({
            id: String(e.id),
            institute_id: String(e.instituteId),
            title: String(e.title || ''),
            subject: e.subject || '',
            total_marks: Number(e.totalMarks || 100),
            duration_minutes: Number(e.durationMinutes || 60),
            deadline_at: e.deadlineAt || null,
            questions: Array.isArray(e.questions) ? e.questions : [],
            batch_ids: Array.isArray(e.batchIds) ? e.batchIds : [],
            status: e.status || 'scheduled',
            created_by: String(e.createdByUserId || e.createdBy || ''),
            created_at: e.createdAt || new Date().toISOString()
          }));
          await client.from('institute_scheduled_exams').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing scheduled exams:', (e as any)?.message || e);
        }
      }

      // 9. Sync Exam Attempts / Scorecards (Lossless _v: 2 payload + safe integer Postgres columns)
      if (Array.isArray(this.data.examAttempts) && this.data.examAttempts.length > 0) {
        try {
          const examLookup = new Map((this.data.exams || []).map(ex => [ex.id, ex]));
          const rows = this.data.examAttempts.map(ea =>
            serializeAttemptToSupabaseRow(ea, examLookup.get(ea.examId))
          );
          const { error } = await client
            .from('institute_exam_attempts')
            .upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
          if (error) {
            console.warn('[InstituteStore Sync] Supabase upsert warning (examAttempts):', error.message);
          }
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing exam attempts:', (e as any)?.message || e);
        }
      }

      // 10. Sync Notices
      if (Array.isArray(this.data.notices) && this.data.notices.length > 0) {
        try {
          const rows = this.data.notices.map(n => ({
            id: String(n.id),
            institute_id: String(n.instituteId),
            title: String(n.title || ''),
            content: String(n.content || n.body || ''),
            target_role: n.targetRole || 'all',
            target_batch_ids: Array.isArray(n.targetBatchIds) ? n.targetBatchIds : [],
            priority: n.priority || 'normal',
            created_by_name: n.createdByName || '',
            created_at: n.createdAt || new Date().toISOString()
          }));
          await client.from('institute_notices').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing notices:', (e as any)?.message || e);
        }
      }

      // 11. Sync Timetable
      if (Array.isArray(this.data.timetable) && this.data.timetable.length > 0) {
        try {
          const rows = this.data.timetable.map(t => ({
            id: String(t.id),
            institute_id: String(t.instituteId),
            batch_id: t.batchId || null,
            day_of_week: t.dayOfWeek || 'Monday',
            start_time: t.startTime || '',
            end_time: t.endTime || '',
            subject: t.subject || '',
            teacher_name: t.teacherName || '',
            room: t.room || t.roomOrLink || '',
            created_at: t.createdAt || new Date().toISOString()
          }));
          await client.from('institute_timetable').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing timetable:', (e as any)?.message || e);
        }
      }

      // 12. Sync Wallet Transactions
      if (Array.isArray(this.data.walletTransactions) && this.data.walletTransactions.length > 0) {
        try {
          const rows = this.data.walletTransactions.map(w => ({
            id: String(w.id),
            institute_id: String(w.instituteId),
            type: w.type || 'topup',
            amount_inr: Number(w.amountInr || 0),
            balance_after_inr: Number(w.balanceAfterInr || 0),
            description: w.description || '',
            created_at: w.createdAt || new Date().toISOString()
          }));
          await client.from('institute_wallet_transactions').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing wallet transactions:', (e as any)?.message || e);
        }
      }

      // 13. Sync System Settings ONLY (Attendance & Face Profiles are persisted atomically via flushAttendanceAndFacesOnly)
      try {
        if (this.data.systemSettings) {
          const nowSyncIso = new Date().toISOString();
          await client.from('system_configs').upsert([
            {
              key: 'institute_system_settings',
              value: JSON.stringify(this.data.systemSettings),
              updated_at: nowSyncIso
            }
          ], { onConflict: 'key' });
        }
      } catch (e) {
        console.warn('[InstituteStore Sync] Error syncing system_configs:', (e as any)?.message || e);
      }
  }

  private ensureDir() {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true' || process.env.VERCEL === '1') {
      return;
    }
    const dir = path.dirname(INSTITUTE_DB_PATH);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  public load() {
    try {
      if (process.env.DISABLE_LOCAL_DISK_DB === 'true' || process.env.VERCEL === '1') {
        return;
      }
      this.ensureDir();
      if (fs.existsSync(INSTITUTE_DB_PATH)) {
        const stat = fs.statSync(INSTITUTE_DB_PATH);
        this.lastMtime = stat.mtimeMs;
        const raw = fs.readFileSync(INSTITUTE_DB_PATH, 'utf-8');
        const parsed = JSON.parse(raw);
        this.data = {
          ...JSON.parse(JSON.stringify(defaultInstituteState)),
          ...parsed
        };
        // Defensive sanitation: ensure members have valid string loginId, email, and name
        if (Array.isArray(this.data.members)) {
          for (const m of this.data.members) {
            if (!m.loginId || typeof m.loginId !== 'string') {
              const codePrefix = (m.instituteId || 'INST').replace(/^inst-/, '').slice(0, 4).toUpperCase();
              const roleCode = m.role === 'teacher' ? 'TCH' : 'STU';
              const idSuffix = (m.id || crypto.randomUUID()).slice(-4).toUpperCase();
              m.loginId = `ELX-${codePrefix}-${roleCode}-${idSuffix}`;
            }
            if (typeof m.email !== 'string') {
              m.email = '';
            }
            if (typeof m.name !== 'string') {
              m.name = m.name || 'Member';
            }
          }
        }

        // Architectural Consolidation: One Unified Workspace per Topic
        // Child materials (mindmap, learning_path, quiz) belong to their parent workspace note
        if (Array.isArray(this.data.masterContents)) {
          const noteMasters = this.data.masterContents.filter(m => m.contentType === 'note');
          const childMasters = this.data.masterContents.filter(m => m.contentType !== 'note' && m.sourceNoteId);
          
          if (childMasters.length > 0) {
            let modified = false;
            const idsToRemove = new Set<string>();

            childMasters.forEach(cm => {
              const parentNote = noteMasters.find(nm => 
                (nm.sourceNoteId && nm.sourceNoteId === cm.sourceNoteId) ||
                nm.id === cm.sourceNoteId
              );
              if (parentNote) {
                if (!parentNote.contentPayload || typeof parentNote.contentPayload !== 'object') {
                  parentNote.contentPayload = { notesText: String(parentNote.contentPayload || '') };
                }
                if (cm.contentType === 'mindmap') {
                  parentNote.contentPayload.mindMapData = cm.contentPayload?.mindMapData || cm.contentPayload;
                  parentNote.contentPayload.mindMapStyle = cm.contentPayload?.style || 'Expandable Tree Map';
                  (parentNote as any).hasMindmap = true;
                } else if (cm.contentType === 'learning_path') {
                  parentNote.contentPayload.learningPath = cm.contentPayload?.lessons || cm.contentPayload?.modules ? cm.contentPayload : (cm.contentPayload?.learningPath || cm.contentPayload);
                  (parentNote as any).hasLearningPath = true;
                }
                idsToRemove.add(cm.id);
                modified = true;

                // Redirect any assignments pointing to child master content to parent workspace note
                if (Array.isArray(this.data.assignments)) {
                  this.data.assignments.forEach(a => {
                    if (a.masterContentId === cm.id) {
                      a.masterContentId = parentNote.id;
                      a.masterContentVersion = parentNote.version;
                    }
                  });
                }
              }
            });

            if (idsToRemove.size > 0) {
              this.data.masterContents = this.data.masterContents.filter(m => !idsToRemove.has(m.id));
              modified = true;
            }

            // Deduplicate assignments so only ONE assignment exists per parent workspace note & batch
            if (Array.isArray(this.data.assignments)) {
              const seenAsg = new Map<string, InstituteAssignment>();
              const dedupedAssignments: InstituteAssignment[] = [];
              this.data.assignments.forEach(a => {
                const key = `${a.instituteId}_${a.masterContentId}_${(a.batchIds || []).sort().join(',')}`;
                if (!seenAsg.has(key)) {
                  seenAsg.set(key, a);
                  dedupedAssignments.push(a);
                } else {
                  modified = true;
                }
              });
              this.data.assignments = dedupedAssignments;
            }

            if (modified) {
              this.save();
            }
          }
        }
      } else {
        this.save();
      }
    } catch (e) {
      console.error('[InstituteStore] Failed to load institute_db.json, using default state:', e);
    }
  }

  private reloadIfChanged() {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true' || (USE_SUPABASE && this.hydratedFromSupabase)) return;
    try {
      if (fs.existsSync(INSTITUTE_DB_PATH)) {
        const stat = fs.statSync(INSTITUTE_DB_PATH);
        if (stat.mtimeMs > this.lastMtime) {
          this.load();
        }
      }
    } catch (e) {}
  }

  public save() {
    if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
      try {
        this.ensureDir();
        fs.writeFileSync(INSTITUTE_DB_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
        try {
          const stat = fs.statSync(INSTITUTE_DB_PATH);
          this.lastMtime = stat.mtimeMs;
        } catch (e) {}
      } catch (e) {
        // Non-fatal on ephemeral or read-only cloud containers
      }
    }
    this.triggerSupabaseBackgroundSync();
  }

  public getState(): InstituteDatabaseState {
    this.reloadIfChanged();
    return this.data;
  }

  public getInstitutes(): Institute[] {
    this.reloadIfChanged();
    return this.data.institutes;
  }

  public setInstitutes(list: Institute[]) {
    this.data.institutes = list;
    this.save();
  }

  private writeLocalDiskCache() {
    if (process.env.DISABLE_LOCAL_DISK_DB === 'true') return;
    try {
      this.ensureDir();
      fs.writeFileSync(INSTITUTE_DB_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
      const stat = fs.statSync(INSTITUTE_DB_PATH);
      this.lastMtime = stat.mtimeMs;
    } catch (_) {}
  }

  public async deleteInstitute(instituteId: string): Promise<string[]> {
    this.reloadIfChanged();
    const targetInst = (this.data.institutes || []).find(i => i.id === instituteId);
    const affectedUserIds = new Set<string>();
    if (targetInst?.ownerUserId) {
      affectedUserIds.add(targetInst.ownerUserId);
    }
    for (const m of (this.data.members || [])) {
      if (m.instituteId === instituteId && m.userId) {
        affectedUserIds.add(m.userId);
      }
    }

    this.data.institutes = (this.data.institutes || []).filter(i => i.id !== instituteId);
    this.data.members = (this.data.members || []).filter(m => m.instituteId !== instituteId);
    this.data.batches = (this.data.batches || []).filter(b => b.instituteId !== instituteId);
    this.data.folders = (this.data.folders || []).filter(f => f.instituteId !== instituteId);
    this.data.masterContents = (this.data.masterContents || []).filter(mc => mc.instituteId !== instituteId);
    this.data.assignments = (this.data.assignments || []).filter(a => a.instituteId !== instituteId);
    this.data.studentProgress = (this.data.studentProgress || []).filter(p => p.instituteId !== instituteId);
    this.data.notices = (this.data.notices || []).filter(n => n.instituteId !== instituteId);
    this.data.timetable = (this.data.timetable || []).filter(t => t.instituteId !== instituteId);
    this.data.walletTransactions = (this.data.walletTransactions || []).filter(w => w.instituteId !== instituteId);
    this.data.exams = (this.data.exams || []).filter(e => e.instituteId !== instituteId);
    this.data.examAttempts = (this.data.examAttempts || []).filter(ea => ea.instituteId !== instituteId);
    this.pendingDeletedInstituteIds.add(instituteId);
    this.data.attendanceSessions = (this.data.attendanceSessions || []).filter(s => s.instituteId !== instituteId);
    this.data.attendanceRecords = (this.data.attendanceRecords || []).filter(r => r.instituteId !== instituteId);

    // Cancel any pending debounced upsert so deleted rows aren't re-upserted
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    this.writeLocalDiskCache();

    const client = this.getSupabaseClient();
    if (client) {
      await Promise.allSettled([
        client.from('institute_exam_attempts').delete().eq('institute_id', instituteId),
        client.from('institute_scheduled_exams').delete().eq('institute_id', instituteId),
        client.from('institute_student_progress').delete().eq('institute_id', instituteId),
        client.from('institute_assignments').delete().eq('institute_id', instituteId),
        client.from('institute_master_contents').delete().eq('institute_id', instituteId),
        client.from('institute_folders').delete().eq('institute_id', instituteId),
        client.from('institute_notices').delete().eq('institute_id', instituteId),
        client.from('institute_timetable').delete().eq('institute_id', instituteId),
        client.from('institute_wallet_transactions').delete().eq('institute_id', instituteId),
        client.from('institute_batches').delete().eq('institute_id', instituteId),
        client.from('institute_members').delete().eq('institute_id', instituteId)
      ]);
      try {
        await client.from('institutes').delete().eq('id', instituteId);
      } catch (_) {}
      await this.flushAttendanceAndFacesOnly().catch(() => {});
    }
    return Array.from(affectedUserIds);
  }

  public getMembers(): InstituteMember[] {
    this.reloadIfChanged();
    const existing = this.data.members || [];
    const synthesized: InstituteMember[] = [];
    for (const inst of (this.data.institutes || [])) {
      if (!inst || !inst.id) continue;
      const hasAdmin = existing.some(
        m => m.instituteId === inst.id && (
          m.role === 'institute_admin' ||
          (inst.ownerUserId && m.userId === inst.ownerUserId) ||
          (inst.contactEmail && m.email && m.email.toLowerCase() === inst.contactEmail.toLowerCase())
        )
      );
      if (!hasAdmin && (inst.ownerUserId || inst.contactEmail)) {
        synthesized.push({
          id: `mem-admin-${inst.id}`,
          instituteId: inst.id,
          userId: inst.ownerUserId || `usr-admin-${inst.id}`,
          role: 'institute_admin',
          status: 'active',
          loginId: `ELX-${(inst.code || inst.id.slice(-4)).toUpperCase()}-ADMIN`,
          name: inst.ownerName || inst.name || 'Institute Director',
          email: inst.contactEmail || '',
          phone: inst.contactPhone || '',
          mustResetPassword: false,
          createdAt: inst.createdAt || new Date().toISOString(),
          updatedAt: inst.updatedAt || new Date().toISOString()
        } as any);
      }
    }
    const rawAll = synthesized.length > 0 ? [...existing, ...synthesized] : existing;
    // Deduplicate members by id and ensure single active institute_admin per institute
    const seenIds = new Set<string>();
    const seenAdminPerInst = new Set<string>();
    const deduplicated: InstituteMember[] = [];
    for (const m of rawAll) {
      if (!m || !m.id) continue;
      if (seenIds.has(m.id)) continue;
      if (m.role === 'institute_admin') {
        const key = `${m.instituteId}_institute_admin`;
        if (seenAdminPerInst.has(key)) continue;
        seenAdminPerInst.add(key);
      }
      seenIds.add(m.id);
      deduplicated.push(m);
    }
    return deduplicated;
  }

  public setMembers(list: InstituteMember[]) {
    // Deduplicate by ID and ensure single active institute_admin per institute
    const seenIds = new Set<string>();
    const seenAdminPerInst = new Set<string>();
    const sanitized: InstituteMember[] = [];
    for (const m of (list || [])) {
      if (!m || !m.id) continue;
      if (seenIds.has(m.id)) continue;
      if (m.role === 'institute_admin') {
        const key = `${m.instituteId}_institute_admin`;
        if (seenAdminPerInst.has(key)) continue;
        seenAdminPerInst.add(key);
      }
      seenIds.add(m.id);
      sanitized.push(m);
    }
    this.data.members = sanitized;
    this.save();
  }

  public getBatches(): InstituteBatch[] {
    this.reloadIfChanged();
    return this.data.batches;
  }

  public setBatches(list: InstituteBatch[]) {
    this.data.batches = list;
    this.save();
  }

  public getSystemSettings(): InstituteSystemSettings {
    this.reloadIfChanged();
    return this.data.systemSettings || {
      defaultMinStudentsToActivateBatch: 20,
      defaultPricePerStudentPerMonthInr: 200
    };
  }

  public setSystemSettings(patch: Partial<InstituteSystemSettings>) {
    this.reloadIfChanged();
    this.data.systemSettings = {
      defaultMinStudentsToActivateBatch: 20,
      defaultPricePerStudentPerMonthInr: 200,
      ...(this.data.systemSettings || {}),
      ...patch
    };
    this.save();
    if (USE_SUPABASE) {
      const client = this.getSupabaseClient();
      if (client) {
        client.from('system_configs').upsert({
          key: 'institute_system_settings',
          value: JSON.stringify(this.data.systemSettings),
          updated_at: new Date().toISOString()
        }, { onConflict: 'key' }).then(() => {
          console.log('[InstituteStore] Synced institute_system_settings to Supabase');
        }).catch((err: any) => {
          console.warn('[InstituteStore] Failed to sync institute_system_settings to Supabase:', err?.message || err);
        });
      }
    }
  }

  public getDefaultMinStudentsToActivateBatch(): number {
    return this.getSystemSettings().defaultMinStudentsToActivateBatch || 20;
  }

  public getDefaultPricePerStudentPerMonthInr(): number {
    return this.getSystemSettings().defaultPricePerStudentPerMonthInr || 200;
  }

  public getEffectiveStudentRate(institute?: Institute | null): number {
    if (!institute) return this.getDefaultPricePerStudentPerMonthInr();
    const instRate = institute.pricing?.pricePerStudentPerMonthInr;
    if (instRate !== undefined && instRate !== null && !isNaN(Number(instRate)) && Number(instRate) > 0) {
      return Number(instRate);
    }
    return this.getDefaultPricePerStudentPerMonthInr();
  }

  public getFolders(): InstituteFolder[] {
    this.reloadIfChanged();
    return this.data.folders;
  }

  public setFolders(list: InstituteFolder[]) {
    this.data.folders = list;
    this.save();
  }

  public updateFolder(
    instituteId: string,
    folderId: string,
    patch: Partial<Pick<InstituteFolder, 'name' | 'subject' | 'topic' | 'description' | 'color' | 'icon'>>
  ): InstituteFolder | null {
    this.reloadIfChanged();
    const folder = (this.data.folders || []).find(
      f => f.id === folderId && f.instituteId === instituteId && f.status !== 'archived'
    );
    if (!folder) return null;

    if (patch.name !== undefined) folder.name = String(patch.name).trim();
    if (patch.subject !== undefined) folder.subject = String(patch.subject).trim();
    if (patch.topic !== undefined) folder.topic = String(patch.topic).trim();
    if (patch.description !== undefined) folder.description = String(patch.description).trim();
    if (patch.color !== undefined) folder.color = patch.color;
    if (patch.icon !== undefined) folder.icon = patch.icon;
    folder.updatedAt = new Date().toISOString();

    this.save();
    return folder;
  }

  /**
   * Safely deletes a folder without deleting its Study Notes.
   * All masterContents referencing this folderId are safely unfiled (folderId: null).
   */
  public deleteFolderSafely(instituteId: string, folderId: string): { success: boolean; unfiledCount: number } {
    this.reloadIfChanged();
    const folder = (this.data.folders || []).find(
      f => f.id === folderId && f.instituteId === instituteId && f.status !== 'archived'
    );
    if (!folder) return { success: false, unfiledCount: 0 };

    folder.status = 'archived';
    folder.updatedAt = new Date().toISOString();

    let unfiledCount = 0;
    const nowIso = new Date().toISOString();
    for (const c of this.data.masterContents || []) {
      if (c.instituteId === instituteId && c.folderId === folderId) {
        c.folderId = null;
        c.updatedAt = nowIso;
        unfiledCount++;
      }
    }

    this.save();
    const client = this.getSupabaseClient();
    if (client) {
      client.from('institute_folders')
        .update({ status: 'archived', updated_at: nowIso })
        .match({ institute_id: instituteId, id: folderId })
        .then(() => {})
        .catch(() => {});
      if (unfiledCount > 0) {
        client.from('institute_master_contents')
          .update({ folder_id: null, updated_at: nowIso })
          .match({ institute_id: instituteId, folder_id: folderId })
          .then(() => {})
          .catch(() => {});
      }
    }
    return { success: true, unfiledCount };
  }

  public getMasterContents(): InstituteMasterContent[] {
    this.reloadIfChanged();
    return this.data.masterContents;
  }

  public setMasterContents(list: InstituteMasterContent[]) {
    this.data.masterContents = list;
    this.save();
  }

  public moveContentFolder(
    instituteId: string,
    contentId: string,
    targetFolderId: string | null
  ): InstituteMasterContent | null {
    this.reloadIfChanged();
    const content = (this.data.masterContents || []).find(
      c => c.id === contentId && c.instituteId === instituteId && c.status !== 'archived'
    );
    if (!content) return null;

    if (targetFolderId) {
      const targetFolder = (this.data.folders || []).find(
        f => f.id === targetFolderId && f.instituteId === instituteId && f.status !== 'archived'
      );
      if (!targetFolder) return null;
      content.folderId = targetFolderId;
    } else {
      content.folderId = null;
    }

    content.updatedAt = new Date().toISOString();
    this.save();
    return content;
  }

  public deleteMasterContent(instituteId: string, contentId: string): boolean {
    this.reloadIfChanged();
    let didChange = false;
    const content = (this.data.masterContents || []).find(
      c => (c.id === contentId || c.sourceNoteId === contentId || (c as any).originalNoteId === contentId) &&
           c.instituteId === instituteId && c.status !== 'archived'
    );
    if (content) {
      content.status = 'archived';
      content.updatedAt = new Date().toISOString();
      didChange = true;
    }

    // Also automatically unassign / remove any active assignments for this content
    if (Array.isArray(this.data.assignments)) {
      const before = this.data.assignments.length;
      this.data.assignments = this.data.assignments.filter(
        a => !(a.instituteId === instituteId && (a.masterContentId === contentId || a.id === contentId || (content && a.masterContentId === content.id)))
      );
      if (this.data.assignments.length !== before) {
        didChange = true;
      }
    }

    if (didChange) {
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_master_contents')
          .update({ status: 'archived', updated_at: new Date().toISOString() })
          .match({ institute_id: instituteId, id: contentId })
          .then(() => {})
          .catch(() => {});
        client.from('institute_assignments')
          .delete()
          .match({ institute_id: instituteId, master_content_id: contentId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public deleteAssignment(instituteId: string, assignmentId: string): boolean {
    this.reloadIfChanged();
    const initialLen = (this.data.assignments || []).length;
    this.data.assignments = (this.data.assignments || []).filter(
      a => !(a.instituteId === instituteId && (a.id === assignmentId || a.masterContentId === assignmentId))
    );
    if (this.data.assignments.length !== initialLen) {
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_assignments')
          .delete()
          .match({ institute_id: instituteId, id: assignmentId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public unassignMasterContent(instituteId: string, masterContentId: string): boolean {
    this.reloadIfChanged();
    const initialLen = (this.data.assignments || []).length;
    this.data.assignments = (this.data.assignments || []).filter(
      a => !(a.instituteId === instituteId && (a.masterContentId === masterContentId || a.id === masterContentId))
    );
    if (this.data.assignments.length !== initialLen) {
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_assignments')
          .delete()
          .match({ institute_id: instituteId, master_content_id: masterContentId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public getAssignments(): InstituteAssignment[] {
    this.reloadIfChanged();
    const list = this.data.assignments || [];
    for (const a of list) {
      if (!Array.isArray(a.batchIds)) a.batchIds = [];
      if (!Array.isArray(a.studentUserIds)) a.studentUserIds = [];
    }
    return list;
  }

  public setAssignments(list: InstituteAssignment[]) {
    this.data.assignments = list;
    this.save();
  }

  public getStudentProgress(): InstituteStudentProgress[] {
    this.reloadIfChanged();
    return this.data.studentProgress;
  }

  public setStudentProgress(list: InstituteStudentProgress[]) {
    this.data.studentProgress = list;
    this.save();
  }

  public getExams(): InstituteScheduledExam[] {
    this.reloadIfChanged();
    const list = this.data.exams || [];
    for (const e of list) {
      if (!Array.isArray(e.batchIds)) e.batchIds = [];
      if (!Array.isArray(e.studentUserIds)) e.studentUserIds = [];
      if (!Array.isArray(e.lateEntryExceptionStudentIds)) e.lateEntryExceptionStudentIds = [];
    }
    return list;
  }

  public setExams(list: InstituteScheduledExam[]) {
    this.data.exams = list;
    this.save();
  }

  public deleteExam(instituteId: string, examId: string): boolean {
    this.reloadIfChanged();
    const initExams = (this.data.exams || []).length;
    const removedAttemptIds = (this.data.examAttempts || [])
      .filter(a => a.examId === examId && a.instituteId === instituteId)
      .map(a => a.id);
    this.data.exams = (this.data.exams || []).filter(
      e => !(e.id === examId && e.instituteId === instituteId)
    );
    this.data.examAttempts = (this.data.examAttempts || []).filter(
      a => !(a.examId === examId && a.instituteId === instituteId)
    );
    if (this.data.exams.length !== initExams) {
      this.pendingDeletedExamIds.add(examId);
      for (const id of removedAttemptIds) this.pendingDeletedAttemptIds.add(id);
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_scheduled_exams')
          .delete()
          .match({ institute_id: instituteId, id: examId })
          .then(() => {})
          .catch(() => {});
        client.from('institute_exam_attempts')
          .delete()
          .match({ institute_id: instituteId, exam_id: examId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public getExamAttempts(): InstituteExamAttempt[] {
    this.reloadIfChanged();
    return this.data.examAttempts;
  }

  public setExamAttempts(list: InstituteExamAttempt[]) {
    this.data.examAttempts = list;
    this.save();
  }

  public deleteExamAttempt(instituteId: string, attemptId: string): boolean {
    this.reloadIfChanged();
    const initAttempts = (this.data.examAttempts || []).length;
    this.data.examAttempts = (this.data.examAttempts || []).filter(
      a => !(a.id === attemptId && a.instituteId === instituteId)
    );
    if (this.data.examAttempts.length !== initAttempts) {
      this.pendingDeletedAttemptIds.add(attemptId);
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_exam_attempts')
          .delete()
          .match({ institute_id: instituteId, id: attemptId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public getNotices(): InstituteNotice[] {
    this.reloadIfChanged();
    const list = this.data.notices || [];
    for (const n of list as any[]) {
      if (!Array.isArray(n.batchIds)) {
        n.batchIds = Array.isArray(n.targetBatchIds) ? n.targetBatchIds : [];
      }
      if (!Array.isArray(n.readByUserIds)) {
        n.readByUserIds = [];
      }
      if (!n.targetScope) {
        n.targetScope = n.batchIds.length > 0 ? 'batch' : 'institute';
      }
    }
    return list;
  }

  public setNotices(list: InstituteNotice[]) {
    this.data.notices = list;
    this.save();
  }

  public deleteNotice(instituteId: string, noticeId: string): boolean {
    this.reloadIfChanged();
    const initialLen = (this.data.notices || []).length;
    this.data.notices = (this.data.notices || []).filter(
      n => !(n.id === noticeId && n.instituteId === instituteId)
    );
    if (this.data.notices.length !== initialLen) {
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_notices')
          .delete()
          .match({ institute_id: instituteId, id: noticeId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public getTimetable(): InstituteTimetableEntry[] {
    this.reloadIfChanged();
    return this.data.timetable;
  }

  public setTimetable(list: InstituteTimetableEntry[]) {
    this.data.timetable = list;
    this.save();
  }

  public deleteTimetableEntry(instituteId: string, entryId: string): boolean {
    this.reloadIfChanged();
    const initialLen = (this.data.timetable || []).length;
    this.data.timetable = (this.data.timetable || []).filter(
      t => !(t.id === entryId && t.instituteId === instituteId)
    );
    if (this.data.timetable.length !== initialLen) {
      this.save();
      const client = this.getSupabaseClient();
      if (client) {
        client.from('institute_timetable')
          .delete()
          .match({ institute_id: instituteId, id: entryId })
          .then(() => {})
          .catch(() => {});
      }
      return true;
    }
    return false;
  }

  public getWalletTransactions(): InstituteWalletTransaction[] {
    this.reloadIfChanged();
    return this.data.walletTransactions;
  }

  public setWalletTransactions(list: InstituteWalletTransaction[]) {
    this.data.walletTransactions = list;
    this.save();
  }

  /**
   * Checks whether a given userId is an active institute student whose institute
   * has disabled independent B2C AI generation (`allowStudentB2cGeneration === false`).
   */
  public isUserRestrictedInstituteStudent(userId: string): {
    restricted: boolean;
    instituteName?: string;
  } {
    if (!userId) return { restricted: false };
    this.reloadIfChanged();
    const studentMemberships = this.data.members.filter(
      m => m.userId === userId && m.role === 'institute_student' && m.status !== 'deleted'
    );
    if (studentMemberships.length === 0) return { restricted: false };

    for (const member of studentMemberships) {
      if (member.status === 'suspended') {
        const inst = this.data.institutes.find(i => i.id === member.instituteId);
        return { restricted: true, instituteName: inst?.name || 'Your Institute' };
      }
      const inst = this.data.institutes.find(i => i.id === member.instituteId);
      if (inst && inst.pricing && inst.pricing.allowStudentB2cGeneration === false) {
        return { restricted: true, instituteName: inst.name };
      }
    }
    return { restricted: false };
  }

  /**
   * Returns true if user is an institute student.
   * By requirement, institute students are strictly bounded to their assigned institute learning portal.
   */
  public isInstituteStudent(userId: string): boolean {
    if (!userId) return false;
    this.reloadIfChanged();
    return this.data.members.some(
      m => m.userId === userId && m.role === 'institute_student' && m.status !== 'deleted'
    );
  }

  /**
   * Returns true if user is an institute teacher.
   */
  public isInstituteTeacher(userId: string): boolean {
    if (!userId) return false;
    this.reloadIfChanged();
    return this.data.members.some(
      m => m.userId === userId && m.role === 'teacher' && m.status !== 'deleted'
    );
  }

  /**
   * Returns the primary active institute membership for this user, if any.
   */
  public getPrimaryMembership(userId: string): InstituteMember | null {
    if (!userId) return null;
    this.reloadIfChanged();
    return (
      this.data.members.find(
        m => m.userId === userId && m.status !== 'deleted'
      ) || null
    );
  }

  /**
   * Generates a unique 8-character Institute Room Code (format: B2B-XXXXX).
   */
  public generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'B2B-';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
  }

  /**
   * Authoritative server engine: automatically submits expired in-progress exam attempts
   * at the exact configured common test deadline, even if no user is online.
   */
  public autoSubmitExpiredExamAttempts(nowMs: number = Date.now()): number {
    this.reloadIfChanged();
    let autoSubmittedCount = 0;
    const exams = this.data.exams || [];
    const attempts = this.data.examAttempts || [];
    let stateChanged = false;

    for (const exam of exams) {
      if (exam.status === 'archived') continue;

      let startMs = 0;
      if (exam.scheduledStartAt) {
        startMs = new Date(exam.scheduledStartAt).getTime();
      } else if (exam.startedAt) {
        startMs = new Date(exam.startedAt).getTime();
      } else {
        startMs = new Date(exam.createdAt).getTime();
      }

      const durationMs = (exam.durationMinutes || 60) * 60 * 1000;
      const commonDeadlineMs = startMs + durationMs;

      // Check if current time is past the test deadline
      if (nowMs >= commonDeadlineMs) {
        const inProgressForExam = attempts.filter(
          a => a.examId === exam.id && a.status === 'in_progress'
        );

        for (const att of inProgressForExam) {
          scoreExamAttemptOnServer(
            exam,
            att,
            att.selectedOptionKeyByQuestion || {},
            att.timeSpentByQuestionSeconds || {}
          );
          att.status = 'auto_submitted';
          att.submittedAt = new Date(commonDeadlineMs).toISOString();
          autoSubmittedCount++;
          stateChanged = true;
        }

        if (exam.status !== 'completed') {
          exam.status = 'completed';
          exam.completedAt = new Date(commonDeadlineMs).toISOString();
          stateChanged = true;
        }
      } else if (exam.roomType === 'scheduled' && exam.scheduledStartAt) {
        // Check if scheduled start has arrived and update status to in_progress/live
        if (nowMs >= startMs && (exam.status === 'scheduled' || (exam.status as string) === 'waiting')) {
          exam.status = 'in_progress';
          if (!exam.startedAt) exam.startedAt = new Date(startMs).toISOString();
          stateChanged = true;
        }
      }
    }

    if (stateChanged) {
      this.save();
    }

    return autoSubmittedCount;
  }

  private mapSupabaseInstituteRow(r: any): Institute {
    const rawThreshold = r.pricing?.minStudentsToActivateBatch !== undefined
      ? Number(r.pricing.minStudentsToActivateBatch)
      : (r.min_students_to_activate_batch !== undefined ? Number(r.min_students_to_activate_batch) : undefined);
    const minStudentsToActivateBatch = (rawThreshold !== undefined && !isNaN(rawThreshold) && rawThreshold > 0)
      ? Math.floor(rawThreshold)
      : undefined;

    return {
      id: r.id,
      name: r.name,
      code: r.code,
      type: r.type || 'coaching',
      status: r.status || 'pending',
      isVerified: Boolean(r.is_verified),
      ownerUserId: r.owner_user_id,
      ownerName: r.owner_name || '',
      contactEmail: r.contact_email || '',
      contactPhone: r.contact_phone || '',
      city: r.city || '',
      state: r.state || '',
      branding: r.branding || {},
      pricing: r.pricing || {},
      minStudentsToActivateBatch,
      onboarding: r.onboarding || {},
      onboardingCompleted: Boolean(r.onboarding_completed),
      featureFlags: r.feature_flags || {},
      defaultStudentPassword: r.default_student_password || '',
      defaultTeacherPassword: r.default_teacher_password || '',
      walletBalanceInr: Number(r.wallet_balance_inr || 0),
      seatLimit: Number(r.seat_limit || 500),
      rejectionReason: r.rejection_reason || undefined,
      approvedAt: r.approved_at || undefined,
      approvedBy: r.approved_by || undefined,
      rejectedAt: r.rejected_at || undefined,
      rejectedBy: r.rejected_by || undefined,
      submittedAt: r.submitted_at || r.created_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at
    };
  }

  private mapSupabaseBatchRow(b: any): InstituteBatch {
    const rawBatchMin = b.min_students_to_activate !== null && b.min_students_to_activate !== undefined
      ? Number(b.min_students_to_activate)
      : undefined;
    const minStudentsToActivate = (rawBatchMin !== undefined && !isNaN(rawBatchMin) && rawBatchMin > 0)
      ? Math.floor(rawBatchMin)
      : undefined;
    const isArchived = Boolean(b.archived);
    const subjectOrCourse = b.subject || b.grade_or_course || 'General Science & Academics';

    return {
      id: b.id,
      instituteId: b.institute_id,
      name: b.name,
      code: b.code || '',
      gradeOrCourse: b.grade_or_course || '',
      subject: b.subject || '',
      academicYear: b.academic_year || '2026-27',
      scheduleSummary: b.schedule_summary || '',
      description: '',
      courseOrSubject: subjectOrCourse,
      teacherIds: Array.isArray(b.teacher_ids) ? b.teacher_ids : [],
      studentIds: [],
      studentCount: Number(b.student_count || 0),
      minStudentsToActivate,
      archived: isArchived,
      status: isArchived ? 'archived' : 'forming',
      createdByUserId: b.created_by_user_id || '',
      createdAt: b.created_at,
      updatedAt: b.updated_at
    };
  }

  public reconcileBatchesAfterHydrate(): void {
    const defaultThreshold = this.getDefaultMinStudentsToActivateBatch();
    const instById = new Map<string, Institute>();
    for (const inst of (this.data.institutes || [])) {
      instById.set(inst.id, inst);
    }

    for (const batch of (this.data.batches || [])) {
      const enrolledUserIds = Array.from(new Set(
        (this.data.members || [])
          .filter((m) =>
            m.instituteId === batch.instituteId &&
            m.role === 'institute_student' &&
            m.status !== 'deleted' &&
            (m.batchIds || []).includes(batch.id)
          )
          .map((m) => m.userId || m.id)
          .filter(Boolean)
      ));
      batch.studentIds = enrolledUserIds;
      batch.studentCount = enrolledUserIds.length;
      batch.courseOrSubject = batch.courseOrSubject || batch.subject || 'General Science & Academics';
      batch.description = batch.description || '';

      const inst = instById.get(batch.instituteId);
      const effectiveThreshold =
        (typeof batch.minStudentsToActivate === 'number' && batch.minStudentsToActivate > 0)
          ? batch.minStudentsToActivate
          : (inst && typeof inst.minStudentsToActivateBatch === 'number' && inst.minStudentsToActivateBatch > 0)
          ? inst.minStudentsToActivateBatch
          : defaultThreshold;

      if (batch.archived === true || batch.status === 'archived') {
        batch.status = 'archived';
        batch.archived = true;
      } else {
        batch.status = enrolledUserIds.length >= effectiveThreshold ? 'active' : 'forming';
      }
    }
  }

  private mergeAttendanceSessions(
    localSessions: AttendanceSession[],
    cloudSessions: AttendanceSession[],
    validInstituteIds?: Set<string>
  ): AttendanceSession[] {
    const byId = new Map<string, AttendanceSession>();
    const addSession = (s: AttendanceSession) => {
      if (!s || !s.id) return;
      if (this.pendingDeletedInstituteIds.has(s.instituteId)) return;
      if (validInstituteIds && !validInstituteIds.has(s.instituteId)) return;
      const existing = byId.get(s.id);
      if (!existing) {
        byId.set(s.id, s);
        return;
      }
      const existingUpdated = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      const incomingUpdated = new Date(s.updatedAt || s.createdAt || 0).getTime();
      if (incomingUpdated > existingUpdated) {
        byId.set(s.id, s);
      } else if (incomingUpdated === existingUpdated && s.status === 'ended' && existing.status !== 'ended') {
        byId.set(s.id, s);
      }
    };
    for (const s of cloudSessions || []) addSession(s);
    for (const s of localSessions || []) addSession(s);

    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    return Array.from(byId.values())
      .filter(s => s.status === 'active' || new Date(s.createdAt).getTime() >= sevenDaysAgoMs)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 500);
  }

  private mergeAttendanceRecords(
    localRecords: AttendanceRecord[],
    cloudRecords: AttendanceRecord[],
    validInstituteIds?: Set<string>
  ): AttendanceRecord[] {
    const byKey = new Map<string, AttendanceRecord>();
    const addRecord = (r: AttendanceRecord) => {
      if (!r || !r.id) return;
      if (this.pendingDeletedInstituteIds.has(r.instituteId)) return;
      if (validInstituteIds && !validInstituteIds.has(r.instituteId)) return;
      const key = r.sessionId && r.studentId ? `${r.sessionId}::${r.studentId}` : `id:${r.id}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, r);
        return;
      }
      const existingTs = new Date(existing.timestamp || 0).getTime();
      const incomingTs = new Date(r.timestamp || 0).getTime();
      if (incomingTs >= existingTs) {
        byKey.set(key, r);
      }
    };
    for (const r of cloudRecords || []) addRecord(r);
    for (const r of localRecords || []) addRecord(r);

    return Array.from(byKey.values())
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 3000);
  }

  private applyHydratedSystemConfigs(configRows: any[] | null | undefined, validInstituteIds?: Set<string>): void {
    if (!Array.isArray(configRows) || configRows.length === 0) return;

    const parseConfigVal = (val: any) => {
      if (!val) return null;
      return typeof val === 'string' ? JSON.parse(val) : val;
    };

    for (const row of configRows) {
      if (!row?.key || !row?.value) continue;
      try {
        const parsed = parseConfigVal(row.value);
        if (!parsed || typeof parsed !== 'object') continue;

        if (row.key === 'institute_system_settings') {
          this.data.systemSettings = {
            defaultMinStudentsToActivateBatch: 20,
            defaultPricePerStudentPerMonthInr: 200,
            ...parsed
          };
        } else if (row.key === 'institute_face_profiles') {
          const byMemberId = parsed as Record<string, any>;
          const byUserId = new Map<string, any>();
          for (const profile of Object.values(byMemberId)) {
            if (profile?.userId && profile?.registeredFacePhoto) {
              byUserId.set(profile.userId, profile);
            }
          }
          for (const m of (this.data.members || [])) {
            if (this.pendingResetFaceMemberIds.has(m.id)) continue;
            const profile = byMemberId[m.id] || byUserId.get(m.userId);
            if (profile?.registeredFacePhoto) {
              m.registeredFacePhoto = profile.registeredFacePhoto;
              m.faceEnrolled = true;
              m.faceEnrolledAt = profile.faceEnrolledAt || m.faceEnrolledAt;
            }
          }
        } else if (row.key === 'institute_member_crm_meta') {
          this.mergeCrmMetaMapIntoMembers(parsed as Record<string, any>);
        } else if (row.key === 'institute_exam_reports_archive') {
          this.mergeExamReportsArchive(parsed, validInstituteIds);
        } else if (row.key === 'institute_attendance_state') {
          const sessions = Array.isArray(parsed.attendanceSessions) ? parsed.attendanceSessions : [];
          const records = Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [];
          this.data.attendanceSessions = this.mergeAttendanceSessions(
            this.data.attendanceSessions || [],
            sessions,
            validInstituteIds
          );
          this.data.attendanceRecords = this.mergeAttendanceRecords(
            this.data.attendanceRecords || [],
            records,
            validInstituteIds
          );
        }
      } catch (e) {
        console.warn(`[InstituteStore Hydrate] Error parsing system_configs[${row.key}]:`, e);
      }
    }
  }

  /**
   * Ephemeral Disk Safety & Supabase Primary Source of Truth (Issue #1):
   * On startup, always treat Supabase as primary whenever cloud records exist;
   * otherwise seed Supabase from local state once so restarts never wipe data.
   */
  public async hydrateFromSupabaseOnStartup(): Promise<void> {
    if (!USE_SUPABASE) return;

    const client = this.getSupabaseClient();
    if (!client) return;

    try {
      const { data: instRows, error: instErr } = await client.from('institutes').select('*');
      if (instErr) {
        console.warn('[InstituteStore Hydrate] Could not query institutes table:', instErr.message);
        return;
      }
      if (!Array.isArray(instRows) || instRows.length === 0) {
        if ((this.data.institutes || []).length > 0) {
          console.log(`[InstituteStore Hydrate] Supabase institutes empty; seeding ${(this.data.institutes || []).length} local institute(s) to Supabase...`);
          await this.flushSupabaseSync();
        }
        this.hydratedFromSupabase = true;
        return;
      }

      console.log(`[InstituteStore Hydrate] Hydrating ${instRows.length} institute(s) from Supabase Primary...`);

      const [
        batchesRes,
        membersRes,
        foldersRes,
        mcRes,
        assignRes,
        progRes,
        examsRes,
        attemptsRes,
        noticesRes,
        ttRes,
        txRes,
        sysConfigRes
      ] = await Promise.all([
        client.from('institute_batches').select('*'),
        client.from('institute_members').select('*'),
        client.from('institute_folders').select('*'),
        client.from('institute_master_contents').select('*'),
        client.from('institute_assignments').select('*'),
        client.from('institute_student_progress').select('*'),
        client.from('institute_scheduled_exams').select('*'),
        client.from('institute_exam_attempts').select('*'),
        client.from('institute_notices').select('*'),
        client.from('institute_timetable').select('*'),
        client.from('institute_wallet_transactions').select('*'),
        client.from('system_configs').select('*').in('key', [
          'institute_system_settings',
          'institute_face_profiles',
          'institute_attendance_state',
          'institute_member_crm_meta',
          'institute_exam_reports_archive'
        ])
      ]);

      this.applyHydratedSystemConfigs(sysConfigRes?.data);

      this.data.institutes = instRows.map((r: any) => this.mapSupabaseInstituteRow(r));

      if (Array.isArray(batchesRes.data)) {
        this.data.batches = batchesRes.data.map((b: any) => this.mapSupabaseBatchRow(b));
      }

      if (Array.isArray(membersRes.data)) {
        const rawMembers: InstituteMember[] = membersRes.data.map((m: any) => ({
          id: m.id,
          instituteId: m.institute_id,
          userId: m.user_id,
          role: m.role || 'institute_student',
          status: m.status || 'active',
          loginId: m.login_id || '',
          rollNumber: m.roll_number || '',
          name: m.full_name || 'Member',
          email: m.email || '',
          phone: m.phone || '',
          parentPhone: m.parent_phone || '',
          batchIds: Array.isArray(m.batch_ids) ? m.batch_ids : [],
          folderIds: Array.isArray(m.folder_ids) ? m.folder_ids : [],
          planDurationMonths: m.plan_duration_months || 3,
          mustResetPassword: Boolean(m.must_reset_password),
          createdAt: m.created_at,
          updatedAt: m.updated_at
        }));

        // Deduplicate: If an institute has multiple admin rows (e.g. synthetic mem-admin- and explicit admin), keep the explicit one
        rawMembers.sort((a, b) => {
          if (a.id.startsWith('mem-admin-') && !b.id.startsWith('mem-admin-')) return 1;
          if (!a.id.startsWith('mem-admin-') && b.id.startsWith('mem-admin-')) return -1;
          return 0;
        });
        const dedupedMembers: InstituteMember[] = [];
        const seenAdminPerInst = new Set<string>();
        const redundantIdsToDelete: string[] = [];
        for (const m of rawMembers) {
          if (m.role === 'institute_admin') {
            const key = `${m.instituteId}_institute_admin`;
            if (seenAdminPerInst.has(key)) {
              redundantIdsToDelete.push(m.id);
              continue;
            }
            seenAdminPerInst.add(key);
          }
          dedupedMembers.push(m);
        }
        this.data.members = dedupedMembers;
        if (redundantIdsToDelete.length > 0) {
          client.from('institute_members').delete().in('id', redundantIdsToDelete).then(() => {
            console.log(`[InstituteStore Hydrate] Purged ${redundantIdsToDelete.length} redundant duplicate admin row(s) from Supabase:`, redundantIdsToDelete);
          }).catch(() => {});
        }
        // Attach persisted biometric face profiles & attendance state after members hydrate
        this.applyHydratedSystemConfigs(sysConfigRes?.data);
        // Reconcile studentIds (by userId) and effective active/forming status on batches
        this.reconcileBatchesAfterHydrate();
      } else {
        this.applyHydratedSystemConfigs(sysConfigRes?.data);
        this.reconcileBatchesAfterHydrate();
      }

      if (Array.isArray(foldersRes.data)) {
        this.data.folders = foldersRes.data.map((f: any) => ({
          id: f.id,
          instituteId: f.institute_id,
          name: f.name,
          subject: f.subject || undefined,
          parentFolderId: f.parent_folder_id || undefined,
          createdBy: f.created_by || undefined,
          createdAt: f.created_at
        }));
      }

      if (Array.isArray(mcRes.data)) {
        this.data.masterContents = mcRes.data.map((mc: any) => ({
          id: mc.id,
          instituteId: mc.institute_id,
          folderId: mc.folder_id || undefined,
          title: mc.title,
          subject: mc.subject || '',
          topic: mc.topic || '',
          language: mc.language || 'English',
          contentType: mc.content_type || 'notes',
          version: Number(mc.version || 1),
          versionHistory: Array.isArray(mc.version_history) ? mc.version_history : [],
          sourceNoteId: mc.source_note_id || undefined,
          contentPayload: mc.payload || mc.content_payload || {},
          payload: mc.payload || mc.content_payload || {},
          createdByUserId: mc.created_by || mc.created_by_user_id || '',
          createdByName: mc.created_by_name || '',
          aiGenerationCount: Number(mc.ai_generation_count || 1),
          creditsCharged: Number(mc.credits_charged || 1),
          status: mc.status || 'published',
          createdAt: mc.created_at,
          updatedAt: mc.updated_at
        } as any));
      }

      if (Array.isArray(assignRes.data)) {
        this.data.assignments = assignRes.data.map((a: any) => ({
          id: a.id,
          instituteId: a.institute_id,
          masterContentId: a.master_content_id,
          masterContentVersion: Number(a.master_content_version || 1),
          batchIds: Array.isArray(a.batch_ids) ? a.batch_ids : [],
          studentUserIds: Array.isArray(a.student_user_ids) ? a.student_user_ids : (Array.isArray(a.student_ids) ? a.student_ids : []),
          assignedByUserId: a.assigned_by || a.assigned_by_user_id || '',
          assignedByName: a.assigned_by_name || '',
          instructions: a.instructions || '',
          published: a.published !== false,
          dueDate: a.due_date || a.due_at || undefined,
          createdAt: a.created_at || a.assigned_at
        } as any));
      }

      if (Array.isArray(progRes.data)) {
        this.data.studentProgress = progRes.data.map((p: any) => ({
          id: p.id,
          instituteId: p.institute_id,
          studentUserId: p.student_user_id || p.student_id,
          assignmentId: p.assignment_id || '',
          masterContentId: p.master_content_id,
          status: p.status || 'not_started',
          progressPercent: Number(p.progress_percent || 0),
          personalNotes: p.personal_notes || '',
          addedToWorkspace: Boolean(p.added_to_workspace),
          workspaceNoteId: p.workspace_note_id || undefined,
          lastAccessedAt: p.last_accessed_at,
          completedAt: p.completed_at || undefined,
          createdAt: p.created_at,
          updatedAt: p.updated_at
        } as any));
      }

      if (Array.isArray(examsRes.data)) {
        this.data.exams = examsRes.data.map((e: any) => ({
          id: e.id,
          instituteId: e.institute_id,
          title: e.title,
          instructions: e.instructions || '',
          subject: e.subject || '',
          topic: e.topic || '',
          roomType: e.room_type || 'scheduled',
          roomCode: e.room_code || '',
          batchIds: Array.isArray(e.batch_ids) ? e.batch_ids : [],
          studentUserIds: Array.isArray(e.student_user_ids) ? e.student_user_ids : (Array.isArray(e.student_ids) ? e.student_ids : []),
          questions: Array.isArray(e.questions) ? e.questions : [],
          requestedQuestionCount: Array.isArray(e.questions) ? e.questions.length : Number(e.total_marks || 25),
          actualQuestionCount: Array.isArray(e.questions) ? e.questions.length : 0,
          version: Number(e.version || 1),
          totalMarks: Number(e.total_marks || 100),
          durationMinutes: Number(e.duration_minutes || 60),
          entryWindowMinutes: Number(e.entry_window_minutes || 10),
          marksPerQuestion: Number(e.marks_per_question || 1),
          negativeMarksPerQuestion: Number(e.negative_marks_per_question || 0),
          allowLateEntryPolicy: Boolean(e.allow_late_entry_policy),
          lateEntryExceptionStudentIds: Array.isArray(e.late_entry_exception_student_ids) ? e.late_entry_exception_student_ids : [],
          resultReleaseMode: e.result_release_mode || 'immediate',
          resultsReleased: e.results_released !== undefined ? Boolean(e.results_released) : true,
          allowRetake: Boolean(e.allow_retake),
          deadlineAt: e.deadline_at || undefined,
          scheduledStartAt: e.scheduled_start_at || e.deadline_at || e.created_at || new Date().toISOString(),
          startedAt: e.started_at || undefined,
          completedAt: e.completed_at || undefined,
          status: e.status || 'scheduled',
          createdByUserId: e.created_by || e.created_by_user_id || '',
          createdByName: e.created_by_name || '',
          createdAt: e.created_at,
          updatedAt: e.updated_at || e.created_at
        } as any));
      }

      if (Array.isArray(attemptsRes.data)) {
        this.data.examAttempts = attemptsRes.data.map((att: any) =>
          deserializeAttemptFromSupabaseRow(att)
        );
      }

      // Re-apply exam reports archive after hydrating relational exams/attempts so rich JSONB snapshots always win
      if (Array.isArray(sysConfigRes?.data)) {
        const archiveRow = sysConfigRes.data.find((r: any) => r.key === 'institute_exam_reports_archive');
        if (archiveRow?.value) {
          const parsedArchive = typeof archiveRow.value === 'string' ? JSON.parse(archiveRow.value) : archiveRow.value;
          if (parsedArchive && typeof parsedArchive === 'object') {
            this.mergeExamReportsArchive(parsedArchive);
          }
        }
      }

      if (Array.isArray(noticesRes.data)) {
        this.data.notices = noticesRes.data.map((n: any) => {
          const bIds = Array.isArray(n.batch_ids)
            ? n.batch_ids
            : Array.isArray(n.target_batch_ids)
            ? n.target_batch_ids
            : [];
          return {
            id: n.id,
            instituteId: n.institute_id,
            title: n.title,
            content: n.content || n.body || '',
            body: n.content || n.body || '',
            targetRole: n.target_role || 'all',
            targetScope: n.target_scope || (bIds.length > 0 ? 'batch' : 'institute'),
            batchIds: bIds,
            targetBatchIds: bIds,
            readByUserIds: Array.isArray(n.read_by_user_ids) ? n.read_by_user_ids : [],
            isPinned: Boolean(n.is_pinned),
            priority: n.priority || 'normal',
            createdByName: n.created_by_name || '',
            createdAt: n.created_at
          } as any;
        });
      }

      if (Array.isArray(ttRes.data)) {
        this.data.timetable = ttRes.data.map((t: any) => ({
          id: t.id,
          instituteId: t.institute_id,
          batchId: t.batch_id,
          dayOfWeek: t.day_of_week,
          startTime: t.start_time,
          endTime: t.end_time,
          subject: t.subject,
          teacherName: t.teacher_name || '',
          room: t.room || t.room_or_link || '',
          createdAt: t.created_at
        } as any));
      }

      if (Array.isArray(txRes.data)) {
        this.data.walletTransactions = txRes.data.map((tx: any) => ({
          id: tx.id,
          instituteId: tx.institute_id,
          type: tx.type,
          amountInr: Number(tx.amount_inr || 0),
          balanceBeforeInr: Number(tx.balance_after_inr || 0) - Number(tx.amount_inr || 0),
          balanceAfterInr: Number(tx.balance_after_inr || 0),
          description: tx.description || '',
          createdAt: tx.created_at
        } as any));
      }

      // Cache locally without triggering redundant upsert back to Supabase
      if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
        try {
          const dir = path.dirname(INSTITUTE_DB_PATH);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(INSTITUTE_DB_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
          const stat = fs.statSync(INSTITUTE_DB_PATH);
          this.lastMtime = stat.mtimeMs;
        } catch (_) {}
      }
      this.hydratedFromSupabase = true;
      console.log('[InstituteStore Hydrate] Successfully hydrated full B2B state from Supabase cloud!');
    } catch (e: any) {
      console.warn('[InstituteStore Hydrate] Non-fatal error hydrating from Supabase:', e?.message || e);
    }
  }

  /**
   * Two-Way Live Cloud Reconciler:
   * Explicitly pulls the current institutes and members from Supabase,
   * immediately pruning any deleted rows from in-memory cache and local disk.
   */
  public async refreshFromSupabase(): Promise<{ success: boolean; count: number }> {
    if (!USE_SUPABASE) return { success: false, count: (this.data.institutes || []).length };
    const client = this.getSupabaseClient();
    if (!client) return { success: false, count: (this.data.institutes || []).length };

    try {
      const { data: instRows, error: instErr } = await client.from('institutes').select('*');
      if (instErr) {
        console.warn('[InstituteStore Refresh] Could not query institutes table:', instErr.message);
        return { success: false, count: (this.data.institutes || []).length };
      }

      const [
        batchesRes,
        membersRes,
        sysConfigRes
      ] = await Promise.all([
        client.from('institute_batches').select('*'),
        client.from('institute_members').select('*'),
        client.from('system_configs').select('*').in('key', [
          'institute_system_settings',
          'institute_face_profiles',
          'institute_attendance_state',
          'institute_member_crm_meta',
          'institute_exam_reports_archive'
        ])
      ]);

      const dbInstitutes = Array.isArray(instRows) ? instRows : [];
      const dbInstIds = new Set(dbInstitutes.map((r: any) => r.id));

      this.data.institutes = dbInstitutes.map((r: any) => this.mapSupabaseInstituteRow(r));

      if (Array.isArray(membersRes.data)) {
        const rawMembers: InstituteMember[] = membersRes.data
          .filter((m: any) => dbInstIds.has(m.institute_id))
          .map((m: any) => ({
            id: m.id,
            instituteId: m.institute_id,
            userId: m.user_id,
            role: m.role || 'institute_student',
            status: m.status || 'active',
            loginId: m.login_id || '',
            rollNumber: m.roll_number || '',
            name: m.full_name || m.name || 'Member',
            email: m.email || '',
            phone: m.phone || '',
            parentPhone: m.parent_phone || '',
            batchIds: Array.isArray(m.batch_ids) ? m.batch_ids : [],
            folderIds: Array.isArray(m.folder_ids) ? m.folder_ids : [],
            planDurationMonths: m.plan_duration_months || 3,
            mustResetPassword: Boolean(m.must_reset_password),
            createdAt: m.created_at,
            updatedAt: m.updated_at
          }));

        rawMembers.sort((a, b) => {
          if (a.id.startsWith('mem-admin-') && !b.id.startsWith('mem-admin-')) return 1;
          if (!a.id.startsWith('mem-admin-') && b.id.startsWith('mem-admin-')) return -1;
          return 0;
        });
        const dedupedMembers: InstituteMember[] = [];
        const seenAdminPerInst = new Set<string>();
        const redundantIdsToDelete: string[] = [];
        for (const m of rawMembers) {
          if (m.role === 'institute_admin') {
            const key = `${m.instituteId}_institute_admin`;
            if (seenAdminPerInst.has(key)) {
              redundantIdsToDelete.push(m.id);
              continue;
            }
            seenAdminPerInst.add(key);
          }
          dedupedMembers.push(m);
        }
        this.data.members = dedupedMembers;
        if (redundantIdsToDelete.length > 0) {
          client.from('institute_members').delete().in('id', redundantIdsToDelete).catch(() => {});
        }
      } else {
        this.data.members = (this.data.members || []).filter(m => dbInstIds.has(m.instituteId));
      }

      if (Array.isArray(batchesRes.data)) {
        this.data.batches = batchesRes.data
          .filter((b: any) => dbInstIds.has(b.institute_id))
          .map((b: any) => this.mapSupabaseBatchRow(b));
      } else {
        this.data.batches = (this.data.batches || []).filter(b => dbInstIds.has(b.instituteId));
      }

      this.applyHydratedSystemConfigs(sysConfigRes?.data, dbInstIds);
      this.reconcileBatchesAfterHydrate();

      // Reconcile and prune orphan sub-records whose institute no longer exists in Supabase
      this.data.folders = (this.data.folders || []).filter(f => dbInstIds.has(f.instituteId));
      this.data.assignments = (this.data.assignments || []).filter(a => dbInstIds.has(a.instituteId));
      this.data.exams = (this.data.exams || []).filter(e => dbInstIds.has(e.instituteId));
      this.data.examAttempts = (this.data.examAttempts || []).filter(ea => dbInstIds.has(ea.instituteId));
      this.data.notices = (this.data.notices || []).filter(n => dbInstIds.has(n.instituteId));
      this.data.timetable = (this.data.timetable || []).filter(t => dbInstIds.has(t.instituteId));
      this.data.walletTransactions = (this.data.walletTransactions || []).filter(w => dbInstIds.has(w.instituteId));

      // Update disk cache without triggering redundant sync
      if (process.env.DISABLE_LOCAL_DISK_DB !== 'true') {
        try {
          const dir = path.dirname(INSTITUTE_DB_PATH);
          if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(INSTITUTE_DB_PATH, JSON.stringify(this.data, null, 2), 'utf-8');
          const stat = fs.statSync(INSTITUTE_DB_PATH);
          this.lastMtime = stat.mtimeMs;
        } catch (_) {}
      }

      this.hydratedFromSupabase = true;
      console.log(`[InstituteStore Refresh] Reconciled: ${this.data.institutes.length} institute(s) active in cloud.`);
      return { success: true, count: this.data.institutes.length };
    } catch (e: any) {
      console.warn('[InstituteStore Refresh] Error:', e?.message || e);
      return { success: false, count: (this.data.institutes || []).length };
    }
  }

  /**
   * Lightweight ~40ms Supabase refresh specifically for live attendance sessions,
   * attendance records, and enrolled student Face IDs across serverless instances.
   */
  public async refreshAttendanceAndFacesFromSupabase(): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;
    try {
      const { data, error } = await client
        .from('system_configs')
        .select('key, value')
        .in('key', ['institute_face_profiles', 'institute_attendance_state']);
      if (error || !Array.isArray(data)) return;
      this.applyHydratedSystemConfigs(data);
    } catch (e: any) {
      console.warn('[InstituteStore Attendance Refresh] Warning:', e?.message || e);
    }
  }

  /**
   * Fast atomic read-merge-write persistence specifically for live attendance sessions,
   * attendance records, and enrolled student Face IDs (~50-80ms vs ~6s full 13-table sync).
   */
  public async flushAttendanceAndFacesOnly(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;

    if (this.attendanceFlushPromise) {
      this.pendingAttendanceFlushAfterActive = true;
      await this.attendanceFlushPromise;
      return this.flushAttendanceAndFacesOnly(maxRetries);
    }

    const executeFlush = async (): Promise<boolean> => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const { data: existingRows, error: readErr } = await client
            .from('system_configs')
            .select('key, value')
            .in('key', ['institute_attendance_state', 'institute_face_profiles']);
          if (readErr) throw readErr;

          let cloudSessions: AttendanceSession[] = [];
          let cloudRecords: AttendanceRecord[] = [];
          let cloudFaceProfiles: Record<string, any> = {};

          for (const row of existingRows || []) {
            if (!row?.key || !row?.value) continue;
            const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
            if (!parsed || typeof parsed !== 'object') continue;
            if (row.key === 'institute_attendance_state') {
              cloudSessions = Array.isArray(parsed.attendanceSessions) ? parsed.attendanceSessions : [];
              cloudRecords = Array.isArray(parsed.attendanceRecords) ? parsed.attendanceRecords : [];
            } else if (row.key === 'institute_face_profiles') {
              cloudFaceProfiles = parsed;
            }
          }

          const mergedSessions = this.mergeAttendanceSessions(
            this.data.attendanceSessions || [],
            cloudSessions
          );
          const mergedRecords = this.mergeAttendanceRecords(
            this.data.attendanceRecords || [],
            cloudRecords
          );
          this.data.attendanceSessions = mergedSessions;
          this.data.attendanceRecords = mergedRecords;

          const deletedMemberIds = new Set<string>();
          for (const m of (this.data.members || [])) {
            if (m.status === 'deleted' || this.pendingDeletedInstituteIds.has(m.instituteId)) {
              deletedMemberIds.add(m.id);
            }
          }

          const mergedFaceProfiles: Record<string, { userId: string; registeredFacePhoto: string; faceEnrolled: boolean; faceEnrolledAt?: string }> = {};
          for (const [memberId, profile] of Object.entries(cloudFaceProfiles)) {
            if (
              !profile?.registeredFacePhoto ||
              this.pendingResetFaceMemberIds.has(memberId) ||
              deletedMemberIds.has(memberId)
            ) {
              continue;
            }
            mergedFaceProfiles[memberId] = profile;
          }
          for (const m of (this.data.members || [])) {
            if (
              m.status !== 'deleted' &&
              !this.pendingDeletedInstituteIds.has(m.instituteId) &&
              !this.pendingResetFaceMemberIds.has(m.id) &&
              m.registeredFacePhoto
            ) {
              mergedFaceProfiles[m.id] = {
                userId: m.userId,
                registeredFacePhoto: m.registeredFacePhoto,
                faceEnrolled: true,
                faceEnrolledAt: m.faceEnrolledAt
              };
            }
          }

          const nowSyncIso = new Date().toISOString();
          const { error: upsertErr } = await client
            .from('system_configs')
            .upsert(
              [
                {
                  key: 'institute_attendance_state',
                  value: JSON.stringify({
                    attendanceSessions: mergedSessions,
                    attendanceRecords: mergedRecords
                  }),
                  updated_at: nowSyncIso
                },
                {
                  key: 'institute_face_profiles',
                  value: JSON.stringify(mergedFaceProfiles),
                  updated_at: nowSyncIso
                }
              ],
              { onConflict: 'key' }
            );
          if (upsertErr) throw upsertErr;

          this.pendingResetFaceMemberIds.clear();
          this.writeLocalDiskCache();
          return true;
        } catch (err: any) {
          if (attempt >= maxRetries) {
            console.error('[InstituteStore Sync] Attendance & Face flush failed after retries:', err?.message || err);
            return false;
          }
          await new Promise((r) => setTimeout(r, 150 * Math.pow(2, attempt)));
        }
      }
      return false;
    };

    this.attendanceFlushPromise = executeFlush();
    try {
      const ok = await this.attendanceFlushPromise;
      return ok;
    } finally {
      this.attendanceFlushPromise = null;
      if (this.pendingAttendanceFlushAfterActive) {
        this.pendingAttendanceFlushAfterActive = false;
        await this.flushAttendanceAndFacesOnly(maxRetries).catch(() => false);
      }
    }
  }

  // ============================================================================
  // ATTENDANCE METHODS (ANTI-PROXY DUAL-CAMERA & GEOFENCED SYSTEM)
  // ============================================================================
  public createAttendanceSession(session: AttendanceSession): AttendanceSession {
    this.ensureDir();
    if (!Array.isArray(this.data.attendanceSessions)) {
      this.data.attendanceSessions = [];
    }
    // Deactivate any previous active session for the same batch
    for (const s of this.data.attendanceSessions) {
      if (s.batchId === session.batchId && s.status === 'active') {
        s.status = 'ended';
        s.updatedAt = new Date().toISOString();
      }
    }
    this.data.attendanceSessions.unshift(session);
    this.writeLocalDiskCache();
    return session;
  }

  public endAttendanceSession(sessionId: string): AttendanceSession | null {
    if (!Array.isArray(this.data.attendanceSessions)) return null;
    const session = this.data.attendanceSessions.find(s => s.id === sessionId);
    if (!session) return null;
    session.status = 'ended';
    session.updatedAt = new Date().toISOString();
    this.writeLocalDiskCache();
    return session;
  }

  public getAttendanceSession(sessionId: string): AttendanceSession | null {
    if (!Array.isArray(this.data.attendanceSessions)) return null;
    return this.data.attendanceSessions.find(s => s.id === sessionId) || null;
  }

  public getActiveAttendanceSessionForBatch(batchId: string): AttendanceSession | null {
    if (!Array.isArray(this.data.attendanceSessions)) return null;
    return this.data.attendanceSessions.find(s => s.batchId === batchId && s.status === 'active') || null;
  }

  public listAttendanceSessions(instituteId: string, batchId?: string): AttendanceSession[] {
    if (!Array.isArray(this.data.attendanceSessions)) return [];
    return this.data.attendanceSessions.filter(s => {
      if (s.instituteId !== instituteId) return false;
      if (batchId && s.batchId !== batchId) return false;
      return true;
    });
  }

  public recordAttendance(record: AttendanceRecord): AttendanceRecord {
    this.ensureDir();
    if (!Array.isArray(this.data.attendanceRecords)) {
      this.data.attendanceRecords = [];
    }
    // Prevent duplicate attendance for the same session & student
    const existingIdx = this.data.attendanceRecords.findIndex(
      r => r.sessionId === record.sessionId && r.studentId === record.studentId
    );
    if (existingIdx >= 0) {
      this.data.attendanceRecords[existingIdx] = record;
    } else {
      this.data.attendanceRecords.unshift(record);
    }
    this.writeLocalDiskCache();
    return record;
  }

  public getAttendanceRecordsForSession(sessionId: string): AttendanceRecord[] {
    if (!Array.isArray(this.data.attendanceRecords)) return [];
    return this.data.attendanceRecords.filter(r => r.sessionId === sessionId);
  }

  public getAttendanceRecordsForStudent(studentId: string): AttendanceRecord[] {
    if (!Array.isArray(this.data.attendanceRecords)) return [];
    return this.data.attendanceRecords.filter(r => r.studentId === studentId);
  }

  public listAttendanceRecords(instituteId: string, batchId?: string): AttendanceRecord[] {
    if (!Array.isArray(this.data.attendanceRecords)) return [];
    return this.data.attendanceRecords.filter(r => {
      if (r.instituteId !== instituteId) return false;
      if (batchId && r.batchId !== batchId) return false;
      return true;
    });
  }

  public updateMemberFaceProfile(memberIdOrUserId: string, facePhotoBase64: string): InstituteMember | null {
    this.reloadIfChanged();
    const member = (this.data.members || []).find(
      m => m.id === memberIdOrUserId || m.userId === memberIdOrUserId
    );
    if (!member) return null;
    this.pendingResetFaceMemberIds.delete(member.id);
    member.registeredFacePhoto = facePhotoBase64;
    member.faceEnrolled = true;
    member.faceEnrolledAt = new Date().toISOString();
    member.updatedAt = new Date().toISOString();
    this.writeLocalDiskCache();
    return member;
  }

  public resetMemberFaceProfile(memberIdOrUserId: string): InstituteMember | null {
    this.reloadIfChanged();
    const member = (this.data.members || []).find(
      m => (m.id === memberIdOrUserId || m.userId === memberIdOrUserId) && m.status !== 'deleted'
    );
    if (!member) return null;
    this.pendingResetFaceMemberIds.add(member.id);
    member.registeredFacePhoto = undefined;
    member.faceEnrolled = false;
    member.faceEnrolledAt = undefined;
    member.updatedAt = new Date().toISOString();
    this.writeLocalDiskCache();
    return member;
  }

  private mergeCrmMetaMapIntoMembers(byMemberId: Record<string, any>, overwriteMeta = false): void {
    if (!byMemberId || typeof byMemberId !== 'object') return;
    const byUserId = new Map<string, any>();
    for (const meta of Object.values(byMemberId)) {
      if (meta && typeof meta === 'object' && meta.userId) {
        byUserId.set(meta.userId, meta);
      }
    }
    for (const m of (this.data.members || [])) {
      const meta = byMemberId[m.id] || byUserId.get(m.userId);
      if (!meta || typeof meta !== 'object') continue;
      if (meta.parentName !== undefined && (overwriteMeta || !m.parentName)) m.parentName = meta.parentName;
      if (meta.parentEmail !== undefined && (overwriteMeta || !m.parentEmail)) m.parentEmail = meta.parentEmail;
      if (meta.parentPhone !== undefined && (overwriteMeta || !m.parentPhone)) m.parentPhone = meta.parentPhone;
      if (meta.phone !== undefined && (overwriteMeta || !m.phone)) m.phone = meta.phone;
      if (meta.crmNotes !== undefined && (overwriteMeta || !m.crmNotes)) m.crmNotes = meta.crmNotes;
      if (meta.specialization !== undefined && (overwriteMeta || !m.specialization)) m.specialization = meta.specialization;

      if (meta.lastLoginAt) {
        if (!m.lastLoginAt || new Date(meta.lastLoginAt).getTime() > new Date(m.lastLoginAt).getTime()) {
          m.lastLoginAt = meta.lastLoginAt;
        }
      }
      if (meta.lastPortalHeartbeatAt) {
        if (
          !m.lastPortalHeartbeatAt ||
          new Date(meta.lastPortalHeartbeatAt).getTime() > new Date(m.lastPortalHeartbeatAt).getTime()
        ) {
          m.lastPortalHeartbeatAt = meta.lastPortalHeartbeatAt;
        }
      }
      const cloudMins = Number(meta.totalPortalMinutes || 0);
      const localMins = Number(m.totalPortalMinutes || 0);
      if (cloudMins > localMins) {
        m.totalPortalMinutes = cloudMins;
      }
      const daySet = new Set<string>([
        ...(Array.isArray(m.activePortalDays) ? m.activePortalDays : []),
        ...(Array.isArray(meta.activePortalDays) ? meta.activePortalDays : [])
      ]);
      if (daySet.size > 0) {
        m.activePortalDays = Array.from(daySet).sort();
      }
    }
  }

  public recordMemberLogin(memberIdOrUserId: string, instituteId?: string): InstituteMember | null {
    this.reloadIfChanged();
    const member = (this.data.members || []).find(
      m =>
        m.status !== 'deleted' &&
        (!instituteId || m.instituteId === instituteId) &&
        (m.id === memberIdOrUserId || m.userId === memberIdOrUserId)
    );
    if (!member) return null;
    const now = new Date();
    const nowIso = now.toISOString();
    const todayKey = nowIso.slice(0, 10);
    member.lastLoginAt = nowIso;
    const days = new Set<string>(Array.isArray(member.activePortalDays) ? member.activePortalDays : []);
    days.add(todayKey);
    member.activePortalDays = Array.from(days).sort();
    member.updatedAt = nowIso;
    this.writeLocalDiskCache();
    return member;
  }

  public recordMemberPortalHeartbeat(
    memberIdOrUserId: string,
    instituteId: string,
    deltaMinutes = 2
  ): InstituteMember | null {
    this.reloadIfChanged();
    const member = (this.data.members || []).find(
      m =>
        m.status !== 'deleted' &&
        m.instituteId === instituteId &&
        (m.id === memberIdOrUserId || m.userId === memberIdOrUserId)
    );
    if (!member) return null;
    const clamped = Math.max(1, Math.min(5, Math.round(Number(deltaMinutes) || 2)));
    const now = new Date();
    const nowIso = now.toISOString();
    const todayKey = nowIso.slice(0, 10);

    member.totalPortalMinutes = Number(member.totalPortalMinutes || 0) + clamped;
    member.lastPortalHeartbeatAt = nowIso;
    if (!member.lastLoginAt) {
      member.lastLoginAt = nowIso;
    }
    const days = new Set<string>(Array.isArray(member.activePortalDays) ? member.activePortalDays : []);
    days.add(todayKey);
    member.activePortalDays = Array.from(days).sort();
    this.writeLocalDiskCache();
    return member;
  }

  public async refreshMemberCrmMetaFromSupabase(): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;
    try {
      const { data: row, error } = await client
        .from('system_configs')
        .select('value')
        .eq('key', 'institute_member_crm_meta')
        .maybeSingle();
      if (error || !row?.value) return;
      const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
      if (parsed && typeof parsed === 'object') {
        this.mergeCrmMetaMapIntoMembers(parsed, true);
      }
    } catch (err: any) {
      console.warn('[InstituteStore] refreshMemberCrmMetaFromSupabase warning:', err?.message || err);
    }
  }

  public async flushMemberCrmMetaOnly(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;

    if (this.crmMetaFlushPromise) {
      this.pendingCrmMetaFlushAfterActive = true;
      await this.crmMetaFlushPromise;
      return this.flushMemberCrmMetaOnly(maxRetries);
    }

    const executeFlush = async (): Promise<boolean> => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const { data: existingRow, error: readErr } = await client
            .from('system_configs')
            .select('value')
            .eq('key', 'institute_member_crm_meta')
            .maybeSingle();
          if (readErr) throw readErr;

          let cloudMap: Record<string, any> = {};
          if (existingRow?.value) {
            const parsed = typeof existingRow.value === 'string' ? JSON.parse(existingRow.value) : existingRow.value;
            if (parsed && typeof parsed === 'object') cloudMap = parsed;
          }

          const deletedIds = new Set<string>();
          for (const m of (this.data.members || [])) {
            if (m.status === 'deleted' || this.pendingDeletedInstituteIds.has(m.instituteId)) {
              deletedIds.add(m.id);
            }
          }

          const merged: Record<string, any> = {};
          for (const [id, meta] of Object.entries(cloudMap)) {
            if (!deletedIds.has(id) && meta && typeof meta === 'object') {
              merged[id] = meta;
            }
          }

          for (const m of (this.data.members || [])) {
            if (m.status === 'deleted' || this.pendingDeletedInstituteIds.has(m.instituteId)) continue;
            const prev = merged[m.id] || {};
            const daySet = new Set<string>([
              ...(Array.isArray(prev.activePortalDays) ? prev.activePortalDays : []),
              ...(Array.isArray(m.activePortalDays) ? m.activePortalDays : [])
            ]);
            const newerLogin =
              prev.lastLoginAt && m.lastLoginAt
                ? new Date(prev.lastLoginAt).getTime() > new Date(m.lastLoginAt).getTime()
                  ? prev.lastLoginAt
                  : m.lastLoginAt
                : m.lastLoginAt || prev.lastLoginAt;
            const newerHeartbeat =
              prev.lastPortalHeartbeatAt && m.lastPortalHeartbeatAt
                ? new Date(prev.lastPortalHeartbeatAt).getTime() > new Date(m.lastPortalHeartbeatAt).getTime()
                  ? prev.lastPortalHeartbeatAt
                  : m.lastPortalHeartbeatAt
                : m.lastPortalHeartbeatAt || prev.lastPortalHeartbeatAt;

            merged[m.id] = {
              userId: m.userId,
              parentName: m.parentName ?? prev.parentName ?? '',
              parentEmail: m.parentEmail ?? prev.parentEmail ?? '',
              parentPhone: m.parentPhone ?? prev.parentPhone ?? '',
              phone: m.phone ?? prev.phone ?? '',
              crmNotes: m.crmNotes ?? prev.crmNotes ?? '',
              specialization: m.specialization ?? prev.specialization ?? '',
              lastLoginAt: newerLogin || undefined,
              lastPortalHeartbeatAt: newerHeartbeat || undefined,
              totalPortalMinutes: Math.max(Number(m.totalPortalMinutes || 0), Number(prev.totalPortalMinutes || 0)),
              activePortalDays: Array.from(daySet).sort()
            };
          }

          const { error: upsertErr } = await client
            .from('system_configs')
            .upsert(
              [
                {
                  key: 'institute_member_crm_meta',
                  value: JSON.stringify(merged),
                  updated_at: new Date().toISOString()
                }
              ],
              { onConflict: 'key' }
            );
          if (upsertErr) throw upsertErr;

          this.writeLocalDiskCache();
          return true;
        } catch (err: any) {
          if (attempt >= maxRetries) {
            console.warn('[InstituteStore Sync] CRM meta flush failed:', err?.message || err);
            return false;
          }
          await new Promise(r => setTimeout(r, 120 * Math.pow(2, attempt)));
        }
      }
      return false;
    };

    this.crmMetaFlushPromise = executeFlush();
    try {
      return await this.crmMetaFlushPromise;
    } finally {
      this.crmMetaFlushPromise = null;
      if (this.pendingCrmMetaFlushAfterActive) {
        this.pendingCrmMetaFlushAfterActive = false;
        await this.flushMemberCrmMetaOnly(maxRetries).catch(() => false);
      }
    }
  }

  private pickRicherAttempt(
    existing: InstituteExamAttempt | undefined,
    incoming: InstituteExamAttempt
  ): InstituteExamAttempt {
    if (!existing) return incoming;
    const rankStatus = (s?: string) => (s === 'submitted' ? 3 : s === 'auto_submitted' ? 2 : 1);
    const eRank = rankStatus(existing.status);
    const iRank = rankStatus(incoming.status);
    const base =
      iRank > eRank
        ? incoming
        : eRank > iRank
        ? existing
        : (incoming.questionResults?.length || 0) >= (existing.questionResults?.length || 0)
        ? incoming
        : existing;
    const alt = base === incoming ? existing : incoming;

    return {
      ...alt,
      ...base,
      questionResults:
        Array.isArray(base.questionResults) && base.questionResults.length > 0
          ? base.questionResults
          : (Array.isArray(alt.questionResults) ? alt.questionResults : []),
      topicPerformance:
        base.topicPerformance && Object.keys(base.topicPerformance).length > 0
          ? base.topicPerformance
          : (alt.topicPerformance || {}),
      questionOrder:
        Array.isArray(base.questionOrder) && base.questionOrder.length > 0
          ? base.questionOrder
          : (Array.isArray(alt.questionOrder) ? alt.questionOrder : []),
      optionPermutationByQuestion:
        base.optionPermutationByQuestion && Object.keys(base.optionPermutationByQuestion).length > 0
          ? base.optionPermutationByQuestion
          : (alt.optionPermutationByQuestion || {}),
      selectedOptionKeyByQuestion:
        base.selectedOptionKeyByQuestion && Object.keys(base.selectedOptionKeyByQuestion).length > 0
          ? base.selectedOptionKeyByQuestion
          : (alt.selectedOptionKeyByQuestion || {}),
      examTitle: base.examTitle || alt.examTitle,
      examSubject: base.examSubject || alt.examSubject,
      examTopic: base.examTopic || alt.examTopic,
      roomCode: base.roomCode || alt.roomCode,
      studentLoginId: base.studentLoginId || alt.studentLoginId || base.loginId || alt.loginId
    };
  }

  private mergeExamReportsArchive(archive: any, validInstituteIds?: Set<string>): void {
    if (!archive || typeof archive !== 'object') return;
    const cloudExams = Array.isArray(archive.exams) ? archive.exams : [];
    const cloudAttempts = Array.isArray(archive.attempts) ? archive.attempts : [];

    // 1. Merge exam metadata snapshots cleanly without overwriting fresher fields
    const examMap = new Map<string, InstituteScheduledExam>();
    for (const ex of (this.data.exams || [])) {
      if (this.pendingDeletedExamIds.has(ex.id) || this.pendingDeletedInstituteIds.has(ex.instituteId)) continue;
      if (validInstituteIds && !validInstituteIds.has(ex.instituteId)) continue;
      examMap.set(ex.id, ex);
    }
    for (const cx of cloudExams) {
      if (!cx?.id || !cx?.instituteId) continue;
      if (this.pendingDeletedExamIds.has(cx.id) || this.pendingDeletedInstituteIds.has(cx.instituteId)) continue;
      if (validInstituteIds && !validInstituteIds.has(cx.instituteId)) continue;
      const existing = examMap.get(cx.id);
      if (!existing) {
        examMap.set(cx.id, cx);
      } else {
        examMap.set(cx.id, {
          ...cx,
          ...existing,
          roomCode: existing.roomCode || cx.roomCode || '',
          topic: existing.topic || cx.topic || '',
          roomType: existing.roomType || cx.roomType || 'scheduled',
          actualQuestionCount: existing.actualQuestionCount || cx.actualQuestionCount || existing.questions?.length || 0,
          marksPerQuestion: existing.marksPerQuestion ?? cx.marksPerQuestion ?? 1,
          negativeMarksPerQuestion: existing.negativeMarksPerQuestion ?? cx.negativeMarksPerQuestion ?? 0,
          totalMarks: existing.totalMarks ?? cx.totalMarks,
          resultsReleased: existing.resultsReleased ?? cx.resultsReleased ?? true,
          resultReleaseMode: existing.resultReleaseMode || cx.resultReleaseMode || 'immediate',
          scheduledStartAt: existing.scheduledStartAt || cx.scheduledStartAt,
          questions:
            Array.isArray(existing.questions) && existing.questions.length > 0
              ? existing.questions
              : (Array.isArray(cx.questions) ? cx.questions : []),
          batchIds:
            Array.isArray(existing.batchIds) && existing.batchIds.length > 0
              ? existing.batchIds
              : (Array.isArray(cx.batchIds) ? cx.batchIds : [])
        });
      }
    }
    this.data.exams = Array.from(examMap.values());

    // 2. Merge exam attempts cleanly keeping finalized/lossless versions
    const attMap = new Map<string, InstituteExamAttempt>();
    for (const att of (this.data.examAttempts || [])) {
      if (this.pendingDeletedAttemptIds.has(att.id) || this.pendingDeletedExamIds.has(att.examId) || this.pendingDeletedInstituteIds.has(att.instituteId)) continue;
      if (validInstituteIds && !validInstituteIds.has(att.instituteId)) continue;
      attMap.set(att.id, att);
    }
    for (const ca of cloudAttempts) {
      if (!ca?.id || !ca?.instituteId) continue;
      if (this.pendingDeletedAttemptIds.has(ca.id) || this.pendingDeletedExamIds.has(ca.examId) || this.pendingDeletedInstituteIds.has(ca.instituteId)) continue;
      if (validInstituteIds && !validInstituteIds.has(ca.instituteId)) continue;
      attMap.set(ca.id, this.pickRicherAttempt(attMap.get(ca.id), ca));
    }
    this.data.examAttempts = Array.from(attMap.values());
  }

  public async refreshExamReportsFromSupabase(): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;
    try {
      const [examsRes, attemptsRes, cfgRes] = await Promise.all([
        client.from('institute_scheduled_exams').select('*'),
        client.from('institute_exam_attempts').select('*'),
        client.from('system_configs').select('value').eq('key', 'institute_exam_reports_archive').maybeSingle()
      ]);

      if (Array.isArray(examsRes.data)) {
        const relExams = examsRes.data.map((e: any) => ({
          id: e.id,
          instituteId: e.institute_id,
          title: e.title,
          instructions: e.instructions || '',
          subject: e.subject || '',
          topic: e.topic || '',
          roomType: e.room_type || 'scheduled',
          roomCode: e.room_code || '',
          batchIds: Array.isArray(e.batch_ids) ? e.batch_ids : [],
          studentUserIds: Array.isArray(e.student_user_ids) ? e.student_user_ids : (Array.isArray(e.student_ids) ? e.student_ids : []),
          questions: Array.isArray(e.questions) ? e.questions : [],
          actualQuestionCount: Array.isArray(e.questions) ? e.questions.length : 0,
          totalMarks: Number(e.total_marks || 100),
          durationMinutes: Number(e.duration_minutes || 60),
          scheduledStartAt: e.scheduled_start_at || e.deadline_at || e.created_at || new Date().toISOString(),
          deadlineAt: e.deadline_at || undefined,
          status: e.status || 'scheduled',
          createdByUserId: e.created_by || e.created_by_user_id || '',
          createdByName: e.created_by_name || '',
          createdAt: e.created_at
        }));
        this.mergeExamReportsArchive({ exams: relExams, attempts: [] });
      }

      if (Array.isArray(attemptsRes.data)) {
        const relAttempts = attemptsRes.data.map((att: any) => deserializeAttemptFromSupabaseRow(att));
        this.mergeExamReportsArchive({ exams: [], attempts: relAttempts });
      }

      if (cfgRes?.data?.value) {
        const parsed = typeof cfgRes.data.value === 'string' ? JSON.parse(cfgRes.data.value) : cfgRes.data.value;
        if (parsed && typeof parsed === 'object') {
          this.mergeExamReportsArchive(parsed);
        }
      }
    } catch (err: any) {
      console.warn('[InstituteStore] refreshExamReportsFromSupabase warning:', err?.message || err);
    }
  }

  public async flushExamReportsToSupabase(targetAttemptIds?: string[], maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;

    if (this.examReportsFlushPromise) {
      this.pendingExamReportsFlushAfterActive = true;
      await this.examReportsFlushPromise;
      return this.flushExamReportsToSupabase(targetAttemptIds, maxRetries);
    }

    const executeFlush = async (): Promise<boolean> => {
      for (let attemptIdx = 0; attemptIdx <= maxRetries; attemptIdx++) {
        try {
          const allExams = (this.data.exams || []).filter(e => !this.pendingDeletedInstituteIds.has(e.instituteId));
          const allAttempts = (this.data.examAttempts || []).filter(a => !this.pendingDeletedInstituteIds.has(a.instituteId));

          // 1. Best-effort relational upsert for scheduled exams & attempts
          if (allExams.length > 0) {
            const examRows = allExams.map(e => ({
              id: String(e.id),
              institute_id: String(e.instituteId),
              title: String(e.title || ''),
              subject: e.subject || '',
              total_marks: Math.round(Number(e.totalMarks || 100)),
              duration_minutes: Math.round(Number(e.durationMinutes || 60)),
              deadline_at: e.deadlineAt || e.commonDeadlineAt || null,
              questions: Array.isArray(e.questions) ? e.questions : [],
              batch_ids: Array.isArray(e.batchIds) ? e.batchIds : [],
              status: e.status || 'scheduled',
              created_by: String(e.createdByUserId || e.createdBy || ''),
              created_at: e.createdAt || new Date().toISOString()
            }));
            const { error: exErr } = await client
              .from('institute_scheduled_exams')
              .upsert(sanitizeForPostgres(examRows), { onConflict: 'id' });
            if (exErr) {
              console.warn('[InstituteStore Sync] exam relational upsert warning:', exErr.message);
            }
          }

          const examLookup = new Map(allExams.map(ex => [ex.id, ex]));
          const scopedAttempts =
            Array.isArray(targetAttemptIds) && targetAttemptIds.length > 0
              ? allAttempts.filter(a => targetAttemptIds.includes(a.id))
              : allAttempts;
          if (scopedAttempts.length > 0) {
            const attRows = scopedAttempts.map(ea =>
              serializeAttemptToSupabaseRow(ea, examLookup.get(ea.examId))
            );
            const { error: attErr } = await client
              .from('institute_exam_attempts')
              .upsert(sanitizeForPostgres(attRows), { onConflict: 'id' });
            if (attErr) {
              console.warn('[InstituteStore Sync] attempt relational upsert warning:', attErr.message);
            }
          }

          // 2. Atomic read-merge-write to system_configs permanent lossless archive
          const { data: existingRow, error: readErr } = await client
            .from('system_configs')
            .select('value')
            .eq('key', 'institute_exam_reports_archive')
            .maybeSingle();
          if (readErr) throw readErr;

          let cloudArchive: any = { exams: [], attempts: [] };
          if (existingRow?.value) {
            const parsed = typeof existingRow.value === 'string' ? JSON.parse(existingRow.value) : existingRow.value;
            if (parsed && typeof parsed === 'object') cloudArchive = parsed;
          }

          const mergedExams = new Map<string, any>();
          for (const ex of (Array.isArray(cloudArchive.exams) ? cloudArchive.exams : [])) {
            if (ex?.id && !this.pendingDeletedExamIds.has(ex.id) && !this.pendingDeletedInstituteIds.has(ex.instituteId)) {
              mergedExams.set(ex.id, ex);
            }
          }
          for (const ex of allExams) {
            if (!this.pendingDeletedExamIds.has(ex.id) && !this.pendingDeletedInstituteIds.has(ex.instituteId)) {
              mergedExams.set(ex.id, ex);
            }
          }

          const mergedAttempts = new Map<string, InstituteExamAttempt>();
          for (const att of (Array.isArray(cloudArchive.attempts) ? cloudArchive.attempts : [])) {
            if (
              att?.id &&
              !this.pendingDeletedAttemptIds.has(att.id) &&
              !this.pendingDeletedExamIds.has(att.examId) &&
              !this.pendingDeletedInstituteIds.has(att.instituteId)
            ) {
              mergedAttempts.set(att.id, att);
            }
          }
          for (const att of allAttempts) {
            if (
              !this.pendingDeletedAttemptIds.has(att.id) &&
              !this.pendingDeletedExamIds.has(att.examId) &&
              !this.pendingDeletedInstituteIds.has(att.instituteId)
            ) {
              mergedAttempts.set(att.id, this.pickRicherAttempt(mergedAttempts.get(att.id), att));
            }
          }

          const payload = sanitizeForPostgres({
            exams: Array.from(mergedExams.values()),
            attempts: Array.from(mergedAttempts.values()),
            updatedAt: new Date().toISOString()
          });

          const { error: upsertErr } = await client
            .from('system_configs')
            .upsert(
              [
                {
                  key: 'institute_exam_reports_archive',
                  value: JSON.stringify(payload),
                  updated_at: new Date().toISOString()
                }
              ],
              { onConflict: 'key' }
            );
          if (upsertErr) throw upsertErr;

          this.pendingDeletedExamIds.clear();
          this.pendingDeletedAttemptIds.clear();
          this.writeLocalDiskCache();
          return true;
        } catch (err: any) {
          if (attemptIdx >= maxRetries) {
            console.warn('[InstituteStore Sync] Exam reports archive flush failed:', err?.message || err);
            return false;
          }
          await new Promise(r => setTimeout(r, 120 * Math.pow(2, attemptIdx)));
        }
      }
      return false;
    };

    this.examReportsFlushPromise = executeFlush();
    try {
      return await this.examReportsFlushPromise;
    } finally {
      this.examReportsFlushPromise = null;
      if (this.pendingExamReportsFlushAfterActive) {
        this.pendingExamReportsFlushAfterActive = false;
        await this.flushExamReportsToSupabase(targetAttemptIds, maxRetries).catch(() => false);
      }
    }
  }
}

export const instituteStore = new InstituteDataStore();

// ============================================================================
// DETERMINISTIC PER-STUDENT SHUFFLING & SERVER-SIDE EXAM SCORING ENGINE
// Zero AI calls required. Preserves exact option -> correctAnswer mapping.
// ============================================================================

/**
 * Generates a deterministic pseudo-random float [0, 1) sequence from a seed string
 * using SHA-256 counter blocks so every student gets an independent, reproducible shuffle.
 */
function createSeededRandom(seed: string): () => number {
  let counter = 0;
  return () => {
    const hash = crypto
      .createHash('sha256')
      .update(`${seed}:${counter++}`)
      .digest();
    const uint32 = hash.readUInt32BE(0);
    return uint32 / 0x100000000;
  };
}

export function deterministicShuffle<T>(items: T[], seed: string): T[] {
  const copy = [...items];
  const rand = createSeededRandom(seed);
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

/**
 * Creates a per-student shuffled ordering for an exam attempt without calling AI.
 */
export function createShuffledOrderingForStudent(
  exam: InstituteScheduledExam,
  studentUserId: string,
  attemptNumber: number = 1
): {
  questionOrder: string[];
  optionPermutationByQuestion: Record<string, number[]>;
} {
  const baseSeed = `exam:${exam.id}:v${exam.version}:stu:${studentUserId}:att:${attemptNumber}`;
  const questionIds = exam.questions.map(q => q.id);
  const questionOrder = deterministicShuffle(questionIds, `${baseSeed}:questions`);

  const optionPermutationByQuestion: Record<string, number[]> = {};
  for (const q of exam.questions) {
    const optionCount = Array.isArray(q.options) ? q.options.length : 4;
    const indices = Array.from({ length: optionCount }, (_, idx) => idx);
    optionPermutationByQuestion[q.id] = deterministicShuffle(
      indices,
      `${baseSeed}:q:${q.id}:options`
    );
  }

  return { questionOrder, optionPermutationByQuestion };
}

/**
 * Builds the student-safe question list for an active exam attempt.
 * Strips correctAnswerIndex, correctAnswerText, and explanation so students cannot
 * inspect network payloads for the answer key.
 */
export function buildStudentExamQuestionsView(
  exam: InstituteScheduledExam,
  attempt: InstituteExamAttempt
): ShuffledStudentQuestionView[] {
  const questionMap = new Map<string, ExamQuestionItem>();
  for (const q of exam.questions) {
    questionMap.set(q.id, q);
  }

  return attempt.questionOrder
    .map((qId, idx) => {
      const q = questionMap.get(qId);
      if (!q) return null;
      const perm = attempt.optionPermutationByQuestion[qId] || [0, 1, 2, 3];
      const shuffledOptions = perm.map((origIdx, slotIdx) => ({
        optionKey: `OPT_${slotIdx}`,
        text: q.options[origIdx] ?? `Option ${slotIdx + 1}`
      }));

      return {
        questionId: q.id,
        displayNumber: idx + 1,
        question: q.question,
        topic: q.topic || exam.topic || exam.subject || 'General',
        marks: q.marks || exam.marksPerQuestion || 1,
        shuffledOptions
      };
    })
    .filter(Boolean) as ShuffledStudentQuestionView[];
}

/**
 * Scores a student's exam attempt on the server using the persisted per-student
 * option permutation map (`optionPermutationByQuestion`).
 * Supports marks per question, negative marking, and accurate percentage computation.
 */
export function scoreExamAttemptOnServer(
  exam: InstituteScheduledExam,
  attempt: InstituteExamAttempt,
  submittedAnswers: Record<string, string>,
  timeSpentByQuestionSeconds: Record<string, number> = {}
): InstituteExamAttempt {
  const questionMap = new Map<string, ExamQuestionItem>();
  for (const q of exam.questions) {
    questionMap.set(q.id, q);
  }

  const marksPerQ = exam.marksPerQuestion !== undefined ? exam.marksPerQuestion : 1;
  const negMarksPerQ = exam.negativeMarksPerQuestion !== undefined ? exam.negativeMarksPerQuestion : 0;

  let correctCount = 0;
  let incorrectCount = 0;
  let unansweredCount = 0;
  let totalMarksAwarded = 0;
  const questionResults: InstituteExamAttempt['questionResults'] = [];
  const topicPerformance: Record<string, { total: number; correct: number; accuracy: number }> = {};

  const mergedAnswers: Record<string, string> = {
    ...(attempt.selectedOptionKeyByQuestion || {}),
    ...(submittedAnswers || {})
  };

  const mergedTimes: Record<string, number> = {
    ...(attempt.timeSpentByQuestionSeconds || {}),
    ...(timeSpentByQuestionSeconds || {})
  };

  for (const qId of attempt.questionOrder) {
    const q = questionMap.get(qId);
    if (!q) continue;

    const perm = attempt.optionPermutationByQuestion[qId] || [0, 1, 2, 3];
    const correctSlotIdx = perm.findIndex(origIdx => origIdx === q.correctAnswerIndex);
    const correctOptionKey = `OPT_${correctSlotIdx >= 0 ? correctSlotIdx : 0}`;
    const correctText = q.options[q.correctAnswerIndex] ?? q.correctAnswerText;

    const rawSelected = mergedAnswers[qId];
    let selectedOptionKey: string | null = null;
    let selectedText: string | null = null;
    let isCorrect = false;

    if (rawSelected !== undefined && rawSelected !== null && String(rawSelected).trim() !== '') {
      const trimmed = String(rawSelected).trim();
      if (trimmed.startsWith('OPT_')) {
        const slotIdx = parseInt(trimmed.replace('OPT_', ''), 10);
        if (!isNaN(slotIdx) && slotIdx >= 0 && slotIdx < perm.length) {
          selectedOptionKey = `OPT_${slotIdx}`;
          const origIdx = perm[slotIdx];
          selectedText = q.options[origIdx] ?? null;
          isCorrect = origIdx === q.correctAnswerIndex;
        }
      } else {
        // Also support matching by option text if submitted directly
        const matchedSlotIdx = perm.findIndex(
          origIdx =>
            String(q.options[origIdx] || '').trim().toLowerCase() === trimmed.toLowerCase()
        );
        if (matchedSlotIdx !== -1) {
          selectedOptionKey = `OPT_${matchedSlotIdx}`;
          const origIdx = perm[matchedSlotIdx];
          selectedText = q.options[origIdx] ?? null;
          isCorrect = origIdx === q.correctAnswerIndex;
        }
      }
    }

    const topicName = q.topic || exam.topic || exam.subject || 'General';
    if (!topicPerformance[topicName]) {
      topicPerformance[topicName] = { total: 0, correct: 0, accuracy: 0 };
    }
    topicPerformance[topicName].total += 1;

    let status: 'correct' | 'incorrect' | 'unanswered' = 'unanswered';
    let qMarks = 0;
    if (!selectedOptionKey) {
      unansweredCount += 1;
      status = 'unanswered';
      qMarks = 0;
    } else if (isCorrect) {
      correctCount += 1;
      status = 'correct';
      topicPerformance[topicName].correct += 1;
      qMarks = marksPerQ;
    } else {
      incorrectCount += 1;
      status = 'incorrect';
      qMarks = -negMarksPerQ;
    }
    totalMarksAwarded += qMarks;

    questionResults.push({
      questionId: q.id,
      topic: topicName,
      status,
      selectedOptionKey,
      selectedText,
      correctOptionKey,
      correctText,
      explanation: q.explanation || 'Refer to your assigned study notes for detailed concept steps.',
      timeSpentSeconds: Number(mergedTimes[q.id] || 0),
      marksAwarded: qMarks
    });
  }

  for (const topicKey of Object.keys(topicPerformance)) {
    const t = topicPerformance[topicKey];
    t.accuracy = t.total > 0 ? Math.round((t.correct / t.total) * 100) : 0;
  }

  const totalQuestions = exam.questions.length || 1;
  const totalMarksPossible = totalQuestions * marksPerQ;
  const percentage = totalMarksPossible > 0
    ? Math.max(0, Math.min(100, Math.round((Math.max(0, totalMarksAwarded) / totalMarksPossible) * 100)))
    : Math.round((correctCount / totalQuestions) * 100);

  const admittedMs = new Date(attempt.admittedAt).getTime();
  const submittedIso = new Date().toISOString();
  const elapsedSeconds = Math.max(
    1,
    Math.round((Date.now() - (isNaN(admittedMs) ? Date.now() : admittedMs)) / 1000)
  );

  attempt.selectedOptionKeyByQuestion = mergedAnswers;
  attempt.timeSpentByQuestionSeconds = mergedTimes;
  attempt.submittedAt = submittedIso;
  attempt.status = 'submitted';
  attempt.score = correctCount;
  attempt.marksObtained = totalMarksAwarded;
  attempt.totalMarksPossible = totalMarksPossible;
  attempt.totalQuestions = totalQuestions;
  attempt.percentage = percentage;
  attempt.correctCount = correctCount;
  attempt.incorrectCount = incorrectCount;
  attempt.unansweredCount = unansweredCount;
  attempt.totalTimeSeconds = elapsedSeconds;
  attempt.questionResults = questionResults;
  attempt.topicPerformance = topicPerformance;

  return attempt;
}
