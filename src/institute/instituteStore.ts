import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { supabase, supabaseAdmin, USE_SUPABASE } from '../lib/supabase';
import { sanitizeDeep } from '../utils/textSanitizer';
import {
  encryptSecret,
  decryptSecret,
  tryDecryptSecret,
  encryptInstituteFeatureFlagsForStorage,
  decryptInstituteFeatureFlagsFromStorage
} from '../utils/secretCrypto';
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
  AttendanceRecord,
  InstituteClassroomPost,
  InstituteClassroomComment,
  InstituteNotificationLog,
  ParentNotificationEventType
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
  classroomPosts: [],
  classroomComments: [],
  notificationLogs: [],
  systemSettings: {
    defaultMinStudentsToActivateBatch: 20,
    defaultPricePerStudentPerMonthInr: 200
  }
};

function sanitizeForPostgres<T>(val: T): T {
  return sanitizeDeep(val);
}

const MANUAL_ATT_META_PREFIX = '__MANUAL_META__:';

export function encodeAttendanceDeviceInfo(r: AttendanceRecord): string {
  const plainOrig =
    r.deviceInfo && !String(r.deviceInfo).startsWith(MANUAL_ATT_META_PREFIX)
      ? String(r.deviceInfo)
      : '';
  if (!r.isManualOverride && !r.manualRemark && r.verificationMethod !== 'manual_override') {
    return plainOrig;
  }
  return (
    MANUAL_ATT_META_PREFIX +
    JSON.stringify({
      remark: r.manualRemark || '',
      updatedById: r.manualUpdatedById || '',
      updatedByName: r.manualUpdatedByName || '',
      updatedByRole: r.manualUpdatedByRole || '',
      updatedAt: r.manualUpdatedAt || '',
      previousStatus: r.previousStatus || '',
      origDevice: plainOrig
    })
  );
}

export function decodeAttendanceManualMeta(rawDeviceInfo?: string): {
  deviceInfo: string;
  isManualOverride: boolean;
  manualRemark?: string;
  manualUpdatedById?: string;
  manualUpdatedByName?: string;
  manualUpdatedByRole?: string;
  manualUpdatedAt?: string;
  previousStatus?: 'present' | 'flagged' | 'absent' | 'pending';
} {
  const raw = String(rawDeviceInfo || '');
  if (!raw.startsWith(MANUAL_ATT_META_PREFIX)) {
    return { deviceInfo: raw, isManualOverride: false };
  }
  try {
    const parsed = JSON.parse(raw.slice(MANUAL_ATT_META_PREFIX.length));
    return {
      deviceInfo: String(parsed?.origDevice || ''),
      isManualOverride: true,
      manualRemark: parsed?.remark || '',
      manualUpdatedById: parsed?.updatedById || undefined,
      manualUpdatedByName: parsed?.updatedByName || undefined,
      manualUpdatedByRole: parsed?.updatedByRole || undefined,
      manualUpdatedAt: parsed?.updatedAt || undefined,
      previousStatus: parsed?.previousStatus || undefined
    };
  } catch {
    return { deviceInfo: raw, isManualOverride: false };
  }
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
  private classroomFlushPromise: Promise<boolean> | null = null;
  private pendingClassroomFlushAfterActive = false;
  private crmMetaFlushPromise: Promise<boolean> | null = null;
  private pendingCrmMetaFlushAfterActive = false;
  private examReportsFlushPromise: Promise<boolean> | null = null;
  private pendingExamReportsFlushAfterActive = false;
  private notificationLogsFlushPromise: Promise<boolean> | null = null;
  private pendingNotificationLogsFlushAfterActive = false;
  private pendingResetFaceMemberIds: Set<string> = new Set();
  private pendingDeletedInstituteIds: Set<string> = new Set();
  private pendingDeletedBatchIds: Set<string> = new Set();
  private pendingDeletedAttemptIds: Set<string> = new Set();
  private pendingDeletedExamIds: Set<string> = new Set();
  private pendingDeletedClassroomPostIds: Set<string> = new Set();
  private pendingDeletedClassroomCommentIds: Set<string> = new Set();
  private instituteScopeRefreshedAt: Map<string, number> = new Map();
  private preservedEncryptedSecretsByInstituteId: Map<
    string,
    { whatsappToken?: string; defaultStudentPassword?: string; defaultTeacherPassword?: string }
  > = new Map();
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
            const instId = String(i.id);
            const preserved = this.preservedEncryptedSecretsByInstituteId.get(instId);

            // Protect stored ciphertexts against accidental blank overwrites if a previous decryption key was missing
            let featureFlagsForStorage = encryptInstituteFeatureFlagsForStorage(i.featureFlags || {});
            const memWhatsappToken = i.featureFlags?.parentNotifications?.whatsappByok?.accessToken;
            if (typeof memWhatsappToken === 'string' && memWhatsappToken.trim().length > 0) {
              if (preserved) delete preserved.whatsappToken;
            } else if (preserved?.whatsappToken) {
              const baseFlags =
                featureFlagsForStorage && typeof featureFlagsForStorage === 'object'
                  ? featureFlagsForStorage
                  : {};
              const baseParent =
                baseFlags.parentNotifications && typeof baseFlags.parentNotifications === 'object'
                  ? baseFlags.parentNotifications
                  : {};
              const baseByok =
                baseParent.whatsappByok && typeof baseParent.whatsappByok === 'object'
                  ? baseParent.whatsappByok
                  : {};
              featureFlagsForStorage = {
                ...baseFlags,
                parentNotifications: {
                  ...baseParent,
                  whatsappByok: {
                    ...baseByok,
                    accessToken: preserved.whatsappToken
                  }
                }
              };
            }

            let studentPassForStorage = encryptSecret(i.defaultStudentPassword || '');
            if (i.defaultStudentPassword && i.defaultStudentPassword.trim().length > 0) {
              if (preserved) delete preserved.defaultStudentPassword;
            } else if (preserved?.defaultStudentPassword) {
              studentPassForStorage = preserved.defaultStudentPassword;
            }

            let teacherPassForStorage = encryptSecret(i.defaultTeacherPassword || '');
            if (i.defaultTeacherPassword && i.defaultTeacherPassword.trim().length > 0) {
              if (preserved) delete preserved.defaultTeacherPassword;
            } else if (preserved?.defaultTeacherPassword) {
              teacherPassForStorage = preserved.defaultTeacherPassword;
            }

            if (preserved && !preserved.whatsappToken && !preserved.defaultStudentPassword && !preserved.defaultTeacherPassword) {
              this.preservedEncryptedSecretsByInstituteId.delete(instId);
            }

            return {
              id: instId,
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
              feature_flags: featureFlagsForStorage,
              default_student_password: studentPassForStorage,
              default_teacher_password: teacherPassForStorage,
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
      const batchesToSync = (this.data.batches || []).filter(
        b => !this.pendingDeletedBatchIds.has(b.id) && !this.pendingDeletedInstituteIds.has(b.instituteId)
      );
      if (batchesToSync.length > 0) {
        try {
          const rows = batchesToSync.map(b => ({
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
          const rows = this.data.folders.map(f => this.serializeFolderRow(f));
          await client.from('institute_folders').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing folders:', (e as any)?.message || e);
        }
      }

      // 5. Sync Master Contents (Canonical Study Notes & Vault)
      if (Array.isArray(this.data.masterContents) && this.data.masterContents.length > 0) {
        try {
          const validFolderIds = new Set((this.data.folders || []).map(f => f.id));
          const rows = this.data.masterContents.map(mc => this.serializeMasterContentRow(mc, validFolderIds));
          await client.from('institute_master_contents').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing masterContents:', (e as any)?.message || e);
        }
      }

      // 6. Sync Assignments (Batch Distribution Links)
      if (Array.isArray(this.data.assignments) && this.data.assignments.length > 0) {
        try {
          const rows = this.data.assignments.map(a => this.serializeAssignmentRow(a));
          await client.from('institute_assignments').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing assignments:', (e as any)?.message || e);
        }
      }

      // 7. Sync Student Progress (Private Annotations & Progress)
      if (Array.isArray(this.data.studentProgress) && this.data.studentProgress.length > 0) {
        try {
          const { fullRows, baseRows } = this.serializeStudentProgressRows(this.data.studentProgress);
          const { error: progErr } = await client
            .from('institute_student_progress')
            .upsert(sanitizeForPostgres(fullRows), { onConflict: 'id' });
          if (progErr && this.isMissingTableOrColumnError(progErr)) {
            await client.from('institute_student_progress').upsert(sanitizeForPostgres(baseRows), { onConflict: 'id' });
          }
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

      // 10. Sync Notices (fixes description/batchIds loss + graceful fallback pre-migration)
      if (Array.isArray(this.data.notices) && this.data.notices.length > 0) {
        try {
          const fullRows = this.data.notices.map(n => {
            const bIds = Array.isArray(n.targetBatchIds) && n.targetBatchIds.length > 0
              ? n.targetBatchIds
              : (Array.isArray(n.batchIds) ? n.batchIds : []);
            return {
              id: String(n.id),
              institute_id: String(n.instituteId),
              title: String(n.title || ''),
              content: String(n.content || n.description || n.body || ''),
              target_role: n.targetRole || 'all',
              target_batch_ids: bIds,
              target_scope: n.targetScope || (bIds.length > 0 ? 'batch' : 'institute'),
              category: n.category || 'general',
              attachment_link: n.attachmentLink || '',
              is_pinned: Boolean(n.isPinned),
              read_by_user_ids: Array.isArray(n.readByUserIds) ? n.readByUserIds : [],
              created_by_user_id: n.createdByUserId || '',
              created_by_role: n.createdByRole || '',
              priority: n.priority || 'normal',
              created_by_name: n.createdByName || '',
              created_at: n.createdAt || new Date().toISOString()
            };
          });
          const { error: nErr } = await client
            .from('institute_notices')
            .upsert(sanitizeForPostgres(fullRows), { onConflict: 'id' });
          if (nErr && this.isMissingTableOrColumnError(nErr)) {
            const baseRows = fullRows.map(r => ({
              id: r.id,
              institute_id: r.institute_id,
              title: r.title,
              content: r.content,
              target_role: r.target_role,
              target_batch_ids: r.target_batch_ids,
              priority: r.priority,
              created_by_name: r.created_by_name,
              created_at: r.created_at
            }));
            await client.from('institute_notices').upsert(sanitizeForPostgres(baseRows), { onConflict: 'id' });
          }
        } catch (e) {
          console.warn('[InstituteStore Sync] Error syncing notices:', (e as any)?.message || e);
        }
      }

      // 11. Sync Timetable
      if (Array.isArray(this.data.timetable) && this.data.timetable.length > 0) {
        try {
          const fullRows = this.data.timetable.map(t => ({
            id: String(t.id),
            institute_id: String(t.instituteId),
            batch_id: t.batchId || null,
            batch_name: t.batchName || '',
            day_of_week: t.dayOfWeek || 'Monday',
            start_time: t.startTime || '',
            end_time: t.endTime || '',
            subject: t.subject || '',
            topic_title: t.topicTitle || '',
            teacher_user_id: t.teacherUserId || '',
            teacher_name: t.teacherName || '',
            room: t.room || t.roomOrLink || '',
            created_at: t.createdAt || new Date().toISOString()
          }));
          const { error: ttErr } = await client
            .from('institute_timetable')
            .upsert(sanitizeForPostgres(fullRows), { onConflict: 'id' });
          if (ttErr && this.isMissingTableOrColumnError(ttErr)) {
            const baseRows = fullRows.map(r => ({
              id: r.id,
              institute_id: r.institute_id,
              batch_id: r.batch_id,
              day_of_week: r.day_of_week,
              start_time: r.start_time,
              end_time: r.end_time,
              subject: r.subject,
              teacher_name: r.teacher_name,
              room: r.room,
              created_at: r.created_at
            }));
            await client.from('institute_timetable').upsert(sanitizeForPostgres(baseRows), { onConflict: 'id' });
          }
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

      this.invalidateInstituteScopeCache();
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
        if (!Array.isArray(this.data.classroomPosts)) this.data.classroomPosts = [];
        if (!Array.isArray(this.data.classroomComments)) this.data.classroomComments = [];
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
    this.data.classroomPosts = (this.data.classroomPosts || []).filter(p => p.instituteId !== instituteId);
    this.data.classroomComments = (this.data.classroomComments || []).filter(c => c.instituteId !== instituteId);
    this.data.notificationLogs = (this.data.notificationLogs || []).filter(l => l.instituteId !== instituteId);

    // Cancel any pending debounced upsert so deleted rows aren't re-upserted
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    this.writeLocalDiskCache();

    const client = this.getSupabaseClient();
    if (client) {
      await Promise.allSettled([
        client.from('institute_notification_logs').delete().eq('institute_id', instituteId),
        client.from('institute_attendance_records').delete().eq('institute_id', instituteId),
        client.from('institute_attendance_sessions').delete().eq('institute_id', instituteId),
        client.from('institute_face_profiles').delete().eq('institute_id', instituteId),
        client.from('institute_classroom_comments').delete().eq('institute_id', instituteId),
        client.from('institute_classroom_posts').delete().eq('institute_id', instituteId),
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
      await this.flushClassroomOnly().catch(() => {});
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

  /**
   * Targeted 1-row Supabase update for a member's must_reset_password (and optional user_id),
   * avoiding a heavy 13-table full sync on login / first-login password setup.
   */
  public async syncSingleMemberMustResetToSupabase(
    memberId: string,
    mustResetPassword: boolean,
    userId?: string
  ): Promise<boolean> {
    if (!memberId) return true;
    const target = (this.data.members || []).find(m => m.id === memberId);
    if (target) {
      target.mustResetPassword = mustResetPassword;
      if (userId) target.userId = userId;
      target.updatedAt = new Date().toISOString();
      this.writeLocalDiskCache();
    }
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;
    try {
      const patch: Record<string, any> = {
        must_reset_password: mustResetPassword,
        updated_at: new Date().toISOString()
      };
      if (userId) patch.user_id = userId;
      const { error } = await client
        .from('institute_members')
        .update(patch)
        .eq('id', memberId);
      if (error) {
        console.warn('[InstituteStore] Targeted member must_reset_password update warning:', error.message);
        return false;
      }
      return true;
    } catch (err: any) {
      console.warn('[InstituteStore] Targeted member update error:', err?.message || err);
      return false;
    }
  }

  /**
   * Reads a single member's live must_reset_password flag from Supabase so stale
   * serverless instances never trap a user in a password-reset loop after setting a new password.
   */
  public async checkFreshMemberMustResetFromSupabase(memberId: string): Promise<boolean | null> {
    if (!USE_SUPABASE || !memberId || memberId.startsWith('mem-admin-') || memberId.startsWith('owner-')) {
      return null;
    }
    const client = this.getSupabaseClient();
    if (!client) return null;
    try {
      const { data, error } = await client
        .from('institute_members')
        .select('must_reset_password')
        .eq('id', memberId)
        .maybeSingle();
      if (error || !data) return null;
      const freshVal = Boolean(data.must_reset_password);
      const localMember = (this.data.members || []).find(m => m.id === memberId);
      if (localMember && Boolean(localMember.mustResetPassword) !== freshVal) {
        localMember.mustResetPassword = freshVal;
        this.writeLocalDiskCache();
      }
      return freshVal;
    } catch (_) {
      return null;
    }
  }

  public getBatches(): InstituteBatch[] {
    this.reloadIfChanged();
    return this.data.batches;
  }

  public setBatches(list: InstituteBatch[]) {
    this.data.batches = list;
    this.save();
  }

  /**
   * Permanently deletes a batch for an institute, unassigning its members (without deleting user accounts),
   * stripping its references from assignments/notices/exams, and removing its timetable and classroom posts/comments.
   * Historical exam attempts and attendance logs are preserved so student scorecards/records stay intact.
   */
  public async deleteBatchFromCloud(
    instituteId: string,
    batchId: string
  ): Promise<{
    batch: InstituteBatch;
    unassignedMembersCount: number;
    deletedTimetableCount: number;
    deletedClassroomPostsCount: number;
    orphanedAttachments: Array<{ storagePath: string; storageBackend?: 'supabase' | 'local' }>;
  } | null> {
    this.reloadIfChanged();
    const batch = (this.data.batches || []).find(
      b => b.id === batchId && b.instituteId === instituteId
    );
    if (!batch) return null;

    this.pendingDeletedBatchIds.add(batchId);
    const nowIso = new Date().toISOString();

    // 1. Remove the batch record itself
    this.data.batches = (this.data.batches || []).filter(
      b => !(b.id === batchId && b.instituteId === instituteId)
    );

    // 2. Unassign members (students & teachers) from this batch without deleting their accounts
    let unassignedMembersCount = 0;
    for (const m of (this.data.members || [])) {
      if (m.instituteId !== instituteId || !Array.isArray(m.batchIds)) continue;
      if (m.batchIds.includes(batchId)) {
        m.batchIds = m.batchIds.filter(id => id !== batchId);
        m.updatedAt = nowIso;
        unassignedMembersCount++;
      }
    }

    // 3. Strip batch references from assignments, notices, and exams
    for (const a of (this.data.assignments || [])) {
      if (a.instituteId === instituteId && Array.isArray(a.batchIds) && a.batchIds.includes(batchId)) {
        a.batchIds = a.batchIds.filter(id => id !== batchId);
      }
    }
    for (const n of (this.data.notices || [])) {
      if (n.instituteId !== instituteId) continue;
      if (Array.isArray(n.batchIds) && n.batchIds.includes(batchId)) {
        n.batchIds = n.batchIds.filter(id => id !== batchId);
      }
      if (Array.isArray(n.targetBatchIds) && n.targetBatchIds.includes(batchId)) {
        n.targetBatchIds = n.targetBatchIds.filter(id => id !== batchId);
      }
    }
    for (const ex of (this.data.exams || [])) {
      if (ex.instituteId === instituteId && Array.isArray(ex.batchIds) && ex.batchIds.includes(batchId)) {
        ex.batchIds = ex.batchIds.filter(id => id !== batchId);
      }
    }

    // 4. Remove timetable entries for this batch
    const beforeTt = (this.data.timetable || []).length;
    this.data.timetable = (this.data.timetable || []).filter(
      t => !(t.instituteId === instituteId && t.batchId === batchId)
    );
    const deletedTimetableCount = beforeTt - this.data.timetable.length;

    // 5. Remove classroom posts & comments for this batch and identify unreferenced attachment files
    const removedPosts = (this.data.classroomPosts || []).filter(
      p => p.instituteId === instituteId && p.batchId === batchId
    );
    const removedPostIds = new Set(removedPosts.map(p => p.id));
    for (const p of removedPosts) {
      this.pendingDeletedClassroomPostIds.add(p.id);
    }
    this.data.classroomPosts = (this.data.classroomPosts || []).filter(
      p => !(p.instituteId === instituteId && p.batchId === batchId)
    );

    const removedComments = (this.data.classroomComments || []).filter(
      c => c.instituteId === instituteId && (c.batchId === batchId || removedPostIds.has(c.postId))
    );
    for (const c of removedComments) {
      this.pendingDeletedClassroomCommentIds.add(c.id);
    }
    this.data.classroomComments = (this.data.classroomComments || []).filter(
      c => !(c.instituteId === instituteId && (c.batchId === batchId || removedPostIds.has(c.postId)))
    );

    const remainingPaths = new Set<string>();
    for (const p of (this.data.classroomPosts || [])) {
      for (const att of (p.attachments || [])) {
        if (att.storagePath) remainingPaths.add(att.storagePath);
      }
    }
    const orphanedMap = new Map<string, { storagePath: string; storageBackend?: 'supabase' | 'local' }>();
    for (const p of removedPosts) {
      for (const att of (p.attachments || [])) {
        if (!att.storagePath || remainingPaths.has(att.storagePath) || orphanedMap.has(att.storagePath)) continue;
        orphanedMap.set(att.storagePath, {
          storagePath: att.storagePath,
          storageBackend: att.storageBackend
        });
      }
    }

    this.writeLocalDiskCache();

    const client = this.getSupabaseClient();
    if (client) {
      let batchDelErr: any = null;
      try {
        const res = await client
          .from('institute_batches')
          .delete()
          .match({ institute_id: instituteId, id: batchId });
        batchDelErr = res.error;
      } catch (err) {
        batchDelErr = err;
      }
      if (deletedTimetableCount > 0) {
        try {
          await client
            .from('institute_timetable')
            .delete()
            .match({ institute_id: instituteId, batch_id: batchId });
        } catch (_) {}
      }
      await this.flushCriticalSync().catch(() => false);
      if (removedPosts.length > 0 || removedComments.length > 0) {
        await this.flushClassroomOnly().catch(() => false);
      }
      if (!batchDelErr) {
        this.pendingDeletedBatchIds.delete(batchId);
      }
    } else {
      this.pendingDeletedBatchIds.delete(batchId);
    }

    return {
      batch,
      unassignedMembersCount,
      deletedTimetableCount,
      deletedClassroomPostsCount: removedPosts.length,
      orphanedAttachments: Array.from(orphanedMap.values())
    };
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

  public async deleteMasterContentFromCloud(instituteId: string, contentId: string): Promise<boolean> {
    this.reloadIfChanged();
    let didChange = false;
    const content = (this.data.masterContents || []).find(
      c =>
        (c.id === contentId || c.sourceNoteId === contentId || (c as any).originalNoteId === contentId) &&
        c.instituteId === instituteId &&
        c.status !== 'archived'
    );
    const resolvedId = content?.id || contentId;
    if (content) {
      content.status = 'archived';
      content.updatedAt = new Date().toISOString();
      didChange = true;
    }

    if (Array.isArray(this.data.assignments)) {
      const before = this.data.assignments.length;
      this.data.assignments = this.data.assignments.filter(
        a =>
          !(
            a.instituteId === instituteId &&
            (a.masterContentId === contentId || a.id === contentId || a.masterContentId === resolvedId)
          )
      );
      if (this.data.assignments.length !== before) {
        didChange = true;
      }
    }

    if (didChange) {
      this.writeLocalDiskCache();
    }

    const client = USE_SUPABASE ? this.getSupabaseClient() : null;
    if (client) {
      const targetIds = Array.from(new Set([contentId, resolvedId].filter(Boolean)));
      await Promise.allSettled([
        client
          .from('institute_master_contents')
          .update({ status: 'archived', updated_at: new Date().toISOString() })
          .eq('institute_id', instituteId)
          .in('id', targetIds),
        client
          .from('institute_assignments')
          .delete()
          .eq('institute_id', instituteId)
          .in('master_content_id', targetIds)
      ]);
      didChange = true;
    }

    return didChange;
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

  public async deleteAssignmentFromCloud(instituteId: string, assignmentId: string): Promise<boolean> {
    this.reloadIfChanged();
    const initialLen = (this.data.assignments || []).length;
    this.data.assignments = (this.data.assignments || []).filter(
      a => !(a.instituteId === instituteId && (a.id === assignmentId || a.masterContentId === assignmentId))
    );
    const removedLocal = this.data.assignments.length !== initialLen;
    if (removedLocal) {
      this.writeLocalDiskCache();
    }

    const client = USE_SUPABASE ? this.getSupabaseClient() : null;
    let deletedInCloud = false;
    if (client) {
      try {
        const { data: byId, error: err1 } = await client
          .from('institute_assignments')
          .delete()
          .match({ institute_id: instituteId, id: assignmentId })
          .select('id');
        if (!err1 && Array.isArray(byId) && byId.length > 0) deletedInCloud = true;
        if (!deletedInCloud) {
          const { data: byContent, error: err2 } = await client
            .from('institute_assignments')
            .delete()
            .match({ institute_id: instituteId, master_content_id: assignmentId })
            .select('id');
          if (!err2 && Array.isArray(byContent) && byContent.length > 0) deletedInCloud = true;
        }
      } catch (e: any) {
        console.warn('[InstituteStore] deleteAssignmentFromCloud warning:', e?.message || e);
      }
    }

    return removedLocal || deletedInCloud;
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

  public async unassignMasterContentFromCloud(instituteId: string, masterContentId: string): Promise<boolean> {
    this.reloadIfChanged();
    const initialLen = (this.data.assignments || []).length;
    this.data.assignments = (this.data.assignments || []).filter(
      a => !(a.instituteId === instituteId && (a.masterContentId === masterContentId || a.id === masterContentId))
    );
    const removedLocal = this.data.assignments.length !== initialLen;
    if (removedLocal) {
      this.writeLocalDiskCache();
    }

    const client = USE_SUPABASE ? this.getSupabaseClient() : null;
    let deletedInCloud = false;
    if (client) {
      try {
        const { data: delRows, error } = await client
          .from('institute_assignments')
          .delete()
          .match({ institute_id: instituteId, master_content_id: masterContentId })
          .select('id');
        if (!error && Array.isArray(delRows) && delRows.length > 0) {
          deletedInCloud = true;
        }
      } catch (e: any) {
        console.warn('[InstituteStore] unassignMasterContentFromCloud warning:', e?.message || e);
      }
    }

    this.invalidateInstituteScopeCache(instituteId);
    return removedLocal || deletedInCloud;
  }

  public async flushLearningMaterialsToSupabase(instituteId: string): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client || !instituteId) return;

    const instFolders = (this.data.folders || []).filter(f => f.instituteId === instituteId);
    const validFolderIds = new Set(instFolders.map(f => f.id));
    const instContents = (this.data.masterContents || []).filter(mc => mc.instituteId === instituteId);
    const instAssignments = (this.data.assignments || []).filter(a => a.instituteId === instituteId);
    const instProgress = (this.data.studentProgress || []).filter(p => p.instituteId === instituteId);

    if (instFolders.length > 0) {
      try {
        const rows = instFolders.map(f => this.serializeFolderRow(f));
        const { error } = await client.from('institute_folders').upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        if (error) console.warn('[InstituteStore] flush folders warning:', error.message);
      } catch (e: any) {
        console.warn('[InstituteStore] flush folders error:', e?.message || e);
      }
    }

    if (instContents.length > 0) {
      try {
        const rows = instContents.map(mc => this.serializeMasterContentRow(mc, validFolderIds));
        const { error } = await client
          .from('institute_master_contents')
          .upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        if (error) {
          console.warn('[InstituteStore] flush masterContents warning:', error.message);
        }
      } catch (e: any) {
        console.warn('[InstituteStore] flush masterContents error:', e?.message || e);
      }
    }

    if (instAssignments.length > 0) {
      try {
        const rows = instAssignments.map(a => this.serializeAssignmentRow(a));
        const { error } = await client
          .from('institute_assignments')
          .upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
        if (error) {
          console.warn('[InstituteStore] flush assignments warning:', error.message);
        }
      } catch (e: any) {
        console.warn('[InstituteStore] flush assignments error:', e?.message || e);
      }
    }

    if (instProgress.length > 0) {
      try {
        const { fullRows, baseRows } = this.serializeStudentProgressRows(instProgress);
        const { error: progErr } = await client
          .from('institute_student_progress')
          .upsert(sanitizeForPostgres(fullRows), { onConflict: 'id' });
        if (progErr && this.isMissingTableOrColumnError(progErr)) {
          await client
            .from('institute_student_progress')
            .upsert(sanitizeForPostgres(baseRows), { onConflict: 'id' });
        } else if (progErr) {
          console.warn('[InstituteStore] flush studentProgress warning:', progErr.message);
        }
      } catch (e: any) {
        console.warn('[InstituteStore] flush studentProgress error:', e?.message || e);
      }
    }

    this.invalidateInstituteScopeCache(instituteId);
  }

  public async refreshLearningMaterialsFromSupabase(instituteId: string): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client || !instituteId) return;

    try {
      const [foldersRes, mcRes, assignRes, progRes] = await Promise.all([
        client.from('institute_folders').select('*').eq('institute_id', instituteId),
        client.from('institute_master_contents').select('*').eq('institute_id', instituteId),
        client.from('institute_assignments').select('*').eq('institute_id', instituteId),
        client.from('institute_student_progress').select('*').eq('institute_id', instituteId)
      ]);

      let changed = false;

      if (!foldersRes.error && Array.isArray(foldersRes.data)) {
        const otherFolders = (this.data.folders || []).filter(f => f.instituteId !== instituteId);
        const cloudFolders = foldersRes.data.map((f: any) => this.mapSupabaseFolderRow(f));
        this.data.folders = [...cloudFolders, ...otherFolders];
        changed = true;
      }

      const instMasterMap = new Map<string, any>();
      if (!mcRes.error && Array.isArray(mcRes.data)) {
        const otherContents = (this.data.masterContents || []).filter(mc => mc.instituteId !== instituteId);
        const cloudContents = mcRes.data.map((mc: any) => {
          const mapped = this.mapSupabaseMasterContentRow(mc);
          instMasterMap.set(mapped.id, mapped);
          return mapped;
        });
        this.data.masterContents = [...cloudContents, ...otherContents];
        changed = true;
      } else {
        for (const mc of this.data.masterContents || []) {
          if (mc.instituteId === instituteId) instMasterMap.set(mc.id, mc);
        }
      }

      if (!assignRes.error && Array.isArray(assignRes.data)) {
        const otherAssignments = (this.data.assignments || []).filter(a => a.instituteId !== instituteId);
        const cloudAssignments = assignRes.data.map((a: any) => this.mapSupabaseAssignmentRow(a, instMasterMap));
        this.data.assignments = [...cloudAssignments, ...otherAssignments];
        changed = true;
      }

      if (!progRes.error && Array.isArray(progRes.data)) {
        const otherProgress = (this.data.studentProgress || []).filter(p => p.instituteId !== instituteId);
        const cloudProgress = progRes.data.map((p: any) => this.mapSupabaseStudentProgressRow(p));
        this.data.studentProgress = [...cloudProgress, ...otherProgress];
        changed = true;
      }

      if (changed) {
        this.writeLocalDiskCache();
      }
    } catch (e: any) {
      console.warn('[InstituteStore] refreshLearningMaterialsFromSupabase warning:', e?.message || e);
    }
  }

  public getAssignments(): InstituteAssignment[] {
    this.reloadIfChanged();
    const list = this.data.assignments || [];
    for (const a of list) {
      if (!Array.isArray(a.batchIds)) a.batchIds = [];
      if (!Array.isArray(a.studentUserIds)) a.studentUserIds = [];
      if (!a.status) {
        a.status = (a as any).published === false ? 'archived' : 'active';
      }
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

  public async deleteNoticeFromCloud(instituteId: string, noticeId: string): Promise<boolean> {
    this.reloadIfChanged();
    const initialLen = (this.data.notices || []).length;
    this.data.notices = (this.data.notices || []).filter(
      n => !(n.id === noticeId && n.instituteId === instituteId)
    );
    const client = this.getSupabaseClient();
    let deletedInCloud = false;
    if (client) {
      try {
        const { data: delRows, error } = await client
          .from('institute_notices')
          .delete()
          .match({ institute_id: instituteId, id: noticeId })
          .select('id');
        if (!error && Array.isArray(delRows) && delRows.length > 0) {
          deletedInCloud = true;
        }
      } catch (_) {}
    }
    if (this.data.notices.length !== initialLen || deletedInCloud) {
      this.writeLocalDiskCache();
      await this.flushCriticalSync().catch(() => false);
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

  public async deleteTimetableEntryFromCloud(instituteId: string, entryId: string): Promise<boolean> {
    this.reloadIfChanged();
    const initialLen = (this.data.timetable || []).length;
    this.data.timetable = (this.data.timetable || []).filter(
      t => !(t.id === entryId && t.instituteId === instituteId)
    );
    const client = this.getSupabaseClient();
    let deletedInCloud = false;
    if (client) {
      try {
        const { data: delRows, error } = await client
          .from('institute_timetable')
          .delete()
          .match({ institute_id: instituteId, id: entryId })
          .select('id');
        if (!error && Array.isArray(delRows) && delRows.length > 0) {
          deletedInCloud = true;
        }
      } catch (_) {}
    }
    if (this.data.timetable.length !== initialLen || deletedInCloud) {
      this.writeLocalDiskCache();
      await this.flushCriticalSync().catch(() => false);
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

    const instId = String(r.id || '');
    const preserved: { whatsappToken?: string; defaultStudentPassword?: string; defaultTeacherPassword?: string } = {
      ...(this.preservedEncryptedSecretsByInstituteId.get(instId) || {})
    };

    const rawFeatureFlags = r.feature_flags || {};
    const rawWaToken = rawFeatureFlags?.parentNotifications?.whatsappByok?.accessToken;
    const waOutcome = tryDecryptSecret(rawWaToken);
    if (!waOutcome.ok && waOutcome.rawEncrypted) {
      preserved.whatsappToken = waOutcome.rawEncrypted;
    } else if (waOutcome.ok) {
      delete preserved.whatsappToken;
    }

    const decryptedFeatureFlags =
      rawWaToken && typeof rawWaToken === 'string'
        ? {
            ...rawFeatureFlags,
            parentNotifications: {
              ...rawFeatureFlags.parentNotifications,
              whatsappByok: {
                ...rawFeatureFlags.parentNotifications.whatsappByok,
                accessToken: waOutcome.value
              }
            }
          }
        : decryptInstituteFeatureFlagsFromStorage(rawFeatureFlags);

    const stuPassOutcome = tryDecryptSecret(r.default_student_password || '');
    if (!stuPassOutcome.ok && stuPassOutcome.rawEncrypted) {
      preserved.defaultStudentPassword = stuPassOutcome.rawEncrypted;
    } else if (stuPassOutcome.ok) {
      delete preserved.defaultStudentPassword;
    }

    const teaPassOutcome = tryDecryptSecret(r.default_teacher_password || '');
    if (!teaPassOutcome.ok && teaPassOutcome.rawEncrypted) {
      preserved.defaultTeacherPassword = teaPassOutcome.rawEncrypted;
    } else if (teaPassOutcome.ok) {
      delete preserved.defaultTeacherPassword;
    }

    if (instId) {
      if (preserved.whatsappToken || preserved.defaultStudentPassword || preserved.defaultTeacherPassword) {
        this.preservedEncryptedSecretsByInstituteId.set(instId, preserved);
      } else {
        this.preservedEncryptedSecretsByInstituteId.delete(instId);
      }
    }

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
      featureFlags: decryptedFeatureFlags,
      defaultStudentPassword: stuPassOutcome.value,
      defaultTeacherPassword: teaPassOutcome.value,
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

    const retentionMs = Date.now() - 365 * 24 * 60 * 60 * 1000;
    return Array.from(byId.values())
      .filter(s => s.status === 'active' || new Date(s.createdAt).getTime() >= retentionMs)
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 5000);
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
      const existingTs = Math.max(
        new Date(existing.manualUpdatedAt || 0).getTime(),
        new Date(existing.timestamp || 0).getTime()
      );
      const incomingTs = Math.max(
        new Date(r.manualUpdatedAt || 0).getTime(),
        new Date(r.timestamp || 0).getTime()
      );
      if (incomingTs >= existingTs) {
        byKey.set(key, r);
      }
    };
    for (const r of cloudRecords || []) addRecord(r);
    for (const r of localRecords || []) addRecord(r);

    return Array.from(byKey.values())
      .sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime())
      .slice(0, 25000);
  }

  private mergeClassroomPosts(
    localPosts: InstituteClassroomPost[],
    cloudPosts: InstituteClassroomPost[],
    validInstituteIds?: Set<string>
  ): InstituteClassroomPost[] {
    const byId = new Map<string, InstituteClassroomPost>();
    const addPost = (p: InstituteClassroomPost) => {
      if (!p || !p.id) return;
      if (this.pendingDeletedInstituteIds.has(p.instituteId)) return;
      if (this.pendingDeletedClassroomPostIds.has(p.id)) return;
      if (validInstituteIds && !validInstituteIds.has(p.instituteId)) return;
      const existing = byId.get(p.id);
      if (!existing) {
        byId.set(p.id, p);
        return;
      }
      const existingUpdated = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      const incomingUpdated = new Date(p.updatedAt || p.createdAt || 0).getTime();
      if (incomingUpdated >= existingUpdated) {
        byId.set(p.id, p);
      }
    };
    for (const p of cloudPosts || []) addPost(p);
    for (const p of localPosts || []) addPost(p);

    return Array.from(byId.values())
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  }

  private mergeClassroomComments(
    localComments: InstituteClassroomComment[],
    cloudComments: InstituteClassroomComment[],
    validInstituteIds?: Set<string>,
    validPostIds?: Set<string>
  ): InstituteClassroomComment[] {
    const byId = new Map<string, InstituteClassroomComment>();
    const addComment = (c: InstituteClassroomComment) => {
      if (!c || !c.id) return;
      if (this.pendingDeletedInstituteIds.has(c.instituteId)) return;
      if (this.pendingDeletedClassroomPostIds.has(c.postId)) return;
      if (this.pendingDeletedClassroomCommentIds.has(c.id)) return;
      if (validInstituteIds && !validInstituteIds.has(c.instituteId)) return;
      if (validPostIds && !validPostIds.has(c.postId)) return;
      if (!byId.has(c.id)) {
        byId.set(c.id, c);
      }
    };
    for (const c of cloudComments || []) addComment(c);
    for (const c of localComments || []) addComment(c);

    return Array.from(byId.values())
      .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
  }

  private isMissingTableOrColumnError(err: any): boolean {
    if (!err) return false;
    const code = String(err.code || '').toUpperCase();
    const msg = String(err.message || '').toLowerCase();
    return (
      code === '42P01' ||
      code === '42703' ||
      code === 'PGRST204' ||
      code === 'PGRST205' ||
      msg.includes('does not exist') ||
      msg.includes('could not find the table') ||
      msg.includes('could not find the') ||
      msg.includes('schema cache')
    );
  }

  private isMissingClassroomTableError(err: any): boolean {
    return this.isMissingTableOrColumnError(err);
  }

  private mapSupabaseAttendanceSessionRow(r: any): AttendanceSession {
    return {
      id: String(r.id),
      instituteId: String(r.institute_id),
      teacherId: String(r.teacher_id || ''),
      teacherName: String(r.teacher_name || ''),
      batchId: String(r.batch_id || ''),
      batchName: String(r.batch_name || ''),
      subject: String(r.subject || ''),
      status: r.status === 'ended' ? 'ended' : 'active',
      instituteLat: Number(r.institute_lat || 0),
      instituteLng: Number(r.institute_lng || 0),
      allowedRadiusMeters: Number(r.allowed_radius_meters || 100),
      qrRotationIntervalSeconds: Number(r.qr_rotation_interval_seconds || 60),
      secretToken: String(r.secret_token || ''),
      expiresAt: r.expires_at || undefined,
      createdAt: r.created_at || new Date().toISOString(),
      updatedAt: r.updated_at || r.created_at || new Date().toISOString()
    };
  }

  private mapSupabaseAttendanceRecordRow(r: any): AttendanceRecord {
    const decoded = decodeAttendanceManualMeta(r.device_info);
    return {
      id: String(r.id),
      sessionId: String(r.session_id),
      instituteId: String(r.institute_id),
      batchId: String(r.batch_id || ''),
      batchName: r.batch_name || '',
      subject: r.subject || '',
      teacherId: r.teacher_id || '',
      teacherName: r.teacher_name || '',
      studentId: String(r.student_id),
      studentName: String(r.student_name || ''),
      studentLoginId: String(r.student_login_id || ''),
      timestamp: r.recorded_at || r.timestamp || new Date().toISOString(),
      status: (r.status || 'present') as any,
      verificationMethod: (r.verification_method || 'sequential_camera') as any,
      studentLat: Number(r.student_lat || 0),
      studentLng: Number(r.student_lng || 0),
      distanceMeters: Number(r.distance_meters || 0),
      faceVerified: Boolean(r.face_verified),
      faceConfidenceScore: Number(r.face_confidence_score || 0),
      capturedFacePhotoUrl: r.captured_face_photo_url || '',
      deviceInfo: decoded.deviceInfo,
      ipAddress: r.ip_address || '',
      isManualOverride: decoded.isManualOverride || r.verification_method === 'manual_override',
      manualRemark: decoded.manualRemark,
      manualUpdatedById: decoded.manualUpdatedById,
      manualUpdatedByName: decoded.manualUpdatedByName,
      manualUpdatedByRole: decoded.manualUpdatedByRole,
      manualUpdatedAt: decoded.manualUpdatedAt,
      previousStatus: decoded.previousStatus
    };
  }

  private mapSupabaseClassroomPostRow(r: any): InstituteClassroomPost {
    return {
      id: String(r.id),
      instituteId: String(r.institute_id),
      batchId: String(r.batch_id),
      subject: String(r.subject || 'General'),
      postType: (r.post_type || 'material') as any,
      title: String(r.title || ''),
      bodyText: String(r.body_text || ''),
      attachments: Array.isArray(r.attachments) ? r.attachments : [],
      links: Array.isArray(r.links) ? r.links : [],
      dueDate: r.due_date || null,
      isPinned: Boolean(r.is_pinned),
      status: (r.status || 'published') as any,
      createdByUserId: String(r.created_by_user_id || ''),
      createdByName: String(r.created_by_name || ''),
      createdByRole: String(r.created_by_role || 'teacher'),
      createdAt: r.created_at || new Date().toISOString(),
      updatedAt: r.updated_at || r.created_at || new Date().toISOString()
    };
  }

  private mapSupabaseClassroomCommentRow(r: any): InstituteClassroomComment {
    return {
      id: String(r.id),
      instituteId: String(r.institute_id),
      postId: String(r.post_id),
      batchId: String(r.batch_id),
      authorUserId: String(r.author_user_id || ''),
      authorName: String(r.author_name || 'Member'),
      authorRole: String(r.author_role || 'institute_student'),
      body: String(r.body || ''),
      createdAt: r.created_at || new Date().toISOString()
    };
  }

  private mapSupabaseFolderRow(f: any): InstituteFolder {
    return {
      id: String(f.id),
      instituteId: String(f.institute_id),
      name: String(f.name || 'Untitled Folder'),
      subject: f.subject || '',
      topic: f.topic || '',
      parentFolderId: f.parent_folder_id || null,
      createdByUserId: String(f.created_by || f.created_by_user_id || ''),
      createdBy: f.created_by || undefined,
      status: f.status === 'archived' ? 'archived' : 'active',
      createdAt: f.created_at || new Date().toISOString(),
      updatedAt: f.updated_at || f.created_at || new Date().toISOString()
    };
  }

  private mapSupabaseMasterContentRow(mc: any): InstituteMasterContent {
    const payload = mc.payload || mc.content_payload || {};
    return {
      id: String(mc.id),
      instituteId: String(mc.institute_id),
      folderId: mc.folder_id || null,
      title: String(mc.title || ''),
      subject: mc.subject || '',
      topic: mc.topic || '',
      language: mc.language || 'English',
      contentType: mc.content_type || 'note',
      version: Number(mc.version || 1),
      versionHistory: Array.isArray(mc.version_history) ? mc.version_history : [],
      sourceNoteId: mc.source_note_id || null,
      contentPayload: payload,
      payload,
      createdByUserId: String(mc.created_by || mc.created_by_user_id || ''),
      createdByName: mc.created_by_name || '',
      aiGenerationCount: Number(mc.ai_generation_count || 1),
      creditsCharged: Number(mc.credits_charged || 1),
      status: mc.status || 'published',
      createdAt: mc.created_at || new Date().toISOString(),
      updatedAt: mc.updated_at || mc.created_at || new Date().toISOString()
    } as any;
  }

  private mapSupabaseAssignmentRow(a: any, masterMap?: Map<string, any>): InstituteAssignment {
    const mc = masterMap?.get(a.master_content_id);
    const resolvedStatus: 'active' | 'archived' =
      a.status === 'archived' || a.status === 'revoked' || a.published === false
        ? 'archived'
        : 'active';
    const batchIds = Array.isArray(a.batch_ids) ? a.batch_ids : [];
    const studentUserIds = Array.isArray(a.student_user_ids)
      ? a.student_user_ids
      : Array.isArray(a.student_ids)
        ? a.student_ids
        : [];
    return {
      id: String(a.id),
      instituteId: String(a.institute_id),
      masterContentId: String(a.master_content_id),
      masterContentVersion: Number(a.master_content_version || 1),
      contentType: a.content_type || mc?.contentType || 'note',
      title: String(a.title || mc?.title || 'Study Material'),
      targetType: batchIds.length > 0 ? 'batch' : 'student',
      batchIds,
      studentUserIds,
      assignedByUserId: String(a.assigned_by || a.assigned_by_user_id || ''),
      assignedByName: a.assigned_by_name || '',
      instructions: a.instructions || '',
      status: resolvedStatus,
      published: resolvedStatus === 'active',
      dueDate: a.due_date || a.due_at || null,
      createdAt: a.created_at || a.assigned_at || new Date().toISOString()
    };
  }

  private mapSupabaseStudentProgressRow(p: any): InstituteStudentProgress {
    const resolvedCompletion = (p.completion_status || p.status || 'not_started') as
      | 'not_started'
      | 'in_progress'
      | 'completed';
    return {
      id: String(p.id),
      instituteId: String(p.institute_id),
      studentUserId: String(p.student_user_id || p.student_id || ''),
      assignmentId: String(p.assignment_id || ''),
      masterContentId: String(p.master_content_id || ''),
      status: resolvedCompletion,
      completionStatus: resolvedCompletion,
      progressPercent: Number(p.progress_percent || 0),
      personalNotes: p.personal_notes || '',
      addedToWorkspace: Boolean(p.added_to_workspace),
      workspaceNoteId: p.workspace_note_id || undefined,
      attemptsCount: Number(p.attempts_count || 0),
      attemptHistory: Array.isArray(p.attempt_history) ? p.attempt_history : [],
      flashcardMasteredIds: Array.isArray(p.flashcard_mastered_ids) ? p.flashcard_mastered_ids : [],
      learningPathCompletedLessons: Array.isArray(p.learning_path_completed_lessons)
        ? p.learning_path_completed_lessons
        : [],
      xpAwardedTotal: Number(p.xp_awarded_total || 0),
      timeSpentSeconds: Number(p.time_spent_seconds || 0),
      lastAccessedAt: p.last_accessed_at || new Date().toISOString(),
      completedAt: p.completed_at || undefined,
      createdAt: p.created_at || undefined,
      updatedAt: p.updated_at || undefined
    } as any;
  }

  private serializeFolderRow(f: any) {
    return {
      id: String(f.id),
      institute_id: String(f.instituteId),
      name: String(f.name || 'Untitled Folder'),
      subject: f.subject || null,
      parent_folder_id: f.parentFolderId || null,
      created_by: f.createdBy || f.createdByUserId || null,
      created_at: f.createdAt || new Date().toISOString()
    };
  }

  private serializeMasterContentRow(mc: any, validFolderIds: Set<string>) {
    return {
      id: String(mc.id),
      institute_id: String(mc.instituteId),
      folder_id: mc.folderId && validFolderIds.has(mc.folderId) ? mc.folderId : null,
      title: String(mc.title || ''),
      subject: mc.subject || '',
      topic: mc.topic || '',
      language: mc.language || 'English',
      content_type: mc.contentType || 'note',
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
    };
  }

  private serializeAssignmentRow(a: any) {
    return {
      id: String(a.id),
      institute_id: String(a.instituteId),
      master_content_id: String(a.masterContentId || a.id),
      master_content_version: Number(a.masterContentVersion || 1),
      batch_ids: Array.isArray(a.batchIds) ? a.batchIds : [],
      student_user_ids: Array.isArray(a.studentUserIds) ? a.studentUserIds : [],
      due_date: a.dueDate || null,
      instructions: a.instructions || '',
      published: Boolean(a.status !== 'archived' && a.status !== 'revoked' && a.published !== false),
      assigned_by: String(a.assignedByUserId || a.assignedBy || ''),
      assigned_by_name: a.assignedByName || '',
      created_at: a.createdAt || new Date().toISOString()
    };
  }

  private serializeStudentProgressRows(list: any[]) {
    const fullRows = list.map(p => ({
      id: String(p.id),
      institute_id: String(p.instituteId),
      student_user_id: String(p.studentUserId),
      assignment_id: String(p.assignmentId),
      master_content_id: String(p.masterContentId),
      status: p.completionStatus || p.status || 'not_started',
      progress_percent: Number(p.progressPercent || 0),
      personal_notes: p.personalNotes || '',
      added_to_workspace: Boolean(p.addedToWorkspace),
      workspace_note_id: p.workspaceNoteId || null,
      last_accessed_at: p.lastAccessedAt || new Date().toISOString(),
      completed_at: p.completedAt || null,
      created_at: p.createdAt || new Date().toISOString(),
      updated_at: p.updatedAt || new Date().toISOString()
    }));
    const baseRows = list.map(p => ({
      id: String(p.id),
      institute_id: String(p.instituteId),
      student_user_id: String(p.studentUserId),
      assignment_id: String(p.assignmentId),
      master_content_id: String(p.masterContentId),
      status: p.completionStatus || p.status || 'not_started',
      progress_percent: Number(p.progressPercent || 0),
      personal_notes: p.personalNotes || '',
      added_to_workspace: Boolean(p.addedToWorkspace),
      last_accessed_at: p.lastAccessedAt || new Date().toISOString(),
      completed_at: p.completedAt || null
    }));
    return { fullRows, baseRows };
  }

  private mapSupabaseMemberRow(m: any): InstituteMember {
    return {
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
      parentName: m.parent_name || undefined,
      parentEmail: m.parent_email || undefined,
      parentPhone: m.parent_phone || '',
      crmNotes: m.crm_notes || undefined,
      specialization: m.specialization || undefined,
      lastLoginAt: m.last_login_at || undefined,
      lastPortalHeartbeatAt: m.last_portal_heartbeat_at || undefined,
      totalPortalMinutes:
        m.total_portal_minutes !== undefined ? Number(m.total_portal_minutes || 0) : undefined,
      activePortalDays: Array.isArray(m.active_portal_days) ? m.active_portal_days : undefined,
      batchIds: Array.isArray(m.batch_ids) ? m.batch_ids : [],
      folderIds: Array.isArray(m.folder_ids) ? m.folder_ids : [],
      planDurationMonths: m.plan_duration_months || 3,
      mustResetPassword: Boolean(m.must_reset_password),
      createdAt: m.created_at,
      updatedAt: m.updated_at
    };
  }

  private mapSupabaseNoticeRow(n: any): InstituteNotice {
    const bIds = Array.isArray(n.batch_ids)
      ? n.batch_ids
      : Array.isArray(n.target_batch_ids)
        ? n.target_batch_ids
        : [];
    const textVal = n.content || n.description || n.body || '';
    return {
      id: n.id,
      instituteId: n.institute_id,
      title: n.title,
      description: textVal,
      content: textVal,
      body: textVal,
      category: n.category || 'general',
      attachmentLink: n.attachment_link || '',
      targetRole: n.target_role || 'all',
      targetScope: n.target_scope || (bIds.length > 0 ? 'batch' : 'institute'),
      batchIds: bIds,
      targetBatchIds: bIds,
      readByUserIds: Array.isArray(n.read_by_user_ids) ? n.read_by_user_ids : [],
      isPinned: Boolean(n.is_pinned),
      priority: n.priority || 'normal',
      createdByUserId: n.created_by_user_id || '',
      createdByName: n.created_by_name || '',
      createdByRole: n.created_by_role || 'teacher',
      createdAt: n.created_at
    } as any;
  }

  private mapSupabaseTimetableRow(t: any): InstituteTimetableEntry {
    return {
      id: t.id,
      instituteId: t.institute_id,
      batchId: t.batch_id,
      batchName: t.batch_name || '',
      dayOfWeek: t.day_of_week,
      startTime: t.start_time,
      endTime: t.end_time,
      subject: t.subject,
      topicTitle: t.topic_title || t.subject || '',
      teacherUserId: t.teacher_user_id || '',
      teacherName: t.teacher_name || '',
      roomOrLink: t.room || t.room_or_link || '',
      room: t.room || t.room_or_link || '',
      createdAt: t.created_at
    } as any;
  }

  private mapSupabaseExamRow(e: any): any {
    return {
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
    } as any;
  }

  private mapSupabaseWalletTxRow(tx: any): any {
    return {
      id: tx.id,
      instituteId: tx.institute_id,
      type: tx.type,
      amountInr: Number(tx.amount_inr || 0),
      balanceBeforeInr: Number(tx.balance_after_inr || 0) - Number(tx.amount_inr || 0),
      balanceAfterInr: Number(tx.balance_after_inr || 0),
      description: tx.description || '',
      createdAt: tx.created_at
    } as any;
  }

  public invalidateInstituteScopeCache(instituteId?: string): void {
    if (instituteId) {
      this.instituteScopeRefreshedAt.delete(instituteId);
    } else {
      this.instituteScopeRefreshedAt.clear();
    }
  }

  /**
   * Direct database-backed paginated query for wallet transactions so institutes with >500
   * historical records can retrieve every page accurately without silent startup truncation.
   */
  public async queryHistoricalWalletTransactions(
    instituteId: string,
    options?: { page?: number; limit?: number }
  ): Promise<{
    items: InstituteWalletTransaction[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const rawPage = Number(options?.page);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const rawLimit = Number(options?.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(200, Math.floor(rawLimit)) : 50;
    const offset = (page - 1) * limit;

    const client = this.getSupabaseClient();
    if (USE_SUPABASE && client && instituteId) {
      try {
        const { data, count, error } = await client
          .from('institute_wallet_transactions')
          .select('*', { count: 'exact' })
          .eq('institute_id', instituteId)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + limit - 1);

        if (!error && Array.isArray(data)) {
          const items = data.map((tx: any) => this.mapSupabaseWalletTxRow(tx));
          const total = typeof count === 'number' ? count : items.length + offset;
          return {
            items,
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit))
          };
        }

        if (
          error?.code === 'PGRST103' ||
          String(error?.message || '').toLowerCase().includes('range not satisfiable')
        ) {
          const countRes = await client
            .from('institute_wallet_transactions')
            .select('id', { count: 'exact', head: true })
            .eq('institute_id', instituteId);
          const trueCount = typeof countRes?.count === 'number' ? countRes.count : 0;
          return {
            items: [],
            total: trueCount,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(trueCount / limit))
          };
        }
      } catch (err: any) {
        console.warn('[InstituteStore] queryHistoricalWalletTransactions fallback:', err?.message || err);
      }
    }

    const all = this.getWalletTransactions()
      .filter(t => t.instituteId === instituteId)
      .sort((a, b) => {
        const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        return diff !== 0 ? diff : String(b.id || '').localeCompare(String(a.id || ''));
      });
    const total = all.length;
    return {
      items: all.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  }

  /**
   * Direct database-backed paginated query for exam attempts so historical assessments beyond
   * cold-start caps remain queryable by examId or studentUserId.
   */
  public async queryHistoricalExamAttempts(
    instituteId: string,
    options?: { examId?: string; studentUserId?: string; page?: number; limit?: number }
  ): Promise<{
    items: InstituteExamAttempt[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const rawPage = Number(options?.page);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const rawLimit = Number(options?.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(200, Math.floor(rawLimit)) : 50;
    const offset = (page - 1) * limit;

    const client = this.getSupabaseClient();
    if (USE_SUPABASE && client && instituteId) {
      try {
        let query = client
          .from('institute_exam_attempts')
          .select('*', { count: 'exact' })
          .eq('institute_id', instituteId);

        if (options?.examId) {
          query = query.eq('exam_id', options.examId);
        }
        if (options?.studentUserId) {
          query = query.eq('student_user_id', options.studentUserId);
        }

        const { data, count, error } = await query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + limit - 1);

        if (!error && Array.isArray(data)) {
          const items = data.map((att: any) => deserializeAttemptFromSupabaseRow(att));
          const total = typeof count === 'number' ? count : items.length + offset;
          return {
            items,
            total,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(total / limit))
          };
        }

        if (
          error?.code === 'PGRST103' ||
          String(error?.message || '').toLowerCase().includes('range not satisfiable')
        ) {
          let countQuery = client
            .from('institute_exam_attempts')
            .select('id', { count: 'exact', head: true })
            .eq('institute_id', instituteId);
          if (options?.examId) {
            countQuery = countQuery.eq('exam_id', options.examId);
          }
          if (options?.studentUserId) {
            countQuery = countQuery.eq('student_user_id', options.studentUserId);
          }
          const countRes = await countQuery;
          const trueCount = typeof countRes?.count === 'number' ? countRes.count : 0;
          return {
            items: [],
            total: trueCount,
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(trueCount / limit))
          };
        }
      } catch (err: any) {
        console.warn('[InstituteStore] queryHistoricalExamAttempts fallback:', err?.message || err);
      }
    }

    const all = this.getExamAttempts()
      .filter(a => {
        if (a.instituteId !== instituteId) return false;
        if (options?.examId && a.examId !== options.examId) return false;
        if (options?.studentUserId && a.studentUserId !== options.studentUserId) return false;
        return true;
      })
      .sort((a, b) => {
        const diff =
          new Date(b.submittedAt || b.admittedAt || 0).getTime() -
          new Date(a.submittedAt || a.admittedAt || 0).getTime();
        return diff !== 0 ? diff : String(b.id || '').localeCompare(String(a.id || ''));
      });
    const total = all.length;
    return {
      items: all.slice(offset, offset + limit),
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  }

  /**
   * High-scale tenant-scoped cloud refresh: fetches indexed rows strictly for one `instituteId`
   * using a short TTL (default 5s) instead of pulling all tenants globally on every request.
   */
  public async refreshInstituteScopeFromSupabase(
    instituteId: string,
    options?: { force?: boolean; ttlMs?: number }
  ): Promise<boolean> {
    if (!USE_SUPABASE || !instituteId || this.pendingDeletedInstituteIds.has(instituteId)) {
      return false;
    }
    const client = this.getSupabaseClient();
    if (!client) return false;

    const ttlMs = options?.ttlMs ?? 5_000;
    const lastTs = this.instituteScopeRefreshedAt.get(instituteId) || 0;
    if (!options?.force && Date.now() - lastTs < ttlMs) {
      return false;
    }

    try {
      const [
        instRes,
        batchesRes,
        membersRes,
        foldersRes,
        mcRes,
        assignRes,
        progRes,
        noticesRes,
        ttRes,
        examsRes,
        attemptsRes,
        txRes
      ] = await Promise.all([
        client.from('institutes').select('*').eq('id', instituteId),
        client.from('institute_batches').select('*').eq('institute_id', instituteId),
        client.from('institute_members').select('*').eq('institute_id', instituteId),
        client.from('institute_folders').select('*').eq('institute_id', instituteId),
        client.from('institute_master_contents').select('*').eq('institute_id', instituteId),
        client.from('institute_assignments').select('*').eq('institute_id', instituteId),
        client
          .from('institute_student_progress')
          .select('*')
          .eq('institute_id', instituteId)
          .order('last_accessed_at', { ascending: false })
          .limit(2000),
        client
          .from('institute_notices')
          .select('*')
          .eq('institute_id', instituteId)
          .order('created_at', { ascending: false })
          .limit(500),
        client.from('institute_timetable').select('*').eq('institute_id', instituteId),
        client.from('institute_scheduled_exams').select('*').eq('institute_id', instituteId),
        client
          .from('institute_exam_attempts')
          .select('*')
          .eq('institute_id', instituteId)
          .order('created_at', { ascending: false })
          .limit(2000),
        client
          .from('institute_wallet_transactions')
          .select('*')
          .eq('institute_id', instituteId)
          .order('created_at', { ascending: false })
          .limit(500)
      ]);

      let changed = false;

      if (!instRes.error && Array.isArray(instRes.data) && instRes.data.length > 0) {
        const mappedInst = this.mapSupabaseInstituteRow(instRes.data[0]);
        const others = (this.data.institutes || []).filter(i => i.id !== instituteId);
        this.data.institutes = [mappedInst, ...others];
        changed = true;
      }

      if (!batchesRes.error && Array.isArray(batchesRes.data)) {
        const cloudBatches = batchesRes.data
          .filter((b: any) => !this.pendingDeletedBatchIds.has(b.id))
          .map((b: any) => this.mapSupabaseBatchRow(b));
        const otherBatches = (this.data.batches || []).filter(b => b.instituteId !== instituteId);
        this.data.batches = [...cloudBatches, ...otherBatches];
        changed = true;
      }

      if (!membersRes.error && Array.isArray(membersRes.data)) {
        const existingById = new Map(
          (this.data.members || [])
            .filter(m => m.instituteId === instituteId)
            .map(m => [m.id, m])
        );
        const cloudMembers = membersRes.data.map((row: any) => {
          const mapped = this.mapSupabaseMemberRow(row);
          const prev = existingById.get(mapped.id);
          if (prev) {
            return {
              ...mapped,
              registeredFacePhoto: prev.registeredFacePhoto,
              faceEnrolledAt: prev.faceEnrolledAt,
              faceEnrolled: prev.faceEnrolled
            };
          }
          return mapped;
        });
        const otherMembers = (this.data.members || []).filter(m => m.instituteId !== instituteId);
        this.data.members = [...cloudMembers, ...otherMembers];
        changed = true;
      }

      if (!foldersRes.error && Array.isArray(foldersRes.data)) {
        const cloudFolders = foldersRes.data.map((f: any) => this.mapSupabaseFolderRow(f));
        const otherFolders = (this.data.folders || []).filter(f => f.instituteId !== instituteId);
        this.data.folders = [...cloudFolders, ...otherFolders];
        changed = true;
      }

      const instMasterMap = new Map<string, any>();
      if (!mcRes.error && Array.isArray(mcRes.data)) {
        const cloudContents = mcRes.data.map((mc: any) => {
          const mapped = this.mapSupabaseMasterContentRow(mc);
          instMasterMap.set(mapped.id, mapped);
          return mapped;
        });
        const otherContents = (this.data.masterContents || []).filter(mc => mc.instituteId !== instituteId);
        this.data.masterContents = [...cloudContents, ...otherContents];
        changed = true;
      } else {
        for (const mc of this.data.masterContents || []) {
          if (mc.instituteId === instituteId) instMasterMap.set(mc.id, mc);
        }
      }

      if (!assignRes.error && Array.isArray(assignRes.data)) {
        const cloudAssigns = assignRes.data.map((a: any) =>
          this.mapSupabaseAssignmentRow(a, instMasterMap)
        );
        const otherAssigns = (this.data.assignments || []).filter(a => a.instituteId !== instituteId);
        this.data.assignments = [...cloudAssigns, ...otherAssigns];
        changed = true;
      }

      if (!progRes.error && Array.isArray(progRes.data)) {
        const cloudProgress = progRes.data.map((p: any) => this.mapSupabaseStudentProgressRow(p));
        const otherProgress = (this.data.studentProgress || []).filter(p => p.instituteId !== instituteId);
        this.data.studentProgress = [...cloudProgress, ...otherProgress];
        changed = true;
      }

      if (!noticesRes.error && Array.isArray(noticesRes.data)) {
        const cloudNotices = noticesRes.data.map((n: any) => this.mapSupabaseNoticeRow(n));
        const otherNotices = (this.data.notices || []).filter(n => n.instituteId !== instituteId);
        this.data.notices = [...cloudNotices, ...otherNotices];
        changed = true;
      }

      if (!ttRes.error && Array.isArray(ttRes.data)) {
        const cloudTt = ttRes.data.map((t: any) => this.mapSupabaseTimetableRow(t));
        const otherTt = (this.data.timetable || []).filter(t => t.instituteId !== instituteId);
        this.data.timetable = [...cloudTt, ...otherTt];
        changed = true;
      }

      const scopedExams = !examsRes.error && Array.isArray(examsRes.data)
        ? examsRes.data.map((e: any) => this.mapSupabaseExamRow(e))
        : [];
      const scopedAttempts = !attemptsRes.error && Array.isArray(attemptsRes.data)
        ? attemptsRes.data.map((att: any) => deserializeAttemptFromSupabaseRow(att))
        : [];
      if (scopedExams.length > 0 || scopedAttempts.length > 0) {
        this.mergeExamReportsArchive({ exams: scopedExams, attempts: scopedAttempts });
        changed = true;
      }

      if (!txRes.error && Array.isArray(txRes.data)) {
        const cloudTx = txRes.data.map((tx: any) => this.mapSupabaseWalletTxRow(tx));
        const otherTx = (this.data.walletTransactions || []).filter(w => w.instituteId !== instituteId);
        this.data.walletTransactions = [...cloudTx, ...otherTx];
        changed = true;
      }

      if (changed) {
        this.reconcileBatchesAfterHydrate();
        this.writeLocalDiskCache();
      }
      this.instituteScopeRefreshedAt.set(instituteId, Date.now());
      return changed;
    } catch (e: any) {
      console.warn('[InstituteStore] refreshInstituteScopeFromSupabase warning:', e?.message || e);
      return false;
    }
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
        } else if (row.key === 'institute_classroom_state') {
          const posts = Array.isArray(parsed.classroomPosts) ? parsed.classroomPosts : [];
          const comments = Array.isArray(parsed.classroomComments) ? parsed.classroomComments : [];
          this.data.classroomPosts = this.mergeClassroomPosts(
            this.data.classroomPosts || [],
            posts,
            validInstituteIds
          );
          const validPostIds = new Set((this.data.classroomPosts || []).map(p => p.id));
          this.data.classroomComments = this.mergeClassroomComments(
            this.data.classroomComments || [],
            comments,
            validInstituteIds,
            validPostIds
          );
        } else if (row.key === 'institute_notification_logs') {
          const logs = Array.isArray(parsed.logs) ? parsed.logs : Array.isArray(parsed) ? parsed : [];
          this.data.notificationLogs = this.mergeNotificationLogs(
            this.data.notificationLogs || [],
            logs,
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
        client.from('institute_student_progress').select('*').order('last_accessed_at', { ascending: false }).limit(2000),
        client.from('institute_scheduled_exams').select('*'),
        client.from('institute_exam_attempts').select('*').order('created_at', { ascending: false }).limit(2000),
        client.from('institute_notices').select('*').order('created_at', { ascending: false }).limit(2000),
        client.from('institute_timetable').select('*').order('created_at', { ascending: false }).limit(2000),
        client.from('institute_wallet_transactions').select('*').order('created_at', { ascending: false }).limit(2000),
        client.from('system_configs').select('*').in('key', [
          'institute_system_settings',
          'institute_face_profiles',
          'institute_attendance_state',
          'institute_classroom_state',
          'institute_member_crm_meta',
          'institute_exam_reports_archive',
          'institute_notification_logs'
        ])
      ]);

      this.applyHydratedSystemConfigs(sysConfigRes?.data);

      this.data.institutes = instRows.map((r: any) => this.mapSupabaseInstituteRow(r));

      if (Array.isArray(batchesRes.data)) {
        this.data.batches = batchesRes.data
          .filter((b: any) => !this.pendingDeletedBatchIds.has(b.id) && !this.pendingDeletedInstituteIds.has(b.institute_id))
          .map((b: any) => this.mapSupabaseBatchRow(b));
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
          parentName: m.parent_name || undefined,
          parentEmail: m.parent_email || undefined,
          parentPhone: m.parent_phone || '',
          crmNotes: m.crm_notes || undefined,
          specialization: m.specialization || undefined,
          lastLoginAt: m.last_login_at || undefined,
          lastPortalHeartbeatAt: m.last_portal_heartbeat_at || undefined,
          totalPortalMinutes: m.total_portal_minutes !== undefined ? Number(m.total_portal_minutes || 0) : undefined,
          activePortalDays: Array.isArray(m.active_portal_days) ? m.active_portal_days : undefined,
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
        this.data.folders = foldersRes.data.map((f: any) => this.mapSupabaseFolderRow(f));
      }

      const masterContentMap = new Map<string, any>();
      if (Array.isArray(mcRes.data)) {
        this.data.masterContents = mcRes.data.map((mc: any) => {
          const mapped = this.mapSupabaseMasterContentRow(mc);
          masterContentMap.set(mapped.id, mapped);
          return mapped;
        });
      } else {
        for (const mc of this.data.masterContents || []) {
          masterContentMap.set(mc.id, mc);
        }
      }

      if (Array.isArray(assignRes.data)) {
        this.data.assignments = assignRes.data.map((a: any) =>
          this.mapSupabaseAssignmentRow(a, masterContentMap)
        );
      }

      if (Array.isArray(progRes.data)) {
        this.data.studentProgress = progRes.data.map((p: any) =>
          this.mapSupabaseStudentProgressRow(p)
        );
      }

      if (Array.isArray(examsRes.data)) {
        this.data.exams = examsRes.data.map((e: any) => this.mapSupabaseExamRow(e));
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
          const textVal = n.content || n.description || n.body || '';
          return {
            id: n.id,
            instituteId: n.institute_id,
            title: n.title,
            description: textVal,
            content: textVal,
            body: textVal,
            category: n.category || 'general',
            attachmentLink: n.attachment_link || '',
            targetRole: n.target_role || 'all',
            targetScope: n.target_scope || (bIds.length > 0 ? 'batch' : 'institute'),
            batchIds: bIds,
            targetBatchIds: bIds,
            readByUserIds: Array.isArray(n.read_by_user_ids) ? n.read_by_user_ids : [],
            isPinned: Boolean(n.is_pinned),
            priority: n.priority || 'normal',
            createdByUserId: n.created_by_user_id || '',
            createdByName: n.created_by_name || '',
            createdByRole: n.created_by_role || 'teacher',
            createdAt: n.created_at
          } as any;
        });
      }

      if (Array.isArray(ttRes.data)) {
        this.data.timetable = ttRes.data.map((t: any) => ({
          id: t.id,
          instituteId: t.institute_id,
          batchId: t.batch_id,
          batchName: t.batch_name || '',
          dayOfWeek: t.day_of_week,
          startTime: t.start_time,
          endTime: t.end_time,
          subject: t.subject,
          topicTitle: t.topic_title || t.subject || '',
          teacherUserId: t.teacher_user_id || '',
          teacherName: t.teacher_name || '',
          roomOrLink: t.room || t.room_or_link || '',
          room: t.room || t.room_or_link || '',
          createdAt: t.created_at
        } as any));
      }

      if (Array.isArray(txRes.data)) {
        this.data.walletTransactions = txRes.data.map((tx: any) => this.mapSupabaseWalletTxRow(tx));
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
      await Promise.all([
        this.refreshAttendanceAndFacesFromSupabase().catch(() => {}),
        this.refreshClassroomFromSupabase().catch(() => {})
      ]);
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
          'institute_classroom_state',
          'institute_member_crm_meta',
          'institute_exam_reports_archive',
          'institute_notification_logs'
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
          .filter((b: any) => dbInstIds.has(b.institute_id) && !this.pendingDeletedBatchIds.has(b.id))
          .map((b: any) => this.mapSupabaseBatchRow(b));
      } else {
        this.data.batches = (this.data.batches || []).filter(b => dbInstIds.has(b.instituteId) && !this.pendingDeletedBatchIds.has(b.id));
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
      this.data.classroomPosts = (this.data.classroomPosts || []).filter(p => dbInstIds.has(p.instituteId));
      this.data.classroomComments = (this.data.classroomComments || []).filter(c => dbInstIds.has(c.instituteId));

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
   * Lightweight Supabase refresh specifically for live attendance sessions,
   * attendance records (calendar), and enrolled student Face IDs across serverless instances.
   * Uses dedicated SQL tables when migrated, with automatic fallback/carry-over from system_configs.
   */
  public async refreshAttendanceAndFacesFromSupabase(): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;
    try {
      const [sessRes, recRes, faceRes] = await Promise.all([
        client.from('institute_attendance_sessions').select('*'),
        client.from('institute_attendance_records').select('*'),
        client.from('institute_face_profiles').select('*')
      ]);

      const relMissing =
        this.isMissingTableOrColumnError(sessRes.error) ||
        this.isMissingTableOrColumnError(recRes.error) ||
        this.isMissingTableOrColumnError(faceRes.error);

      if (!relMissing && !sessRes.error && !recRes.error && !faceRes.error) {
        const cloudSessions = (sessRes.data || []).map((r: any) => this.mapSupabaseAttendanceSessionRow(r));
        const cloudRecords = (recRes.data || []).map((r: any) => this.mapSupabaseAttendanceRecordRow(r));
        const cloudFaces = Array.isArray(faceRes.data) ? faceRes.data : [];

        if (cloudSessions.length > 0 || cloudRecords.length > 0 || cloudFaces.length > 0) {
          this.data.attendanceSessions = this.mergeAttendanceSessions(
            this.data.attendanceSessions || [],
            cloudSessions
          );
          this.data.attendanceRecords = this.mergeAttendanceRecords(
            this.data.attendanceRecords || [],
            cloudRecords
          );

          const faceByMemberId = new Map<string, any>();
          const faceByUserId = new Map<string, any>();
          for (const f of cloudFaces) {
            if (!f?.registered_face_photo) continue;
            faceByMemberId.set(String(f.member_id), f);
            if (f.user_id) faceByUserId.set(String(f.user_id), f);
          }
          for (const m of (this.data.members || [])) {
            if (this.pendingResetFaceMemberIds.has(m.id)) continue;
            const profile = faceByMemberId.get(m.id) || faceByUserId.get(m.userId);
            if (profile?.registered_face_photo) {
              m.registeredFacePhoto = profile.registered_face_photo;
              m.faceEnrolled = true;
              m.faceEnrolledAt = profile.face_enrolled_at || m.faceEnrolledAt;
            }
          }
          this.writeLocalDiskCache();
          return;
        }
      }

      // Fallback / pre-migration carry-over via system_configs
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
   * attendance records (calendar), and enrolled student Face IDs.
   * Writes to dedicated SQL tables when migrated, with seamless system_configs fallback.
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
          let cloudSessions: AttendanceSession[] = [];
          let cloudRecords: AttendanceRecord[] = [];
          let cloudFaceProfiles: Record<string, any> = {};
          let useSystemConfigFallback = false;

          // 1. Read existing cloud state from dedicated relational tables first
          const [sessRes, recRes, faceRes] = await Promise.all([
            client.from('institute_attendance_sessions').select('*'),
            client.from('institute_attendance_records').select('*'),
            client.from('institute_face_profiles').select('*')
          ]);

          const relMissing =
            this.isMissingTableOrColumnError(sessRes.error) ||
            this.isMissingTableOrColumnError(recRes.error) ||
            this.isMissingTableOrColumnError(faceRes.error);

          if (relMissing) {
            useSystemConfigFallback = true;
            const { data: existingRows, error: readErr } = await client
              .from('system_configs')
              .select('key, value')
              .in('key', ['institute_attendance_state', 'institute_face_profiles']);
            if (readErr) throw readErr;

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
          } else {
            if (sessRes.error) throw sessRes.error;
            if (recRes.error) throw recRes.error;
            if (faceRes.error) throw faceRes.error;

            cloudSessions = (sessRes.data || []).map((r: any) => this.mapSupabaseAttendanceSessionRow(r));
            cloudRecords = (recRes.data || []).map((r: any) => this.mapSupabaseAttendanceRecordRow(r));
            for (const f of (faceRes.data || [])) {
              if (!f?.member_id || !f?.registered_face_photo) continue;
              cloudFaceProfiles[String(f.member_id)] = {
                userId: String(f.user_id || ''),
                registeredFacePhoto: f.registered_face_photo,
                faceEnrolled: Boolean(f.face_enrolled !== false),
                faceEnrolledAt: f.face_enrolled_at
              };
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

          const memberInstById = new Map<string, string>();
          for (const m of (this.data.members || [])) {
            memberInstById.set(m.id, m.instituteId);
          }

          const mergedFaceProfiles: Record<string, { instituteId?: string; userId: string; registeredFacePhoto: string; faceEnrolled: boolean; faceEnrolledAt?: string }> = {};
          for (const [memberId, profile] of Object.entries(cloudFaceProfiles)) {
            if (
              !profile?.registeredFacePhoto ||
              this.pendingResetFaceMemberIds.has(memberId) ||
              deletedMemberIds.has(memberId)
            ) {
              continue;
            }
            mergedFaceProfiles[memberId] = {
              instituteId: memberInstById.get(memberId),
              userId: profile.userId,
              registeredFacePhoto: profile.registeredFacePhoto,
              faceEnrolled: true,
              faceEnrolledAt: profile.faceEnrolledAt
            };
          }
          for (const m of (this.data.members || [])) {
            if (
              m.status !== 'deleted' &&
              !this.pendingDeletedInstituteIds.has(m.instituteId) &&
              !this.pendingResetFaceMemberIds.has(m.id) &&
              m.registeredFacePhoto
            ) {
              mergedFaceProfiles[m.id] = {
                instituteId: m.instituteId,
                userId: m.userId,
                registeredFacePhoto: m.registeredFacePhoto,
                faceEnrolled: true,
                faceEnrolledAt: m.faceEnrolledAt
              };
            }
          }

          const nowSyncIso = new Date().toISOString();

          if (!useSystemConfigFallback) {
            if (this.pendingResetFaceMemberIds.size > 0) {
              const resetIds = Array.from(this.pendingResetFaceMemberIds);
              await client
                .from('institute_face_profiles')
                .delete()
                .in('member_id', resetIds);

              // Also prune from legacy system_configs['institute_face_profiles'] so reset faces never resurrect
              try {
                const { data: legacyFaceRow } = await client
                  .from('system_configs')
                  .select('value')
                  .eq('key', 'institute_face_profiles')
                  .maybeSingle();
                if (legacyFaceRow?.value) {
                  const parsedLegacy =
                    typeof legacyFaceRow.value === 'string'
                      ? JSON.parse(legacyFaceRow.value)
                      : legacyFaceRow.value;
                  if (parsedLegacy && typeof parsedLegacy === 'object') {
                    let changed = false;
                    for (const rid of resetIds) {
                      if (rid in parsedLegacy) {
                        delete parsedLegacy[rid];
                        changed = true;
                      }
                    }
                    if (changed) {
                      await client.from('system_configs').upsert(
                        [
                          {
                            key: 'institute_face_profiles',
                            value: JSON.stringify(parsedLegacy),
                            updated_at: nowSyncIso
                          }
                        ],
                        { onConflict: 'key' }
                      );
                    }
                  }
                }
              } catch (_) {}
            }

            if (mergedSessions.length > 0) {
              const sessRows = mergedSessions.map(s => ({
                id: String(s.id),
                institute_id: String(s.instituteId),
                teacher_id: String(s.teacherId || ''),
                teacher_name: String(s.teacherName || ''),
                batch_id: String(s.batchId || ''),
                batch_name: String(s.batchName || ''),
                subject: String(s.subject || ''),
                status: s.status === 'ended' ? 'ended' : 'active',
                institute_lat: Number(s.instituteLat || 0),
                institute_lng: Number(s.instituteLng || 0),
                allowed_radius_meters: Math.round(Number(s.allowedRadiusMeters || 100)),
                qr_rotation_interval_seconds: Math.round(Number(s.qrRotationIntervalSeconds || 60)),
                secret_token: String(s.secretToken || ''),
                expires_at: s.expiresAt || null,
                created_at: s.createdAt || nowSyncIso,
                updated_at: s.updatedAt || nowSyncIso
              }));
              const { error: upSessErr } = await client
                .from('institute_attendance_sessions')
                .upsert(sanitizeForPostgres(sessRows), { onConflict: 'id' });
              if (upSessErr) {
                if (this.isMissingTableOrColumnError(upSessErr)) {
                  useSystemConfigFallback = true;
                } else {
                  throw upSessErr;
                }
              }
            }

            if (!useSystemConfigFallback && mergedRecords.length > 0) {
              const recRows = mergedRecords.map(r => ({
                id: String(r.id),
                session_id: String(r.sessionId),
                institute_id: String(r.instituteId),
                batch_id: String(r.batchId || ''),
                batch_name: String(r.batchName || ''),
                subject: String(r.subject || ''),
                teacher_id: String(r.teacherId || ''),
                teacher_name: String(r.teacherName || ''),
                student_id: String(r.studentId),
                student_name: String(r.studentName || ''),
                student_login_id: String(r.studentLoginId || ''),
                recorded_at: r.timestamp || nowSyncIso,
                status: r.status || 'present',
                verification_method: r.verificationMethod || 'sequential_camera',
                student_lat: Number(r.studentLat || 0),
                student_lng: Number(r.studentLng || 0),
                distance_meters: Number(r.distanceMeters || 0),
                face_verified: Boolean(r.faceVerified),
                face_confidence_score: Number(r.faceConfidenceScore || 0),
                captured_face_photo_url: String(r.capturedFacePhotoUrl || ''),
                device_info: encodeAttendanceDeviceInfo(r),
                ip_address: String(r.ipAddress || '')
              }));
              const { error: upRecErr } = await client
                .from('institute_attendance_records')
                .upsert(sanitizeForPostgres(recRows), { onConflict: 'id' });
              if (upRecErr) {
                if (this.isMissingTableOrColumnError(upRecErr)) {
                  useSystemConfigFallback = true;
                } else {
                  throw upRecErr;
                }
              }
            }

            if (!useSystemConfigFallback) {
              const faceRows = Object.entries(mergedFaceProfiles)
                .filter(([, p]) => Boolean(p.instituteId && p.registeredFacePhoto))
                .map(([memberId, p]) => ({
                  member_id: memberId,
                  institute_id: String(p.instituteId),
                  user_id: String(p.userId || ''),
                  registered_face_photo: p.registeredFacePhoto,
                  face_enrolled: true,
                  face_enrolled_at: p.faceEnrolledAt || nowSyncIso,
                  updated_at: nowSyncIso
                }));
              if (faceRows.length > 0) {
                const { error: upFaceErr } = await client
                  .from('institute_face_profiles')
                  .upsert(sanitizeForPostgres(faceRows), { onConflict: 'member_id' });
                if (upFaceErr) {
                  if (this.isMissingTableOrColumnError(upFaceErr)) {
                    useSystemConfigFallback = true;
                  } else {
                    throw upFaceErr;
                  }
                }
              }
            }
          }

          if (useSystemConfigFallback) {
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
          }

          this.pendingResetFaceMemberIds.clear();
          this.writeLocalDiskCache();
          this.invalidateInstituteScopeCache();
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

          // Best-effort relational sync of CRM columns on institute_members (once master SQL is applied)
          try {
            const activeMembers = (this.data.members || []).filter(
              m => m.status !== 'deleted' && !this.pendingDeletedInstituteIds.has(m.instituteId) && !m.id.startsWith('mem-admin-')
            );
            if (activeMembers.length > 0) {
              const memberCrmRows = activeMembers.map(m => {
                const meta = merged[m.id] || {};
                return {
                  id: String(m.id),
                  institute_id: String(m.instituteId),
                  user_id: String(m.userId),
                  role: m.role || 'institute_student',
                  status: m.status || 'active',
                  login_id: String(m.loginId || ''),
                  full_name: String(m.name || 'Member'),
                  email: String(m.email || ''),
                  phone: meta.phone ?? m.phone ?? '',
                  parent_name: meta.parentName ?? m.parentName ?? '',
                  parent_email: meta.parentEmail ?? m.parentEmail ?? '',
                  parent_phone: meta.parentPhone ?? m.parentPhone ?? '',
                  crm_notes: meta.crmNotes ?? m.crmNotes ?? '',
                  specialization: meta.specialization ?? m.specialization ?? '',
                  last_login_at: meta.lastLoginAt || m.lastLoginAt || null,
                  last_portal_heartbeat_at: meta.lastPortalHeartbeatAt || m.lastPortalHeartbeatAt || null,
                  total_portal_minutes: Number(meta.totalPortalMinutes ?? m.totalPortalMinutes ?? 0),
                  active_portal_days: Array.isArray(meta.activePortalDays) ? meta.activePortalDays : (m.activePortalDays || []),
                  updated_at: new Date().toISOString()
                };
              });
              await client
                .from('institute_members')
                .upsert(sanitizeForPostgres(memberCrmRows), { onConflict: 'id' });
            }
          } catch (_) {}

          this.writeLocalDiskCache();
          this.invalidateInstituteScopeCache();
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
          this.invalidateInstituteScopeCache();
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

  // ==========================================================================
  // CLASSROOM POSTS & DOUBT COMMENTS (Dual Relational + Serverless Fallback)
  // ==========================================================================

  public getClassroomPosts(): InstituteClassroomPost[] {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomPosts)) {
      this.data.classroomPosts = [];
    }
    return this.data.classroomPosts;
  }

  public setClassroomPosts(list: InstituteClassroomPost[]): void {
    this.data.classroomPosts = Array.isArray(list) ? list : [];
    this.writeLocalDiskCache();
  }

  public getClassroomComments(): InstituteClassroomComment[] {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomComments)) {
      this.data.classroomComments = [];
    }
    return this.data.classroomComments;
  }

  public setClassroomComments(list: InstituteClassroomComment[]): void {
    this.data.classroomComments = Array.isArray(list) ? list : [];
    this.writeLocalDiskCache();
  }

  public upsertClassroomPost(post: InstituteClassroomPost): InstituteClassroomPost {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomPosts)) {
      this.data.classroomPosts = [];
    }
    this.pendingDeletedClassroomPostIds.delete(post.id);
    const idx = this.data.classroomPosts.findIndex(p => p.id === post.id);
    if (idx >= 0) {
      this.data.classroomPosts[idx] = post;
    } else {
      this.data.classroomPosts.unshift(post);
    }
    this.writeLocalDiskCache();
    return post;
  }

  public deleteClassroomPost(instituteId: string, postId: string): InstituteClassroomPost | null {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomPosts)) return null;
    const target = this.data.classroomPosts.find(p => p.id === postId && p.instituteId === instituteId);
    if (!target) return null;
    this.pendingDeletedClassroomPostIds.add(postId);
    this.data.classroomPosts = this.data.classroomPosts.filter(p => !(p.id === postId && p.instituteId === instituteId));
    if (Array.isArray(this.data.classroomComments)) {
      for (const c of this.data.classroomComments) {
        if (c.postId === postId && c.instituteId === instituteId) {
          this.pendingDeletedClassroomCommentIds.add(c.id);
        }
      }
      this.data.classroomComments = this.data.classroomComments.filter(
        c => !(c.postId === postId && c.instituteId === instituteId)
      );
    }
    this.writeLocalDiskCache();
    return target;
  }

  public addClassroomComment(comment: InstituteClassroomComment): InstituteClassroomComment {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomComments)) {
      this.data.classroomComments = [];
    }
    this.pendingDeletedClassroomCommentIds.delete(comment.id);
    this.data.classroomComments.push(comment);
    this.writeLocalDiskCache();
    return comment;
  }

  public deleteClassroomComment(instituteId: string, commentId: string): boolean {
    this.reloadIfChanged();
    if (!Array.isArray(this.data.classroomComments)) return false;
    const idx = this.data.classroomComments.findIndex(c => c.id === commentId && c.instituteId === instituteId);
    if (idx === -1) return false;
    this.pendingDeletedClassroomCommentIds.add(commentId);
    this.data.classroomComments.splice(idx, 1);
    this.writeLocalDiskCache();
    return true;
  }

  public async refreshClassroomFromSupabase(instituteId?: string): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;

    try {
      let postsQuery = client.from('institute_classroom_posts').select('*');
      let commentsQuery = client.from('institute_classroom_comments').select('*');
      if (instituteId) {
        postsQuery = postsQuery.eq('institute_id', instituteId);
        commentsQuery = commentsQuery.eq('institute_id', instituteId);
      }

      const [postsRes, commentsRes] = await Promise.all([postsQuery, commentsQuery]);

      const relMissing =
        this.isMissingClassroomTableError(postsRes.error) ||
        this.isMissingClassroomTableError(commentsRes.error);

      if (!relMissing && !postsRes.error && !commentsRes.error) {
        const cloudPosts = (postsRes.data || []).map((r: any) => this.mapSupabaseClassroomPostRow(r));
        const cloudComments = (commentsRes.data || []).map((r: any) => this.mapSupabaseClassroomCommentRow(r));

        // If relational tables exist and returned data, treat them as primary for queried scope
        if (cloudPosts.length > 0 || cloudComments.length > 0) {
          this.data.classroomPosts = this.mergeClassroomPosts(
            this.data.classroomPosts || [],
            cloudPosts
          );
          const validPostIds = new Set((this.data.classroomPosts || []).map(p => p.id));
          this.data.classroomComments = this.mergeClassroomComments(
            this.data.classroomComments || [],
            cloudComments,
            undefined,
            validPostIds
          );
          this.writeLocalDiskCache();
          return;
        }
      }

      // Fallback / pre-migration check via system_configs['institute_classroom_state']
      const { data: cfgRow, error: cfgErr } = await client
        .from('system_configs')
        .select('key, value')
        .eq('key', 'institute_classroom_state')
        .maybeSingle();

      if (!cfgErr && cfgRow?.value) {
        const parsed = typeof cfgRow.value === 'string' ? JSON.parse(cfgRow.value) : cfgRow.value;
        if (parsed && typeof parsed === 'object') {
          const cloudPosts = Array.isArray(parsed.classroomPosts) ? parsed.classroomPosts : [];
          const cloudComments = Array.isArray(parsed.classroomComments) ? parsed.classroomComments : [];
          this.data.classroomPosts = this.mergeClassroomPosts(this.data.classroomPosts || [], cloudPosts);
          const validPostIds = new Set((this.data.classroomPosts || []).map(p => p.id));
          this.data.classroomComments = this.mergeClassroomComments(
            this.data.classroomComments || [],
            cloudComments,
            undefined,
            validPostIds
          );
          this.writeLocalDiskCache();
        }
      }
    } catch (e: any) {
      console.warn('[InstituteStore Classroom Refresh] Warning:', e?.message || e);
    }
  }

  public async flushClassroomOnly(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;

    if (this.classroomFlushPromise) {
      this.pendingClassroomFlushAfterActive = true;
      await this.classroomFlushPromise;
      return this.flushClassroomOnly(maxRetries);
    }

    const executeFlush = async (): Promise<boolean> => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const localPosts = (this.data.classroomPosts || []).filter(
            p => !this.pendingDeletedInstituteIds.has(p.instituteId) && !this.pendingDeletedClassroomPostIds.has(p.id)
          );
          const localComments = (this.data.classroomComments || []).filter(
            c =>
              !this.pendingDeletedInstituteIds.has(c.instituteId) &&
              !this.pendingDeletedClassroomPostIds.has(c.postId) &&
              !this.pendingDeletedClassroomCommentIds.has(c.id)
          );

          // 1. Try dedicated relational tables first
          let useSystemConfigFallback = false;
          try {
            if (this.pendingDeletedClassroomPostIds.size > 0) {
              const delIds = Array.from(this.pendingDeletedClassroomPostIds);
              const { error: delPostErr } = await client
                .from('institute_classroom_posts')
                .delete()
                .in('id', delIds);
              if (delPostErr && this.isMissingClassroomTableError(delPostErr)) {
                useSystemConfigFallback = true;
              }
            }
            if (!useSystemConfigFallback && this.pendingDeletedClassroomCommentIds.size > 0) {
              const delCommentIds = Array.from(this.pendingDeletedClassroomCommentIds);
              const { error: delComErr } = await client
                .from('institute_classroom_comments')
                .delete()
                .in('id', delCommentIds);
              if (delComErr && this.isMissingClassroomTableError(delComErr)) {
                useSystemConfigFallback = true;
              }
            }

            if (!useSystemConfigFallback && localPosts.length > 0) {
              const postRows = localPosts.map(p => ({
                id: String(p.id),
                institute_id: String(p.instituteId),
                batch_id: String(p.batchId),
                subject: String(p.subject || 'General'),
                post_type: String(p.postType || 'material'),
                title: String(p.title || ''),
                body_text: String(p.bodyText || ''),
                attachments: Array.isArray(p.attachments) ? p.attachments : [],
                links: Array.isArray(p.links) ? p.links : [],
                due_date: p.dueDate || null,
                is_pinned: Boolean(p.isPinned),
                status: String(p.status || 'published'),
                created_by_user_id: String(p.createdByUserId || ''),
                created_by_name: String(p.createdByName || ''),
                created_by_role: String(p.createdByRole || 'teacher'),
                created_at: p.createdAt || new Date().toISOString(),
                updated_at: p.updatedAt || new Date().toISOString()
              }));
              const { error: upPostErr } = await client
                .from('institute_classroom_posts')
                .upsert(sanitizeForPostgres(postRows), { onConflict: 'id' });
              if (upPostErr) {
                if (this.isMissingClassroomTableError(upPostErr)) {
                  useSystemConfigFallback = true;
                } else {
                  console.warn('[InstituteStore Classroom] Post relational upsert warning:', upPostErr.message);
                }
              }
            }

            if (!useSystemConfigFallback && localComments.length > 0) {
              const commentRows = localComments.map(c => ({
                id: String(c.id),
                institute_id: String(c.instituteId),
                post_id: String(c.postId),
                batch_id: String(c.batchId),
                author_user_id: String(c.authorUserId || ''),
                author_name: String(c.authorName || 'Member'),
                author_role: String(c.authorRole || 'institute_student'),
                body: String(c.body || ''),
                created_at: c.createdAt || new Date().toISOString()
              }));
              const { error: upComErr } = await client
                .from('institute_classroom_comments')
                .upsert(sanitizeForPostgres(commentRows), { onConflict: 'id' });
              if (upComErr) {
                if (this.isMissingClassroomTableError(upComErr)) {
                  useSystemConfigFallback = true;
                } else {
                  console.warn('[InstituteStore Classroom] Comment relational upsert warning:', upComErr.message);
                }
              }
            }
          } catch (relEx: any) {
            if (this.isMissingClassroomTableError(relEx)) {
              useSystemConfigFallback = true;
            }
          }

          // 2. Always keep system_configs['institute_classroom_state'] synchronized as read-merge-write
          // fallback if relational tables aren't migrated yet (or for cross-instance resilience).
          if (useSystemConfigFallback || localPosts.length > 0 || localComments.length > 0 || this.pendingDeletedClassroomPostIds.size > 0 || this.pendingDeletedClassroomCommentIds.size > 0) {
            const { data: existingRow } = await client
              .from('system_configs')
              .select('key, value')
              .eq('key', 'institute_classroom_state')
              .maybeSingle();

            let cloudPosts: InstituteClassroomPost[] = [];
            let cloudComments: InstituteClassroomComment[] = [];
            if (existingRow?.value) {
              const parsed = typeof existingRow.value === 'string' ? JSON.parse(existingRow.value) : existingRow.value;
              if (parsed && typeof parsed === 'object') {
                cloudPosts = Array.isArray(parsed.classroomPosts) ? parsed.classroomPosts : [];
                cloudComments = Array.isArray(parsed.classroomComments) ? parsed.classroomComments : [];
              }
            }

            const mergedPosts = this.mergeClassroomPosts(localPosts, cloudPosts);
            const validPostIds = new Set(mergedPosts.map(p => p.id));
            const mergedComments = this.mergeClassroomComments(localComments, cloudComments, undefined, validPostIds);

            this.data.classroomPosts = mergedPosts;
            this.data.classroomComments = mergedComments;

            const { error: cfgUpsertErr } = await client
              .from('system_configs')
              .upsert(
                [
                  {
                    key: 'institute_classroom_state',
                    value: JSON.stringify(
                      sanitizeForPostgres({
                        classroomPosts: mergedPosts,
                        classroomComments: mergedComments
                      })
                    ),
                    updated_at: new Date().toISOString()
                  }
                ],
                { onConflict: 'key' }
              );
            if (cfgUpsertErr && useSystemConfigFallback) {
              throw cfgUpsertErr;
            }
          }

          this.pendingDeletedClassroomPostIds.clear();
          this.pendingDeletedClassroomCommentIds.clear();
          this.writeLocalDiskCache();
          this.invalidateInstituteScopeCache();
          return true;
        } catch (err: any) {
          if (attempt >= maxRetries) {
            console.error('[InstituteStore Classroom] Flush failed after retries:', err?.message || err);
            return false;
          }
          await new Promise(r => setTimeout(r, 150 * Math.pow(2, attempt)));
        }
      }
      return false;
    };

    this.classroomFlushPromise = executeFlush();
    try {
      return await this.classroomFlushPromise;
    } finally {
      this.classroomFlushPromise = null;
      if (this.pendingClassroomFlushAfterActive) {
        this.pendingClassroomFlushAfterActive = false;
        await this.flushClassroomOnly(maxRetries).catch(() => false);
      }
    }
  }

  private mapSupabaseNotificationLogRow(r: any): InstituteNotificationLog {
    return {
      id: String(r.id),
      instituteId: String(r.institute_id),
      studentMemberId: String(r.student_member_id || ''),
      studentName: String(r.student_name || 'Student'),
      channel: r.channel === 'whatsapp' ? 'whatsapp' : 'email',
      eventType: (r.event_type || 'daily_digest') as ParentNotificationEventType,
      referenceKey: String(r.reference_key || ''),
      recipient: String(r.recipient || ''),
      status: (['sent', 'simulated', 'failed', 'skipped'].includes(r.status) ? r.status : 'sent') as InstituteNotificationLog['status'],
      subjectOrSummary: String(r.subject_or_summary || ''),
      attachmentFileName: r.attachment_file_name || undefined,
      pdfStoragePath: r.pdf_storage_path || undefined,
      providerMessageId: r.provider_message_id || undefined,
      errorMessage: r.error_message || undefined,
      createdAt: r.created_at || new Date().toISOString()
    };
  }

  private mergeNotificationLogs(
    localList: InstituteNotificationLog[],
    cloudList: InstituteNotificationLog[],
    validInstituteIds?: Set<string>
  ): InstituteNotificationLog[] {
    const cutoffMs = Date.now() - 180 * 24 * 60 * 60 * 1000;
    const byId = new Map<string, InstituteNotificationLog>();
    for (const item of [...(localList || []), ...(cloudList || [])]) {
      if (!item?.id || !item?.instituteId) continue;
      if (this.pendingDeletedInstituteIds.has(item.instituteId)) continue;
      if (validInstituteIds && !validInstituteIds.has(item.instituteId)) continue;
      const ts = new Date(item.createdAt || 0).getTime();
      if (!Number.isNaN(ts) && ts > 0 && ts < cutoffMs) continue;
      const existing = byId.get(item.id);
      if (!existing || new Date(item.createdAt || 0).getTime() >= new Date(existing.createdAt || 0).getTime()) {
        byId.set(item.id, item);
      }
    }
    return Array.from(byId.values())
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 10_000);
  }

  public getNotificationLogs(instituteId?: string): InstituteNotificationLog[] {
    this.reloadIfChanged();
    const list = Array.isArray(this.data.notificationLogs) ? this.data.notificationLogs : [];
    const sorted = [...list].sort(
      (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
    );
    return instituteId ? sorted.filter(l => l.instituteId === instituteId) : sorted;
  }

  public hasDeliveredNotification(
    instituteId: string,
    studentMemberId: string,
    eventType: ParentNotificationEventType,
    referenceKey: string,
    channel: 'email' | 'whatsapp'
  ): boolean {
    const list = this.getNotificationLogs(instituteId);
    return list.some(
      l =>
        l.status === 'sent' &&
        l.studentMemberId === studentMemberId &&
        l.eventType === eventType &&
        l.referenceKey === referenceKey &&
        l.channel === channel
    );
  }

  public appendNotificationLogs(entries: InstituteNotificationLog[]): void {
    if (!Array.isArray(entries) || entries.length === 0) return;
    this.reloadIfChanged();
    this.data.notificationLogs = this.mergeNotificationLogs(
      this.data.notificationLogs || [],
      entries
    );
    this.writeLocalDiskCache();
  }

  public async refreshNotificationLogsFromSupabase(instituteId?: string): Promise<void> {
    if (!USE_SUPABASE) return;
    const client = this.getSupabaseClient();
    if (!client) return;
    try {
      let query = client
        .from('institute_notification_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(1000);
      if (instituteId) query = query.eq('institute_id', instituteId);
      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        const cloudLogs = data.map((r: any) => this.mapSupabaseNotificationLogRow(r));
        this.data.notificationLogs = this.mergeNotificationLogs(this.data.notificationLogs || [], cloudLogs);
        this.writeLocalDiskCache();
        return;
      }
      const { data: cfgRow, error: cfgErr } = await client
        .from('system_configs')
        .select('key, value')
        .eq('key', 'institute_notification_logs')
        .maybeSingle();
      if (!cfgErr && cfgRow?.value) {
        const parsed = typeof cfgRow.value === 'string' ? JSON.parse(cfgRow.value) : cfgRow.value;
        const logs = Array.isArray(parsed?.logs) ? parsed.logs : Array.isArray(parsed) ? parsed : [];
        this.data.notificationLogs = this.mergeNotificationLogs(this.data.notificationLogs || [], logs);
        this.writeLocalDiskCache();
      }
    } catch (e: any) {
      console.warn('[InstituteStore Notifications Refresh] Warning:', e?.message || e);
    }
  }

  public async flushNotificationLogsOnly(maxRetries = 2): Promise<boolean> {
    if (!USE_SUPABASE) return true;
    const client = this.getSupabaseClient();
    if (!client) return false;

    if (this.notificationLogsFlushPromise) {
      this.pendingNotificationLogsFlushAfterActive = true;
      await this.notificationLogsFlushPromise;
      return this.flushNotificationLogsOnly(maxRetries);
    }

    const executeFlush = async (): Promise<boolean> => {
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          const logs = (this.data.notificationLogs || []).filter(
            l => !this.pendingDeletedInstituteIds.has(l.instituteId)
          );
          let useFallback = false;
          if (logs.length > 0) {
            const rows = logs.slice(0, 500).map(l => ({
              id: String(l.id),
              institute_id: String(l.instituteId),
              student_member_id: String(l.studentMemberId || ''),
              student_name: String(l.studentName || 'Student'),
              channel: String(l.channel || 'email'),
              event_type: String(l.eventType || 'daily_digest'),
              reference_key: String(l.referenceKey || ''),
              recipient: String(l.recipient || ''),
              status: String(l.status || 'sent'),
              subject_or_summary: String(l.subjectOrSummary || ''),
              attachment_file_name: l.attachmentFileName || null,
              pdf_storage_path: l.pdfStoragePath || null,
              provider_message_id: l.providerMessageId || null,
              error_message: l.errorMessage || null,
              created_at: l.createdAt || new Date().toISOString()
            }));
            const { error: upErr } = await client
              .from('institute_notification_logs')
              .upsert(sanitizeForPostgres(rows), { onConflict: 'id' });
            if (upErr) {
              if (this.isMissingClassroomTableError(upErr)) {
                useFallback = true;
              } else {
                console.warn('[InstituteStore Notifications] Upsert warning:', upErr.message);
              }
            }
          }

          if (useFallback && logs.length > 0) {
            await client
              .from('system_configs')
              .upsert(
                [
                  {
                    key: 'institute_notification_logs',
                    value: JSON.stringify(sanitizeForPostgres({ logs: logs.slice(0, 500) })),
                    updated_at: new Date().toISOString()
                  }
                ],
                { onConflict: 'key' }
              );
          }

          this.writeLocalDiskCache();
          this.invalidateInstituteScopeCache();
          return true;
        } catch (err: any) {
          if (attempt >= maxRetries) {
            console.warn('[InstituteStore Notifications] Flush failed:', err?.message || err);
            return false;
          }
          await new Promise(r => setTimeout(r, 150 * Math.pow(2, attempt)));
        }
      }
      return false;
    };

    this.notificationLogsFlushPromise = executeFlush();
    try {
      return await this.notificationLogsFlushPromise;
    } finally {
      this.notificationLogsFlushPromise = null;
      if (this.pendingNotificationLogsFlushAfterActive) {
        this.pendingNotificationLogsFlushAfterActive = false;
        await this.flushNotificationLogsOnly(maxRetries).catch(() => false);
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
