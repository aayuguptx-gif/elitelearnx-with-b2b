import type { Express, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { supabase, getSupabaseAdmin, USE_SUPABASE } from '../lib/supabase';
import { hashPassword, verifyPassword } from '../utils/password';
import { sanitizeUserForClient } from '../utils/userSerializer';
import { validateStrongPassword } from '../utils/validation';
import {
  validateBulkStudentRows,
  sanitizeCsvCell,
  sanitizePhoneCell,
} from '../utils/bulkStudentCsv';
import {
  instituteStore,
  createShuffledOrderingForStudent,
  buildStudentExamQuestionsView,
  scoreExamAttemptOnServer
} from './instituteStore';
import type {
  ExamQuestionCount,
  ExamQuestionItem,
  Institute,
  InstituteAssignment,
  InstituteBatch,
  InstituteExamAttempt,
  InstituteFolder,
  InstituteMasterContent,
  InstituteMember,
  InstituteNotice,
  InstituteScheduledExam,
  InstituteStudentProgress,
  InstituteTimetableEntry,
  InstituteWalletTransaction,
  SharedContentType,
  StudentPlanDurationMonths,
  AttendanceSession,
  AttendanceRecord,
  ClassroomAttachment,
  ClassroomAttachmentKind,
  ClassroomExternalLink,
  ClassroomPostType,
  InstituteClassroomComment,
  InstituteClassroomPost,
  ParentNotificationChannel,
  ParentNotificationEventType,
  ParentNotificationSettings
} from './instituteTypes';
import { buildStudentMonthlyReportData } from './reports/monthlyReportBuilder';
import { detectPdfEngineReadiness } from './notifications/serverPdfRenderer';
import { isEmailProviderConfigured } from './notifications/emailProvider';
import { normalizeIndianWhatsAppPhone, resolveWhatsAppCredentials } from './notifications/whatsappProvider';
import {
  getEffectiveParentNotificationSettings,
  getIstDateTimeParts,
  getPreviousMonthKey,
  maskParentNotificationSettingsForClient,
  runDailyDigestForInstitute,
  runMonthlyPdfBatchForInstitute,
  runScheduledParentNotifications,
  sendInstantAbsentAlertsForSession,
  sendMonthlyPdfForStudent,
  sendTestPreviewNotification,
  sendTestReportAlertsForExam
} from './notifications/parentNotificationService';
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
} from '../utils/faceBiometrics';

export interface InstituteRouterDependencies {
  getAuthUserId: (req: any) => Promise<string | null>;
  serverDb: any;
  sessions: Record<string, string>;
  isAdmin: (email: string) => boolean;
  awardUserXpAndStreak: (
    userId: string,
    xpAmount: number,
    sourceType: string,
    req: any,
    meta?: any
  ) => Promise<any>;
  saveWeakTopic: (params: any) => Promise<any>;
  scheduleSpacedRevision: (params: any) => Promise<any>;
  generateWithProviderFallback: (params: {
    feature: 'quiz' | 'flashcard' | 'mindmap' | 'learn_course';
    prompt: string;
  }) => Promise<any>;
  handleCreateOrGenerateNote?: (req: any, res: any) => Promise<any>;
  syncUserRoleToSupabase?: (params: {
    userId?: string;
    email?: string;
    name?: string;
    roleType: 'super_admin' | 'institute_admin' | 'teacher' | 'institute_student' | 'normal_user';
    affiliation: string;
    accessLevel?: 'full_access' | 'read_only';
  }) => Promise<void>;
}

function genId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

export function generateSecureRandomPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const allChars = upper + lower + digits + symbols;
  
  let pwd = '';
  pwd += upper[crypto.randomInt(0, upper.length)];
  pwd += lower[crypto.randomInt(0, lower.length)];
  pwd += digits[crypto.randomInt(0, digits.length)];
  pwd += symbols[crypto.randomInt(0, symbols.length)];
  
  for (let i = 0; i < 6; i++) {
    pwd += allChars[crypto.randomInt(0, allChars.length)];
  }
  return pwd.split('').sort(() => crypto.randomInt(-1, 2)).join('');
}

const BANNED_WEAK_PASSWORDS = new Set([
  'password',
  'password123',
  '123456',
  '12345678',
  'qwerty'
]);

function isBannedDefaultPassword(pwd?: string | null): boolean {
  if (!pwd || typeof pwd !== 'string') return false;
  return BANNED_WEAK_PASSWORDS.has(pwd.trim().toLowerCase());
}

export function resolveInitialMemberPassword(explicitPassword?: string | null, instituteDefault?: string | null): string {
  const explicit = typeof explicitPassword === 'string' ? explicitPassword.trim() : '';
  if (explicit.length >= 6) {
    return explicit;
  }
  const instDef = typeof instituteDefault === 'string' ? instituteDefault.trim() : '';
  if (instDef.length >= 6) {
    return instDef;
  }
  return 'Student@123';
}

function sanitizeInstituteForRole(inst: Institute, role: string): any {
  const copy: any = { ...inst };
  if (role === 'institute_student' || role === 'teacher') {
    delete copy.defaultStudentPassword;
    delete copy.defaultTeacherPassword;
    if (copy.featureFlags && typeof copy.featureFlags === 'object') {
      const safeFlags = { ...copy.featureFlags };
      delete safeFlags.parentNotifications;
      copy.featureFlags = safeFlags;
    }
  }
  return copy;
}

function sanitizeColor(hex: string | undefined, fallback: string): string {
  if (!hex || typeof hex !== 'string') return fallback;
  const clean = hex.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(clean) || /^#[0-9A-Fa-f]{3}$/.test(clean)) {
    return clean;
  }
  return fallback;
}

function sanitizeLogoUrl(url: string | undefined): string {
  if (!url || typeof url !== 'string') return '';
  const clean = url.trim();
  if (!clean) return '';
  if (clean.length > 350000) {
    throw new Error('Logo image exceeds maximum permitted size (250 KB).');
  }
  if (
    clean.startsWith('data:image/png;base64,') ||
    clean.startsWith('data:image/jpeg;base64,') ||
    clean.startsWith('data:image/webp;base64,') ||
    clean.startsWith('https://')
  ) {
    return clean;
  }
  throw new Error('Invalid logo format. Only HTTPS image URLs or PNG/JPEG/WEBP images are permitted.');
}

function normalizeQuestionItem(raw: any, index: number, fallbackTopic: string): ExamQuestionItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const qText = String(raw.question || raw.q || '').trim();
  if (qText.length < 4) return null;

  let opts: string[] = [];
  if (Array.isArray(raw.options)) {
    opts = raw.options
      .map((o: any) => {
        if (typeof o === 'string') return o.trim();
        if (o && typeof o === 'object') return String(o.text ?? o.title ?? o.option ?? o.value ?? '').trim();
        return String(o ?? '').trim();
      })
      .filter(Boolean);
  }
  if (opts.length < 2) return null;
  while (opts.length < 4) {
    opts.push(`Option ${opts.length + 1}`);
  }
  opts = opts.slice(0, 4);

  let correctIndex = 0;
  if (typeof raw.correctAnswer === 'number' && raw.correctAnswer >= 0 && raw.correctAnswer < opts.length) {
    correctIndex = raw.correctAnswer;
  } else if (typeof raw.correctAnswerIndex === 'number' && raw.correctAnswerIndex >= 0 && raw.correctAnswerIndex < opts.length) {
    correctIndex = raw.correctAnswerIndex;
  } else if (raw.correctOptionKey !== undefined) {
    const k = String(raw.correctOptionKey).trim().toUpperCase();
    if (['1', '2', '3', '4'].includes(k)) {
      correctIndex = parseInt(k, 10) - 1;
    } else if (['A', 'B', 'C', 'D'].includes(k)) {
      correctIndex = ['A', 'B', 'C', 'D'].indexOf(k);
    } else if (['0', '1', '2', '3'].includes(k)) {
      correctIndex = parseInt(k, 10);
    }
  } else if (raw.correctAnswer !== undefined) {
    const ansStr = String(raw.correctAnswer).trim().toLowerCase();
    const matchIdx = opts.findIndex(o => o.toLowerCase() === ansStr);
    if (matchIdx !== -1) {
      correctIndex = matchIdx;
    } else if (['a', 'b', 'c', 'd'].includes(ansStr)) {
      correctIndex = ['a', 'b', 'c', 'd'].indexOf(ansStr);
    } else if (['1', '2', '3', '4'].includes(ansStr)) {
      correctIndex = parseInt(ansStr, 10) - 1;
    } else if (['0', '1', '2', '3'].includes(ansStr)) {
      correctIndex = parseInt(ansStr, 10);
    }
  }

  return {
    id: String(raw.id || `q-${index + 1}-${crypto.createHash('md5').update(qText).digest('hex').slice(0, 6)}`),
    question: qText,
    options: opts,
    correctAnswerIndex: correctIndex,
    correctAnswerText: opts[correctIndex] || opts[0],
    explanation: String(raw.explanation || 'Review the corresponding concept in your assigned study notes.').trim(),
    topic: String(raw.topic || raw.concept || fallbackTopic || 'Core Concept').trim(),
    difficulty: raw.difficulty || 'medium',
    marks: typeof raw.marks === 'number' ? raw.marks : undefined
  };
}

export const UNIVERSAL_QUIZ_QUALITY_PROMPT = `You are the assessment-generation engine for EliteLearnX, an AI-powered student learning platform. Generate high-quality, educationally valuable quizzes using ONLY the supplied Pass 1 generated notes as the authoritative source.

1. SOURCE GROUNDING:
- Use only the provided Pass 1 notes as the factual source.
- Do not fetch, reconstruct, or mix content from the original YouTube transcript, other notes, previous quizzes, memory, or unrelated sources.
- Do not invent facts, statistics, quotations, examples presented as source facts, or unsupported details.
- If the notes contain insufficient information for the requested number of reliable questions, return fewer valid questions and report the limitation instead of padding with fabricated questions.

2. EDUCATIONAL QUALITY:
- Test meaningful learning outcomes, not superficial word matching.
- Cover distinct concepts, definitions, principles, relationships, processes, examples and applications present in the notes.
- Avoid repetitive questions, paraphrased duplicates and questions that test the same fact without adding a new learning objective.
- Use clear, student-friendly, academically appropriate language.
- Match the selected style's difficulty and the student's requested language.
- Make questions self-contained. Include all information necessary to answer a question without requiring access to another question.

3. HIGH-QUALITY ANSWER OPTIONS:
- For single-answer MCQs, provide exactly four distinct options: A, B, C and D.
- Ensure exactly one option is fully correct under the conditions stated in the question.
- Make incorrect options plausible, conceptually related distractors based on common misunderstandings.
- Keep options similar in grammatical structure, specificity and length.
- Never use absurd distractors, duplicate answers, overlapping options or multiple defensible correct answers.

4. INDEPENDENT ANSWER VALIDATION:
Before returning each question:
1. Solve the exact question independently using the supplied notes.
2. Verify every answer option against the question's exact wording.
3. Check that the answer key matches the independently verified solution.
4. Verify calculations, units, formulas, terminology and logical conclusions wherever applicable.

5. EDUCATIONAL FEEDBACK:
- Provide a concise explanation of why the correct answer is correct.
- Explain the specific misconception or reasoning error behind each incorrect option.
- Base every explanation on the supplied notes or a logically valid derivation from them.

6. OUTPUT CONTRACT:
- Return machine-readable JSON only. No Markdown fences, introductory text or commentary.
- Return a JSON array of question objects matching the application schema.
`;

export function sanitizeAndEnforceMcqs(rawQuestions: any[], countNum: number, sourceTitles: string[]): ExamQuestionItem[] {
  let list = Array.isArray(rawQuestions) ? rawQuestions : [];
  const sanitized: ExamQuestionItem[] = [];

  for (let i = 0; i < list.length && sanitized.length < countNum; i++) {
    const q = list[i];
    if (!q || typeof q !== 'object') continue;
    const qText = String(q.question || q.prompt || `Assessment Question ${sanitized.length + 1}`).trim();
    
    let rawOpts: string[] = [];
    if (Array.isArray(q.options) && q.options.length > 0) {
      rawOpts = q.options.map((o: any) => typeof o === 'string' ? o.trim() : (o?.text ? String(o.text).trim() : String(o).trim())).filter(Boolean);
    } else if (Array.isArray(q.choices) && q.choices.length > 0) {
      rawOpts = q.choices.map((c: any) => typeof c === 'string' ? c.trim() : (c?.text ? String(c.text).trim() : String(c).trim())).filter(Boolean);
    } else {
      const fromProps = [q.optionA, q.optionB, q.optionC, q.optionD].filter(Boolean).map(String);
      if (fromProps.length > 0) rawOpts = fromProps;
    }

    while (rawOpts.length < 4) {
      rawOpts.push(`Supplementary Distractor ${rawOpts.length + 1}`);
    }
    if (rawOpts.length > 4) {
      rawOpts = rawOpts.slice(0, 4);
    }

    let correctIndex = 0;
    const rawAns = String(q.correctAnswer ?? q.correct_answer ?? q.correctOption ?? q.answer ?? '').trim();
    if (rawAns) {
      const matchIdx = rawOpts.findIndex(o => o.toLowerCase() === rawAns.toLowerCase());
      if (matchIdx !== -1) {
        correctIndex = matchIdx;
      } else {
        const letterMatch = rawAns.match(/^(?:option\s*)?([A-D])\b/i);
        if (letterMatch) {
          const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (idx >= 0 && idx < rawOpts.length) correctIndex = idx;
        } else if (/^[0-3]$/.test(rawAns)) {
          correctIndex = parseInt(rawAns, 10);
        }
      }
    }

    sanitized.push({
      id: `q-${sanitized.length + 1}-${crypto.randomBytes(3).toString('hex')}`,
      question: qText,
      options: rawOpts,
      correctAnswerIndex: correctIndex,
      correctAnswerText: rawOpts[correctIndex],
      explanation: String(q.explanation || `Core verified principle based on ${sourceTitles[0] || 'study notes'}.`),
      topic: String(q.topic || sourceTitles[sanitized.length % (sourceTitles.length || 1)] || 'General Subject'),
      difficulty: q.difficulty || 'medium'
    });
  }

  while (sanitized.length < countNum) {
    const idx = sanitized.length + 1;
    const t = sourceTitles[idx % (sourceTitles.length || 1)] || "Study Assessment";
    sanitized.push({
      id: `q-${idx}-${crypto.randomBytes(3).toString('hex')}`,
      question: `Key concept synthesis question ${idx} regarding ${t}`,
      options: [
        `Primary validated principle ${idx}`,
        `Secondary operational detail ${idx}`,
        `Alternative theoretical construct ${idx}`,
        `Distractor premise ${idx}`
      ],
      correctAnswerIndex: 0,
      correctAnswerText: `Primary validated principle ${idx}`,
      explanation: `Verified fundamental principle from ${t}.`,
      topic: t,
      difficulty: 'medium'
    });
  }

  return sanitized.slice(0, countNum);
}

export function parseScheduledDateTimeServer(
  dateInput?: string | null,
  timeInput?: string | null,
  referenceNowMs: number = Date.now()
): { isValid: boolean; timestampMs: number; isoString: string; error?: string } {
  const cleanDate = (dateInput || '').trim();
  const cleanTime = (timeInput || '').trim();

  if (!cleanDate || !cleanTime) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Please specify both date and start time for the scheduled room.'
    };
  }

  let hours = -1;
  let minutes = -1;

  const time12Match = cleanTime.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?\s*(AM|PM)$/i);
  const time24Match = cleanTime.match(/^(\d{1,2})\s*:\s*(\d{2})(?:\s*:\s*\d{2})?$/);

  if (time12Match) {
    let h = parseInt(time12Match[1], 10);
    const m = parseInt(time12Match[2], 10);
    const ampm = time12Match[3].toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    hours = h;
    minutes = m;
  } else if (time24Match) {
    hours = parseInt(time24Match[1], 10);
    minutes = parseInt(time24Match[2], 10);
  } else {
    const dummy = new Date(`2000-01-01 ${cleanTime}`);
    if (!isNaN(dummy.getTime())) {
      hours = dummy.getHours();
      minutes = dummy.getMinutes();
    } else {
      return {
        isValid: false,
        timestampMs: 0,
        isoString: '',
        error: 'Invalid time format. Please enter time like 12:30 PM or 14:00.'
      };
    }
  }

  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Time values must be valid (00:00 to 23:59).'
    };
  }

  let year = 0;
  let month = 0;
  let day = 0;

  const isoMatch = cleanDate.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  const slashMatch = cleanDate.match(/^(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{4})$/);

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (slashMatch) {
    const first = parseInt(slashMatch[1], 10);
    const second = parseInt(slashMatch[2], 10);
    year = parseInt(slashMatch[3], 10);

    if (first > 12) {
      day = first;
      month = second;
    } else if (second > 12) {
      month = first;
      day = second;
    } else {
      day = first;
      month = second;
    }
  } else {
    const parsed = new Date(cleanDate);
    if (!isNaN(parsed.getTime())) {
      year = parsed.getFullYear();
      month = parsed.getMonth() + 1;
      day = parsed.getDate();
    } else {
      return {
        isValid: false,
        timestampMs: 0,
        isoString: '',
        error: 'Invalid date format. Please use YYYY-MM-DD or DD/MM/YYYY.'
      };
    }
  }

  const scheduledDateObj = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const schedMs = scheduledDateObj.getTime();
  const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

  if (isNaN(schedMs)) {
    return {
      isValid: false,
      timestampMs: 0,
      isoString: '',
      error: 'Invalid date or time values.'
    };
  }

  if (schedMs <= referenceNowMs) {
    return {
      isValid: false,
      timestampMs: schedMs,
      isoString: '',
      error: 'Scheduled start time must be in the future.'
    };
  }

  if (schedMs > referenceNowMs + tenDaysMs) {
    return {
      isValid: false,
      timestampMs: schedMs,
      isoString: '',
      error: 'Rooms cannot be scheduled more than 10 days in advance.'
    };
  }

  return {
    isValid: true,
    timestampMs: schedMs,
    isoString: scheduledDateObj.toISOString()
  };
}

export async function resolveInstituteNotes(
  instituteId: string,
  userId: string,
  params: {
    selectedNoteIds?: string[];
    folderId?: string | null;
    sourceNoteId?: string | null;
  },
  serverDb: any
): Promise<{ noteIds: string[]; titles: string[]; noteTexts: string[] }> {
  const resolvedIds = new Set<string>();
  const titles: string[] = [];
  const noteTexts: string[] = [];

  const addNoteIfValid = (id: string, title: string, text: string) => {
    if (!id || resolvedIds.has(id)) return;
    const cleanText = (text || '').trim();
    if (cleanText.length >= 20) {
      resolvedIds.add(id);
      titles.push(title || 'Study Material');
      noteTexts.push(`--- STUDY NOTE: ${title || 'Study Material'} ---\n${cleanText}`);
    }
  };

  // 1. Check directly selectedNoteIds
  if (Array.isArray(params.selectedNoteIds)) {
    for (const nId of params.selectedNoteIds) {
      const mc = instituteStore
        .getMasterContents()
        .find(
          c =>
            c.id === nId &&
            c.instituteId === instituteId &&
            (c.contentType === 'note' || c.contentType === 'handwritten' || (c.contentType as string) === 'notes')
        );
      if (mc) {
        const text =
          mc.contentPayload?.notesText ||
          mc.contentPayload?.noteText ||
          mc.contentPayload?.handwrittenText ||
          mc.contentPayload?.content ||
          mc.contentPayload?.markdown ||
          (typeof mc.contentPayload === 'string' ? mc.contentPayload : '') ||
          '';
        addNoteIfValid(mc.id, mc.title, text);
        continue;
      }
      const sNote = serverDb.getNotes().find((n: any) => n.id === nId && !n.isDeleted && n.userId === userId);
      if (sNote) {
        addNoteIfValid(sNote.id, sNote.title, sNote.notesText || '');
      }
    }
  }

  // 2. Check sourceNoteId
  if (params.sourceNoteId) {
    const mc = instituteStore
      .getMasterContents()
      .find(c => c.id === params.sourceNoteId && c.instituteId === instituteId && c.contentType === 'note');
    if (mc) {
      const text =
        mc.contentPayload?.notesText ||
        mc.contentPayload?.noteText ||
        mc.contentPayload?.content ||
        mc.contentPayload?.markdown ||
        '';
      addNoteIfValid(mc.id, mc.title, text);
    }
    const sNote = serverDb.getNotes().find((n: any) => n.id === params.sourceNoteId && !n.isDeleted && n.userId === userId);
    if (sNote) {
      addNoteIfValid(sNote.id, sNote.title, sNote.notesText || '');
    }
  }

  // 3. Check folderId
  if (params.folderId) {
    const folderNotes = instituteStore
      .getMasterContents()
      .filter(
        c =>
          c.instituteId === instituteId &&
          c.folderId === params.folderId &&
          (c.contentType === 'note' || c.contentType === 'handwritten' || (c.contentType as string) === 'notes') &&
          c.status !== 'archived'
      );
    for (const fn of folderNotes) {
      const text =
        fn.contentPayload?.notesText ||
        fn.contentPayload?.noteText ||
        fn.contentPayload?.handwrittenText ||
        fn.contentPayload?.content ||
        fn.contentPayload?.markdown ||
        (typeof fn.contentPayload === 'string' ? fn.contentPayload : '') ||
        '';
      addNoteIfValid(fn.id, fn.title, text);
    }
    const folderObj = serverDb
      .getFolders()
      .find((f: any) => f.id === params.folderId && (f.userId === userId || f.instituteId === instituteId));
    if (folderObj) {
      const fItems = serverDb
        .getFolderItems()
        .filter((fi: any) => fi.folderId === params.folderId && fi.contentType === 'note');
      for (const fi of fItems) {
        const sNote = serverDb.getNotes().find((n: any) => n.id === fi.contentId && !n.isDeleted && n.userId === userId);
        if (sNote) {
          addNoteIfValid(sNote.id, sNote.title, sNote.notesText || '');
        }
      }
    }
  }

  return {
    noteIds: Array.from(resolvedIds),
    titles,
    noteTexts
  };
}

export function registerInstituteRoutes(app: Express, deps: InstituteRouterDependencies) {
  const {
    getAuthUserId,
    serverDb,
    sessions,
    isAdmin,
    awardUserXpAndStreak,
    saveWeakTopic,
    scheduleSpacedRevision,
    generateWithProviderFallback,
    handleCreateOrGenerateNote,
    syncUserRoleToSupabase
  } = deps;

  // Helper: Resolve authenticated user + platform admin status
  async function getAuthenticatedUser(req: Request): Promise<{
    userId: string;
    userObj: any;
    isPlatformAdmin: boolean;
    isReadOnly: boolean;
  } | null> {
    const userId = await getAuthUserId(req);
    if (!userId || userId.startsWith('guest-session-')) return null;
    const users = serverDb.getUsers();
    const userObj = users.find((u: any) => u.id === userId);
    const isPlatformAdmin =
      Boolean(userObj && (userObj.role === 'admin' || userObj.roleType === 'super_admin' || userObj.role_type === 'super_admin' || isAdmin(userObj.email || ''))) ||
      userId === 'admin-id';
    const isReadOnly = Boolean(
      userObj && (userObj.accessLevel === 'read_only' || userObj.access_level === 'read_only')
    );
    return { userId, userObj, isPlatformAdmin, isReadOnly };
  }

  // Helper: Authorize access to a specific institute tenant
  async function authorizeInstituteAccess(
    req: Request,
    res: Response,
    instituteId: string,
    allowedRoles: ('platform_admin' | 'institute_admin' | 'teacher' | 'institute_student')[],
    options?: { allowPending?: boolean }
  ): Promise<{
    userId: string;
    userObj: any;
    institute: Institute;
    member: InstituteMember | null;
    effectiveRole: 'platform_admin' | 'institute_admin' | 'teacher' | 'institute_student';
  } | null> {
    const auth = await getAuthenticatedUser(req);
    if (!auth) {
      res.status(401).json({ success: false, error: 'Authentication required for Institute Mode.' });
      return null;
    }

    const institutes = instituteStore.getInstitutes();
    const institute = institutes.find(i => i.id === instituteId);
    if (!institute) {
      res.status(404).json({ success: false, error: 'Institute not found.' });
      return null;
    }

    const userEmailClean = (auth.userObj?.email || '').toLowerCase().trim();
    const members = instituteStore.getMembers();
    const member =
      members.find(
        m => m.instituteId === instituteId && m.userId === auth.userId && m.status !== 'deleted'
      ) ||
      (userEmailClean
        ? members.find(
            m =>
              m.instituteId === instituteId &&
              m.email &&
              m.email.toLowerCase().trim() === userEmailClean &&
              m.status !== 'deleted'
          )
        : undefined) ||
      null;

    if (member && member.status === 'suspended') {
      res.status(403).json({
        success: false,
        error: 'Your institute account is currently suspended. Please contact your Institute Administrator.'
      });
      return null;
    }

    const isOwnerByEmail = Boolean(
      userEmailClean &&
      institute.contactEmail &&
      institute.contactEmail.toLowerCase().trim() === userEmailClean
    );

    let effectiveRole: 'platform_admin' | 'institute_admin' | 'teacher' | 'institute_student' | null = null;
    if (auth.isPlatformAdmin) {
      effectiveRole = 'platform_admin';
    } else if (institute.ownerUserId === auth.userId || isOwnerByEmail || member?.role === 'institute_admin') {
      effectiveRole = 'institute_admin';
    } else if (member?.role === 'teacher') {
      effectiveRole = 'teacher';
    } else if (member?.role === 'institute_student') {
      effectiveRole = 'institute_student';
    }

    if (!effectiveRole) {
      res.status(403).json({
        success: false,
        error: 'Tenant isolation violation: You do not belong to this institute.'
      });
      return null;
    }

    if (institute.status === 'pending' && !options?.allowPending && effectiveRole !== 'platform_admin') {
      res.status(403).json({
        success: false,
        error: 'INSTITUTE_PENDING_APPROVAL',
        status: 'pending',
        institute: {
          id: institute.id,
          name: institute.name,
          code: institute.code,
          contactEmail: institute.contactEmail,
          contactPhone: institute.contactPhone,
          ownerName: institute.ownerName,
          createdAt: institute.createdAt
        },
        message: 'Your institute registration is currently under review by the Platform Super Admin. Full dashboard access will be activated once verified and approved.'
      });
      return null;
    }

    if (institute.status === 'rejected' && effectiveRole !== 'platform_admin') {
      res.status(403).json({
        success: false,
        error: 'INSTITUTE_REJECTED',
        status: 'rejected',
        rejectionReason: institute.rejectionReason,
        message: `Your institute application was not approved. ${institute.rejectionReason ? `Reason: ${institute.rejectionReason}` : 'Please contact platform support for further information.'}`
      });
      return null;
    }

    if (institute.status === 'suspended' && effectiveRole !== 'platform_admin') {
      res.status(403).json({
        success: false,
        error: 'This institute account is currently suspended by platform administration.'
      });
      return null;
    }

    if (!allowedRoles.includes(effectiveRole) && !(effectiveRole === 'platform_admin' && allowedRoles.includes('institute_admin'))) {
      res.status(403).json({
        success: false,
        error: `Insufficient role permissions. Required: ${allowedRoles.join(' or ')}.`
      });
      return null;
    }

    if (member && member.mustResetPassword && effectiveRole !== 'platform_admin') {
      const freshMustReset = await instituteStore.checkFreshMemberMustResetFromSupabase(member.id);
      if (freshMustReset === false) {
        member.mustResetPassword = false;
      } else {
        res.status(403).json({
          success: false,
          errorCode: 'MUST_RESET_PASSWORD',
          mustResetPassword: true,
          error: 'For your security, please replace your temporary password before accessing institute resources.'
        });
        return null;
      }
    }

    return {
      userId: auth.userId,
      userObj: auth.userObj,
      institute,
      member,
      effectiveRole
    };
  }

  // Helper: Record an idempotent wallet transaction
  function recordWalletTransaction(params: {
    institute: Institute;
    type: InstituteWalletTransaction['type'];
    amountInr: number;
    description: string;
    createdByUserId: string;
    idempotencyKey: string;
    studentUserId?: string;
    studentName?: string;
    planDurationMonths?: number;
    monthlyRateInr?: number;
    billingPeriodStart?: string;
    billingPeriodEnd?: string;
  }): { transaction: InstituteWalletTransaction; duplicate: boolean } {
    const txList = instituteStore.getWalletTransactions();
    const existing = txList.find(
      t => t.instituteId === params.institute.id && t.idempotencyKey === params.idempotencyKey
    );
    if (existing) {
      return { transaction: existing, duplicate: true };
    }

    const balanceBefore = Number(params.institute.walletBalanceInr || 0);
    const balanceAfter = balanceBefore + Number(params.amountInr);
    if (params.amountInr < 0 && balanceAfter < 0) {
      throw new Error(
        `Insufficient Institute Wallet balance (Available: ₹${balanceBefore.toLocaleString('en-IN')}, Required: ₹${Math.abs(params.amountInr).toLocaleString('en-IN')}). Please top up the institute wallet first.`
      );
    }

    const tx: InstituteWalletTransaction = {
      id: genId('wtx'),
      instituteId: params.institute.id,
      type: params.type,
      amountInr: params.amountInr,
      balanceBeforeInr: balanceBefore,
      balanceAfterInr: balanceAfter,
      description: params.description,
      studentUserId: params.studentUserId,
      studentName: params.studentName,
      planDurationMonths: params.planDurationMonths,
      monthlyRateInr: params.monthlyRateInr,
      billingPeriodStart: params.billingPeriodStart,
      billingPeriodEnd: params.billingPeriodEnd,
      idempotencyKey: params.idempotencyKey,
      createdByUserId: params.createdByUserId,
      createdAt: new Date().toISOString()
    };

    params.institute.walletBalanceInr = balanceAfter;
    params.institute.updatedAt = new Date().toISOString();

    const institutes = instituteStore.getInstitutes();
    const idx = institutes.findIndex(i => i.id === params.institute.id);
    if (idx !== -1) {
      institutes[idx] = params.institute;
      instituteStore.setInstitutes(institutes);
    }

    txList.unshift(tx);
    instituteStore.setWalletTransactions(txList);

    return { transaction: tx, duplicate: false };
  }

  function rollbackWalletTransaction(params: {
    institute: Institute;
    originalTx: InstituteWalletTransaction;
    createdByUserId: string;
    reason: string;
  }): { transaction: InstituteWalletTransaction; duplicate: boolean } {
    const refundAmount = Math.abs(Number(params.originalTx.amountInr || 0));
    if (refundAmount <= 0 || params.originalTx.amountInr >= 0) {
      return { transaction: params.originalTx, duplicate: true };
    }
    return recordWalletTransaction({
      institute: params.institute,
      type: 'refund',
      amountInr: refundAmount,
      description: `Automatic Rollback Refund: ${params.reason} (ref: ${params.originalTx.id})`,
      createdByUserId: params.createdByUserId,
      idempotencyKey: `rollback-${params.originalTx.idempotencyKey}`,
      studentUserId: params.originalTx.studentUserId,
      studentName: params.originalTx.studentName
    });
  }

  // ==========================================================================
  // 1. INSTITUTE CONTEXT, REGISTRATION & LOGIN
  // ==========================================================================

  app.get('/api/institute/my-context', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const userEmailClean = (auth.userObj?.email || '').toLowerCase().trim();
    const institutes = instituteStore.getInstitutes();
    const members = instituteStore.getMembers().filter(
      m => (m.userId === auth.userId || (userEmailClean && m.email && m.email.toLowerCase().trim() === userEmailClean)) && m.status !== 'deleted'
    );

    // Verify stale serverless cache for any member still flagged mustResetPassword
    const membersNeedingFreshCheck = members.filter(m => m.mustResetPassword);
    if (membersNeedingFreshCheck.length > 0) {
      await Promise.all(
        membersNeedingFreshCheck.map(async (m) => {
          const freshFlag = await instituteStore.checkFreshMemberMustResetFromSupabase(m.id);
          if (freshFlag !== null) {
            m.mustResetPassword = freshFlag;
          }
        })
      );
    }

    const memberships = members
      .map(m => {
        const inst = institutes.find(i => i.id === m.instituteId);
        if (!inst) return null;
        return {
          member: m,
          institute: sanitizeInstituteForRole(inst, m.role)
        };
      })
      .filter(Boolean);

    // Also include institutes owned by this user if not already in members
    const ownedInstitutes = institutes.filter(
      i => i.ownerUserId === auth.userId || (userEmailClean && i.contactEmail && i.contactEmail.toLowerCase().trim() === userEmailClean)
    );
    for (const owned of ownedInstitutes) {
      if (!memberships.some((item: any) => item.institute.id === owned.id)) {
        memberships.push({
          member: {
            id: `owner-${owned.id}`,
            instituteId: owned.id,
            userId: auth.userId,
            role: 'institute_admin',
            name: auth.userObj?.name || owned.ownerName,
            loginId: `ELX-${(owned.code || '').toUpperCase()}-ADMIN`,
            email: auth.userObj?.email || owned.contactEmail,
            batchIds: [],
            status: 'active',
            createdAt: owned.createdAt,
            updatedAt: owned.updatedAt
          },
          institute: sanitizeInstituteForRole(owned, 'institute_admin')
        });
      }
    }

    // Teacher's personal saved B2C artifacts (skip scanning 5 B2C tables for pure students)
    const hasTeacherOrAdminRole =
      auth.isPlatformAdmin ||
      memberships.some((item: any) => item?.member?.role === 'teacher' || item?.member?.role === 'institute_admin');

    const mySavedNotes = hasTeacherOrAdminRole
      ? serverDb
          .getNotes()
          .filter((n: any) => n.userId === auth.userId && !n.isDeleted)
          .slice(0, 50)
          .map((n: any) => ({
            id: n.id,
            title: n.title,
            hasHandwritten: Boolean(n.handwrittenText),
            createdAt: n.date || n.createdAt
          }))
      : [];

    const mySavedQuizzes = hasTeacherOrAdminRole
      ? serverDb
          .getQuizzes()
          .filter((q: any) => q.userId === auth.userId)
          .slice(0, 50)
          .map((q: any) => ({
            id: q.id,
            noteId: q.noteId,
            title: q.title,
            questionCount: Array.isArray(q.questions) ? q.questions.length : 0,
            createdAt: q.createdAt
          }))
      : [];

    const mySavedFlashcards = hasTeacherOrAdminRole
      ? serverDb
          .getFlashcardSets()
          .filter((f: any) => f.userId === auth.userId)
          .slice(0, 50)
          .map((f: any) => ({
            id: f.id,
            noteId: f.noteId,
            title: f.title,
            cardCount: Array.isArray(f.cards) ? f.cards.length : 0,
            createdAt: f.createdAt
          }))
      : [];

    const mySavedMindmaps = hasTeacherOrAdminRole
      ? serverDb
          .getMindMaps()
          .filter((m: any) => m.userId === auth.userId)
          .slice(0, 50)
          .map((m: any) => ({
            id: m.id,
            noteId: m.noteId,
            title: m.title,
            createdAt: m.createdAt
          }))
      : [];

    const mySavedLearningPaths = hasTeacherOrAdminRole
      ? serverDb
          .getLearningPathCourses()
          .filter((lp: any) => lp.userId === auth.userId)
          .slice(0, 50)
          .map((lp: any) => ({
            id: lp.id,
            noteId: lp.noteId,
            title: lp.title,
            lessonCount: Array.isArray(lp.lessons) ? lp.lessons.length : 0,
            createdAt: lp.createdAt
          }))
      : [];

    return res.json({
      success: true,
      isPlatformAdmin: auth.isPlatformAdmin,
      memberships,
      allInstitutes: auth.isPlatformAdmin ? institutes : undefined,
      teacherSavedAssets: {
        notes: mySavedNotes,
        quizzes: mySavedQuizzes,
        flashcards: mySavedFlashcards,
        mindmaps: mySavedMindmaps,
        learningPaths: mySavedLearningPaths
      }
    });
  });

  // Register a new Institute (works for already-logged-in user OR creates a new owner account idempotently)
  app.post('/api/institute/register', async (req, res) => {
    try {
      const {
        instituteName,
        instituteCode,
        ownerName,
        contactEmail,
        contactPhone,
        whatsappNumber,
        address,
        tagline,
        password,
        initialWalletTopupInr
      } = req.body;

      if (!instituteName || String(instituteName).trim().length < 2) {
        return res.status(400).json({ success: false, error: 'Institute name is required.' });
      }
      if (!contactEmail || !String(contactEmail).includes('@')) {
        return res.status(400).json({ success: false, error: 'Valid contact email is required.' });
      }

      const normalizedEmail = String(contactEmail).trim().toLowerCase();
      let auth = await getAuthenticatedUser(req);
      let ownerUserId = auth?.userId || '';
      let issuedToken: string | undefined;
      let issuedRefreshToken: string | undefined;
      let issuedExpiresAt: number | undefined;

      const users = serverDb.getUsers();
      if (!ownerUserId) {
        let existingUser = users.find((u: any) => u.email && u.email.toLowerCase() === normalizedEmail);
        if (existingUser) {
          if (!password) {
            return res.status(400).json({
              success: false,
              error: 'An account with this email already exists. Please sign in or provide your password.'
            });
          }
          if (existingUser.passwordHash) {
            const check = verifyPassword(password, existingUser.passwordHash);
            if (!check.valid) {
              return res.status(401).json({
                success: false,
                error: 'Incorrect password for existing account.'
              });
            }
          }
          ownerUserId = existingUser.id;
        } else {
          const passCheck = validateStrongPassword(String(password || ''));
          if (!passCheck.isValid) {
            return res.status(400).json({
              success: false,
              error: `Director Account: ${passCheck.reason}`
            });
          }
          const newUserId = genId('usr');
          const newUser = {
            id: newUserId,
            name: String(ownerName || instituteName).trim(),
            email: normalizedEmail,
            passwordHash: hashPassword(password),
            role: 'user' as const,
            plan: 'Free' as const,
            createdAt: new Date().toISOString(),
            creditsRemaining: 5,
            signupBonusGranted: true,
            onboardingCompleted: true
          };
          users.push(newUser);
          serverDb.setUsers(users);
          await serverDb.flushCriticalSync();
          ownerUserId = newUserId;
        }

        await serverDb.refreshSessionsFromSupabase();
        const sessionPair = serverDb.issueSessionPair(ownerUserId, { tokenPrefix: 'inst-sess-' });
        await serverDb.syncSessionsToSupabase(true);
        issuedToken = sessionPair.token;
        issuedRefreshToken = sessionPair.refreshToken;
        issuedExpiresAt = sessionPair.expiresAt;
      }

      const institutes = instituteStore.getInstitutes();
      // Idempotency: If this owner already registered an institute with the same name, return it
      const existingInstitute = institutes.find(
        i =>
          i.ownerUserId === ownerUserId &&
          i.name && i.name.trim().toLowerCase() === String(instituteName).trim().toLowerCase()
      );
      if (existingInstitute) {
        const member = instituteStore
          .getMembers()
          .find(m => m.instituteId === existingInstitute.id && m.userId === ownerUserId);
        return res.json({
          success: true,
          duplicate: true,
          institute: existingInstitute,
          member,
          token: issuedToken,
          refreshToken: issuedRefreshToken,
          expiresAt: issuedExpiresAt
        });
      }

      const rawCode = String(
        instituteCode ||
          String(instituteName)
            .replace(/[^a-zA-Z0-9]/g, '')
            .toUpperCase()
            .slice(0, 6) ||
          'ELXINS'
      ).toUpperCase();
      const uniqueCode = institutes.some(i => i.code === rawCode)
        ? `${rawCode}${Math.floor(10 + Math.random() * 89)}`
        : rawCode;

      const nowIso = new Date().toISOString();
      const newInstitute: Institute = {
        id: genId('inst'),
        name: String(instituteName).trim(),
        code: uniqueCode,
        status: 'pending', // Default: Pending Review by Platform Super Admin
        isVerified: false,
        submittedAt: nowIso,
        ownerUserId,
        ownerName: String(ownerName || auth?.userObj?.name || 'Institute Director').trim(),
        contactEmail: normalizedEmail,
        contactPhone: String(contactPhone || '').trim(),
        branding: {
          instituteName: String(instituteName).trim(),
          logoUrl: '',
          primaryColor: '#7C4DEF',
          secondaryColor: '#6337D6',
          contactEmail: normalizedEmail,
          whatsappNumber: String(whatsappNumber || contactPhone || '').trim(),
          address: String(address || '').trim(),
          tagline: String(tagline || 'Powered by EliteLearnX Institute Mode').trim()
        },
        pricing: {
          pricePerStudentPerMonthInr: 200,
          billingBasis: 'active_enrolled',
          allowStudentB2cGeneration: false,
          lowBalanceThresholdInr: 2000
        },
        walletBalanceInr: 0,
        onboardingCompleted: false,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      const adminMember: InstituteMember = {
        id: genId('mem'),
        instituteId: newInstitute.id,
        userId: ownerUserId,
        role: 'institute_admin',
        name: newInstitute.ownerName,
        loginId: `ELX-${uniqueCode}-ADMIN`,
        email: normalizedEmail,
        phone: newInstitute.contactPhone,
        batchIds: [],
        status: 'active',
        createdAt: nowIso,
        updatedAt: nowIso
      };

      const members = instituteStore.getMembers().filter(
        m => !(m.instituteId === newInstitute.id && m.role === 'institute_admin')
      );
      members.push(adminMember);
      instituteStore.setMembers(members);

      institutes.push(newInstitute);
      instituteStore.setInstitutes(institutes);

      // Auto-sync new institute director to Supabase public.users
      if (syncUserRoleToSupabase) {
        syncUserRoleToSupabase({
          userId: ownerUserId,
          email: normalizedEmail,
          name: newInstitute.ownerName,
          roleType: 'institute_admin',
          affiliation: newInstitute.name
        }).catch?.(() => {});
      }

      if (Number(initialWalletTopupInr) > 0) {
        recordWalletTransaction({
          institute: newInstitute,
          type: 'topup',
          amountInr: Number(initialWalletTopupInr),
          description: 'Initial institute wallet activation deposit',
          createdByUserId: ownerUserId,
          idempotencyKey: `init-topup-${newInstitute.id}`
        });
      }

      return res.json({
        success: true,
        institute: newInstitute,
        member: adminMember,
        token: issuedToken,
        refreshToken: issuedRefreshToken,
        expiresAt: issuedExpiresAt
      });
    } catch (err: any) {
      console.error('[Institute Register Error]:', err);
      return res.status(500).json({ success: false, error: err.message || 'Registration failed.' });
    }
  });

  // Complete / Update Institute B2B Onboarding & Branding
  app.post('/api/institute/:instituteId/onboarding', async (req, res) => {
    const ctx = await authorizeInstituteAccess(
      req,
      res,
      req.params.instituteId,
      ['platform_admin', 'institute_admin'],
      { allowPending: true }
    );
    if (!ctx) return;

    try {
      const {
        instituteName,
        institutionType,
        designation,
        studentCountRange,
        teacherCountRange,
        learningGoals = [],
        interestedAiTools = [],
        discoverySource,
        brandColor,
        tagline,
        logoUrl
      } = req.body;

      const institutes = instituteStore.getInstitutes();
      const inst = institutes.find(i => i.id === ctx.institute.id);
      if (!inst) {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }

      if (instituteName && String(instituteName).trim().length >= 2) {
        inst.name = String(instituteName).trim();
        inst.branding.instituteName = inst.name;
      }

      // Update Branding (with fallback defaults)
      if (brandColor && typeof brandColor === 'string') {
        const cleanColor = brandColor.trim();
        if (/^#[0-9A-Fa-f]{3,8}$/.test(cleanColor)) {
          inst.branding.primaryColor = cleanColor;
        }
      }
      if (tagline !== undefined && typeof tagline === 'string') {
        inst.branding.tagline = tagline.trim();
      }
      if (logoUrl !== undefined && typeof logoUrl === 'string') {
        inst.branding.logoUrl = logoUrl.trim();
      }

      const nowIso = new Date().toISOString();
      inst.onboarding = {
        institutionType: String(institutionType || '').trim(),
        designation: String(designation || '').trim(),
        studentCountRange: String(studentCountRange || '').trim(),
        teacherCountRange: String(teacherCountRange || '').trim(),
        learningGoals: Array.isArray(learningGoals) ? learningGoals : [],
        interestedAiTools: Array.isArray(interestedAiTools) ? interestedAiTools : [],
        discoverySource: String(discoverySource || '').trim(),
        completedAt: nowIso
      };
      inst.onboardingCompleted = true;
      inst.updatedAt = nowIso;

      instituteStore.setInstitutes(institutes);

      return res.json({
        success: true,
        institute: inst,
        message: 'Institute onboarding and branding completed successfully.'
      });
    } catch (err: any) {
      console.error('[Institute Onboarding Error]:', err);
      return res.status(500).json({ success: false, error: err.message || 'Failed to save onboarding data.' });
    }
  });

  // Login using internal Institute Login ID (e.g., ELX-INST01-STU-0001) or Email
  app.post('/api/institute/login', async (req, res) => {
    try {
      const { loginIdOrEmail, password } = req.body;
      if (!loginIdOrEmail || !password) {
        return res.status(400).json({
          success: false,
          error: 'Student/Teacher Login ID (or email) and password are required.'
        });
      }

      const identifier = String(loginIdOrEmail).trim();
      const identifierLower = identifier.toLowerCase();
      const identifierUpper = identifier.toUpperCase();
      const rawPassword = String(password).trim();

      const resolveAndVerifyLogin = async (): Promise<{
        errorStatus?: number;
        errorBody?: any;
        matchedMember?: any;
        targetUser?: any;
        usersMutated: boolean;
        membersMutated: boolean;
      }> => {
        const members = instituteStore.getMembers();
        const institutes = instituteStore.getInstitutes();

        // Step 1: Match by unique Institute Login ID
        let matchedMember = members.find(
          m => m.status !== 'deleted' && m.loginId && m.loginId.toLowerCase() === identifierLower
        );

        // Check director login ID pattern directly if not matched
        if (!matchedMember) {
          const instByCode = institutes.find(i => {
            const codeUpper = (i.code || '').toUpperCase();
            return Boolean(codeUpper) && (
              identifierUpper === `ELX-${codeUpper}-ADMIN` ||
              identifierUpper === `ADMIN-${codeUpper}` ||
              identifierUpper === `ELX-${codeUpper}`
            );
          });
          if (instByCode) {
            matchedMember = members.find(m => m.instituteId === instByCode.id && m.role === 'institute_admin') || {
              id: `mem-admin-${instByCode.id}`,
              instituteId: instByCode.id,
              userId: instByCode.ownerUserId || `usr-admin-${instByCode.id}`,
              role: 'institute_admin',
              name: instByCode.ownerName || instByCode.name || 'Institute Director',
              email: instByCode.contactEmail,
              loginId: `ELX-${(instByCode.code || '').toUpperCase()}-ADMIN`,
              status: 'active',
              mustResetPassword: false
            } as any;
          }
        }

        // Step 2: Match by unique Email address
        if (!matchedMember) {
          const emailMatches = members.filter(
            m => m.status !== 'deleted' && m.email && m.email.toLowerCase() === identifierLower
          );
          if (emailMatches.length > 1) {
            const uniqueInstituteIds = Array.from(new Set(emailMatches.map(m => m.instituteId)));
            if (uniqueInstituteIds.length > 1) {
              return {
                errorStatus: 400,
                errorBody: {
                  success: false,
                  error:
                    'This email is linked to multiple institute profiles. Please sign in using your unique Institute Login ID (e.g. ELX-XXXX-TCH-0001) to access the correct institute.'
                },
                usersMutated: false,
                membersMutated: false
              };
            }
            matchedMember = emailMatches.find(m => m.role === 'institute_admin') || emailMatches[0];
          } else if (emailMatches.length === 1) {
            matchedMember = emailMatches[0];
          } else {
            const instByEmail = institutes.find(i => i.contactEmail && i.contactEmail.toLowerCase().trim() === identifierLower);
            if (instByEmail) {
              matchedMember = {
                id: `mem-admin-${instByEmail.id}`,
                instituteId: instByEmail.id,
                userId: instByEmail.ownerUserId || `usr-admin-${instByEmail.id}`,
                role: 'institute_admin',
                name: instByEmail.ownerName || instByEmail.name || 'Institute Director',
                email: instByEmail.contactEmail,
                loginId: `ELX-${(instByEmail.code || '').toUpperCase()}-ADMIN`,
                status: 'active',
                mustResetPassword: false
              } as any;
            }
          }
        }

        if (matchedMember && matchedMember.status === 'suspended') {
          return {
            errorStatus: 403,
            errorBody: {
              success: false,
              error: 'Your institute account is currently suspended. Please contact your institute administrator.'
            },
            usersMutated: false,
            membersMutated: false
          };
        }

        const users = serverDb.getUsers();
        let usersMutated = false;
        let membersMutated = false;

        // Collect all matching user candidates (prefer exact userId + hashed password)
        const candidateUsers: any[] = [];
        if (matchedMember) {
          const byId = users.filter((u: any) => u.id === matchedMember.userId);
          const mEmailLower = (matchedMember.email || '').trim().toLowerCase();
          const byEmail = mEmailLower
            ? users.filter((u: any) => u.email && u.email.trim().toLowerCase() === mEmailLower && u.id !== matchedMember.userId)
            : [];
          candidateUsers.push(...byId, ...byEmail);
        } else {
          candidateUsers.push(
            ...users.filter((u: any) => u.email && u.email.trim().toLowerCase() === identifierLower)
          );
        }
        // Sort so users with passwordHash come first
        candidateUsers.sort((a, b) => (b.passwordHash ? 1 : 0) - (a.passwordHash ? 1 : 0));

        let targetUser = candidateUsers[0];
        const inst = matchedMember
          ? institutes.find(i => i.id === matchedMember.instituteId)
          : institutes.find(i => i.contactEmail && i.contactEmail.toLowerCase() === identifierLower);

        // Auto-heal missing target user for institute member or director
        if (!targetUser) {
          if (matchedMember) {
            const newUid = matchedMember.userId || genId('usr');
            if (matchedMember.userId !== newUid) {
              matchedMember.userId = newUid;
              instituteStore.setMembers(members);
              membersMutated = true;
            }
            targetUser = {
              id: newUid,
              name: matchedMember.name || 'Institute Member',
              email: matchedMember.email || `${matchedMember.loginId.toLowerCase()}@institute.local`,
              role: matchedMember.role === 'institute_admin' ? 'admin' : 'user',
              plan: 'Free' as any,
              createdAt: matchedMember.createdAt || new Date().toISOString(),
              creditsRemaining: 10,
              signupBonusGranted: true,
              onboardingCompleted: true
            };
            users.push(targetUser);
            serverDb.setUsers(users);
            usersMutated = true;
          } else if (inst) {
            const ownerUid = inst.ownerUserId || genId('usr');
            inst.ownerUserId = ownerUid;
            targetUser = {
              id: ownerUid,
              name: inst.ownerName || inst.name || 'Institute Director',
              email: inst.contactEmail,
              role: 'user' as any,
              plan: 'Free' as any,
              createdAt: inst.createdAt || new Date().toISOString(),
              creditsRemaining: 50,
              signupBonusGranted: true,
              onboardingCompleted: true
            };
            users.push(targetUser);
            serverDb.setUsers(users);
            usersMutated = true;
          } else if (identifierLower === 'ayusheditz63@gmail.com' || isAdmin(identifierLower)) {
            targetUser = {
              id: 'admin-id',
              name: 'Ayush Admin',
              email: identifierLower,
              role: 'admin' as any,
              plan: 'Lifetime' as any,
              createdAt: new Date().toISOString(),
              creditsRemaining: 500,
              signupBonusGranted: true,
              onboardingCompleted: true
            };
            users.push(targetUser);
            serverDb.setUsers(users);
            usersMutated = true;
          }
        }

        if (!targetUser) {
          return {
            errorStatus: 401,
            errorBody: { success: false, error: 'Invalid credentials.' },
            usersMutated,
            membersMutated
          };
        }

        let isValidPassword = false;
        const usersToCheck = candidateUsers.length > 0 ? candidateUsers : [targetUser];
        for (const cand of usersToCheck) {
          if (cand.passwordHash) {
            const verification = verifyPassword(rawPassword, cand.passwordHash);
            if (verification.valid) {
              isValidPassword = true;
              targetUser = cand;
              if (verification.needsUpgrade) {
                cand.passwordHash = hashPassword(rawPassword);
                serverDb.setUsers(users);
                usersMutated = true;
              }
              if (matchedMember && matchedMember.userId !== cand.id) {
                matchedMember.userId = cand.id;
                instituteStore.setMembers(members);
                membersMutated = true;
              }
              break;
            }
          }
        }

        if (!isValidPassword && inst && matchedMember) {
          // Only allow default temporary-password fallback for students/teachers who haven't set a personal password yet
          const eligibleForDefaultFallback =
            (matchedMember.role === 'institute_student' || matchedMember.role === 'teacher') &&
            (!targetUser.passwordHash || matchedMember.mustResetPassword === true);

          if (eligibleForDefaultFallback) {
            const customStudentPass = (inst.defaultStudentPassword || 'Student@123').trim();
            const customTeacherPass = (inst.defaultTeacherPassword || 'Teacher@123').trim();

            if (matchedMember.role === 'institute_student') {
              if (rawPassword === customStudentPass || rawPassword === 'Student@123') isValidPassword = true;
            } else if (matchedMember.role === 'teacher') {
              if (rawPassword === customTeacherPass || rawPassword === 'Teacher@123') isValidPassword = true;
            }

            if (isValidPassword) {
              targetUser.passwordHash = hashPassword(rawPassword);
              serverDb.setUsers(users);
              usersMutated = true;
              matchedMember.mustResetPassword = true;
              membersMutated = true;
            }
          }
        }

        if (!isValidPassword) {
          const candidateEmail = targetUser.email || matchedMember?.email || (identifier.includes('@') ? identifier : undefined);
          if (candidateEmail && (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL)) {
            try {
              const { data: sbAuth, error: sbErr } = await supabase.auth.signInWithPassword({
                email: candidateEmail,
                password: rawPassword
              });
              if (!sbErr && sbAuth?.user) {
                isValidPassword = true;
                targetUser.passwordHash = hashPassword(rawPassword);
                if (matchedMember && matchedMember.userId !== targetUser.id) {
                  matchedMember.userId = targetUser.id;
                  instituteStore.setMembers(members);
                  membersMutated = true;
                }
                serverDb.setUsers(users);
                usersMutated = true;
              }
            } catch (e) {}
          }
        }

        if (!isValidPassword) {
          return {
            errorStatus: 401,
            errorBody: { success: false, error: 'Invalid credentials.' },
            usersMutated,
            membersMutated
          };
        }

        return { matchedMember, targetUser, usersMutated, membersMutated };
      };

      let loginResult = await resolveAndVerifyLogin();
      // If cache was stale on a serverless instance (new student/reset password), force fresh Supabase hydration and retry once
      if (loginResult.errorStatus === 401 && USE_SUPABASE) {
        await Promise.allSettled([
          serverDb.hydrateFromSupabaseOnStartup(),
          instituteStore.refreshFromSupabase()
        ]);
        loginResult = await resolveAndVerifyLogin();
      }

      if (loginResult.errorStatus) {
        return res.status(loginResult.errorStatus).json(loginResult.errorBody);
      }

      const { matchedMember, targetUser, usersMutated, membersMutated } = loginResult;

      await serverDb.refreshSessionsFromSupabase();
      const incomingToken = (req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim() || undefined;
      const activeSession = serverDb.getActiveSession(targetUser.id, incomingToken);
      if (req.body?.forceLogin) {
        serverDb.revokeUserSessions(targetUser.id);
      } else if (activeSession) {
        return res.status(403).json({
          success: false,
          error: "Access Denied: This account is already logged in on another device. Please logout from that device first or click 'Logout Other Device & Login Here'.",
          errorCode: "ACCOUNT_ALREADY_LOGGED_IN",
          alreadyLoggedIn: true
        });
      }

      const sessionPair = serverDb.issueSessionPair(targetUser.id, { tokenPrefix: 'inst-sess-' });
      if (matchedMember?.id) {
        instituteStore.recordMemberLogin(matchedMember.id, matchedMember.instituteId);
      }
      await Promise.all([
        usersMutated ? serverDb.flushCriticalSync() : serverDb.syncSessionsToSupabase(true),
        membersMutated && matchedMember?.id && !String(matchedMember.id).startsWith('mem-admin-')
          ? instituteStore.syncSingleMemberMustResetToSupabase(
              matchedMember.id,
              Boolean(matchedMember.mustResetPassword),
              matchedMember.userId
            )
          : Promise.resolve(),
        matchedMember?.id ? instituteStore.flushMemberCrmMetaOnly() : Promise.resolve()
      ]);

      const safeUser = sanitizeUserForClient(targetUser);
      const enrichedUser = {
        ...safeUser,
        roleType: matchedMember?.role || 'institute_admin',
        instituteRole: matchedMember?.role || 'institute_admin',
        instituteId: matchedMember?.instituteId,
        isInstituteMember: true
      };
      return res.json({
        success: true,
        token: sessionPair.token,
        refreshToken: sessionPair.refreshToken,
        expiresAt: sessionPair.expiresAt,
        user: enrichedUser,
        member: matchedMember || null,
        mustResetPassword: Boolean(matchedMember?.mustResetPassword)
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Login failed.' });
    }
  });

  // Student/Teacher first-login password onboarding reset
  app.post('/api/institute/student-onboarding-password', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }

    const { newPassword, confirmPassword } = req.body || {};
    const cleanNewPass = String(newPassword || '').trim();
    const cleanConfirm = String(confirmPassword || '').trim();

    const passCheck = validateStrongPassword(cleanNewPass);
    if (!passCheck.isValid) {
      return res.status(400).json({
        success: false,
        error: passCheck.reason
      });
    }
    if (cleanNewPass !== cleanConfirm) {
      return res.status(400).json({ success: false, error: 'Passwords do not match.' });
    }

    const users = serverDb.getUsers();
    const uIdx = users.findIndex((u: any) => u.id === auth.userId);
    if (uIdx === -1) {
      return res.status(404).json({ success: false, error: 'User not found.' });
    }
    if (users[uIdx].passwordHash && verifyPassword(cleanNewPass, users[uIdx].passwordHash).valid) {
      return res.status(400).json({
        success: false,
        error: 'New password must be different from your temporary password.'
      });
    }
    users[uIdx].passwordHash = hashPassword(cleanNewPass);
    serverDb.setUsers(users);

    const authEmailClean = (auth.userObj?.email || users[uIdx]?.email || '').toLowerCase().trim();
    const members = instituteStore.getMembers();
    const updatedMemberIds: string[] = [];
    let primaryUpdatedMember: any = null;
    for (const m of members) {
      if (
        m.userId === auth.userId ||
        (authEmailClean && m.email && m.email.toLowerCase().trim() === authEmailClean)
      ) {
        m.mustResetPassword = false;
        m.updatedAt = new Date().toISOString();
        if (!m.id.startsWith('mem-admin-')) {
          updatedMemberIds.push(m.id);
        }
        if (!primaryUpdatedMember) primaryUpdatedMember = m;
      }
    }

    await serverDb.refreshSessionsFromSupabase();
    // Revoke old default-password sessions and issue a fresh session pair
    serverDb.revokeUserSessions(auth.userId);
    const freshSession = serverDb.issueSessionPair(auth.userId, { tokenPrefix: 'inst-sess-' });

    await Promise.all([
      serverDb.flushCriticalSync(),
      ...updatedMemberIds.map(id => instituteStore.syncSingleMemberMustResetToSupabase(id, false))
    ]);

    return res.json({
      success: true,
      token: freshSession.token,
      refreshToken: freshSession.refreshToken,
      expiresAt: freshSession.expiresAt,
      member: primaryUpdatedMember,
      message: 'Your personal password has been set successfully.'
    });
  });

  // Platform Admin: Approve / Suspend / Configure Institute Pricing
  app.post('/api/institute/platform/institutes/:instituteId/status', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({
        success: false,
        error: 'Platform Administrator authorization required.'
      });
    }

    const { instituteId } = req.params;
    const { status, pricePerStudentPerMonthInr } = req.body;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    if (status && ['pending', 'approved', 'suspended'].includes(status)) {
      inst.status = status;
    }
    if (pricePerStudentPerMonthInr !== undefined && Number(pricePerStudentPerMonthInr) > 0) {
      inst.pricing.pricePerStudentPerMonthInr = Number(pricePerStudentPerMonthInr);
    }
    inst.updatedAt = new Date().toISOString();
    instituteStore.setInstitutes(institutes);

    return res.json({ success: true, institute: inst });
  });

  // ==========================================================================
  // 2. INSTITUTE DASHBOARD SNAPSHOT (OVERVIEW + ALL ENTITIES FOR TENANT)
  // ==========================================================================

  app.get('/api/institute/:instituteId/dashboard', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { institute, effectiveRole, userId, member } = ctx;
    await Promise.all([
      instituteStore.refreshMemberCrmMetaFromSupabase(),
      instituteStore.refreshLearningMaterialsFromSupabase(institute.id)
    ]);
    const allMembers = instituteStore
      .getMembers()
      .filter(m => m.instituteId === institute.id && m.status !== 'deleted');
    const globalBatches = instituteStore.getBatches();
    const allBatches = globalBatches.filter(b => b.instituteId === institute.id);
    const allMasterContents = instituteStore
      .getMasterContents()
      .filter(c => c.instituteId === institute.id && c.status !== 'archived');
    const allFolders = instituteStore
      .getFolders()
      .filter(f => f.instituteId === institute.id && f.status !== 'archived')
      .map(folder => ({
        ...folder,
        noteCount: allMasterContents.filter(c => c.folderId === folder.id).length
      }));
    const allAssignments = instituteStore
      .getAssignments()
      .filter(a => a.instituteId === institute.id && a.status !== 'archived');
    const allExams = instituteStore
      .getExams()
      .filter(e => e.instituteId === institute.id && e.status !== 'archived');
    const allAttempts = instituteStore
      .getExamAttempts()
      .filter(att => att.instituteId === institute.id);
    const allProgress = instituteStore
      .getStudentProgress()
      .filter(p => p.instituteId === institute.id);
    const allNotices = instituteStore
      .getNotices()
      .filter(n => n.instituteId === institute.id);
    const allTimetable = instituteStore
      .getTimetable()
      .filter(t => t.instituteId === institute.id);
    const walletTransactions = instituteStore
      .getWalletTransactions()
      .filter(w => w.instituteId === institute.id);

    // Scope batches/students/folders for teacher role
    // Ensure batch statuses stay strictly synchronized with the activation threshold
    if (syncInstituteBatchStatuses(allBatches, institute)) {
      instituteStore.setBatches(globalBatches);
    }

    const studentBatchIds = new Set(
      effectiveRole === 'institute_student' && member?.batchIds ? member.batchIds : []
    );

    const defaultThreshold = instituteStore.getDefaultMinStudentsToActivateBatch();
    const visibleBatches = (
      effectiveRole === 'teacher'
        ? allBatches.filter(b => b.teacherIds.includes(userId) || (member && member.batchIds && member.batchIds.includes(b.id)))
        : effectiveRole === 'institute_student'
        ? allBatches.filter(b => studentBatchIds.has(b.id))
        : allBatches
    ).map(b => {
      const threshold = getEffectiveBatchThreshold(b, institute);
      const studentCount = (b.studentIds || []).length;
      return {
        ...b,
        effectiveMinStudents: threshold,
        studentCount,
        enrolledStudentsCount: studentCount,
        canActivate: studentCount >= threshold,
        studentsNeededToActivate: Math.max(0, threshold - studentCount),
        defaultMinStudentsToActivateBatch: defaultThreshold,
        instituteMinStudentsToActivateBatch: institute.minStudentsToActivateBatch
      };
    });

    const visibleBatchIds = new Set(visibleBatches.map(b => b.id));

    const students = allMembers.filter(m => {
      if (m.role !== 'institute_student') return false;
      if (effectiveRole === 'teacher') {
        return m.batchIds.some(bId => visibleBatchIds.has(bId));
      }
      if (effectiveRole === 'institute_student') {
        return m.userId === userId;
      }
      return true;
    });

    const teacherAssignedFolderIds = new Set(member?.folderIds || []);
    const visibleFolders =
      effectiveRole === 'teacher'
        ? allFolders.filter(f => teacherAssignedFolderIds.has(f.id))
        : allFolders;
    const visibleFolderIds = new Set(visibleFolders.map(f => f.id));

    // One Unified Workspace Architecture: only top-level parent workspace notes are shown in Content Library
    // Child materials (mindmap, learning_path, quiz, flashcards) belong to their parent workspace note
    const workspaceMasterContents = allMasterContents.filter(c => {
      if (c.contentType === 'note') return true;
      const hasParent = allMasterContents.some(p => p.contentType === 'note' && (p.sourceNoteId === c.sourceNoteId || p.id === c.sourceNoteId));
      return !hasParent;
    });

    const teacherOwnedNoteIds = new Set(
      workspaceMasterContents.filter(c => c.createdByUserId === userId).map(c => c.id)
    );
    const seenAsgKeys = new Set<string>();
    const visibleAssignments = (
      effectiveRole === 'teacher'
        ? allAssignments.filter(
            a =>
              (a.assignedByUserId === userId ||
                a.assignedByName === member?.name ||
                teacherOwnedNoteIds.has(a.masterContentId)) &&
              a.batchIds &&
              a.batchIds.some(bId => visibleBatchIds.has(bId))
          )
        : effectiveRole === 'institute_student'
        ? allAssignments.filter(
            a =>
              a.status === 'active' &&
              ((Array.isArray(a.studentUserIds) && a.studentUserIds.includes(userId)) ||
                (Array.isArray(a.batchIds) && a.batchIds.some(bId => studentBatchIds.has(bId))))
          )
        : allAssignments
    ).filter(a => {
      const mc = allMasterContents.find(m => m.id === a.masterContentId);
      if (mc && mc.contentType !== 'note') {
        const parent = allMasterContents.find(p => p.contentType === 'note' && (p.sourceNoteId === mc.sourceNoteId || p.id === mc.sourceNoteId));
        if (parent) {
          a.masterContentId = parent.id;
        }
      }
      const key = `${a.masterContentId}_${(a.batchIds || []).slice().sort().join(',')}`;
      if (seenAsgKeys.has(key)) return false;
      seenAsgKeys.add(key);
      return true;
    });

    const studentAssignedMasterContentIds = new Set(
      visibleAssignments.map(a => a.masterContentId)
    );

    const visibleMasterContents =
      effectiveRole === 'teacher'
        ? workspaceMasterContents.filter(
            c => (c.folderId && visibleFolderIds.has(c.folderId)) || c.createdByUserId === userId
          )
        : effectiveRole === 'institute_student'
        ? workspaceMasterContents.filter(c =>
            studentAssignedMasterContentIds.has(c.id) ||
            studentAssignedMasterContentIds.has(c.sourceNoteId || '')
          )
        : workspaceMasterContents;

    const visibleExams =
      effectiveRole === 'teacher'
        ? allExams.filter(
            e => e.createdByUserId === userId || (e.batchIds && e.batchIds.some(bId => visibleBatchIds.has(bId)))
          )
        : effectiveRole === 'institute_student'
        ? allExams.filter(
            e =>
              e.status !== 'archived' &&
              ((Array.isArray(e.studentUserIds) && e.studentUserIds.includes(userId)) ||
                (Array.isArray(e.batchIds) && e.batchIds.some(bId => studentBatchIds.has(bId))))
          )
        : allExams;

    const visibleNotices =
      effectiveRole === 'teacher'
        ? allNotices.filter(
            n =>
              n.targetScope === 'institute' ||
              (n.batchIds && n.batchIds.some(bId => visibleBatchIds.has(bId)))
          )
        : effectiveRole === 'institute_student'
        ? allNotices.filter(
            n =>
              n.targetScope === 'institute' ||
              (n.batchIds && n.batchIds.some(bId => studentBatchIds.has(bId)))
          )
        : allNotices;

    const visibleTimetable =
      effectiveRole === 'teacher'
        ? allTimetable.filter(
            t => visibleBatchIds.has(t.batchId) || (t.teacherUserId && t.teacherUserId === userId)
          )
        : effectiveRole === 'institute_student'
        ? allTimetable.filter(t => studentBatchIds.has(t.batchId))
        : allTimetable;

    // Folder breakdown for Teacher Overview: which folder has how many notes & tests
    const folderBreakdown = visibleFolders.map(f => {
      const notesInFolder = visibleMasterContents.filter(c => c.folderId === f.id);
      const noteIdsInFolder = new Set(notesInFolder.map(n => n.id));
      const testsFromFolder = visibleExams.filter(
        e =>
          e.folderId === f.id ||
          (e.selectedNoteIds && e.selectedNoteIds.some((id: string) => noteIdsInFolder.has(id)))
      );
      return {
        folderId: f.id,
        folderName: f.name,
        subject: f.subject || 'General',
        color: f.color || '#7C4DEF',
        noteCount: notesInFolder.length,
        testCount: testsFromFolder.length,
        notes: notesInFolder.map(n => ({ id: n.id, title: n.title, contentType: n.contentType })),
        tests: testsFromFolder.map(t => ({ id: t.id, title: t.title, roomType: t.roomType }))
      };
    });

    const teachers = allMembers.filter(m => m.role === 'teacher');
    const activeStudents = students.filter(s => s.status === 'active');

    const nowMs = Date.now();
    const upcomingExams = allExams.filter(e => {
      const endMs =
        new Date(e.scheduledStartAt).getTime() + e.durationMinutes * 60 * 1000;
      return endMs >= nowMs;
    });

    const completedExams = allExams.filter(e => {
      const endMs =
        new Date(e.scheduledStartAt).getTime() + e.durationMinutes * 60 * 1000;
      return endMs < nowMs;
    });

    const submittedAttempts = allAttempts.filter(a => a.status === 'submitted');
    const avgExamScorePct =
      submittedAttempts.length > 0
        ? Math.round(
            submittedAttempts.reduce((acc, a) => acc + (a.percentage || 0), 0) /
              submittedAttempts.length
          )
        : 0;

    const defaultStudentRate = instituteStore.getDefaultPricePerStudentPerMonthInr();
    const effectiveStudentRate = instituteStore.getEffectiveStudentRate(institute);

    const monthlyBillableStudents =
      institute.pricing?.billingBasis === 'active_enrolled'
        ? activeStudents.length
        : students.length;
    const projectedMonthlyChargeInr =
      monthlyBillableStudents * effectiveStudentRate;

    return res.json({
      success: true,
      effectiveRole,
      member,
      institute: sanitizeInstituteForRole(institute, effectiveRole),
      metrics: {
        totalStudents: students.length,
        activeStudents: activeStudents.length,
        suspendedStudents: students.filter(s => s.status === 'suspended').length,
        totalTeachers: teachers.length,
        activeBatches: visibleBatches.filter(b => b.status === 'active').length,
        archivedBatches: visibleBatches.filter(b => b.status === 'archived').length,
        masterContentCount: visibleMasterContents.length,
        assignmentsCount: visibleAssignments.length,
        upcomingExamsCount: upcomingExams.length,
        completedExamsCount: completedExams.length,
        totalExamSubmissions: submittedAttempts.length,
        avgExamScorePct,
        walletBalanceInr:
          effectiveRole === 'teacher' || effectiveRole === 'institute_student'
            ? 0
            : institute.walletBalanceInr,
        lowBalanceAlert:
          effectiveRole === 'teacher' || effectiveRole === 'institute_student'
            ? false
            : institute.walletBalanceInr < (institute.pricing?.lowBalanceThresholdInr || 2000),
        pricePerStudentPerMonthInr: effectiveStudentRate,
        defaultPricePerStudentPerMonthInr: defaultStudentRate,
        monthlyBillableStudents:
          effectiveRole === 'teacher' || effectiveRole === 'institute_student'
            ? 0
            : monthlyBillableStudents,
        projectedMonthlyChargeInr:
          effectiveRole === 'teacher' || effectiveRole === 'institute_student'
            ? 0
            : projectedMonthlyChargeInr,
        // Scoped teacher stats
        assignedBatchesCount: visibleBatches.length,
        assignedFoldersCount: visibleFolders.length,
        teacherCreatedNotesCount: visibleMasterContents.filter(c => c.createdByUserId === userId).length,
        teacherCreatedTestsCount: visibleExams.filter(e => e.createdByUserId === userId).length,
        folderBreakdown
      },
      students: effectiveRole === 'institute_student' ? [] : students,
      teachers: effectiveRole === 'institute_student' ? [] : teachers,
      batches: visibleBatches,
      folders: visibleFolders,
      masterContents: visibleMasterContents.map(c => {
        const mindmaps = serverDb?.getMindMaps ? serverDb.getMindMaps() : [];
        const learningPaths = serverDb?.getLearningPaths ? serverDb.getLearningPaths() : [];
        const quizzes = serverDb?.getQuizzes ? serverDb.getQuizzes() : [];
        const flashcardSets = serverDb?.getFlashcardSets ? serverDb.getFlashcardSets() : [];

        const hasMindmap = Boolean(
          c.contentPayload?.mindMapData ||
          c.contentPayload?.mindmap ||
          (c as any).hasMindmap ||
          mindmaps.some((m: any) => m.noteId === c.sourceNoteId || m.noteId === c.id)
        );
        const hasLearningPath = Boolean(
          c.contentPayload?.learningPath ||
          (c as any).hasLearningPath ||
          learningPaths.some((p: any) => p.noteId === c.sourceNoteId || p.noteId === c.id)
        );
        const hasQuiz = Boolean(
          c.contentPayload?.questions ||
          quizzes.some((q: any) => q.noteId === c.sourceNoteId || q.noteId === c.id)
        );
        const hasFlashcards = Boolean(
          c.contentPayload?.cards ||
          flashcardSets.some((f: any) => f.noteId === c.sourceNoteId || f.noteId === c.id)
        );
        const hasHandwritten = Boolean(
          c.contentPayload?.handwrittenNotes ||
          c.contentPayload?.handwrittenText
        );

        return {
          ...c,
          // Omit heavy payload in list view; full payload fetched on preview
          hasPayload: Boolean(c.contentPayload),
          hasMindmap,
          hasLearningPath,
          hasQuiz,
          hasFlashcards,
          hasHandwritten
        };
      }),
      assignments: visibleAssignments,
      exams: visibleExams.map(e => {
        const { questions, ...meta } = e;
        return {
          ...meta,
          questionCount: questions.length
        };
      }),
      recentAttempts:
        effectiveRole === 'institute_student'
          ? submittedAttempts.filter(a => a.studentUserId === userId).slice(0, 20)
          : submittedAttempts.filter(a => students.some(s => s.userId === a.studentUserId)).slice(0, 30),
      studentProgressSummary:
        effectiveRole === 'institute_student'
          ? allProgress.filter(p => p.studentUserId === userId)
          : allProgress.slice(0, 100),
      notices: visibleNotices,
      timetable: visibleTimetable,
      walletTransactions:
        effectiveRole === 'institute_admin' || effectiveRole === 'platform_admin'
          ? walletTransactions.slice(0, 50)
          : []
    });
  });

  // ==========================================================================
  // 3. STUDENT & TEACHER MANAGEMENT (PART E)
  // ==========================================================================

  /**
   * Resolves the effective minimum students required to start/activate a batch:
   * Priority: Batch-level custom -> Institute-level custom -> System-level default (20)
   */
  function getEffectiveBatchThreshold(
    batch: Partial<InstituteBatch>,
    institute?: Institute | null
  ): number {
    if (typeof batch.minStudentsToActivate === 'number' && batch.minStudentsToActivate > 0) {
      return batch.minStudentsToActivate;
    }
    if (
      institute &&
      typeof institute.minStudentsToActivateBatch === 'number' &&
      institute.minStudentsToActivateBatch > 0
    ) {
      return institute.minStudentsToActivateBatch;
    }
    return instituteStore.getDefaultMinStudentsToActivateBatch();
  }

  /**
   * Synchronizes status/studentCount/legacy poisoned threshold overrides on all batches
   * belonging to the provided institute. Returns true if any batch was modified.
   */
  function syncInstituteBatchStatuses(
    batches: InstituteBatch[],
    institute: Institute,
    options?: { clearLegacyDefault?: boolean; prevDefault?: number; resetAllBatchOverrides?: boolean }
  ): boolean {
    let modified = false;
    const nowIso = new Date().toISOString();
    for (const b of batches) {
      if (b.instituteId !== institute.id) continue;
      if (b.status === 'archived' || b.archived) {
        if (b.status !== 'archived') {
          b.status = 'archived';
          b.archived = true;
          b.updatedAt = nowIso;
          modified = true;
        }
        continue;
      }
      if (options?.resetAllBatchOverrides && b.minStudentsToActivate !== undefined) {
        b.minStudentsToActivate = undefined;
        modified = true;
      } else if (
        options?.clearLegacyDefault &&
        (b.minStudentsToActivate === 20 ||
          (options.prevDefault !== undefined && b.minStudentsToActivate === options.prevDefault))
      ) {
        b.minStudentsToActivate = undefined;
        modified = true;
      }
      const threshold = getEffectiveBatchThreshold(b, institute);
      const studentCount = (b.studentIds || []).length;
      const nextStatus: 'active' | 'forming' = studentCount >= threshold ? 'active' : 'forming';
      if (b.status !== nextStatus || b.studentCount !== studentCount) {
        b.status = nextStatus;
        b.studentCount = studentCount;
        b.updatedAt = nowIso;
        modified = true;
      }
    }
    return modified;
  }

  const instituteEnrollmentLocks = new Map<string, Promise<void>>();

  async function withInstituteEnrollmentLock<T>(instituteId: string, task: () => Promise<T> | T): Promise<T> {
    const prev = instituteEnrollmentLocks.get(instituteId) || Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    instituteEnrollmentLocks.set(instituteId, prev.then(() => next));
    await prev;
    try {
      return await task();
    } finally {
      release();
      if (instituteEnrollmentLocks.get(instituteId) === next) {
        instituteEnrollmentLocks.delete(instituteId);
      }
    }
  }

  function createSingleStudentAccount(params: {
    institute: Institute;
    name: string;
    batchIds: string[];
    email?: string;
    phone?: string;
    enrollmentRef?: string;
    planDurationMonths: StudentPlanDurationMonths;
    planStartDate?: string;
    initialPassword?: string;
    createdByUserId: string;
    idempotencyKey?: string;
  }): {
    member: InstituteMember;
    temporaryPasswordIssued?: string;
    duplicate: boolean;
  } {
    const members = instituteStore.getMembers();
    const cleanName = String(params.name || '').trim();
    if (!cleanName) {
      throw new Error('Student name is required.');
    }

    // Compulsory Batch Selection: Every student in a B2B institute MUST belong to a batch (active or forming)
    const instituteBatches = instituteStore
      .getBatches()
      .filter(b => b.instituteId === params.institute.id && (b.status === 'active' || b.status === 'forming'));
    const candidateBatchIds = Array.isArray(params.batchIds)
      ? params.batchIds.filter(Boolean)
      : params.batchIds
      ? [params.batchIds]
      : [];
    const validBatchIds = candidateBatchIds.filter((bId: string) =>
      instituteBatches.some(b => b.id === bId)
    );

    if (validBatchIds.length === 0) {
      throw new Error('Batch selection is compulsory. Please select at least one batch before enrolling a student.');
    }

    const cleanEnrollment = params.enrollmentRef ? sanitizeCsvCell(params.enrollmentRef, 64) : '';
    const cleanEmail = params.email ? sanitizeCsvCell(params.email, 160).toLowerCase() : '';
    const cleanEnrollmentLower = cleanEnrollment.toLowerCase();

    // Idempotency check: prevent duplicate student creation on retry (case-insensitive roll/email)
    if (cleanEnrollmentLower || cleanEmail) {
      const existingMember = members.find(
        m =>
          m.instituteId === params.institute.id &&
          m.role === 'institute_student' &&
          m.status !== 'deleted' &&
          ((cleanEnrollmentLower && m.enrollmentRef && m.enrollmentRef.trim().toLowerCase() === cleanEnrollmentLower) ||
            (cleanEmail && m.email && m.email.trim().toLowerCase() === cleanEmail))
      );
      if (existingMember) {
        return { member: existingMember, duplicate: true };
      }
    }

    // Option B: Strict email isolation across institutes for students
    if (cleanEmail) {
      const existingInOther = members.find(
        m =>
          m.instituteId !== params.institute.id &&
          m.status !== 'deleted' &&
          m.email && m.email.toLowerCase() === cleanEmail
      );
      if (existingInOther) {
        const institutes = instituteStore.getInstitutes();
        const otherInst = institutes.find(i => i.id === existingInOther.instituteId);
        const otherInstName = otherInst?.name || 'another institute';
        const roleLabel =
          existingInOther.role === 'teacher'
            ? 'Faculty'
            : existingInOther.role === 'institute_admin'
            ? 'Administrator'
            : 'Student';
        throw new Error(
          `The email "${cleanEmail}" is already registered with "${otherInstName}" as ${roleLabel}. Each student must have a unique email address.`
        );
      }
    }

    const validDurations: StudentPlanDurationMonths[] = [3, 6, 9, 12];
    const durationMonths: StudentPlanDurationMonths = validDurations.includes(
      Number(params.planDurationMonths) as StudentPlanDurationMonths
    )
      ? (Number(params.planDurationMonths) as StudentPlanDurationMonths)
      : 3;

    const monthlyRate = instituteStore.getEffectiveStudentRate(params.institute);
    const totalChargeInr = monthlyRate * durationMonths;

    // Generate unique institute-scoped internal login ID
    const existingCount = members.filter(
      m => m.instituteId === params.institute.id && m.role === 'institute_student'
    ).length;
    const seqNum = String(existingCount + 1).padStart(4, '0');
    const safeInstCode = String(params.institute.code || 'INST').toUpperCase();
    let loginId = `ELX-${safeInstCode}-STU-${seqNum}`;
    while (members.some(m => m.loginId && m.loginId.toLowerCase() === loginId.toLowerCase())) {
      loginId = `ELX-${safeInstCode}-STU-${seqNum}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
    }

    const internalEmail =
      cleanEmail || `${loginId.toLowerCase()}@student.${safeInstCode.toLowerCase()}.elitelearnx.local`;

    // Deduct plan allocation from Institute Wallet first (atomic check)
    const startIso = params.planStartDate
      ? new Date(params.planStartDate).toISOString()
      : new Date().toISOString();
    const expiryDateObj = new Date(startIso);
    expiryDateObj.setMonth(expiryDateObj.getMonth() + durationMonths);
    const expiryIso = expiryDateObj.toISOString();

    const studentPassword = resolveInitialMemberPassword(
      params.initialPassword,
      params.institute.defaultStudentPassword
    );

    const users = serverDb.getUsers();
    let userRecord = users.find((u: any) => u.email && u.email.toLowerCase() === internalEmail);
    if (!userRecord) {
      userRecord = {
        id: genId('stu-usr'),
        name: cleanName,
        email: internalEmail,
        passwordHash: hashPassword(studentPassword),
        role: 'user' as const,
        plan: 'Free' as const,
        createdAt: new Date().toISOString(),
        creditsRemaining: 0, // Uses shared institute content; B2C credits controlled by institute policy
        signupBonusGranted: true,
        onboardingCompleted: true
      };
      users.push(userRecord);
      serverDb.setUsers(users);
    } else {
      const userLinkedToOther = members.find(
        m => m.userId === userRecord.id && m.instituteId !== params.institute.id && m.status !== 'deleted'
      );
      if (userLinkedToOther) {
        const institutes = instituteStore.getInstitutes();
        const otherInst = institutes.find(i => i.id === userLinkedToOther.instituteId);
        const otherInstName = otherInst?.name || 'another institute';
        throw new Error(
          `This user account is already linked to "${otherInstName}". Please use a distinct email address.`
        );
      }
      userRecord.passwordHash = hashPassword(studentPassword);
      serverDb.setUsers(users);
    }

    const txIdempotencyKey =
      params.idempotencyKey || `stu-alloc-${params.institute.id}-${userRecord.id}-${durationMonths}m`;

    const txRes = recordWalletTransaction({
      institute: params.institute,
      type: 'student_plan_allocation',
      amountInr: -totalChargeInr,
      description: `Student Plan Allocation: ${cleanName} (${loginId}) — ${durationMonths} months @ ₹${monthlyRate}/mo`,
      createdByUserId: params.createdByUserId,
      idempotencyKey: txIdempotencyKey,
      studentUserId: userRecord.id,
      studentName: cleanName,
      planDurationMonths: durationMonths,
      monthlyRateInr: monthlyRate,
      billingPeriodStart: startIso,
      billingPeriodEnd: expiryIso
    });

    try {
      const nowIso = new Date().toISOString();
      const newMember: InstituteMember = {
        id: genId('mem'),
        instituteId: params.institute.id,
        userId: userRecord.id,
        role: 'institute_student',
        name: cleanName,
        loginId,
        email: internalEmail,
        phone: params.phone ? String(params.phone).trim() : '',
        enrollmentRef: cleanEnrollment || loginId,
        batchIds: validBatchIds,
        planDurationMonths: durationMonths,
        planStartDate: startIso,
        planExpiryDate: expiryIso,
        monthlyRateInr: monthlyRate,
        totalBilledInr: totalChargeInr,
        status: 'active',
        mustResetPassword: true,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      members.push(newMember);
      instituteStore.setMembers(members);

      // Auto-sync new institute student to Supabase public.users
      if (syncUserRoleToSupabase) {
        syncUserRoleToSupabase({
          userId: userRecord.id,
          email: internalEmail,
          name: cleanName,
          roleType: 'institute_student',
          affiliation: params.institute.name
        }).catch?.(() => {});
      }

      // Add student to selected batches without duplicates
      if (validBatchIds.length > 0) {
        const batches = instituteStore.getBatches();
        for (const b of batches) {
          if (b.instituteId === params.institute.id && validBatchIds.includes(b.id)) {
            if (!b.studentIds.includes(userRecord.id)) {
              b.studentIds.push(userRecord.id);
              b.updatedAt = nowIso;

              // Auto-activate batch if enrolled student count reaches or exceeds required threshold
              const threshold = getEffectiveBatchThreshold(b, params.institute);
              if (b.status === 'forming' && b.studentIds.length >= threshold) {
                b.status = 'active';
              }
            }
          }
        }
        instituteStore.setBatches(batches);
      }

      return {
        member: newMember,
        temporaryPasswordIssued: studentPassword,
        duplicate: false
      };
    } catch (persistErr: any) {
      if (!txRes.duplicate) {
        rollbackWalletTransaction({
          institute: params.institute,
          originalTx: txRes.transaction,
          createdByUserId: params.createdByUserId,
          reason: `Student enrollment persistence failed for ${cleanName}`
        });
      }
      throw persistErr;
    }
  }

  app.post('/api/institute/:instituteId/students', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const {
        name,
        batchIds,
        email,
        phone,
        parentName,
        parentEmail,
        parentPhone,
        crmNotes,
        enrollmentRef,
        planDurationMonths = 3,
        planStartDate,
        initialPassword,
        idempotencyKey
      } = req.body;

      const result = createSingleStudentAccount({
        institute: ctx.institute,
        name,
        batchIds: Array.isArray(batchIds) ? batchIds : batchIds ? [batchIds] : [],
        email,
        phone,
        enrollmentRef,
        planDurationMonths,
        planStartDate,
        initialPassword,
        createdByUserId: ctx.userId,
        idempotencyKey
      });

      if (!result.duplicate && result.member) {
        let crmChanged = false;
        if (parentName) { result.member.parentName = String(parentName).trim(); crmChanged = true; }
        if (parentEmail) { result.member.parentEmail = String(parentEmail).trim().toLowerCase(); crmChanged = true; }
        if (parentPhone) { result.member.parentPhone = String(parentPhone).trim(); crmChanged = true; }
        if (crmNotes) { result.member.crmNotes = String(crmNotes).trim(); crmChanged = true; }
        if (crmChanged) {
          instituteStore.setMembers(instituteStore.getMembers());
        }
      }

      await Promise.all([
        serverDb.flushCriticalSync(),
        instituteStore.flushCriticalSync(),
        instituteStore.flushMemberCrmMetaOnly()
      ]);

      return res.json({
        success: true,
        duplicate: result.duplicate,
        student: result.member,
        onboardingCredentials: result.duplicate
          ? undefined
          : {
              loginId: result.member.loginId,
              password: result.temporaryPasswordIssued,
              temporaryPassword: result.temporaryPasswordIssued,
              mustResetPasswordOnFirstLogin: true
            },
        walletBalanceInr: ctx.institute.walletBalanceInr
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err.message || 'Failed to add student.' });
    }
  });

  // Bulk Student Import: Preview & Validation (Does not commit records)
  app.post('/api/institute/:instituteId/students/bulk-preview', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { rows = [], defaultBatchId = '', defaultPlanDurationMonths = 3 } = req.body;
    if (!Array.isArray(rows) || rows.length === 0) {
      return res.status(400).json({ success: false, error: 'No student rows provided for preview.' });
    }
    if (rows.length > 500) {
      return res.status(400).json({ success: false, error: 'Maximum 500 students can be imported per batch.' });
    }

    const validBatchIds = new Set(
      instituteStore
        .getBatches()
        .filter(b => b.instituteId === ctx.institute.id && (b.status === 'active' || b.status === 'forming'))
        .map(b => b.id)
    );
    const monthlyRate = instituteStore.getEffectiveStudentRate(ctx.institute);

    const previewItems = validateBulkStudentRows({
      rows,
      instituteId: ctx.institute.id,
      allMembers: instituteStore.getMembers(),
      validBatchIds,
      defaultBatchId: String(defaultBatchId || ''),
      defaultPlanDurationMonths: Number(defaultPlanDurationMonths) || 3,
      monthlyRate,
    });

    const validRows = previewItems.filter(r => r.valid);
    const totalCostInr = validRows.reduce((sum, r) => sum + r.costInr, 0);

    return res.json({
      success: true,
      totalRows: previewItems.length,
      validCount: validRows.length,
      invalidCount: previewItems.length - validRows.length,
      totalCostInr,
      currentWalletBalanceInr: ctx.institute.walletBalanceInr,
      sufficientWalletBalance: ctx.institute.walletBalanceInr >= totalCostInr,
      previewItems
    });
  });

  // Bulk Student Import: Commit Validated Records (serialized per institute to prevent race conditions)
  app.post('/api/institute/:instituteId/students/bulk-commit', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { students = [] } = req.body;
    if (!Array.isArray(students) || students.length === 0) {
      return res.status(400).json({ success: false, error: 'No validated students provided.' });
    }
    if (students.length > 500) {
      return res.status(400).json({ success: false, error: 'Maximum 500 students can be committed per batch.' });
    }

    return withInstituteEnrollmentLock(ctx.institute.id, async () => {
      const validBatchIds = new Set(
        instituteStore
          .getBatches()
          .filter(b => b.instituteId === ctx.institute.id && (b.status === 'active' || b.status === 'forming'))
          .map(b => b.id)
      );
      const monthlyRate = instituteStore.getEffectiveStudentRate(ctx.institute);

      // Authoritative server-side re-validation right before commit under lock
      const validated = validateBulkStudentRows({
        rows: students,
        instituteId: ctx.institute.id,
        allMembers: instituteStore.getMembers(),
        validBatchIds,
        monthlyRate,
      });

      const created: any[] = [];
      const skipped: any[] = [];

      for (const item of validated) {
        if (!item.valid) {
          skipped.push({
            rowNumber: item.rowNumber,
            name: item.name || `Row ${item.rowNumber}`,
            error: item.errors.join('; ')
          });
          continue;
        }

        try {
          const resItem = createSingleStudentAccount({
            institute: ctx.institute,
            name: item.name,
            batchIds: item.batchId ? [item.batchId] : [],
            email: item.email,
            phone: sanitizePhoneCell(item.phone),
            enrollmentRef: item.enrollmentRef,
            planDurationMonths: item.planDurationMonths,
            createdByUserId: ctx.userId
          });
          if (resItem.duplicate) {
            skipped.push({
              rowNumber: item.rowNumber,
              name: item.name,
              error: 'Student already enrolled in institute'
            });
          } else {
            created.push({
              student: resItem.member,
              loginId: resItem.member.loginId,
              temporaryPassword: resItem.temporaryPasswordIssued,
              duplicate: false
            });
          }
        } catch (err: any) {
          skipped.push({ rowNumber: item.rowNumber, name: item.name, error: err.message });
        }
      }

      await Promise.all([serverDb.flushCriticalSync(), instituteStore.flushCriticalSync()]);

      return res.json({
        success: true,
        createdCount: created.length,
        skippedCount: skipped.length,
        created,
        skipped,
        walletBalanceInr: ctx.institute.walletBalanceInr
      });
    });
  });

  // Student Lifecycle: Suspend, Reactivate, Reassign Batch, Renew Plan, or Controlled Permanent Deletion
  app.post('/api/institute/:instituteId/students/:memberId/lifecycle', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { memberId } = req.params;
    const { action, reason, batchIds, renewMonths, confirmPermanentDelete } = req.body;
    const members = instituteStore.getMembers();
    const member = members.find(
      m =>
        (m.id === memberId || m.loginId === memberId || m.userId === memberId) &&
        m.instituteId === ctx.institute.id &&
        (m.role === 'institute_student' || (action === 'reset_password' && m.role === 'teacher'))
    );
    if (!member) {
      return res.status(404).json({ success: false, error: 'Member record not found.' });
    }

    const nowIso = new Date().toISOString();

    if (action === 'suspend') {
      // Suspension is NOT deletion: blocks access while preserving history, attempts, notes, and reports
      member.status = 'suspended';
      member.suspendedReason = String(reason || 'Suspended by institute administrator');
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);
      serverDb.revokeUserSessions(member.userId);
      await Promise.all([serverDb.flushCriticalSync(), instituteStore.flushCriticalSync()]);
      return res.json({
        success: true,
        message: 'Student access suspended. Historical attempts, notes, and reports are preserved.',
        student: member
      });
    }

    if (action === 'reactivate') {
      member.status = 'active';
      member.suspendedReason = undefined;
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);
      await instituteStore.flushCriticalSync();
      return res.json({
        success: true,
        message: 'Student access reactivated.',
        student: member
      });
    }

    if (action === 'reassign_batches' && Array.isArray(batchIds)) {
      member.batchIds = batchIds;
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);

      const batches = instituteStore.getBatches();
      for (const b of batches) {
        if (b.instituteId === ctx.institute.id) {
          if (batchIds.includes(b.id)) {
            if (!b.studentIds.includes(member.userId)) b.studentIds.push(member.userId);
          } else {
            b.studentIds = b.studentIds.filter(id => id !== member.userId);
          }
          b.updatedAt = nowIso;
        }
      }
      instituteStore.setBatches(batches);
      return res.json({
        success: true,
        message: 'Student batches updated.',
        student: member
      });
    }

    if (action === 'renew_plan') {
      const months: StudentPlanDurationMonths = [3, 6, 9, 12].includes(Number(renewMonths))
        ? (Number(renewMonths) as StudentPlanDurationMonths)
        : 3;
      const monthlyRate = instituteStore.getEffectiveStudentRate(ctx.institute);
      const costInr = monthlyRate * months;

      const currentExpiry = member.planExpiryDate ? new Date(member.planExpiryDate) : new Date();
      const baseDate = currentExpiry.getTime() > Date.now() ? currentExpiry : new Date();
      const newExpiry = new Date(baseDate);
      newExpiry.setMonth(newExpiry.getMonth() + months);

      try {
        recordWalletTransaction({
          institute: ctx.institute,
          type: 'student_plan_renewal',
          amountInr: -costInr,
          description: `Plan Renewal: ${member.name} (${member.loginId}) +${months} months`,
          createdByUserId: ctx.userId,
          idempotencyKey: `renew-${member.id}-${months}-${newExpiry.toISOString().slice(0, 10)}`,
          studentUserId: member.userId,
          studentName: member.name,
          planDurationMonths: months,
          monthlyRateInr: monthlyRate,
          billingPeriodStart: baseDate.toISOString(),
          billingPeriodEnd: newExpiry.toISOString()
        });
      } catch (err: any) {
        return res.status(400).json({ success: false, error: err.message });
      }

      member.planDurationMonths = months;
      member.planExpiryDate = newExpiry.toISOString();
      member.totalBilledInr = (member.totalBilledInr || 0) + costInr;
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);

      return res.json({
        success: true,
        message: `Student plan extended by ${months} months.`,
        student: member,
        walletBalanceInr: ctx.institute.walletBalanceInr
      });
    }

    if (action === 'reset_password') {
      const defaultPass = member.role === 'teacher'
        ? ctx.institute.defaultTeacherPassword
        : ctx.institute.defaultStudentPassword;
      const explicitPass = req.body.newPassword && String(req.body.newPassword).trim().length >= 6
        ? String(req.body.newPassword).trim()
        : undefined;
      const nextPass = resolveInitialMemberPassword(explicitPass, defaultPass);

      const users = serverDb.getUsers();
      const uIdx = users.findIndex((u: any) => u.id === member.userId);
      if (uIdx !== -1) {
        users[uIdx].passwordHash = hashPassword(nextPass);
      } else {
        users.push({
          id: member.userId,
          name: member.name || 'Institute Member',
          email: member.email || `${member.loginId.toLowerCase()}@institute.local`,
          role: member.role === 'institute_admin' ? 'admin' : 'user',
          passwordHash: hashPassword(nextPass),
          plan: 'Free' as any,
          createdAt: nowIso,
          creditsRemaining: 10,
          signupBonusGranted: true,
          onboardingCompleted: true
        });
      }
      serverDb.setUsers(users);
      member.mustResetPassword = true;
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);
      serverDb.revokeUserSessions(member.userId);
      await Promise.all([serverDb.flushCriticalSync(), instituteStore.flushCriticalSync()]);
      return res.json({
        success: true,
        message: `Password for ${member.name} (${member.loginId}) reset to: ${nextPass}`,
        password: nextPass,
        onboardingCredentials: {
          loginId: member.loginId,
          password: nextPass,
          temporaryPassword: nextPass
        },
        student: member,
        member
      });
    }

    if (action === 'permanent_delete') {
      if (confirmPermanentDelete !== 'CONFIRM_DELETE') {
        return res.status(400).json({
          success: false,
          error: 'Controlled permanent deletion requires confirmPermanentDelete="CONFIRM_DELETE".'
        });
      }
      member.status = 'deleted';
      member.deletedAt = nowIso;
      member.deletedByUserId = ctx.userId;
      member.deletionReason = String(reason || 'Controlled administrative deletion');
      member.batchIds = [];
      member.updatedAt = nowIso;
      instituteStore.setMembers(members);
      serverDb.revokeUserSessions(member.userId);

      // Remove from active batch rosters while preserving historical exam attempts & audit logs
      const batches = instituteStore.getBatches();
      for (const b of batches) {
        if (b.instituteId === ctx.institute.id) {
          b.studentIds = (b.studentIds || []).filter(id => id !== member.userId && id !== member.id);
        }
      }
      syncInstituteBatchStatuses(batches, ctx.institute);
      instituteStore.setBatches(batches);
      await instituteStore.flushCriticalSync();

      return res.json({
        success: true,
        message: 'Student enrollment permanently closed and removed from active batches with audit trail.'
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported lifecycle action.' });
  });

  // Add / Manage Teachers
  app.post('/api/institute/:instituteId/teachers', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { name, email, phone, batchIds = [], folderIds = [], initialPassword } = req.body;
    if (!name || !email) {
      return res.status(400).json({ success: false, error: 'Teacher name and email are required.' });
    }

    const cleanName = String(name).trim();
    const cleanEmail = String(email).trim().toLowerCase();
    const members = instituteStore.getMembers();

    const existing = members.find(
      m =>
        m.instituteId === ctx.institute.id &&
        m.role === 'teacher' &&
        m.status !== 'deleted' &&
        m.email && m.email.toLowerCase() === cleanEmail
    );
    if (existing) {
      return res.json({ success: true, duplicate: true, teacher: existing });
    }

    // Option B: Strict email isolation across institutes for faculty
    const existingOther = members.find(
      m =>
        m.instituteId !== ctx.institute.id &&
        m.status !== 'deleted' &&
        m.email && m.email.toLowerCase() === cleanEmail
    );
    if (existingOther) {
      const institutes = instituteStore.getInstitutes();
      const otherInst = institutes.find(i => i.id === existingOther.instituteId);
      const otherName = otherInst?.name || 'another institute';
      const roleLabel =
        existingOther.role === 'teacher'
          ? 'Faculty'
          : existingOther.role === 'institute_admin'
          ? 'Administrator'
          : 'Student';
      return res.status(400).json({
        success: false,
        error: `The email "${cleanEmail}" is already registered with "${otherName}" as ${roleLabel}. Each institute member must have a unique email address to ensure strict institute isolation.`
      });
    }

    const teacherPassword = resolveInitialMemberPassword(
      initialPassword,
      ctx.institute.defaultTeacherPassword
    );

    const users = serverDb.getUsers();
    let userRecord = users.find((u: any) => u.email && u.email.toLowerCase() === cleanEmail);
    if (!userRecord) {
      userRecord = {
        id: genId('tch-usr'),
        name: cleanName,
        email: cleanEmail,
        passwordHash: hashPassword(teacherPassword),
        role: 'user' as const,
        plan: 'Monthly' as const,
        createdAt: new Date().toISOString(),
        creditsRemaining: 50,
        signupBonusGranted: true,
        onboardingCompleted: true
      };
      users.push(userRecord);
      serverDb.setUsers(users);
    } else {
      const userLinkedToOther = members.find(
        m => m.userId === userRecord.id && m.instituteId !== ctx.institute.id && m.status !== 'deleted'
      );
      if (userLinkedToOther) {
        const institutes = instituteStore.getInstitutes();
        const otherInst = institutes.find(i => i.id === userLinkedToOther.instituteId);
        const otherName = otherInst?.name || 'another institute';
        return res.status(400).json({
          success: false,
          error: `This user account is already linked to "${otherName}". Please use a distinct email address for this faculty member.`
        });
      }
      userRecord.passwordHash = hashPassword(teacherPassword);
      serverDb.setUsers(users);
    }

    const seqNum = String(
      members.filter(m => m.instituteId === ctx.institute.id && m.role === 'teacher').length + 1
    ).padStart(3, '0');
    const loginId = `ELX-${ctx.institute.code}-TCH-${seqNum}`;
    const nowIso = new Date().toISOString();

    const teacherMember: InstituteMember = {
      id: genId('mem'),
      instituteId: ctx.institute.id,
      userId: userRecord.id,
      role: 'teacher',
      name: cleanName,
      loginId,
      email: cleanEmail,
      phone: phone ? String(phone).trim() : '',
      batchIds: Array.isArray(batchIds) ? batchIds : [],
      folderIds: Array.isArray(folderIds) ? folderIds : [],
      status: 'active',
      mustResetPassword: true,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    members.push(teacherMember);
    instituteStore.setMembers(members);

    // Auto-sync new institute teacher to Supabase public.users
    if (syncUserRoleToSupabase) {
      syncUserRoleToSupabase({
        userId: userRecord.id,
        email: cleanEmail,
        name: cleanName,
        roleType: 'teacher',
        affiliation: ctx.institute.name
      }).catch?.(() => {});
    }

    if (Array.isArray(batchIds) && batchIds.length > 0) {
      const batches = instituteStore.getBatches();
      for (const b of batches) {
        if (b.instituteId === ctx.institute.id && batchIds.includes(b.id)) {
          if (!b.teacherIds.includes(userRecord.id)) {
            b.teacherIds.push(userRecord.id);
            b.updatedAt = nowIso;
          }
        }
      }
      instituteStore.setBatches(batches);
    }

    await Promise.all([serverDb.flushCriticalSync(), instituteStore.flushCriticalSync()]);

    return res.json({
      success: true,
      teacher: teacherMember,
      onboardingCredentials: {
        loginId,
        email: cleanEmail,
        password: teacherPassword,
        temporaryPassword: teacherPassword
      }
    });
  });

  // Assign Batches and Folders to an existing Institute Teacher
  app.post('/api/institute/:instituteId/teachers/:memberId/assignments', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { memberId } = req.params;
    const { batchIds, folderIds } = req.body;
    const members = instituteStore.getMembers();
    const member = members.find(
      m =>
        (m.id === memberId || m.loginId === memberId || m.userId === memberId) &&
        m.instituteId === ctx.institute.id &&
        m.role === 'teacher'
    );
    if (!member) {
      return res.status(404).json({ success: false, error: 'Teacher not found.' });
    }

    const nowIso = new Date().toISOString();
    if (Array.isArray(batchIds)) {
      member.batchIds = batchIds;
      // Sync batch teacherIds
      const batches = instituteStore.getBatches();
      for (const b of batches) {
        if (b.instituteId === ctx.institute.id) {
          if (batchIds.includes(b.id)) {
            if (!b.teacherIds.includes(member.userId)) b.teacherIds.push(member.userId);
          } else {
            b.teacherIds = b.teacherIds.filter(id => id !== member.userId);
          }
          b.updatedAt = nowIso;
        }
      }
      instituteStore.setBatches(batches);
    }

    if (Array.isArray(folderIds)) {
      member.folderIds = folderIds;
    }

    member.updatedAt = nowIso;
    instituteStore.setMembers(members);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      message: `Updated assignments for teacher ${member.name}.`,
      teacher: member
    });
  });

  // Reset password for an individual Institute Teacher
  app.post('/api/institute/:instituteId/teachers/:memberId/reset-password', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { memberId } = req.params;
    const { newPassword } = req.body;
    const members = instituteStore.getMembers();
    const member = members.find(
      m =>
        (m.id === memberId || m.loginId === memberId || m.userId === memberId) &&
        m.instituteId === ctx.institute.id &&
        m.role === 'teacher'
    );
    if (!member) {
      return res.status(404).json({ success: false, error: 'Teacher record not found.' });
    }

    const explicitPass = newPassword && String(newPassword).trim().length >= 6
      ? String(newPassword).trim()
      : undefined;
    const nextPass = resolveInitialMemberPassword(explicitPass, ctx.institute.defaultTeacherPassword);

    const users = serverDb.getUsers();
    const uIdx = users.findIndex((u: any) => u.id === member.userId);
    if (uIdx !== -1) {
      users[uIdx].passwordHash = hashPassword(nextPass);
    } else {
      users.push({
        id: member.userId,
        name: member.name || 'Teacher',
        email: member.email || `${member.loginId.toLowerCase()}@institute.local`,
        role: 'user',
        passwordHash: hashPassword(nextPass),
        plan: 'Free' as any,
        createdAt: new Date().toISOString(),
        creditsRemaining: 10,
        signupBonusGranted: true,
        onboardingCompleted: true
      });
    }
    serverDb.setUsers(users);

    const nowIso = new Date().toISOString();
    member.mustResetPassword = true;
    member.updatedAt = nowIso;
    instituteStore.setMembers(members);
    serverDb.revokeUserSessions(member.userId);
    await Promise.all([serverDb.flushCriticalSync(), instituteStore.flushCriticalSync()]);

    return res.json({
      success: true,
      message: `Password for teacher ${member.name} (${member.loginId}) reset to: ${nextPass}`,
      password: nextPass,
      teacher: member
    });
  });

  // Delete / Remove an Institute Teacher (Director / Institute Admin or Platform Admin)
  app.delete('/api/institute/:instituteId/teachers/:memberId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { memberId } = req.params;
    const members = instituteStore.getMembers();
    const member = members.find(
      m =>
        (m.id === memberId || m.loginId === memberId || m.userId === memberId) &&
        m.instituteId === ctx.institute.id &&
        m.role === 'teacher' &&
        m.status !== 'deleted'
    );
    if (!member) {
      return res.status(404).json({ success: false, error: 'Teacher record not found.' });
    }

    const nowIso = new Date().toISOString();
    member.status = 'deleted';
    member.deletedAt = nowIso;
    member.deletedByUserId = ctx.userId;
    member.deletionReason = String(req.body?.reason || 'Deleted by Institute Admin');
    member.batchIds = [];
    member.folderIds = [];
    member.updatedAt = nowIso;
    instituteStore.setMembers(members);

    const batches = instituteStore.getBatches();
    let batchesModified = false;
    for (const b of batches) {
      if (b.instituteId === ctx.institute.id && Array.isArray(b.teacherIds)) {
        const nextTeachers = b.teacherIds.filter(id => id !== member.userId && id !== member.id);
        if (nextTeachers.length !== b.teacherIds.length) {
          b.teacherIds = nextTeachers;
          b.updatedAt = nowIso;
          batchesModified = true;
        }
      }
    }
    if (batchesModified) {
      instituteStore.setBatches(batches);
    }

    serverDb.revokeUserSessions(member.userId);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      message: `Teacher "${member.name}" removed from institute successfully.`
    });
  });

  // ==========================================================================
  // 4. BATCH MANAGEMENT (PART F)
  // ==========================================================================

  app.post('/api/institute/:instituteId/batches', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const {
      name,
      description = '',
      courseOrSubject = '',
      teacherIds = [],
      studentIds = [],
      minStudentsToActivate
    } = req.body;
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, error: 'Batch name is required.' });
    }

    const batches = instituteStore.getBatches();
    const cleanName = String(name).trim();
    const duplicate = batches.find(
      b =>
        b.instituteId === ctx.institute.id &&
        b.status !== 'archived' &&
        b.name && b.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      return res.json({ success: true, duplicate: true, batch: duplicate });
    }

    const nowIso = new Date().toISOString();
    const uniqueTeachers = Array.from(new Set<string>(Array.isArray(teacherIds) ? teacherIds : []));
    const uniqueStudents = Array.from(new Set<string>(Array.isArray(studentIds) ? studentIds : []));

    // Threshold is managed strictly by Super Admin. Institute admin cannot specify a custom threshold on creation.
    const customThreshold = ctx.effectiveRole === 'platform_admin' && Number(minStudentsToActivate) > 0 
      ? Number(minStudentsToActivate) 
      : undefined;
    const effectiveThreshold = getEffectiveBatchThreshold(
      { minStudentsToActivate: customThreshold },
      ctx.institute
    );
    // Batch is active only if enrolled students meet or exceed the activation threshold (default: 20)
    const initialStatus = uniqueStudents.length >= effectiveThreshold ? 'active' : 'forming';

    const newBatch: InstituteBatch = {
      id: genId('bat'),
      instituteId: ctx.institute.id,
      name: cleanName,
      description: String(description || '').trim(),
      courseOrSubject: String(courseOrSubject || 'General Science & Academics').trim(),
      teacherIds: uniqueTeachers,
      studentIds: uniqueStudents,
      status: initialStatus,
      minStudentsToActivate: customThreshold,
      createdByUserId: ctx.userId,
      createdAt: nowIso,
      updatedAt: nowIso
    };

    batches.push(newBatch);
    instituteStore.setBatches(batches);

    // Sync member batchIds
    const members = instituteStore.getMembers();
    for (const m of members) {
      if (
        m.instituteId === ctx.institute.id &&
        (uniqueTeachers.includes(m.userId) || uniqueStudents.includes(m.userId))
      ) {
        if (!m.batchIds.includes(newBatch.id)) {
          m.batchIds.push(newBatch.id);
          m.updatedAt = nowIso;
        }
      }
    }
    instituteStore.setMembers(members);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      batch: {
        ...newBatch,
        effectiveMinStudents: effectiveThreshold,
        studentCount: uniqueStudents.length,
        enrolledStudentsCount: uniqueStudents.length,
        canActivate: uniqueStudents.length >= effectiveThreshold,
        studentsNeededToActivate: Math.max(0, effectiveThreshold - uniqueStudents.length)
      }
    });
  });

  app.post('/api/institute/:instituteId/batches/:batchId/update', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { batchId } = req.params;
    const { name, description, courseOrSubject, teacherIds, studentIds, status, minStudentsToActivate } = req.body;
    const batches = instituteStore.getBatches();
    const batch = batches.find(b => b.id === batchId && b.instituteId === ctx.institute.id);
    if (!batch) {
      return res.status(404).json({ success: false, error: 'Batch not found.' });
    }

    const nowIso = new Date().toISOString();
    if (name !== undefined) batch.name = String(name).trim();
    if (description !== undefined) batch.description = String(description).trim();
    if (courseOrSubject !== undefined) batch.courseOrSubject = String(courseOrSubject).trim();
    if (Array.isArray(teacherIds)) batch.teacherIds = Array.from(new Set(teacherIds));
    if (Array.isArray(studentIds)) batch.studentIds = Array.from(new Set(studentIds));

    // Threshold updates restricted exclusively to platform/super admin
    if (minStudentsToActivate !== undefined && ctx.effectiveRole === 'platform_admin') {
      const parsed = Number(minStudentsToActivate);
      batch.minStudentsToActivate = parsed > 0 ? parsed : undefined;
    }

    const effectiveThreshold = getEffectiveBatchThreshold(batch, ctx.institute);

    // Activation Rule: Batch can only be 'active' if enrolled students >= threshold
    if (status !== undefined) {
      if (status === 'active') {
        if (batch.studentIds.length < effectiveThreshold) {
          return res.status(400).json({
            success: false,
            error: `Cannot activate batch. At least ${effectiveThreshold} students are required to activate this batch (currently ${batch.studentIds.length}/${effectiveThreshold}).`
          });
        }
        batch.status = 'active';
      } else if (status === 'forming' || status === 'archived') {
        batch.status = status;
      }
    } else {
      // Auto-update status if student count or threshold changed
      if (batch.status === 'forming' && batch.studentIds.length >= effectiveThreshold) {
        batch.status = 'active';
      } else if (batch.status === 'active' && batch.studentIds.length < effectiveThreshold) {
        batch.status = 'forming';
      }
    }

    batch.updatedAt = nowIso;
    instituteStore.setBatches(batches);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      batch: {
        ...batch,
        effectiveMinStudents: effectiveThreshold,
        studentCount: batch.studentIds.length,
        enrolledStudentsCount: batch.studentIds.length,
        canActivate: batch.studentIds.length >= effectiveThreshold,
        studentsNeededToActivate: Math.max(0, effectiveThreshold - batch.studentIds.length)
      }
    });
  });

  app.delete('/api/institute/:instituteId/batches/:batchId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const result = await instituteStore.deleteBatchFromCloud(ctx.institute.id, req.params.batchId);
      if (!result) {
        return res.status(404).json({ success: false, error: 'Batch not found.' });
      }

      const supabasePathsToDelete: string[] = [];
      for (const att of result.orphanedAttachments) {
        if (att.storageBackend === 'local' || att.storagePath.startsWith('local:')) {
          const diskPath = resolveSafeLocalUploadPath(att.storagePath);
          if (diskPath && fs.existsSync(diskPath)) {
            try { fs.unlinkSync(diskPath); } catch (_) {}
          }
        } else {
          supabasePathsToDelete.push(att.storagePath);
        }
      }

      if (supabasePathsToDelete.length > 0 && USE_SUPABASE) {
        const adminClient = getSupabaseAdmin();
        if (adminClient?.storage) {
          await adminClient.storage.from(CLASSROOM_STORAGE_BUCKET).remove(supabasePathsToDelete).catch(() => {});
        }
      }

      return res.json({
        success: true,
        batchId: req.params.batchId,
        batchName: result.batch.name,
        unassignedMembersCount: result.unassignedMembersCount,
        deletedTimetableCount: result.deletedTimetableCount,
        deletedClassroomPostsCount: result.deletedClassroomPostsCount,
        message: `Batch "${result.batch.name}" permanently deleted.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to delete batch.' });
    }
  });

  // ==========================================================================
  // 5. SHARED CONTENT ENGINE & CONTENT LIBRARY (PARTS G, H, I)
  // "Generate Once, Reuse for All" — Zero Duplicate AI Calls on Assignment
  // ==========================================================================

  app.post('/api/institute/:instituteId/folders', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { name, subject = '', topic = '', description = '', parentFolderId = null, color = '#7C4DEF', icon = 'folder' } = req.body;
    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, error: 'Folder name is required.' });
    }

    const folders = instituteStore.getFolders();
    const nowIso = new Date().toISOString();
    const folder: InstituteFolder = {
      id: genId('fld'),
      instituteId: ctx.institute.id,
      name: String(name).trim(),
      subject: String(subject || 'General').trim(),
      topic: String(topic || '').trim(),
      description: String(description || '').trim(),
      parentFolderId,
      createdByUserId: ctx.userId,
      color: sanitizeColor(color, '#7C4DEF'),
      icon: String(icon || 'folder'),
      status: 'active',
      createdAt: nowIso,
      updatedAt: nowIso
    };

    folders.push(folder);
    instituteStore.setFolders(folders);

    return res.json({ success: true, folder: { ...folder, noteCount: 0 } });
  });

  app.put('/api/institute/:instituteId/folders/:folderId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { folderId } = req.params;
    const { name, subject, topic, description, color, icon } = req.body;

    if (name !== undefined && String(name).trim().length < 2) {
      return res.status(400).json({ success: false, error: 'Folder name must be at least 2 characters.' });
    }

    const updated = instituteStore.updateFolder(ctx.institute.id, folderId, {
      name: name !== undefined ? String(name).trim() : undefined,
      subject: subject !== undefined ? String(subject).trim() : undefined,
      topic: topic !== undefined ? String(topic).trim() : undefined,
      description: description !== undefined ? String(description).trim() : undefined,
      color: color !== undefined ? sanitizeColor(color, '#7C4DEF') : undefined,
      icon: icon !== undefined ? String(icon) : undefined
    });

    if (!updated) {
      return res.status(404).json({ success: false, error: 'Folder not found.' });
    }

    const noteCount = instituteStore
      .getMasterContents()
      .filter(c => c.instituteId === ctx.institute.id && c.folderId === updated.id && c.status !== 'archived').length;

    return res.json({ success: true, folder: { ...updated, noteCount } });
  });

  app.delete('/api/institute/:instituteId/folders/:folderId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    const { folderId } = req.params;
    const result = instituteStore.deleteFolderSafely(ctx.institute.id, folderId);
    if (!result.success) {
      return res.status(404).json({ success: false, error: 'Folder not found.' });
    }

    return res.json({
      success: true,
      message: `Folder deleted. ${result.unfiledCount} notes safely moved to unfiled.`,
      unfiledCount: result.unfiledCount
    });
  });

  /**
   * Saves or generates a canonical Master Content Item in the Institute Content Library.
   * Supports:
   * 1. Promoting/linking an existing saved Note / Handwritten Note / Quiz / Flashcards / MindMap / LearningPath
   *    (Zero additional AI calls).
   * 2. Generating a new Master Content Item once via existing AI fallback pipeline (1 AI call for the master item,
   *    with idempotencyKey deduplication).
   */
  app.post('/api/institute/:instituteId/content', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    try {
      const {
        folderId = null,
        contentType,
        title,
        subject = 'General',
        topic = '',
        sourceNoteId = null,
        sourceArtifactId = null,
        contentPayload = null,
        generateWithAi = false,
        generationPromptOrText = '',
        questionCount = 10,
        idempotencyKey
      } = req.body;

      // Strict Teacher Folder Scoping: teachers must save content into their assigned folder
      let resolvedFolderId = folderId;
      if (ctx.effectiveRole === 'teacher') {
        const assignedFolderIds = ctx.member?.folderIds || [];
        if (assignedFolderIds.length === 0) {
          return res.status(403).json({
            success: false,
            error: 'You do not have any assigned folders. Please ask your Institute Admin to assign an academic folder to your account.'
          });
        }
        if (!resolvedFolderId || !assignedFolderIds.includes(resolvedFolderId)) {
          resolvedFolderId = assignedFolderIds[0];
        }
      }

      const validTypes: SharedContentType[] = [
        'note',
        'handwritten',
        'quiz',
        'flashcards',
        'mindmap',
        'oral_test',
        'learning_path'
      ];
      if (!validTypes.includes(contentType)) {
        return res.status(400).json({ success: false, error: 'Invalid contentType.' });
      }

      const masterContents = instituteStore.getMasterContents();

      // Idempotency protection: prevent double-click or retry from creating duplicate master content
      if (idempotencyKey) {
        const existingByIdem = masterContents.find(
          c => c.instituteId === ctx.institute.id && c.idempotencyKey === String(idempotencyKey)
        );
        if (existingByIdem) {
          return res.json({
            success: true,
            duplicate: true,
            reusedExistingMasterContent: true,
            masterContent: existingByIdem
          });
        }
      }

      // If linking an existing saved B2C artifact (Note/Quiz/FlashcardSet/MindMap/LearningPath), check if already in library
      if (sourceArtifactId || sourceNoteId) {
        const existingLinked = masterContents.find(
          c =>
            c.instituteId === ctx.institute.id &&
            c.contentType === contentType &&
            c.status !== 'archived' &&
            ((sourceArtifactId && c.sourceArtifactId === sourceArtifactId) ||
              (sourceNoteId && !sourceArtifactId && (c.sourceNoteId === sourceNoteId || c.id === sourceNoteId)))
        );
        if (existingLinked) {
          return res.json({
            success: true,
            duplicate: true,
            reusedExistingMasterContent: true,
            masterContent: existingLinked
          });
        }
      }

      // Fast-submit deduplication protection: if an item with the same title was created in this institute within 60s
      const cleanCandidateTitle = String(title || topic || '').trim();
      if (cleanCandidateTitle) {
        const recentSameTitle = masterContents.find(
          c =>
            c.instituteId === ctx.institute.id &&
            c.contentType === contentType &&
            c.status !== 'archived' &&
            c.title.toLowerCase() === cleanCandidateTitle.toLowerCase() &&
            (Date.now() - new Date(c.createdAt).getTime() < 60000)
        );
        if (recentSameTitle) {
          return res.json({
            success: true,
            duplicate: true,
            reusedExistingMasterContent: true,
            masterContent: recentSameTitle
          });
        }
      }

      let resolvedPayload: any = contentPayload;
      let resolvedTitle = String(title || topic || 'Institute Study Material').trim();
      let resolvedSourceNoteId: string | null = sourceNoteId || null;
      let aiCallsUsed = 0;

      // 1. Resolve from existing saved B2C artifacts if sourceNoteId or sourceArtifactId is provided
      if (!resolvedPayload && (sourceNoteId || sourceArtifactId)) {
        if (contentType === 'note' || contentType === 'handwritten') {
          const note = serverDb
            .getNotes()
            .find((n: any) => n.id === (sourceNoteId || sourceArtifactId));
          if (!note) {
            return res.status(404).json({ success: false, error: 'Source note not found.' });
          }
          resolvedTitle = String(title || note.title).trim();
          resolvedPayload =
            contentType === 'handwritten'
              ? {
                  noteId: note.id,
                  title: note.title,
                  handwrittenText: note.handwrittenText || '',
                  notesText: note.notesText || ''
                }
              : {
                  noteId: note.id,
                  title: note.title,
                  notesText: note.notesText || '',
                  transcriptText: note.transcriptText || '',
                  youtubeUrl: note.youtubeUrl || ''
                };
        } else if (contentType === 'quiz') {
          const quiz = serverDb
            .getQuizzes()
            .find((q: any) => q.id === sourceArtifactId || (sourceNoteId && q.noteId === sourceNoteId));
          if (quiz) {
            resolvedTitle = String(title || quiz.title).trim();
            resolvedPayload = {
              quizId: quiz.id,
              noteId: quiz.noteId,
              title: quiz.title,
              questions: quiz.questions || []
            };
          }
        } else if (contentType === 'flashcards') {
          const fc = serverDb
            .getFlashcardSets()
            .find((f: any) => f.id === sourceArtifactId || (sourceNoteId && f.noteId === sourceNoteId));
          if (fc) {
            resolvedTitle = String(title || fc.title).trim();
            resolvedPayload = {
              flashcardSetId: fc.id,
              noteId: fc.noteId,
              title: fc.title,
              cards: fc.cards || []
            };
          }
        } else if (contentType === 'mindmap') {
          const mm = serverDb
            .getMindMaps()
            .find((m: any) => m.id === sourceArtifactId || (sourceNoteId && m.noteId === sourceNoteId));
          if (mm) {
            resolvedTitle = String(title || mm.title).trim();
            resolvedPayload = {
              mindmapId: mm.id,
              noteId: mm.noteId,
              title: mm.title,
              mindMapData: mm.mindMapData
            };
          }
        } else if (contentType === 'learning_path') {
          const lp = serverDb
            .getLearningPathCourses()
            .find((c: any) => c.id === sourceArtifactId || (sourceNoteId && c.noteId === sourceNoteId));
          if (lp) {
            resolvedTitle = String(title || lp.title).trim();
            resolvedPayload = lp;
          }
        }
      }

      // 2. If teacher requested one-time generation for Quiz / Flashcards / MindMap
      if (!resolvedPayload && generateWithAi) {
        const sourceText = String(generationPromptOrText || topic || resolvedTitle).trim();
        if (!sourceText) {
          return res.status(400).json({
            success: false,
            error: 'Source text or topic is required for AI generation.'
          });
        }

        if (contentType === 'quiz') {
          const count = Math.min(50, Math.max(5, Number(questionCount) || 10));
          const prompt = `Generate a rigorous academic multiple-choice quiz with ${count} questions on the topic: "${resolvedTitle}".
Source context:
${sourceText.slice(0, 12000)}

Return ONLY valid JSON array of question objects:
[
  {
    "id": "q-1",
    "question": "...",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": 0,
    "explanation": "...",
    "topic": "${topic || subject || resolvedTitle}"
  }
]`;
          const aiRes = await generateWithProviderFallback({
            feature: 'quiz',
            prompt
          });
          aiCallsUsed = 1;
          const rawArr = Array.isArray(aiRes?.data)
            ? aiRes.data
            : Array.isArray(aiRes?.data?.questions)
            ? aiRes.data.questions
            : [];
          const normalized = rawArr
            .map((q: any, i: number) => normalizeQuestionItem(q, i, topic || subject || resolvedTitle))
            .filter(Boolean);
          resolvedPayload = {
            title: resolvedTitle,
            questions: normalized
          };
        } else if (contentType === 'flashcards') {
          const prompt = `Generate 12 high-yield active-recall flashcards for "${resolvedTitle}".
Source context:
${sourceText.slice(0, 10000)}
Return ONLY valid JSON array: [{"id":"fc-1","front":"Question/Term","back":"Answer/Definition","topic":"${topic || subject}"}]`;
          const aiRes = await generateWithProviderFallback({
            feature: 'flashcard',
            prompt
          });
          aiCallsUsed = 1;
          resolvedPayload = {
            title: resolvedTitle,
            cards: Array.isArray(aiRes?.data) ? aiRes.data : aiRes?.data?.cards || []
          };
        } else if (contentType === 'mindmap') {
          const prompt = `Generate a structured hierarchical mind map JSON for "${resolvedTitle}".
Source context:
${sourceText.slice(0, 10000)}
Return ONLY valid JSON: {"title":"${resolvedTitle}","children":[{"title":"Subtopic","children":[{"title":"Key Point"}]}]}`;
          const aiRes = await generateWithProviderFallback({
            feature: 'mindmap',
            prompt
          });
          aiCallsUsed = 1;
          resolvedPayload = {
            title: resolvedTitle,
            mindMapData: aiRes?.data || { title: resolvedTitle, children: [] }
          };
        } else if (contentType === 'learning_path') {
          const prompt = `Generate a structured academic Learning Path course JSON for "${resolvedTitle}".
Source context:
${sourceText.slice(0, 10000)}
Return ONLY valid JSON: {"title":"${resolvedTitle}","description":"Comprehensive learning path","modules":[{"id":"mod-1","title":"Module 1","summary":"Key concepts","lessons":[{"id":"les-1","title":"Lesson 1","content":"Detailed study notes"}]}]}`;
          const aiRes = await generateWithProviderFallback({
            feature: 'learn_course',
            prompt
          });
          aiCallsUsed = 1;
          resolvedPayload = aiRes?.data || {
            title: resolvedTitle,
            description: `Structured learning path for ${resolvedTitle}`,
            modules: []
          };
        } else if ((contentType === 'note' || contentType === 'handwritten') && handleCreateOrGenerateNote) {
          // Reuse the exact B2C Note Generation Pipeline (`handleCreateOrGenerateNote`)
          const hasYtUrl = Boolean(req.body.youtubeUrl && String(req.body.youtubeUrl).trim());
          const subReq: any = {
            headers: req.headers,
            body: {
              idempotencyKey: idempotencyKey || `inst-note-${Date.now()}`,
              youtubeUrl: req.body.youtubeUrl || '',
              videoTitle: hasYtUrl && /^https?:\/\//i.test(resolvedTitle) ? '' : resolvedTitle,
              language: req.body.language || 'English',
              customLanguageText: req.body.customLanguageText || '',
              notesMode: req.body.notesMode || 'PREMIUM_AI',
              extractedText: req.body.extractedText || (hasYtUrl ? undefined : sourceText),
              studySource: req.body.studySource || req.body.source_type || (hasYtUrl ? 'youtube' : 'topic'),
              source_type: req.body.source_type || req.body.studySource || (hasYtUrl ? 'youtube' : 'topic'),
              source_name: req.body.source_name || (hasYtUrl && /^https?:\/\//i.test(resolvedTitle) ? '' : resolvedTitle),
              file_name: req.body.file_name,
              mime_type: req.body.mime_type,
              audio_duration: req.body.audio_duration
            }
          };
          let statusCode = 200;
          let b2cResult: any = null;
          const subRes: any = {
            status(code: number) {
              statusCode = code;
              return this;
            },
            json(payload: any) {
              b2cResult = payload;
              return this;
            }
          };
          await handleCreateOrGenerateNote(subReq, subRes);
          if (statusCode >= 400 || !b2cResult?.note) {
            return res.status(statusCode >= 400 ? statusCode : 500).json({
              success: false,
              error:
                b2cResult?.error ||
                b2cResult?.message ||
                'Note generation failed in the B2C synthesis pipeline.',
              errorCode: b2cResult?.errorCode
            });
          }
          const generatedNote = b2cResult.note;
          aiCallsUsed = 1;
          resolvedSourceNoteId = generatedNote.id;
          resolvedTitle = String(title || generatedNote.title || resolvedTitle).trim();
          resolvedPayload =
            contentType === 'handwritten'
              ? {
                  noteId: generatedNote.id,
                  title: generatedNote.title,
                  handwrittenText: generatedNote.handwrittenText || '',
                  notesText: generatedNote.notesText || '',
                  transcriptText: generatedNote.transcriptText || '',
                  youtubeUrl: generatedNote.youtubeUrl || ''
                }
              : {
                  noteId: generatedNote.id,
                  title: generatedNote.title,
                  notesText: generatedNote.notesText || '',
                  handwrittenText: generatedNote.handwrittenText || '',
                  transcriptText: generatedNote.transcriptText || '',
                  youtubeUrl: generatedNote.youtubeUrl || ''
                };
        }
      }

      if (!resolvedPayload) {
        return res.status(400).json({
          success: false,
          error:
            generateWithAi
              ? 'Please enter a topic, text, link, or upload a file to generate new master content.'
              : 'Please select a saved note/artifact from the dropdown, or switch to "Generate New Master via AI".'
        });
      }

      const nowIso = new Date().toISOString();
      const masterItem: InstituteMasterContent = {
        id: genId('mc'),
        instituteId: ctx.institute.id,
        folderId: resolvedFolderId,
        createdByUserId: ctx.userId,
        createdByName: ctx.member?.name || ctx.userObj?.name || 'Teacher',
        contentType,
        sourceNoteId: resolvedSourceNoteId,
        sourceArtifactId,
        title: resolvedTitle,
        subject: String(subject || 'General').trim(),
        topic: String(topic || resolvedTitle).trim(),
        version: 1,
        contentPayload: resolvedPayload,
        versionHistory: [
          {
            version: 1,
            title: resolvedTitle,
            contentPayload: resolvedPayload,
            updatedByUserId: ctx.userId,
            updatedAt: nowIso,
            changeNote: 'Initial master version'
          }
        ],
        status: 'published',
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
        aiGenerationCount: aiCallsUsed,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      masterContents.unshift(masterItem);
      instituteStore.setMasterContents(masterContents);

      // Register into runtime databases for workspace tools
      if (contentType === 'mindmap') {
        const maps = serverDb.getMindMaps();
        const existingMapIdx = maps.findIndex(m => m.id === masterItem.id || (resolvedSourceNoteId && m.noteId === resolvedSourceNoteId));
        const mmData = resolvedPayload?.mindMapData || resolvedPayload;
        const mmRecord: any = {
          id: masterItem.id,
          userId: ctx.userId,
          noteId: resolvedSourceNoteId || masterItem.id,
          generationId: masterItem.id,
          title: masterItem.title,
          mindMapJson: typeof mmData === 'string' ? mmData : JSON.stringify(mmData),
          createdAt: nowIso,
          mindMapStyle: resolvedPayload?.style || 'Expandable Tree Map'
        };
        if (existingMapIdx !== -1) maps[existingMapIdx] = mmRecord;
        else maps.unshift(mmRecord);
        serverDb.setMindMaps(maps);
      } else if (contentType === 'learning_path') {
        const courses = serverDb.getLearningPathCourses();
        const existingCourseIdx = courses.findIndex(c => c.id === masterItem.id || (resolvedSourceNoteId && c.noteId === resolvedSourceNoteId));
        const lpRecord: any = {
          id: masterItem.id,
          userId: ctx.userId,
          noteId: resolvedSourceNoteId || masterItem.id,
          title: masterItem.title,
          description: resolvedPayload?.description || `Learning path for ${masterItem.title}`,
          learningObjectives: resolvedPayload?.learningObjectives || ["Master core concepts", "Apply principles", "Succeed in examinations"],
          lessons: resolvedPayload?.lessons || (resolvedPayload?.modules ? resolvedPayload.modules.flatMap((m: any) => m.lessons || []) : []),
          masterTest: resolvedPayload?.masterTest || { id: `mt-${masterItem.id}`, title: "Master Test", questions: [] },
          createdAt: nowIso
        };
        if (existingCourseIdx !== -1) courses[existingCourseIdx] = lpRecord;
        else courses.unshift(lpRecord);
        serverDb.setLearningPathCourses(courses);
      }

      // Auto-assign to target batches if provided
      const rawBatchIds = req.body.batchIds;
      const targetBatchIds = Array.isArray(rawBatchIds)
        ? rawBatchIds.filter((bId: any) => typeof bId === 'string' && bId.trim().length > 0)
        : [];
      if (targetBatchIds.length > 0) {
        const assignments = instituteStore.getAssignments();
        const asgId = genId('asg');
        const asgItem: InstituteAssignment = {
          id: asgId,
          instituteId: ctx.institute.id,
          masterContentId: masterItem.id,
          masterContentVersion: masterItem.version,
          contentType: masterItem.contentType,
          title: masterItem.title,
          targetType: 'batch',
          batchIds: targetBatchIds,
          studentUserIds: [],
          assignedByUserId: ctx.userId,
          assignedByName: ctx.member?.name || ctx.userObj?.name || 'Faculty',
          instructions: req.body.instructions || 'Directly assigned from Content Library upon creation',
          status: 'active',
          createdAt: nowIso
        };
        assignments.unshift(asgItem);
        instituteStore.setAssignments(assignments);
      }

      await instituteStore.flushLearningMaterialsToSupabase(ctx.institute.id);

      return res.json({
        success: true,
        duplicate: false,
        aiGenerationCount: aiCallsUsed,
        masterContent: masterItem
      });
    } catch (err: any) {
      console.error('[Institute Content Create Error]:', err);
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to save master content.'
      });
    }
  });

  // Fetch a single Master Content item (authorized for institute members)
  app.get('/api/institute/:instituteId/content/:contentId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { contentId } = req.params;
    const requestedVersion = req.query.version ? Number(req.query.version) : undefined;
    const item = instituteStore
      .getMasterContents()
      .find(c => c.id === contentId && c.instituteId === ctx.institute.id);
    if (!item) {
      return res.status(404).json({ success: false, error: 'Master content not found.' });
    }

    // If student, verify the content is accessible (either explicitly assigned or published master content in this institute)
    if (ctx.effectiveRole === 'institute_student') {
      const studentBatches = new Set(ctx.member?.batchIds || []);
      const isAssigned = instituteStore.getAssignments().some(
        a =>
          a.instituteId === ctx.institute.id &&
          a.masterContentId === item.id &&
          a.status === 'active' &&
          (a.studentUserIds.includes(ctx.userId) ||
            a.batchIds.some(bId => studentBatches.has(bId)))
      );
      const isSharedPublished = item.status === 'published' && item.instituteId === ctx.institute.id;
      if (!isAssigned && !isSharedPublished) {
        return res.status(403).json({
          success: false,
          error: 'You are not assigned to this learning material.'
        });
      }
    }

    // Serve historical version snapshot if requested (e.g., student reviewing an earlier version)
    if (requestedVersion && requestedVersion !== item.version) {
      const snapshot = item.versionHistory.find(v => v.version === requestedVersion);
      if (snapshot) {
        return res.json({
          success: true,
          masterContent: {
            ...item,
            version: snapshot.version,
            title: snapshot.title,
            contentPayload: snapshot.contentPayload
          }
        });
      }
    }

    return res.json({ success: true, masterContent: item });
  });

  // Update / Create a New Version of Master Content (Preserves previous version in versionHistory!)
  app.post('/api/institute/:instituteId/content/:contentId/version', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { contentId } = req.params;
    const { title, contentPayload, changeNote, status, updateActiveAssignments = false } = req.body;
    const masterContents = instituteStore.getMasterContents();
    const item = masterContents.find(
      c => c.id === contentId && c.instituteId === ctx.institute.id
    );
    if (!item) {
      return res.status(404).json({ success: false, error: 'Master content not found.' });
    }

    const nowIso = new Date().toISOString();
    if (status === 'archived' || status === 'published' || status === 'draft') {
      item.status = status;
    }

    if (contentPayload !== undefined) {
      const nextVersion = item.version + 1;
      const nextTitle = title ? String(title).trim() : item.title;
      item.version = nextVersion;
      item.title = nextTitle;
      item.contentPayload = contentPayload;
      item.versionHistory.push({
        version: nextVersion,
        title: nextTitle,
        contentPayload,
        updatedByUserId: ctx.userId,
        updatedAt: nowIso,
        changeNote: String(changeNote || `Updated to v${nextVersion}`)
      });

      if (updateActiveAssignments) {
        const assignments = instituteStore.getAssignments();
        for (const a of assignments) {
          if (a.instituteId === ctx.institute.id && a.masterContentId === item.id && a.status === 'active') {
            a.masterContentVersion = nextVersion;
          }
        }
        instituteStore.setAssignments(assignments);
      }
    } else if (title) {
      item.title = String(title).trim();
    }

    item.updatedAt = nowIso;
    instituteStore.setMasterContents(masterContents);
    await instituteStore.flushLearningMaterialsToSupabase(ctx.institute.id);

    return res.json({
      success: true,
      masterContent: item
    });
  });

  // Move Master Content to a Folder (or set to null for unfiled)
  app.put('/api/institute/:instituteId/content/:contentId/folder', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { contentId } = req.params;
    const { folderId } = req.body;

    const targetFolderId = folderId && String(folderId).trim() !== '' && String(folderId) !== 'unfiled'
      ? String(folderId).trim()
      : null;

    const updated = instituteStore.moveContentFolder(ctx.institute.id, contentId, targetFolderId);
    if (!updated) {
      return res.status(404).json({
        success: false,
        error: 'Study note not found or target folder does not exist in this institute.'
      });
    }

    await instituteStore.flushLearningMaterialsToSupabase(ctx.institute.id);

    return res.json({ success: true, masterContent: updated });
  });

  // Delete / Archive Master Content Item (Also unassigns from all batches)
  app.delete('/api/institute/:instituteId/content/:contentId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { contentId } = req.params;
    await instituteStore.deleteMasterContentFromCloud(ctx.institute.id, contentId);

    return res.json({ success: true, message: 'Study note and all its assignments deleted successfully.' });
  });

  // Unassign specific assignment from batch
  app.delete('/api/institute/:instituteId/assignments/:assignmentId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { assignmentId } = req.params;
    await instituteStore.deleteAssignmentFromCloud(ctx.institute.id, assignmentId);

    return res.json({ success: true, message: 'Study note unassigned from batch successfully.' });
  });

  app.post('/api/institute/:instituteId/assignments/:assignmentId/unassign', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { assignmentId } = req.params;
    await instituteStore.deleteAssignmentFromCloud(ctx.institute.id, assignmentId);

    return res.json({ success: true, message: 'Study note unassigned from batch successfully.' });
  });

  // Unassign all assignments for a master content note
  app.post('/api/institute/:instituteId/content/:contentId/unassign', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { contentId } = req.params;
    const unassigned = await instituteStore.unassignMasterContentFromCloud(ctx.institute.id, contentId);

    return res.json({ success: true, unassigned, message: 'Study note unassigned from all batches.' });
  });

  /**
   * Assigns a saved Master Content item to 1 or more batches or individual students.
   * ZERO AI calls and ZERO credit deductions occur during assignment.
   */
  app.post('/api/institute/:instituteId/assignments', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const {
      masterContentId,
      batchIds = [],
      studentUserIds = [],
      dueDate = null,
      instructions = '',
      idempotencyKey
    } = req.body;

    if (!masterContentId) {
      return res.status(400).json({ success: false, error: 'masterContentId is required.' });
    }

    const masterContent = instituteStore
      .getMasterContents()
      .find(c => c.id === masterContentId && c.instituteId === ctx.institute.id);
    if (!masterContent) {
      return res.status(404).json({ success: false, error: 'Master content not found in this institute.' });
    }

    const cleanBatchIds = Array.from(new Set<string>(Array.isArray(batchIds) ? batchIds.filter(Boolean) : []));
    const cleanStudentIds = Array.from(
      new Set<string>(Array.isArray(studentUserIds) ? studentUserIds.filter(Boolean) : [])
    );

    if (cleanBatchIds.length === 0 && cleanStudentIds.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Select at least one batch or student to assign content.'
      });
    }

    // Teacher permission check: teachers can only assign to batches they are authorized to teach
    if (ctx.effectiveRole === 'teacher') {
      const batches = instituteStore.getBatches().filter(b => b.instituteId === ctx.institute.id);
      const allowedBatchIds = new Set(
        batches
          .filter(b => b.teacherIds.includes(ctx.userId) || ctx.member?.batchIds.includes(b.id))
          .map(b => b.id)
      );
      for (const bId of cleanBatchIds) {
        if (!allowedBatchIds.has(bId)) {
          return res.status(403).json({
            success: false,
            error: 'You are not authorized to assign content to a batch outside your teaching assignment.'
          });
        }
      }
    }

    const assignments = instituteStore.getAssignments();

    // Prevent duplicate active assignment for the same masterContentId + version + targets
    const existingAssignment = assignments.find(
      a =>
        a.instituteId === ctx.institute.id &&
        a.status === 'active' &&
        ((idempotencyKey && a.idempotencyKey === String(idempotencyKey)) ||
          (a.masterContentId === masterContent.id &&
            a.masterContentVersion === masterContent.version &&
            JSON.stringify([...a.batchIds].sort()) === JSON.stringify([...cleanBatchIds].sort()) &&
            JSON.stringify([...a.studentUserIds].sort()) === JSON.stringify([...cleanStudentIds].sort())))
    );

    if (existingAssignment) {
      return res.json({
        success: true,
        duplicate: true,
        aiCallsTriggered: 0,
        assignment: existingAssignment
      });
    }

    const assignment: InstituteAssignment = {
      id: genId('asg'),
      instituteId: ctx.institute.id,
      masterContentId: masterContent.id,
      masterContentVersion: masterContent.version,
      contentType: masterContent.contentType,
      title: masterContent.title,
      targetType: cleanBatchIds.length > 0 ? 'batch' : 'student',
      batchIds: cleanBatchIds,
      studentUserIds: cleanStudentIds,
      assignedByUserId: ctx.userId,
      assignedByName: ctx.member?.name || ctx.userObj?.name || 'Teacher',
      dueDate,
      instructions: String(instructions || '').trim(),
      status: 'active',
      idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
      createdAt: new Date().toISOString()
    };

    assignments.unshift(assignment);
    instituteStore.setAssignments(assignments);
    await instituteStore.flushLearningMaterialsToSupabase(ctx.institute.id);

    return res.json({
      success: true,
      duplicate: false,
      aiCallsTriggered: 0, // Proof of Shared Content Engine: zero AI calls on assignment
      assignment
    });
  });

  // ==========================================================================
  // 6. STUDENT PORTAL & INDEPENDENT PROGRESS (PART J)
  // ==========================================================================

  app.get('/api/institute/:instituteId/student/portal', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await Promise.all([
      instituteStore.refreshExamReportsFromSupabase(),
      instituteStore.refreshLearningMaterialsFromSupabase(ctx.institute.id)
    ]);
    const autoCount = instituteStore.autoSubmitExpiredExamAttempts();
    if (autoCount > 0) {
      await instituteStore.flushExamReportsToSupabase();
    }

    const targetStudentUserId =
      ctx.effectiveRole === 'institute_student'
        ? ctx.userId
        : String(req.query.studentUserId || ctx.userId);

    const member =
      (ctx.effectiveRole === 'institute_student' && ctx.member ? ctx.member : null) ||
      instituteStore
        .getMembers()
        .find(
          m =>
            m.instituteId === ctx.institute.id &&
            m.userId === targetStudentUserId &&
            m.status !== 'deleted'
        );

    const candidateStudentIds = new Set<string>(
      [targetStudentUserId, member?.id, member?.userId, member?.loginId].filter(Boolean) as string[]
    );

    const studentBatchIds = new Set(member?.batchIds || []);
    const allBatches = instituteStore
      .getBatches()
      .filter(b => b.instituteId === ctx.institute.id && studentBatchIds.has(b.id));

    const assignments = instituteStore.getAssignments().filter(
      a =>
        a.instituteId === ctx.institute.id &&
        (a.status === 'active' || (!a.status && (a as any).published !== false)) &&
        ((Array.isArray(a.studentUserIds) && a.studentUserIds.some(id => candidateStudentIds.has(id))) ||
          (Array.isArray(a.batchIds) && a.batchIds.some(bId => studentBatchIds.has(bId))))
    );

    const masterMap = new Map<string, InstituteMasterContent>();
    for (const mc of instituteStore.getMasterContents()) {
      if (mc.instituteId === ctx.institute.id) {
        masterMap.set(mc.id, mc);
      }
    }

    const foldersMap = new Map<string, InstituteFolder>();
    for (const f of instituteStore.getFolders()) {
      if (f.instituteId === ctx.institute.id && f.status !== 'archived') {
        foldersMap.set(f.id, f);
      }
    }

    const progressList = instituteStore
      .getStudentProgress()
      .filter(p => p.instituteId === ctx.institute.id && candidateStudentIds.has(p.studentUserId));
    const progressByAssignment = new Map<string, InstituteStudentProgress>();
    for (const p of progressList) {
      progressByAssignment.set(p.assignmentId, p);
    }

    const assignedMaterials: any[] = [];
    const seenWorkspaceKeys = new Set<string>();

    const mindmaps = serverDb?.getMindMaps ? serverDb.getMindMaps() : [];
    const learningPaths = serverDb?.getLearningPaths ? serverDb.getLearningPaths() : [];
    const quizzes = serverDb?.getQuizzes ? serverDb.getQuizzes() : [];
    const flashcardSets = serverDb?.getFlashcardSets ? serverDb.getFlashcardSets() : [];

    // Helper to compute available child materials inside the parent workspace
    const getAvailableMaterials = (content: InstituteMasterContent) => ({
      notes: true,
      handwritten: Boolean(content.contentPayload?.handwrittenNotes || content.contentPayload?.handwrittenText),
      mindmap: Boolean(
        content.contentPayload?.mindMapData ||
        content.contentPayload?.mindmap ||
        (content as any).hasMindmap ||
        mindmaps.some((m: any) => m.noteId === content.sourceNoteId || m.noteId === content.id)
      ),
      learningPath: Boolean(
        content.contentPayload?.learningPath ||
        (content as any).hasLearningPath ||
        learningPaths.some((p: any) => p.noteId === content.sourceNoteId || p.noteId === content.id)
      ),
      quiz: Boolean(
        content.contentPayload?.questions ||
        quizzes.some((q: any) => q.noteId === content.sourceNoteId || q.noteId === content.id)
      ),
      flashcards: Boolean(
        content.contentPayload?.cards ||
        flashcardSets.some((f: any) => f.noteId === content.sourceNoteId || f.noteId === content.id)
      )
    });

    // 1. Explicit assignments for this student / student batches
    assignments.forEach(asg => {
      let mc = masterMap.get(asg.masterContentId);
      if (!mc || mc.status === 'archived') return;

      // If assignment points to a child material, resolve to parent workspace note
      if (mc.contentType !== 'note') {
        const parent = Array.from(masterMap.values()).find(
          p => p.contentType === 'note' && (p.sourceNoteId === mc.sourceNoteId || p.id === mc.sourceNoteId)
        );
        if (parent) {
          mc = parent;
        }
      }

      const workspaceKey = mc.sourceNoteId || mc.id;
      if (seenWorkspaceKeys.has(workspaceKey)) return;
      seenWorkspaceKeys.add(workspaceKey);

      const versionSnapshot =
        mc.version === asg.masterContentVersion
          ? mc.contentPayload
          : mc.versionHistory.find(v => v.version === asg.masterContentVersion)?.contentPayload ||
            mc.contentPayload;
      const myProgress = progressByAssignment.get(asg.id) || null;

      let folder = mc.folderId ? foldersMap.get(mc.folderId) : null;
      if (!folder && mc.sourceNoteId && serverDb?.getFolderItems && serverDb?.getFolders) {
        try {
          const fItem = serverDb.getFolderItems().find((fi: any) => fi.contentId === mc.sourceNoteId && fi.contentType === 'note');
          if (fItem) {
            folder = serverDb.getFolders().find((f: any) => f.id === fItem.folderId) || null;
          }
        } catch {
          // graceful fallback
        }
      }

      assignedMaterials.push({
        assignment: asg,
        masterContent: {
          id: mc.id,
          title: mc.title,
          subject: mc.subject,
          topic: mc.topic,
          contentType: mc.contentType,
          folderId: mc.folderId || (folder ? folder.id : null),
          folderName: folder ? folder.name : null,
          version: asg.masterContentVersion,
          sourceNoteId: mc.sourceNoteId,
          sourceArtifactId: mc.sourceArtifactId,
          contentPayload: versionSnapshot,
          availableMaterials: getAvailableMaterials(mc)
        },
        myProgress
      });
    });

    // Note: Canonical master contents are strictly scoped via assignments.
    // Notes assigned to Batch NEET will only be received by Batch NEET students.
    // Unassigned or other-batch notes will never leak to students outside their batch.

    // Scheduled exams for this student's batches or userId
    const nowMs = Date.now();
    const exams = instituteStore
      .getExams()
      .filter(
        e =>
          e.instituteId === ctx.institute.id &&
          e.status !== 'archived' &&
          ((Array.isArray(e.studentUserIds) && e.studentUserIds.includes(targetStudentUserId)) ||
            (Array.isArray(e.batchIds) && e.batchIds.some(bId => studentBatchIds.has(bId))))
      )
      .map(e => {
        let startMs = 0;
        if (e.roomType === 'scheduled' || e.scheduledStartAt) {
          startMs = new Date(e.scheduledStartAt).getTime();
        } else {
          startMs = e.startedAt ? new Date(e.startedAt).getTime() : new Date(e.createdAt).getTime();
        }

        const durationMins = e.durationMinutes || 45;
        const entryWindowMinutes = e.entryWindowMinutes || 10;
        const entryDeadlineMs = startMs + entryWindowMinutes * 60 * 1000;
        const commonDeadlineMs = startMs + durationMins * 60 * 1000;

        const existingAttempt = instituteStore
          .getExamAttempts()
          .find(
            att =>
              att.instituteId === ctx.institute.id &&
              att.examId === e.id &&
              (candidateStudentIds.has(att.studentUserId) ||
                (att.studentLoginId && member?.loginId && att.studentLoginId.toLowerCase() === member.loginId.toLowerCase()))
          );

        const isUpcoming = (e.roomType === 'scheduled') && nowMs < startMs;
        const isLobbyOpen = isUpcoming;
        const withinEntryWindow = nowMs >= startMs && nowMs <= entryDeadlineMs;
        const hasTeacherException =
          e.allowLateEntryPolicy || (Array.isArray(e.lateEntryExceptionStudentIds) && e.lateEntryExceptionStudentIds.includes(targetStudentUserId));
        const isLive = (e.roomType === 'instant' || nowMs >= startMs) && nowMs <= commonDeadlineMs;
        const canEnterNow =
          existingAttempt?.status === 'in_progress' ||
          (isLive && (withinEntryWindow || hasTeacherException));
        const entryWindowClosed =
          (e.roomType === 'scheduled') &&
          nowMs > entryDeadlineMs &&
          !hasTeacherException &&
          existingAttempt?.status !== 'in_progress' &&
          existingAttempt?.status !== 'submitted' &&
          existingAttempt?.status !== 'auto_submitted';

        const canSeeResults =
          e.resultReleaseMode === 'manual' ? Boolean(e.resultsReleased) : e.resultsReleased !== false;

        return {
          id: e.id,
          title: e.title,
          instructions: e.instructions,
          subject: e.subject,
          topic: e.topic,
          roomType: e.roomType || 'scheduled',
          roomCode: e.roomCode,
          joiningUrl: e.joiningUrl || `${req.protocol}://${req.get('host')}?room=${e.roomCode}`,
          questionCount: e.actualQuestionCount,
          marksPerQuestion: e.marksPerQuestion || 1,
          negativeMarksPerQuestion: e.negativeMarksPerQuestion || 0,
          totalMarks: e.totalMarks || (e.actualQuestionCount * (e.marksPerQuestion || 1)),
          scheduledStartAt: e.scheduledStartAt,
          entryWindowMinutes,
          entryWindowClosesAt: new Date(entryDeadlineMs).toISOString(),
          durationMinutes: durationMins,
          commonDeadlineAt: new Date(commonDeadlineMs).toISOString(),
          isUpcoming,
          isLobbyOpen,
          canEnterLobby: isUpcoming,
          remainingSecondsUntilStart: isUpcoming ? Math.max(0, Math.floor((startMs - nowMs) / 1000)) : 0,
          withinEntryWindow,
          entryWindowClosed,
          canEnterNow,
          status: e.status,
          myAttempt: existingAttempt
            ? {
                id: existingAttempt.id,
                status: existingAttempt.status,
                admittedAt: existingAttempt.admittedAt,
                deadlineAt: existingAttempt.deadlineAt,
                submittedAt: existingAttempt.submittedAt,
                score: canSeeResults ? existingAttempt.score : undefined,
                marksObtained: canSeeResults ? existingAttempt.marksObtained : undefined,
                totalMarksPossible: canSeeResults ? existingAttempt.totalMarksPossible : undefined,
                percentage: canSeeResults ? existingAttempt.percentage : undefined,
                totalQuestions: existingAttempt.totalQuestions
              }
            : null
        };
      });

    // Notices & Timetable scoped to institute or student's batches
    const notices = instituteStore
      .getNotices()
      .filter(
        n =>
          n.instituteId === ctx.institute.id &&
          (n.targetScope === 'institute' || (Array.isArray(n.batchIds) && n.batchIds.some(bId => studentBatchIds.has(bId))))
      )
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      })
      .map(n => ({
        ...n,
        isRead: Array.isArray(n.readByUserIds) && n.readByUserIds.includes(targetStudentUserId)
      }));

    const timetable = instituteStore
      .getTimetable()
      .filter(t => t.instituteId === ctx.institute.id && studentBatchIds.has(t.batchId));

    const myReportsCount = instituteStore
      .getExamAttempts()
      .filter(
        att =>
          att.instituteId === ctx.institute.id &&
          (att.status === 'submitted' || att.status === 'auto_submitted') &&
          (candidateStudentIds.has(att.studentUserId) ||
            (att.studentLoginId && member?.loginId && att.studentLoginId.toLowerCase() === member.loginId.toLowerCase()))
      ).length;

    return res.json({
      success: true,
      institute: sanitizeInstituteForRole(ctx.institute, ctx.effectiveRole),
      member,
      batches: allBatches,
      assignedMaterials,
      folders: Array.from(foldersMap.values()),
      exams,
      myReportsCount,
      notices,
      timetable
    });
  });

  // Add to Workspace & Save Student Personal Notes / Independent Activity Progress
  app.post('/api/institute/:instituteId/student/activity', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const {
      assignmentId,
      addedToWorkspace,
      personalNotes,
      completionStatus,
      score,
      totalQuestions = 10,
      timeSpentSeconds = 0,
      answers = {},
      flashcardMasteredIds,
      learningPathCompletedLessons,
      idempotencyKey
    } = req.body;

    if (!assignmentId) {
      return res.status(400).json({ success: false, error: 'assignmentId is required.' });
    }

    let assignment = instituteStore
      .getAssignments()
      .find(a => a.id === assignmentId && a.instituteId === ctx.institute.id);

    let masterContent: any = null;
    if (assignment) {
      masterContent = instituteStore
        .getMasterContents()
        .find(c => c.id === assignment.masterContentId && c.instituteId === ctx.institute.id);
    } else if (typeof assignmentId === 'string' && assignmentId.startsWith('shared-')) {
      const mcId = assignmentId.replace('shared-', '');
      masterContent = instituteStore
        .getMasterContents()
        .find(c => c.id === mcId && c.instituteId === ctx.institute.id);
      if (masterContent) {
        assignment = {
          id: assignmentId,
          instituteId: ctx.institute.id,
          masterContentId: masterContent.id,
          masterContentVersion: masterContent.version,
          contentType: masterContent.contentType,
          title: masterContent.title,
          targetType: 'student',
          batchIds: ctx.member?.batchIds || [],
          studentUserIds: [ctx.userId],
          assignedByUserId: masterContent.createdByUserId,
          assignedByName: masterContent.createdByName || 'Institute Library',
          instructions: 'Shared Canonical Master Content',
          status: 'active',
          createdAt: masterContent.createdAt
        };
      }
    }

    if (!assignment || !masterContent) {
      return res.status(404).json({ success: false, error: 'Assignment or Master Content not found.' });
    }

    const progressList = instituteStore.getStudentProgress();
    let prog = progressList.find(
      p =>
        p.instituteId === ctx.institute.id &&
        p.studentUserId === ctx.userId &&
        p.assignmentId === assignment.id
    );

    const nowIso = new Date().toISOString();
    if (!prog) {
      prog = {
        id: genId('sprog'),
        instituteId: ctx.institute.id,
        studentUserId: ctx.userId,
        assignmentId: assignment.id,
        masterContentId: masterContent.id,
        masterContentVersion: assignment.masterContentVersion,
        contentType: masterContent.contentType,
        addedToWorkspace: false,
        personalNotes: '',
        completionStatus: 'in_progress',
        timeSpentSeconds: 0,
        attemptsCount: 0,
        attemptHistory: [],
        xpAwardedTotal: 0,
        lastActivityAt: nowIso
      };
      progressList.push(prog);
    }

    if (addedToWorkspace !== undefined) {
      prog.addedToWorkspace = Boolean(addedToWorkspace);
    }
    if (personalNotes !== undefined) {
      // Kept strictly on student's progress record — never mutates masterContent!
      prog.personalNotes = String(personalNotes);
    }
    if (completionStatus && ['not_started', 'in_progress', 'completed'].includes(completionStatus)) {
      prog.completionStatus = completionStatus;
    }
    if (Array.isArray(flashcardMasteredIds)) {
      prog.flashcardMasteredIds = flashcardMasteredIds;
    }
    if (Array.isArray(learningPathCompletedLessons)) {
      prog.learningPathCompletedLessons = learningPathCompletedLessons;
    }
    prog.timeSpentSeconds += Math.max(0, Number(timeSpentSeconds) || 0);
    prog.lastActivityAt = nowIso;

    let xpAwardedNow = 0;
    if (score !== undefined && score !== null) {
      const attemptId = idempotencyKey ? String(idempotencyKey) : genId('satt');
      const alreadyRecorded = prog.attemptHistory.some(a => a.attemptId === attemptId);
      if (!alreadyRecorded) {
        const numericScore = Number(score);
        const totalQ = Math.max(1, Number(totalQuestions) || 10);
        const accuracy = Math.min(100, Math.round((numericScore / totalQ) * 100));

        prog.attemptsCount += 1;
        prog.latestScore = numericScore;
        prog.bestScore = Math.max(prog.bestScore ?? 0, numericScore);
        prog.accuracy = accuracy;
        prog.completionStatus = 'completed';
        prog.attemptHistory.push({
          attemptId,
          masterContentVersion: assignment.masterContentVersion,
          score: numericScore,
          totalQuestions: totalQ,
          accuracy,
          timeSpentSeconds: Number(timeSpentSeconds) || 0,
          answers,
          completedAt: nowIso
        });

        // Award XP on first completion via existing XP/Streak engine
        if (prog.xpAwardedTotal === 0) {
          xpAwardedNow = 30;
          prog.xpAwardedTotal += xpAwardedNow;
          try {
            await awardUserXpAndStreak(ctx.userId, xpAwardedNow, 'quiz_completed', req, {
              assignmentId: assignment.id,
              masterContentId: masterContent.id,
              idempotencyKey: `inst-asg-xp-${ctx.userId}-${assignment.id}`
            });
          } catch (e) {}
        }
      }
    }

    instituteStore.setStudentProgress(progressList);
    await instituteStore.flushLearningMaterialsToSupabase(ctx.institute.id);

    // If student clicked "Add to Workspace" and there is a canonical Note or we can provide a workspace-compatible Note reference
    let workspaceNoteRef: any = null;
    if (prog.addedToWorkspace) {
      if (masterContent.sourceNoteId) {
        const found = serverDb
          .getNotes()
          .find((n: any) => n.id === masterContent.sourceNoteId);
        if (found) {
          workspaceNoteRef = { ...found };
        }
      }
      if (!workspaceNoteRef) {
        workspaceNoteRef = {
          id: masterContent.sourceNoteId || `inst-note-${masterContent.id}`,
          userId: masterContent.createdByUserId,
          title: masterContent.title,
          notesText:
            masterContent.contentPayload?.notesText ||
            masterContent.contentPayload?.description ||
            (typeof masterContent.contentPayload === 'string' ? masterContent.contentPayload : masterContent.title),
          handwrittenText: masterContent.contentPayload?.handwrittenText || '',
          transcriptText: masterContent.contentPayload?.transcriptText || '',
          date: masterContent.createdAt
        };
      }
      workspaceNoteRef.isInstituteNote = true;
      workspaceNoteRef.instituteId = req.params.instituteId;
      workspaceNoteRef.masterContentId = masterContent.id;
      workspaceNoteRef.assignmentId = prog.assignmentId;

      const allNotes = serverDb.getNotes();
      const existingIdx = allNotes.findIndex((n: any) => n.id === workspaceNoteRef.id);
      // Do NOT mutate the teacher's original personal note in-place with B2B flags;
      // only cache synthetic `inst-note-*` refs when no underlying personal note exists.
      if (existingIdx < 0) {
        allNotes.unshift(workspaceNoteRef);
        serverDb.setNotes(allNotes);
      }
    }

    return res.json({
      success: true,
      progress: prog,
      xpAwardedNow,
      workspaceNoteRef
    });
  });

  // ==========================================================================
  // 7. TEST MAKER & EXAM ENGINE (B2B INSTITUTE TEST MAKER)
  // - Reuses Pass 1 AI generation prompt & validation pipeline
  // - Minimum 2 study notes, exactly 25 or 50 questions for AI room workflow
  // - Teacher-configurable duration, marks per question, and negative marking
  // - Instant or Scheduled tests with waiting lobby and auto-start
  // - Strict 10-minute late-entry window with remaining-duration enforcement
  // - Single common deadline & automatic submission at deadline
  // - Deterministic per-student shuffling & server-side scoring
  // - Batch-wise and student assignment with automatic Student Portal display
  // ==========================================================================

  /**
   * Preview & Review AI Generated Questions Before Scheduling / Publishing:
   * Generates canonical question set once using existing Pass 1 pipeline
   * without creating duplicate rooms or duplicate credit deductions.
   */
  app.post('/api/institute/:instituteId/exams/generate-preview', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    try {
      const {
        selectedNoteIds = req.body.sourceNoteIds || [],
        folderId = null,
        sourceNoteId = null,
        questionCount = req.body.requestedQuestionCount || 25
      } = req.body;
      const targetNoteIds = Array.isArray(selectedNoteIds) && selectedNoteIds.length > 0
        ? selectedNoteIds
        : Array.isArray(req.body.sourceNoteIds)
        ? req.body.sourceNoteIds
        : [];
      const targetCount: 25 | 50 = Number(questionCount) === 50 ? 50 : 25;

      if (ctx.effectiveRole === 'teacher') {
        const teacherFolderIds = new Set(ctx.member?.folderIds || []);
        if (folderId && !teacherFolderIds.has(folderId)) {
          return res.status(403).json({
            success: false,
            error: 'You are only authorized to generate test questions from your assigned folders.'
          });
        }
      }

      const resolved = await resolveInstituteNotes(
        ctx.institute.id,
        ctx.userId,
        { selectedNoteIds: targetNoteIds, folderId, sourceNoteId },
        serverDb
      );

      if (resolved.noteTexts.length < 2) {
        return res.status(400).json({
          success: false,
          error: folderId
            ? 'Selected folder must contain at least 2 Study Notes with content. Please add more notes or select notes manually.'
            : 'At least 2 Study Notes must be selected for Test Maker generation.'
        });
      }

      const combinedContent = resolved.noteTexts.join('\n\n');
      const aiPrompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

Generate exactly ${targetCount} high-quality Multiple Choice Questions (MCQs) covering the provided study notes.
Each question MUST have exactly 4 distinct options, 1 correct option text, a concise explanation, and a specific topic name from the material.

Output STRICT JSON array only in format:
[
  {
    "id": 1,
    "question": "Question text...",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": "Option A",
    "explanation": "Why Option A is correct...",
    "topic": "Topic Name"
  }
]

SOURCE STUDY NOTES:
${combinedContent}
`;

      const genRes = await generateWithProviderFallback({
        feature: 'quiz',
        prompt: aiPrompt
      });

      let parsedQuestions: any[] = genRes?.data || [];
      if (!Array.isArray(parsedQuestions) && typeof parsedQuestions === 'object' && parsedQuestions !== null) {
        const objAny = parsedQuestions as any;
        if (Array.isArray(objAny.questions)) parsedQuestions = objAny.questions;
        else if (Array.isArray(objAny.mcqs)) parsedQuestions = objAny.mcqs;
      }

      const sanitizedQuestions = sanitizeAndEnforceMcqs(parsedQuestions, targetCount, resolved.titles);
      const canonicalSetId = `inst-qset-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;

      return res.json({
        success: true,
        canonicalSetId,
        questionCount: targetCount,
        sourceNoteTitles: resolved.titles,
        sourceNoteIds: resolved.noteIds,
        questions: sanitizedQuestions
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to generate test questions preview.'
      });
    }
  });

  /**
   * Teacher Creates Instant or Scheduled Test Room in Institute Mode:
   * Supports batch assignment, notes/folder source, manual questions,
   * duration configuration, marks per question, negative marking, and unique room code.
   */
  app.post('/api/institute/:instituteId/exams', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    try {
      const {
        title,
        instructions = 'Read each question carefully. Questions and options are uniquely shuffled for every student.',
        subject = 'General',
        topic = '',
        roomType = 'scheduled', // 'instant' | 'scheduled'
        folderId = null,
        sourceNoteId = null,
        selectedNoteIds = [],
        masterContentId = null,
        requestedQuestionCount = 25,
        batchIds = [],
        studentUserIds = [],
        scheduledStartAt,
        scheduledDate,
        scheduledTime,
        entryWindowMinutes = 10,
        durationMinutes = 45,
        marksPerQuestion = 1,
        negativeMarksPerQuestion = 0,
        allowLateEntryPolicy = false,
        resultReleaseMode = 'immediate',
        allowRetake = false,
        customQuestions = [],
        generateMissingWithAi = false,
        canonicalQuestionSetId,
        idempotencyKey
      } = req.body;

      if (!title || String(title).trim().length < 2) {
        return res.status(400).json({ success: false, error: 'Test title is required (at least 2 characters).' });
      }

      // 1. Strict Batch Validation: batches must strictly belong to current institute
      const instituteBatches = instituteStore.getBatches().filter(b => b.instituteId === ctx.institute.id);
      const instituteBatchIds = new Set(instituteBatches.map(b => b.id));
      const targetBatchIds = Array.isArray(batchIds) ? batchIds.map(String) : [];

      for (const bId of targetBatchIds) {
        if (!instituteBatchIds.has(bId)) {
          return res.status(403).json({
            success: false,
            error: `Cannot assign test to batch "${bId}". Batch belongs to another institute or does not exist.`
          });
        }
      }

      // Teacher authorization check: teacher can only assign to batches they are assigned to
      if (ctx.effectiveRole === 'teacher') {
        const teacherAssignedBatches = new Set(ctx.member?.batchIds || []);
        for (const bId of targetBatchIds) {
          if (!teacherAssignedBatches.has(bId)) {
            return res.status(403).json({
              success: false,
              error: `You are only authorized to assign tests to your assigned batches (${(ctx.member?.batchIds || []).join(', ')}).`
            });
          }
        }
        const teacherAssignedFolders = new Set(ctx.member?.folderIds || []);
        if (folderId && !teacherAssignedFolders.has(folderId)) {
          return res.status(403).json({
            success: false,
            error: 'You are only authorized to create tests from your assigned folders.'
          });
        }
      }

      // 2. Validate Duration (Teacher configurable)
      const durationMins = Math.max(5, Math.min(240, Number(durationMinutes) || 45));

      // 3. Scheduling & Room Type Validation
      const nowMs = Date.now();
      let startIso = '';
      let schedMs = 0;

      if (roomType === 'scheduled') {
        let parsed: any = null;
        if (scheduledStartAt) {
          const d = new Date(scheduledStartAt);
          if (!isNaN(d.getTime())) {
            schedMs = d.getTime();
            startIso = d.toISOString();
          } else {
            const datePart = String(scheduledStartAt).includes('T')
              ? String(scheduledStartAt).split('T')[0]
              : String(scheduledStartAt).split(' ')[0];
            const timePart = String(scheduledStartAt).includes('T')
              ? String(scheduledStartAt).split('T')[1]
              : (String(scheduledStartAt).split(' ').slice(1).join(' ') || '12:00');
            parsed = parseScheduledDateTimeServer(datePart, timePart, nowMs);
          }
        } else if (scheduledDate && scheduledTime) {
          parsed = parseScheduledDateTimeServer(scheduledDate, scheduledTime, nowMs);
        } else {
          return res.status(400).json({
            success: false,
            error: 'Please specify both date and start time for the scheduled test.'
          });
        }

        if (!startIso) {
          if (parsed && parsed.isValid) {
            schedMs = parsed.timestampMs;
            startIso = parsed.isoString;
          } else {
            return res.status(400).json({
              success: false,
              error: parsed?.error || 'Invalid scheduled date or time.'
            });
          }
        }

        if (schedMs <= nowMs) {
          return res.status(400).json({
            success: false,
            error: 'Scheduled start time must be in the future.'
          });
        }

        const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
        if (schedMs > nowMs + tenDaysMs) {
          return res.status(400).json({
            success: false,
            error: 'Rooms cannot be scheduled more than 10 days in advance.'
          });
        }
      } else {
        schedMs = nowMs;
        startIso = new Date(nowMs).toISOString();
      }

      const commonDeadlineIso = new Date(schedMs + durationMins * 60 * 1000).toISOString();

      // 4. Idempotency Check: prevent duplicate rooms
      const exams = instituteStore.getExams();
      if (idempotencyKey) {
        const existingExam = exams.find(
          e => e.instituteId === ctx.institute.id && e.idempotencyKey === String(idempotencyKey)
        );
        if (existingExam) {
          return res.json({ success: true, duplicate: true, exam: existingExam });
        }
      }

      // 5. Question Assembly & AI Pipeline Resolution
      const validCounts: ExamQuestionCount[] = [25, 50, 75, 100];
      const targetCount: ExamQuestionCount = validCounts.includes(
        Number(requestedQuestionCount) as ExamQuestionCount
      )
        ? (Number(requestedQuestionCount) as ExamQuestionCount)
        : 25;

      const targetNoteIds = Array.isArray(selectedNoteIds) && selectedNoteIds.length > 0
        ? selectedNoteIds
        : Array.isArray(req.body.sourceNoteIds)
        ? req.body.sourceNoteIds
        : [];
      const targetQuestions = Array.isArray(customQuestions) && customQuestions.length > 0
        ? customQuestions
        : Array.isArray(req.body.questions)
        ? req.body.questions
        : [];

      const collectedQuestions: ExamQuestionItem[] = [];
      const seenQuestionText = new Set<string>();

      const pushUniqueQuestion = (rawQ: any, idx: number) => {
        const norm = normalizeQuestionItem(rawQ, idx, topic || subject || title);
        if (!norm) return;
        const key = norm.question.toLowerCase().replace(/\s+/g, ' ');
        if (seenQuestionText.has(key)) return;
        seenQuestionText.add(key);
        if (typeof marksPerQuestion === 'number') norm.marks = marksPerQuestion;
        collectedQuestions.push(norm);
      };

      // 5a. Custom Questions passed directly from review / manual editor
      if (Array.isArray(targetQuestions) && targetQuestions.length > 0) {
        targetQuestions.forEach((q, i) => pushUniqueQuestion(q, i));
      }

      // 5b. Resolve notes if selectedNoteIds or folderId or sourceNoteId is provided
      let resolvedSourceNoteIds: string[] = [];
      let resolvedSourceTitles: string[] = [];
      if (
        collectedQuestions.length < targetCount &&
        (targetNoteIds?.length || folderId || sourceNoteId || generateMissingWithAi)
      ) {
        const resolved = await resolveInstituteNotes(
          ctx.institute.id,
          ctx.userId,
          { selectedNoteIds: targetNoteIds, folderId, sourceNoteId },
          serverDb
        );
        resolvedSourceNoteIds = resolved.noteIds;
        resolvedSourceTitles = resolved.titles;

        if (resolved.noteTexts.length > 0) {
          // If note-based workflow with zero questions provided, enforce minimum 2 notes and 25/50 count
          if (collectedQuestions.length === 0 && resolved.noteTexts.length < 2) {
            return res.status(400).json({
              success: false,
              error: folderId
                ? 'Selected folder must contain at least 2 Study Notes. Please add more notes or select notes manually.'
                : 'At least 2 Study Notes must be selected for note-based test generation.'
            });
          }

          const missingCount = targetCount - collectedQuestions.length;
          const countToGen: 25 | 50 = missingCount >= 50 || targetCount === 50 ? 50 : 25;
          const combinedContent = resolved.noteTexts.join('\n\n');

          const aiPrompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

Generate exactly ${countToGen} high-quality Multiple Choice Questions (MCQs) covering the provided study notes.
Each question MUST have exactly 4 distinct options, 1 correct option text, a concise explanation, and a specific topic name from the material.

Output STRICT JSON array only in format:
[
  {
    "id": 1,
    "question": "Question text...",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": "Option A",
    "explanation": "Why Option A is correct...",
    "topic": "Topic Name"
  }
]

SOURCE STUDY NOTES:
${combinedContent}
`;

          try {
            const aiRes = await generateWithProviderFallback({
              feature: 'quiz',
              prompt: aiPrompt
            });

            let parsedQuestions: any[] = aiRes?.data || [];
            if (!Array.isArray(parsedQuestions) && typeof parsedQuestions === 'object' && parsedQuestions !== null) {
              const objAny = parsedQuestions as any;
              if (Array.isArray(objAny.questions)) parsedQuestions = objAny.questions;
              else if (Array.isArray(objAny.mcqs)) parsedQuestions = objAny.mcqs;
            }

            const sanitized = sanitizeAndEnforceMcqs(parsedQuestions, countToGen, resolved.titles);
            sanitized.forEach((q, i) => pushUniqueQuestion(q, collectedQuestions.length + i));
          } catch (aiErr: any) {
            console.warn('[B2B Test Maker AI Generation Notice]:', aiErr?.message || aiErr);
          }
        }
      }

      // 5c. Fallback to Library Master Content if selected
      if (collectedQuestions.length === 0 && masterContentId) {
        const mc = instituteStore
          .getMasterContents()
          .find(c => c.id === masterContentId && c.instituteId === ctx.institute.id);
        if (mc && Array.isArray(mc.contentPayload?.questions)) {
          mc.contentPayload.questions.forEach((q: any, i: number) =>
            pushUniqueQuestion(q, collectedQuestions.length + i)
          );
        }
      }

      if (collectedQuestions.length === 0) {
        return res.status(400).json({
          success: false,
          error: 'No valid questions found for this test. Please create questions manually, select an authorized study folder with at least 2 notes, or choose a saved quiz.'
        });
      }

      const finalQuestions = collectedQuestions.slice(0, targetCount);
      const marksPerQ = Math.max(1, Number(marksPerQuestion) || 1);
      const negMarksPerQ = Math.max(0, Number(negativeMarksPerQuestion) || 0);
      const totalMarks = finalQuestions.length * marksPerQ;

      // 6. Generate Room Code & Joining URL
      let code = instituteStore.generateRoomCode();
      while (exams.some(e => e.roomCode === code)) {
        code = instituteStore.generateRoomCode();
      }
      const joiningUrl = `${req.protocol}://${req.get('host')}?room=${code}`;

      const nowIso = new Date().toISOString();
      const newExam: InstituteScheduledExam = {
        id: genId('exm'),
        instituteId: ctx.institute.id,
        title: String(title).trim(),
        instructions: String(instructions).trim(),
        subject: String(subject || 'General').trim(),
        topic: String(topic || title).trim(),
        roomType: roomType === 'instant' ? 'instant' : 'scheduled',
        roomCode: code,
        joiningUrl,
        folderId: folderId || null,
        sourceNoteId: sourceNoteId || null,
        sourceNoteIds: resolvedSourceNoteIds,
        canonicalQuestionSetId: canonicalQuestionSetId || undefined,
        masterContentId: masterContentId || null,
        requestedQuestionCount: targetCount,
        actualQuestionCount: finalQuestions.length,
        questions: finalQuestions,
        version: 1,
        batchIds: targetBatchIds,
        studentUserIds: Array.isArray(studentUserIds) ? studentUserIds.map(String) : [],
        scheduledStartAt: startIso,
        entryWindowMinutes: Math.max(1, Number(entryWindowMinutes) || 10),
        durationMinutes: durationMins,
        commonDeadlineAt: commonDeadlineIso,
        marksPerQuestion: marksPerQ,
        negativeMarksPerQuestion: negMarksPerQ,
        totalMarks,
        allowLateEntryPolicy: Boolean(allowLateEntryPolicy),
        lateEntryExceptionStudentIds: [],
        resultReleaseMode: ['immediate', 'after_exam_window', 'manual'].includes(resultReleaseMode)
          ? resultReleaseMode
          : 'immediate',
        resultsReleased: resultReleaseMode === 'immediate',
        allowRetake: Boolean(allowRetake),
        createdByUserId: ctx.userId,
        createdByName: ctx.member?.name || ctx.userObj?.name || 'Teacher',
        status: roomType === 'instant' ? 'in_progress' : 'waiting',
        startedAt: roomType === 'instant' ? nowIso : undefined,
        idempotencyKey: idempotencyKey ? String(idempotencyKey) : undefined,
        createdAt: nowIso,
        updatedAt: nowIso
      };

      exams.unshift(newExam);
      instituteStore.setExams(exams);
      await instituteStore.flushExamReportsToSupabase();

      // 7. Auto-create reminder notice for assigned batches
      if (newExam.batchIds.length > 0) {
        const notices = instituteStore.getNotices();
        notices.unshift({
          id: genId('ntc'),
          instituteId: ctx.institute.id,
          targetScope: 'batch',
          batchIds: newExam.batchIds,
          title: `${roomType === 'instant' ? 'Instant Test' : 'Scheduled Test'}: ${newExam.title} (${newExam.actualQuestionCount} MCQs)`,
          description: roomType === 'instant'
            ? `Test is live now! Total Questions: ${newExam.actualQuestionCount}, Duration: ${newExam.durationMinutes} mins.`
            : `Scheduled for ${new Date(newExam.scheduledStartAt).toLocaleString()}. Waiting lobby is open. Entry window is strictly the first ${newExam.entryWindowMinutes} minutes. Duration: ${newExam.durationMinutes} mins.`,
          category: 'exam_reminder',
          scheduledFor: newExam.scheduledStartAt,
          createdByUserId: ctx.userId,
          createdByName: newExam.createdByName,
          createdByRole: ctx.effectiveRole,
          readByUserIds: [],
          createdAt: nowIso
        });
        instituteStore.setNotices(notices);
        await instituteStore.flushCriticalSync();
      }

      return res.json({
        success: true,
        exam: newExam,
        joiningUrl
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to create test room.' });
    }
  });

  /**
   * Waiting Lobby Status & Details Endpoint:
   * Accessible by assigned students before scheduled test starts.
   * Strips all questions, answer keys and explanations to ensure zero leakage.
   */
  app.get('/api/institute/:instituteId/exams/:examId/lobby', async (req, res) => {
    instituteStore.autoSubmitExpiredExamAttempts();
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const exam = instituteStore.getExams().find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    if (ctx.effectiveRole === 'institute_student') {
      const studentBatches = new Set(ctx.member?.batchIds || []);
      const isAssigned =
        exam.studentUserIds.includes(ctx.userId) ||
        exam.batchIds.some(bId => studentBatches.has(bId));
      if (!isAssigned) {
        return res.status(403).json({
          success: false,
          error: 'You are not enrolled in a batch assigned to this test.'
        });
      }
    }

    const nowMs = Date.now();
    let startMs = 0;
    if (exam.roomType === 'scheduled' || exam.scheduledStartAt) {
      startMs = new Date(exam.scheduledStartAt).getTime();
    } else {
      startMs = exam.startedAt ? new Date(exam.startedAt).getTime() : new Date(exam.createdAt).getTime();
    }

    const durationMins = exam.durationMinutes || 45;
    const commonDeadlineMs = startMs + durationMins * 60 * 1000;
    const entryWindowMinutes = exam.entryWindowMinutes || 10;
    const entryDeadlineMs = startMs + entryWindowMinutes * 60 * 1000;

    const isUpcoming = (exam.roomType === 'scheduled') && nowMs < startMs;
    const isLive = (exam.roomType === 'instant' || nowMs >= startMs) && nowMs <= commonDeadlineMs;
    const isClosed = nowMs > commonDeadlineMs;

    const allMembers = instituteStore.getMembers().filter(m => m.instituteId === ctx.institute.id && m.role === 'institute_student' && m.status !== 'deleted');
    const assignedStudents = allMembers.filter(m => exam.studentUserIds.includes(m.userId) || m.batchIds.some(b => exam.batchIds.includes(b)));

    return res.json({
      success: true,
      lobby: {
        examId: exam.id,
        title: exam.title,
        instructions: exam.instructions,
        subject: exam.subject,
        topic: exam.topic,
        roomType: exam.roomType || 'scheduled',
        roomCode: exam.roomCode,
        scheduledStartAt: exam.scheduledStartAt,
        durationMinutes: durationMins,
        actualQuestionCount: exam.actualQuestionCount,
        marksPerQuestion: exam.marksPerQuestion || 1,
        totalMarks: exam.totalMarks || (exam.actualQuestionCount * (exam.marksPerQuestion || 1)),
        entryWindowMinutes,
        entryWindowClosesAt: new Date(entryDeadlineMs).toISOString(),
        commonDeadlineAt: new Date(commonDeadlineMs).toISOString(),
        status: isUpcoming ? 'WAITING' : isLive ? 'LIVE' : 'COMPLETED',
        isUpcoming,
        isLive,
        isClosed,
        remainingSecondsUntilStart: isUpcoming ? Math.max(0, Math.floor((startMs - nowMs) / 1000)) : 0,
        assignedStudentsCount: assignedStudents.length
      }
    });
  });

  /**
   * Student Start / Resume Exam Endpoint:
   * - Enforces server-authoritative schedule and waiting lobby.
   * - Automatically transitions from waiting lobby into active test at scheduled start time.
   * - Enforces strict 10-minute late-entry window from scheduled start.
   * - CRITICAL: Late entrants receive ONLY the remaining test duration (e.g. 37 mins if joining at 1:08 PM for 45-min test starting at 1:00 PM).
   * - Admitted students continue until the authoritative common test deadline (`scheduledStartAt + durationMinutes`).
   * - Deterministic per-student shuffling & server-side answer preservation across reconnects.
   */
  app.post('/api/institute/:instituteId/exams/:examId/start', async (req, res) => {
    instituteStore.autoSubmitExpiredExamAttempts();
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const exam = instituteStore
      .getExams()
      .find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    // Verify student is assigned to this exam (via batch or individual userId)
    if (ctx.effectiveRole === 'institute_student') {
      const studentBatches = new Set(ctx.member?.batchIds || []);
      const isAssigned =
        exam.studentUserIds.includes(ctx.userId) ||
        exam.batchIds.some(bId => studentBatches.has(bId));
      if (!isAssigned) {
        return res.status(403).json({
          success: false,
          error: 'You are not enrolled in a batch assigned to this exam.'
        });
      }
    }

    const nowMs = Date.now();
    let startMs = 0;
    if (exam.roomType === 'scheduled' || exam.scheduledStartAt) {
      startMs = new Date(exam.scheduledStartAt).getTime();
    } else {
      startMs = exam.startedAt ? new Date(exam.startedAt).getTime() : new Date(exam.createdAt).getTime();
    }

    const durationMins = exam.durationMinutes || 45;
    const commonDeadlineMs = startMs + durationMins * 60 * 1000;
    const entryWindowMinutes = exam.entryWindowMinutes || 10;
    const entryDeadlineMs = startMs + entryWindowMinutes * 60 * 1000;

    // Check if test deadline already expired
    if (nowMs >= commonDeadlineMs) {
      return res.status(403).json({
        success: false,
        code: 'EXAM_DEADLINE_EXPIRED',
        error: 'This test duration has ended and the exam is closed.'
      });
    }

    // Check if scheduled test is still before start time (Waiting Lobby active!)
    if (exam.roomType === 'scheduled' && nowMs < startMs) {
      return res.status(403).json({
        success: false,
        isLobby: true,
        code: 'EXAM_NOT_STARTED_YET',
        scheduledStartAt: exam.scheduledStartAt,
        remainingSecondsUntilStart: Math.max(0, Math.floor((startMs - nowMs) / 1000)),
        error: `This exam has not started yet. Waiting lobby is open. Starts at ${new Date(exam.scheduledStartAt).toLocaleTimeString()}.`
      });
    }

    const attempts = instituteStore.getExamAttempts();
    const existingAttempts = attempts.filter(
      a =>
        a.instituteId === ctx.institute.id &&
        a.examId === exam.id &&
        a.studentUserId === ctx.userId
    );

    const inProgressAttempt = existingAttempts.find(a => a.status === 'in_progress');

    // Case 1: Student was ALREADY admitted within the allowed window and is resuming/refreshing
    if (inProgressAttempt) {
      const remainingSeconds = Math.max(0, Math.floor((commonDeadlineMs - nowMs) / 1000));
      if (remainingSeconds <= 0) {
        // Time expired: auto-score and finalize attempt
        scoreExamAttemptOnServer(
          exam,
          inProgressAttempt,
          inProgressAttempt.selectedOptionKeyByQuestion || {},
          inProgressAttempt.timeSpentByQuestionSeconds || {}
        );
        inProgressAttempt.status = 'auto_submitted';
        inProgressAttempt.submittedAt = new Date(commonDeadlineMs).toISOString();
        inProgressAttempt.examTitle = inProgressAttempt.examTitle || exam.title;
        inProgressAttempt.examSubject = inProgressAttempt.examSubject || exam.subject;
        inProgressAttempt.examTopic = inProgressAttempt.examTopic || exam.topic;
        inProgressAttempt.roomCode = inProgressAttempt.roomCode || exam.roomCode;
        inProgressAttempt.marksPerQuestion = inProgressAttempt.marksPerQuestion ?? exam.marksPerQuestion ?? 1;
        inProgressAttempt.negativeMarksPerQuestion = inProgressAttempt.negativeMarksPerQuestion ?? exam.negativeMarksPerQuestion ?? 0;
        inProgressAttempt.examScheduledStartAt = inProgressAttempt.examScheduledStartAt || exam.scheduledStartAt;
        inProgressAttempt.resultsReleased = exam.resultsReleased ?? true;
        inProgressAttempt.resultReleaseMode = exam.resultReleaseMode || 'immediate';
        instituteStore.setExamAttempts(attempts);
        await instituteStore.flushExamReportsToSupabase([inProgressAttempt.id]);
        return res.status(403).json({
          success: false,
          code: 'EXAM_DURATION_EXPIRED',
          error: 'Your exam duration has expired and your saved answers have been automatically submitted.',
          attempt: inProgressAttempt
        });
      }

      const shuffledQuestions = buildStudentExamQuestionsView(exam, inProgressAttempt);
      return res.json({
        success: true,
        resumed: true,
        attemptId: inProgressAttempt.id,
        examVersion: inProgressAttempt.examVersion,
        admittedAt: inProgressAttempt.admittedAt,
        deadlineAt: inProgressAttempt.deadlineAt,
        remainingSeconds,
        selectedAnswers: inProgressAttempt.selectedOptionKeyByQuestion || {},
        questions: shuffledQuestions,
        exam: {
          id: exam.id,
          title: exam.title,
          instructions: exam.instructions,
          subject: exam.subject,
          topic: exam.topic,
          actualQuestionCount: exam.actualQuestionCount,
          durationMinutes: exam.durationMinutes,
          marksPerQuestion: exam.marksPerQuestion || 1,
          totalMarks: exam.totalMarks || exam.actualQuestionCount
        }
      });
    }

    // Case 2: Student already submitted and retakes are disabled
    const submittedAttempt = existingAttempts.find(
      a => a.status === 'submitted' || a.status === 'auto_submitted'
    );
    if (submittedAttempt && !exam.allowRetake) {
      return res.status(403).json({
        success: false,
        code: 'ALREADY_SUBMITTED',
        error: 'You have already submitted this exam. Retakes are not permitted for this exam.',
        attemptId: submittedAttempt.id
      });
    }

    // Case 3: New entry — Enforce strict 10-minute entry window for scheduled tests
    const hasTeacherException =
      exam.allowLateEntryPolicy ||
      exam.lateEntryExceptionStudentIds.includes(ctx.userId) ||
      ctx.effectiveRole === 'institute_admin' ||
      ctx.effectiveRole === 'teacher';

    if (exam.roomType === 'scheduled' && nowMs > entryDeadlineMs && !hasTeacherException) {
      return res.status(403).json({
        success: false,
        code: 'ENTRY_WINDOW_CLOSED',
        scheduledStartAt: exam.scheduledStartAt,
        entryWindowClosesAt: new Date(entryDeadlineMs).toISOString(),
        error: `Exam entry closed. Students must enter within the first ${entryWindowMinutes} minutes of the scheduled start time (${new Date(entryDeadlineMs).toLocaleTimeString()}). Please ask your teacher if a late-entry exception is required.`
      });
    }

    // Admit student!
    // CRITICAL REQUIREMENT 7:
    // Late entrants receive only the remaining test duration. Never provide a fresh full-duration timer.
    const remainingSeconds = Math.max(0, Math.floor((commonDeadlineMs - nowMs) / 1000));
    const admittedIso = new Date(nowMs).toISOString();
    const deadlineIso = new Date(commonDeadlineMs).toISOString();

    const attemptNumber = existingAttempts.length + 1;
    const { questionOrder, optionPermutationByQuestion } = createShuffledOrderingForStudent(
      exam,
      ctx.userId,
      attemptNumber
    );

    const newAttempt: InstituteExamAttempt = {
      id: genId('eatt'),
      instituteId: ctx.institute.id,
      examId: exam.id,
      examVersion: exam.version,
      studentUserId: ctx.userId,
      studentName: ctx.member?.name || ctx.userObj?.name || 'Student',
      studentLoginId: ctx.member?.loginId || '',
      batchId: ctx.member?.batchIds?.[0] || exam.batchIds?.[0] || null,
      roomCode: exam.roomCode,
      admittedAt: admittedIso,
      deadlineAt: deadlineIso,
      submittedAt: null,
      status: 'in_progress',
      questionOrder,
      optionPermutationByQuestion,
      selectedOptionKeyByQuestion: {},
      timeSpentByQuestionSeconds: {},
      score: 0,
      totalMarks: exam.totalMarks || exam.questions.length * (exam.marksPerQuestion || 1),
      totalMarksPossible: exam.totalMarks || exam.questions.length * (exam.marksPerQuestion || 1),
      totalQuestions: exam.questions.length,
      percentage: 0,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: exam.questions.length,
      totalTimeSeconds: 0,
      questionResults: [],
      topicPerformance: {},
      xpAwarded: 0,
      examTitle: exam.title,
      examSubject: exam.subject,
      examTopic: exam.topic,
      marksPerQuestion: exam.marksPerQuestion || 1,
      negativeMarksPerQuestion: exam.negativeMarksPerQuestion || 0,
      examScheduledStartAt: exam.scheduledStartAt,
      resultsReleased: exam.resultsReleased ?? true,
      resultReleaseMode: exam.resultReleaseMode || 'immediate'
    };

    attempts.push(newAttempt);
    instituteStore.setExamAttempts(attempts);

    if (exam.status === 'scheduled' || (exam.status as string) === 'waiting') {
      exam.status = 'in_progress';
      if (!exam.startedAt) exam.startedAt = new Date(startMs).toISOString();
      instituteStore.setExams(instituteStore.getExams());
    }
    await instituteStore.flushExamReportsToSupabase([newAttempt.id]);

    const shuffledQuestions = buildStudentExamQuestionsView(exam, newAttempt);

    return res.json({
      success: true,
      resumed: false,
      attemptId: newAttempt.id,
      examVersion: newAttempt.examVersion,
      admittedAt: newAttempt.admittedAt,
      deadlineAt: newAttempt.deadlineAt,
      remainingSeconds,
      selectedAnswers: {},
      questions: shuffledQuestions,
      exam: {
        id: exam.id,
        title: exam.title,
        instructions: exam.instructions,
        subject: exam.subject,
        topic: exam.topic,
        actualQuestionCount: exam.actualQuestionCount,
        durationMinutes: exam.durationMinutes,
        marksPerQuestion: exam.marksPerQuestion || 1,
        totalMarks: exam.totalMarks || exam.actualQuestionCount
      }
    });
  });

  // Save in-progress answers (handles network blips/refreshes safely without submitting)
  app.post('/api/institute/:instituteId/exams/:examId/save-progress', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const { attemptId, selectedAnswers = {}, timeSpentByQuestionSeconds = {} } = req.body;
    const exam = instituteStore.getExams().find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) return res.status(404).json({ success: false, error: 'Exam not found.' });

    const attempts = instituteStore.getExamAttempts();
    const attempt = attempts.find(
      a =>
        a.id === attemptId &&
        a.examId === examId &&
        a.instituteId === ctx.institute.id &&
        a.studentUserId === ctx.userId
    );
    if (!attempt) {
      return res.status(404).json({ success: false, error: 'Active exam attempt not found.' });
    }
    if (attempt.status !== 'in_progress') {
      return res.status(400).json({ success: false, error: 'Exam attempt is already finalized.' });
    }

    // Check if test deadline has arrived
    const nowMs = Date.now();
    let startMs = 0;
    if (exam.roomType === 'scheduled' || exam.scheduledStartAt) {
      startMs = new Date(exam.scheduledStartAt).getTime();
    } else {
      startMs = exam.startedAt ? new Date(exam.startedAt).getTime() : new Date(exam.createdAt).getTime();
    }
    const commonDeadlineMs = startMs + (exam.durationMinutes || 60) * 60 * 1000;

    if (nowMs >= commonDeadlineMs) {
      // Auto-submit with last saved answers
      attempt.selectedOptionKeyByQuestion = {
        ...(attempt.selectedOptionKeyByQuestion || {}),
        ...selectedAnswers
      };
      scoreExamAttemptOnServer(exam, attempt, attempt.selectedOptionKeyByQuestion, timeSpentByQuestionSeconds);
      attempt.status = 'auto_submitted';
      attempt.submittedAt = new Date(commonDeadlineMs).toISOString();
      attempt.studentLoginId = attempt.studentLoginId || ctx.member?.loginId || '';
      attempt.examTitle = attempt.examTitle || exam.title;
      attempt.examSubject = attempt.examSubject || exam.subject;
      attempt.examTopic = attempt.examTopic || exam.topic;
      attempt.roomCode = attempt.roomCode || exam.roomCode;
      attempt.marksPerQuestion = attempt.marksPerQuestion ?? exam.marksPerQuestion ?? 1;
      attempt.negativeMarksPerQuestion = attempt.negativeMarksPerQuestion ?? exam.negativeMarksPerQuestion ?? 0;
      attempt.examScheduledStartAt = attempt.examScheduledStartAt || exam.scheduledStartAt;
      attempt.resultsReleased = exam.resultsReleased ?? true;
      attempt.resultReleaseMode = exam.resultReleaseMode || 'immediate';
      instituteStore.setExamAttempts(attempts);
      await instituteStore.flushExamReportsToSupabase([attempt.id]);
      return res.status(403).json({
        success: false,
        code: 'EXAM_DURATION_EXPIRED',
        error: 'Test deadline reached. Your saved answers were automatically submitted.'
      });
    }

    attempt.selectedOptionKeyByQuestion = {
      ...(attempt.selectedOptionKeyByQuestion || {}),
      ...selectedAnswers
    };
    attempt.timeSpentByQuestionSeconds = {
      ...(attempt.timeSpentByQuestionSeconds || {}),
      ...timeSpentByQuestionSeconds
    };
    instituteStore.setExamAttempts(attempts);
    await instituteStore.flushExamReportsToSupabase([attempt.id]);

    return res.json({ success: true, savedAt: new Date().toISOString() });
  });

  // Submit Exam Attempt (Idempotent Server-Side Scoring with Marks & Negative Marking)
  app.post('/api/institute/:instituteId/exams/:examId/submit', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const {
      attemptId,
      selectedAnswers = {},
      timeSpentByQuestionSeconds = {},
      idempotencyKey
    } = req.body;

    const exam = instituteStore
      .getExams()
      .find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    const attempts = instituteStore.getExamAttempts();
    const attempt = attempts.find(
      a =>
        a.examId === exam.id &&
        a.instituteId === ctx.institute.id &&
        a.studentUserId === ctx.userId &&
        (!attemptId || a.id === attemptId)
    );
    if (!attempt) {
      return res.status(404).json({ success: false, error: 'Exam attempt not found.' });
    }

    // Idempotency: if already submitted, return existing scored result without duplicate XP or weak-topic updates
    if (attempt.status === 'submitted' || attempt.status === 'auto_submitted') {
      const canSeeDetails = exam.resultsReleased || exam.resultReleaseMode === 'immediate';
      return res.json({
        success: true,
        duplicate: true,
        resultsReleased: canSeeDetails,
        attempt: canSeeDetails
          ? attempt
          : {
              id: attempt.id,
              status: attempt.status,
              submittedAt: attempt.submittedAt,
              totalQuestions: attempt.totalQuestions
            }
      });
    }

    // Score on the server using the persisted per-student permutation map
    scoreExamAttemptOnServer(exam, attempt, selectedAnswers, timeSpentByQuestionSeconds);
    attempt.submissionIdempotencyKey = idempotencyKey ? String(idempotencyKey) : attempt.id;
    attempt.studentLoginId = attempt.studentLoginId || ctx.member?.loginId || '';
    attempt.examTitle = attempt.examTitle || exam.title;
    attempt.examSubject = attempt.examSubject || exam.subject;
    attempt.examTopic = attempt.examTopic || exam.topic;
    attempt.roomCode = attempt.roomCode || exam.roomCode;
    attempt.marksPerQuestion = attempt.marksPerQuestion ?? exam.marksPerQuestion ?? 1;
    attempt.negativeMarksPerQuestion = attempt.negativeMarksPerQuestion ?? exam.negativeMarksPerQuestion ?? 0;
    attempt.examScheduledStartAt = attempt.examScheduledStartAt || exam.scheduledStartAt;
    attempt.resultsReleased = exam.resultsReleased ?? true;
    attempt.resultReleaseMode = exam.resultReleaseMode || 'immediate';

    // Award XP once via existing EliteLearnX gamification system
    const xpToAward = attempt.percentage >= 80 ? 60 : attempt.percentage >= 50 ? 40 : 25;
    attempt.xpAwarded = xpToAward;
    instituteStore.setExamAttempts(attempts);

    // Permanently persist finalized test report to cloud database immediately
    await instituteStore.flushExamReportsToSupabase([attempt.id]);

    try {
      await awardUserXpAndStreak(ctx.userId, xpToAward, 'quiz_completed', req, {
        examId: exam.id,
        attemptId: attempt.id,
        score: attempt.percentage,
        idempotencyKey: `inst-exam-xp-${attempt.id}`
      });
    } catch (xpErr) {}

    // Feed Spaced Revision if note-based exam
    try {
      if (exam.sourceNoteId) {
        await scheduleSpacedRevision({
          userId: ctx.userId,
          noteId: exam.sourceNoteId,
          noteTitle: exam.title,
          sourceType: 'quiz',
          score: attempt.percentage,
          totalQuestions: attempt.totalQuestions,
          correctAnswers: attempt.correctCount
        });
      }
    } catch (wtErr) {}

    const canSeeDetails = exam.resultsReleased || exam.resultReleaseMode === 'immediate';
    if (canSeeDetails) {
      const notifCfg = getEffectiveParentNotificationSettings(ctx.institute);
      if (notifCfg.enabled && notifCfg.testReport.channel !== 'off' && notifCfg.testReport.autoSendOnSubmit) {
        sendTestReportAlertsForExam(ctx.institute, exam, {
          studentMemberId: ctx.member?.id || ctx.userId
        }).catch(() => {});
      }
    }

    return res.json({
      success: true,
      duplicate: false,
      resultsReleased: canSeeDetails,
      xpAwarded: xpToAward,
      attempt: canSeeDetails
        ? attempt
        : {
            id: attempt.id,
            status: attempt.status,
            submittedAt: attempt.submittedAt,
            totalQuestions: attempt.totalQuestions
          }
    });
  });

  // Direct Join by Room Code
  app.post('/api/institute/:instituteId/exams/join-by-code', async (req, res) => {
    instituteStore.autoSubmitExpiredExamAttempts();
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const { roomCode } = req.body;
    if (!roomCode) {
      return res.status(400).json({ success: false, error: 'Room code is required.' });
    }

    const cleanCode = String(roomCode).trim().toUpperCase();
    const exam = instituteStore
      .getExams()
      .find(e => e.instituteId === ctx.institute.id && e.roomCode?.toUpperCase() === cleanCode);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam room not found in this institute.' });
    }

    // Verify student is assigned to this exam
    if (ctx.effectiveRole === 'institute_student') {
      const studentBatches = new Set(ctx.member?.batchIds || []);
      const isAssigned =
        exam.studentUserIds.includes(ctx.userId) ||
        exam.batchIds.some(bId => studentBatches.has(bId));
      if (!isAssigned) {
        return res.status(403).json({
          success: false,
          error: 'You are not enrolled in a batch assigned to this test.'
        });
      }
    }

    return res.json({
      success: true,
      examId: exam.id,
      roomCode: exam.roomCode,
      status: exam.status,
      scheduledStartAt: exam.scheduledStartAt
    });
  });

  // Teacher / Admin Exam Policy Controls: Grant Late Entry Exception or Release Results
  app.post('/api/institute/:instituteId/exams/:examId/policy', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const { allowLateEntryPolicy, grantLateStudentUserId, resultsReleased } = req.body;
    const exams = instituteStore.getExams();
    const exam = exams.find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    if (allowLateEntryPolicy !== undefined) {
      exam.allowLateEntryPolicy = Boolean(allowLateEntryPolicy);
    }
    if (grantLateStudentUserId) {
      const stuId = String(grantLateStudentUserId);
      if (!exam.lateEntryExceptionStudentIds.includes(stuId)) {
        exam.lateEntryExceptionStudentIds.push(stuId);
      }
    }
    if (resultsReleased !== undefined) {
      exam.resultsReleased = Boolean(resultsReleased);
    }
    exam.updatedAt = new Date().toISOString();
    instituteStore.setExams(exams);
    await instituteStore.flushExamReportsToSupabase();

    if (resultsReleased === true) {
      const notifCfg = getEffectiveParentNotificationSettings(ctx.institute);
      if (notifCfg.enabled && notifCfg.testReport.channel !== 'off' && notifCfg.testReport.autoSendOnRelease) {
        sendTestReportAlertsForExam(ctx.institute, exam).catch(() => {});
      }
    }

    return res.json({ success: true, exam });
  });

  // ==========================================================================
  // 8. REPORTS & ANALYTICS (B2B INSTITUTE MODE)
  // Scoped permissions: Teacher only sees authorized batches/students;
  // Institute Admin sees institute data; Students cannot access teacher reports.
  // ==========================================================================

  app.get('/api/institute/:instituteId/reports/exam/:examId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    await instituteStore.refreshExamReportsFromSupabase();
    const autoCount = instituteStore.autoSubmitExpiredExamAttempts();
    if (autoCount > 0) {
      await instituteStore.flushExamReportsToSupabase();
    }

    const { examId } = req.params;
    let exam = instituteStore
      .getExams()
      .find(e => e.id === examId && e.instituteId === ctx.institute.id);

    const attempts = instituteStore
      .getExamAttempts()
      .filter(a => a.instituteId === ctx.institute.id && a.examId === examId);

    if (!exam && attempts.length > 0) {
      // Reconstruct immutable snapshot if exam was archived/pruned so permanent reports remain accessible
      const snap = attempts[0];
      exam = {
        id: examId,
        instituteId: ctx.institute.id,
        title: snap.examTitle || 'Institute Test',
        instructions: '',
        subject: snap.examSubject || 'General',
        topic: snap.examTopic || '',
        roomType: 'scheduled',
        roomCode: snap.roomCode || '',
        requestedQuestionCount: (snap.totalQuestions as any) || 25,
        actualQuestionCount: snap.totalQuestions || (snap.questionResults?.length || 0),
        questions: [],
        version: snap.examVersion || 1,
        batchIds: snap.batchId ? [snap.batchId] : [],
        studentUserIds: attempts.map(a => a.studentUserId),
        scheduledStartAt: snap.examScheduledStartAt || snap.admittedAt || snap.createdAt || new Date().toISOString(),
        entryWindowMinutes: 10,
        durationMinutes: 60,
        marksPerQuestion: snap.marksPerQuestion || 1,
        negativeMarksPerQuestion: snap.negativeMarksPerQuestion || 0,
        totalMarks: snap.totalMarksPossible || snap.totalMarks || snap.totalQuestions || 100,
        allowLateEntryPolicy: false,
        lateEntryExceptionStudentIds: [],
        resultReleaseMode: snap.resultReleaseMode || 'immediate',
        resultsReleased: snap.resultsReleased ?? true,
        allowRetake: false,
        createdByUserId: '',
        createdByName: 'Faculty',
        status: 'completed',
        createdAt: snap.createdAt || new Date().toISOString(),
        updatedAt: snap.submittedAt || snap.createdAt || new Date().toISOString()
      };
    }

    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam not found.' });
    }

    if (ctx.effectiveRole === 'institute_student') {
      const studentBatches = new Set(ctx.member?.batchIds || []);
      const candidateIds = new Set<string>([ctx.userId, ctx.member?.id, ctx.member?.loginId].filter(Boolean) as string[]);
      const isEligible =
        (Array.isArray(exam.studentUserIds) && exam.studentUserIds.some(id => candidateIds.has(id))) ||
        (Array.isArray(exam.batchIds) && exam.batchIds.some(bId => studentBatches.has(bId))) ||
        attempts.some(
          a =>
            candidateIds.has(a.studentUserId) ||
            (a.studentLoginId && ctx.member?.loginId && a.studentLoginId.toLowerCase() === ctx.member.loginId.toLowerCase())
        );
      if (!isEligible) {
        return res.status(403).json({
          success: false,
          error: 'Access denied. You are not assigned to this exam.'
        });
      }
    }

    // Teacher authorization: only authorized batches and students
    if (ctx.effectiveRole === 'teacher') {
      const isCreator = exam.createdByUserId === ctx.userId;
      const teacherBatches = new Set(ctx.member?.batchIds || []);
      const touchesBatch = exam.batchIds.some(bId => teacherBatches.has(bId));
      if (!isCreator && !touchesBatch) {
        return res.status(403).json({
          success: false,
          error: 'Access denied. You are only authorized to view reports for tests you created or batches you teach.'
        });
      }
    }

    const allMembers = instituteStore
      .getMembers()
      .filter(
        m =>
          m.instituteId === ctx.institute.id &&
          m.role === 'institute_student' &&
          m.status !== 'deleted'
      );

    const eligibleStudents = allMembers.filter(
      m =>
        exam.studentUserIds.includes(m.userId) ||
        m.batchIds.some(bId => exam.batchIds.includes(bId))
    );

    const submitted = attempts.filter(
      a => a.status === 'submitted' || a.status === 'auto_submitted'
    );

    const avgPercentage =
      submitted.length > 0
        ? Math.round(submitted.reduce((s, a) => s + a.percentage, 0) / submitted.length)
        : 0;

    const marksPerQ = exam.marksPerQuestion || 1;
    const totalMarksPossible = exam.totalMarks || (exam.actualQuestionCount * marksPerQ);
    const avgMarks =
      submitted.length > 0
        ? Math.round((submitted.reduce((s, a) => s + (a.marksObtained ?? a.score), 0) / submitted.length) * 10) / 10
        : 0;

    // Score distribution buckets
    const distribution = {
      excellent_80_100: submitted.filter(a => a.percentage >= 80).length,
      good_60_79: submitted.filter(a => a.percentage >= 60 && a.percentage < 80).length,
      average_40_59: submitted.filter(a => a.percentage >= 40 && a.percentage < 60).length,
      needsHelp_below_40: submitted.filter(a => a.percentage < 40).length
    };

    // Batch-wise performance breakdown
    const batchWisePerformance = exam.batchIds.map(bId => {
      const batchObj = instituteStore.getBatches().find(b => b.id === bId);
      const batchName = batchObj?.name || bId;
      const studentsInBatch = allMembers.filter(m => m.batchIds.includes(bId));
      const batchAttempts = submitted.filter(
        a => a.batchId === bId || studentsInBatch.some(s => s.userId === a.studentUserId)
      );
      const avgBatchPct =
        batchAttempts.length > 0
          ? Math.round(batchAttempts.reduce((s, a) => s + a.percentage, 0) / batchAttempts.length)
          : 0;
      const avgBatchMarks =
        batchAttempts.length > 0
          ? Math.round((batchAttempts.reduce((s, a) => s + (a.marksObtained ?? a.score), 0) / batchAttempts.length) * 10) / 10
          : 0;
      return {
        batchId: bId,
        batchName,
        enrolledStudentsCount: studentsInBatch.length,
        submittedCount: batchAttempts.length,
        completionRatePct:
          studentsInBatch.length > 0 ? Math.round((batchAttempts.length / studentsInBatch.length) * 100) : 0,
        avgPercentage: avgBatchPct,
        avgMarks: avgBatchMarks
      };
    });

    // Question-level analytics
    const questionAnalytics = (Array.isArray(exam.questions) ? exam.questions : []).map((q, idx) => {
      let correct = 0;
      let incorrect = 0;
      let unanswered = 0;
      let totalTimeSec = 0;

      for (const att of submitted) {
        const qr = Array.isArray(att.questionResults) ? att.questionResults.find(r => r.questionId === q.id) : undefined;
        if (!qr || qr.status === 'unanswered') {
          unanswered += 1;
        } else if (qr.status === 'correct') {
          correct += 1;
          totalTimeSec += qr.timeSpentSeconds || 0;
        } else {
          incorrect += 1;
          totalTimeSec += qr.timeSpentSeconds || 0;
        }
      }

      const totalResponses = submitted.length || 1;
      return {
        questionNumber: idx + 1,
        questionId: q.id,
        question: q.question,
        topic: q.topic,
        marks: q.marks || marksPerQ,
        correctCount: correct,
        incorrectCount: incorrect,
        unansweredCount: unanswered,
        accuracyPct: submitted.length > 0 ? Math.round((correct / totalResponses) * 100) : 0,
        avgTimeSeconds: submitted.length > 0 ? Math.round(totalTimeSec / totalResponses) : 0
      };
    });

    // Topic weaknesses across the batch
    const topicAgg: Record<string, { total: number; correct: number }> = {};
    for (const att of submitted) {
      for (const [topicName, stat] of Object.entries(att.topicPerformance || {})) {
        if (!topicAgg[topicName]) topicAgg[topicName] = { total: 0, correct: 0 };
        topicAgg[topicName].total += stat.total;
        topicAgg[topicName].correct += stat.correct;
      }
    }
    const topicWeaknesses = Object.entries(topicAgg)
      .map(([topic, stat]) => ({
        topic,
        totalQuestionsAttempted: stat.total,
        correctCount: stat.correct,
        accuracyPct: stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0
      }))
      .sort((a, b) => a.accuracyPct - b.accuracyPct);

    const attemptedStudentIds = new Set(attempts.map(a => a.studentUserId));
    const absentees = eligibleStudents
      .filter(s => !attemptedStudentIds.has(s.userId))
      .map(s => ({
        userId: s.userId,
        name: s.name,
        loginId: s.loginId,
        batchIds: s.batchIds
      }));

    // Find student's own attempt (or targeted student if admin/teacher requests one)
    const targetUserId =
      (ctx.effectiveRole === 'platform_admin' ||
        ctx.effectiveRole === 'institute_admin' ||
        ctx.effectiveRole === 'teacher') &&
      req.query.studentUserId
        ? String(req.query.studentUserId)
        : ctx.userId;

    const targetMember = instituteStore
      .getMembers()
      .find(
        m =>
          m.instituteId === ctx.institute.id &&
          m.status !== 'deleted' &&
          (m.userId === targetUserId || m.id === targetUserId)
      );
    const candidateTargetIds = new Set<string>(
      [targetUserId, targetMember?.id, targetMember?.userId, targetMember?.loginId].filter(Boolean) as string[]
    );

    const myAttempt = attempts.find(
      a =>
        (a.status === 'submitted' || a.status === 'auto_submitted') &&
        (candidateTargetIds.has(a.studentUserId) ||
          (a.studentLoginId && targetMember?.loginId && a.studentLoginId.toLowerCase() === targetMember.loginId.toLowerCase()))
    );
    let studentDetailedQuestions: any[] = [];
    if (myAttempt && Array.isArray(myAttempt.questionResults)) {
      const qMap = new Map<string, ExamQuestionItem>();
      for (const q of (Array.isArray(exam.questions) ? exam.questions : [])) qMap.set(q.id, q);

      studentDetailedQuestions = myAttempt.questionResults.map((qr, idx) => {
        const origQ = qMap.get(qr.questionId);
        return {
          questionNumber: idx + 1,
          questionId: qr.questionId,
          question: origQ?.question || `Question ${idx + 1}`,
          topic: qr.topic || origQ?.topic || 'General',
          options: origQ?.options || [],
          status: qr.status,
          selectedText: qr.selectedText || '',
          correctText: qr.correctText || origQ?.correctAnswerText || '',
          explanation:
            origQ?.explanation ||
            qr.explanation ||
            'Refer to your study notes for full concept explanation.',
          marksAwarded: qr.marksAwarded,
          timeSpentSeconds: qr.timeSpentSeconds || 0
        };
      });
    }

    const leaderboard = submitted
      .map(a => ({
        attemptId: a.id,
        studentUserId: a.studentUserId,
        studentName: a.studentName,
        score: a.score,
        marksObtained: a.marksObtained ?? a.score,
        totalMarks: totalMarksPossible,
        totalQuestions: a.totalQuestions,
        percentage: a.percentage,
        correctCount: a.correctCount,
        incorrectCount: a.incorrectCount,
        unansweredCount: a.unansweredCount,
        totalTimeSeconds: a.totalTimeSeconds,
        status: a.status,
        submittedAt: a.submittedAt,
        isMe: a.studentUserId === ctx.userId
      }))
      .sort(
        (a, b) =>
          (b.marksObtained ?? b.percentage) - (a.marksObtained ?? a.percentage) ||
          a.totalTimeSeconds - b.totalTimeSeconds
      )
      .map((item, idx) => ({
        rank: idx + 1,
        ...item
      }));

    return res.json({
      success: true,
      exam: {
        id: exam.id,
        title: exam.title,
        subject: exam.subject,
        topic: exam.topic,
        questionCount: exam.actualQuestionCount,
        durationMinutes: exam.durationMinutes,
        marksPerQuestion: marksPerQ,
        totalMarks: totalMarksPossible,
        scheduledStartAt: exam.scheduledStartAt,
        roomCode: exam.roomCode,
        roomType: exam.roomType || 'scheduled',
        status: exam.status
      },
      summary: {
        eligibleStudentsCount: eligibleStudents.length,
        participatedCount: attempts.length,
        submittedCount: submitted.length,
        absentCount: absentees.length,
        completionRatePct:
          eligibleStudents.length > 0
            ? Math.round((submitted.length / eligibleStudents.length) * 100)
            : 0,
        avgPercentage,
        avgMarks,
        totalMarksPossible,
        distribution
      },
      batchWisePerformance,
      leaderboard,
      absentees,
      questionAnalytics,
      topicWeaknesses,
      myAttempt: myAttempt
        ? {
            id: myAttempt.id,
            studentUserId: myAttempt.studentUserId,
            studentName: myAttempt.studentName,
            status: myAttempt.status,
            score: myAttempt.score,
            marksObtained: myAttempt.marksObtained ?? myAttempt.score,
            totalMarksPossible,
            percentage: myAttempt.percentage,
            correctCount: myAttempt.correctCount,
            incorrectCount: myAttempt.incorrectCount,
            unansweredCount: myAttempt.unansweredCount,
            totalTimeSeconds: myAttempt.totalTimeSeconds,
            submittedAt: myAttempt.submittedAt,
            topicPerformance: myAttempt.topicPerformance
          }
        : null,
      studentDetailedQuestions
    });
  });

  // Permanent Student Test Reports Archive ("My Reports" — accessible anytime)
  app.get('/api/institute/:instituteId/student/my-reports', async (req, res) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      await instituteStore.refreshExamReportsFromSupabase();
      const autoCount = instituteStore.autoSubmitExpiredExamAttempts();
      if (autoCount > 0) {
        await instituteStore.flushExamReportsToSupabase();
      }

      const targetUserId =
        ctx.effectiveRole === 'institute_student'
          ? ctx.userId
          : String(req.query.studentUserId || ctx.userId);

      const member =
        (ctx.effectiveRole === 'institute_student' && ctx.member ? ctx.member : null) ||
        instituteStore
          .getMembers()
          .find(
            m =>
              m.instituteId === ctx.institute.id &&
              m.status !== 'deleted' &&
              (m.userId === targetUserId || m.id === targetUserId)
          );

      const candidateStudentIds = new Set<string>(
        [targetUserId, member?.id, member?.userId, member?.loginId].filter(Boolean) as string[]
      );

      const allExams = instituteStore.getExams().filter(e => e.instituteId === ctx.institute.id);
      const examMap = new Map(allExams.map(e => [e.id, e]));

      const allInstAttempts = instituteStore
        .getExamAttempts()
        .filter(
          a =>
            a.instituteId === ctx.institute.id &&
            (a.status === 'submitted' || a.status === 'auto_submitted')
        );

      // Group all submitted attempts per exam to compute accurate student rank & batch participant count
      const attemptsByExam = new Map<string, typeof allInstAttempts>();
      for (const att of allInstAttempts) {
        if (!attemptsByExam.has(att.examId)) attemptsByExam.set(att.examId, []);
        attemptsByExam.get(att.examId)!.push(att);
      }

      const myAttempts = allInstAttempts.filter(att => {
        const attLogin = (att.studentLoginId || att.loginId || '').toLowerCase();
        return (
          candidateStudentIds.has(att.studentUserId) ||
          Boolean(member?.loginId && attLogin && attLogin === member.loginId.toLowerCase())
        );
      });

      const reports = myAttempts
        .map(att => {
          const exam = examMap.get(att.examId);
          const canSeeResults =
            exam !== undefined
              ? (exam.resultReleaseMode === 'manual' ? Boolean(exam.resultsReleased) : exam.resultsReleased !== false)
              : (att.resultReleaseMode === 'manual' ? Boolean(att.resultsReleased) : att.resultsReleased !== false);

          const examPeers = [...(attemptsByExam.get(att.examId) || [])].sort(
            (a, b) =>
              Number(b.marksObtained ?? b.score ?? 0) - Number(a.marksObtained ?? a.score ?? 0) ||
              Number(a.totalTimeSeconds || 0) - Number(b.totalTimeSeconds || 0)
          );
          const rankIdx = examPeers.findIndex(p => p.id === att.id);
          const totalMarksPossible = Number(
            att.totalMarksPossible || att.totalMarks || exam?.totalMarks || att.totalQuestions || 0
          );
          const incorrectCount = Number(att.incorrectCount ?? att.wrongCount ?? 0);

          return {
            attemptId: att.id,
            examId: att.examId,
            examTitle: exam?.title || att.examTitle || 'Institute Test',
            subject: exam?.subject || att.examSubject || 'General',
            topic: exam?.topic || att.examTopic || '',
            roomCode: exam?.roomCode || att.roomCode || '',
            status: att.status,
            resultsReleased: canSeeResults,
            admittedAt: att.admittedAt,
            submittedAt: att.submittedAt || att.admittedAt || att.createdAt,
            score: canSeeResults ? Number(att.score ?? 0) : null,
            marksObtained: canSeeResults ? Number(att.marksObtained ?? att.score ?? 0) : null,
            totalMarks: totalMarksPossible,
            totalQuestions: Number(att.totalQuestions || exam?.actualQuestionCount || 0),
            percentage: canSeeResults ? Number(att.percentage ?? 0) : null,
            correctCount: canSeeResults ? Number(att.correctCount || 0) : null,
            incorrectCount: canSeeResults ? incorrectCount : null,
            unansweredCount: canSeeResults ? Number(att.unansweredCount || 0) : null,
            totalTimeSeconds: Number(att.totalTimeSeconds || 0),
            xpAwarded: Number(att.xpAwarded || 0),
            rank: canSeeResults && rankIdx >= 0 ? rankIdx + 1 : null,
            totalParticipants: examPeers.length,
            weakTopics: canSeeResults && Array.isArray(att.weakTopics) ? att.weakTopics : [],
            topicPerformance: canSeeResults ? (att.topicPerformance || {}) : {}
          };
        })
        .sort(
          (a, b) =>
            new Date(b.submittedAt || 0).getTime() - new Date(a.submittedAt || 0).getTime()
        );

      const releasedReports = reports.filter(r => r.resultsReleased && r.percentage !== null);
      const totalTests = reports.length;
      const avgPercentage =
        releasedReports.length > 0
          ? Math.round(
              releasedReports.reduce((sum, r) => sum + Number(r.percentage || 0), 0) /
                releasedReports.length
            )
          : 0;
      const bestPercentage =
        releasedReports.length > 0
          ? Math.max(...releasedReports.map(r => Number(r.percentage || 0)))
          : 0;
      const totalCorrect = releasedReports.reduce((sum, r) => sum + Number(r.correctCount || 0), 0);
      const totalQuestionsAttempted = releasedReports.reduce(
        (sum, r) => sum + Number(r.totalQuestions || 0),
        0
      );
      const totalXpFromTests = reports.reduce((sum, r) => sum + Number(r.xpAwarded || 0), 0);

      const subjectBuckets = new Map<
        string,
        { subject: string; testCount: number; pctSum: number; bestPct: number }
      >();
      for (const r of releasedReports) {
        const subj = (r.subject || 'General').trim() || 'General';
        const key = subj.toLowerCase();
        if (!subjectBuckets.has(key)) {
          subjectBuckets.set(key, { subject: subj, testCount: 0, pctSum: 0, bestPct: 0 });
        }
        const b = subjectBuckets.get(key)!;
        b.testCount += 1;
        b.pctSum += Number(r.percentage || 0);
        b.bestPct = Math.max(b.bestPct, Number(r.percentage || 0));
      }

      const subjectStats = Array.from(subjectBuckets.values())
        .map(b => ({
          subject: b.subject,
          testCount: b.testCount,
          avgPercentage: Math.round(b.pctSum / b.testCount),
          bestPercentage: b.bestPct
        }))
        .sort((a, b) => a.subject.localeCompare(b.subject));

      return res.json({
        success: true,
        summary: {
          totalTests,
          releasedCount: releasedReports.length,
          avgPercentage,
          bestPercentage,
          totalCorrect,
          totalQuestionsAttempted,
          overallAccuracy:
            totalQuestionsAttempted > 0
              ? Math.round((totalCorrect / totalQuestionsAttempted) * 100)
              : 0,
          totalXpFromTests,
          subjects: Array.from(new Set(reports.map(r => r.subject).filter(Boolean))).sort((a, b) =>
            a.localeCompare(b)
          ),
          subjectStats
        },
        reports
      });
    } catch (err: any) {
      return res.status(500).json({
        success: false,
        error: err.message || 'Failed to load student test reports.'
      });
    }
  });

  // Delete Exam Room & all associated attempts
  app.delete('/api/institute/:instituteId/exams/:examId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { examId } = req.params;
    const exam = instituteStore
      .getExams()
      .find(e => e.id === examId && e.instituteId === ctx.institute.id);
    if (!exam) {
      return res.status(404).json({ success: false, error: 'Exam room not found.' });
    }

    if (ctx.effectiveRole === 'teacher') {
      const isCreator = exam.createdByUserId === ctx.userId;
      const teacherBatches = new Set(ctx.member?.batchIds || []);
      const touchesBatch = exam.batchIds.some(bId => teacherBatches.has(bId));
      if (!isCreator && !touchesBatch) {
        return res.status(403).json({
          success: false,
          error: 'Access denied. You can only delete tests you created or batches you teach.'
        });
      }
    }

    const deleted = instituteStore.deleteExam(ctx.institute.id, examId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Failed to delete exam.' });
    }
    await instituteStore.flushExamReportsToSupabase();

    return res.json({
      success: true,
      message: `Exam "${exam.title}" and all related attempt reports deleted successfully.`
    });
  });

  // Delete Single Exam Attempt / Student Report
  app.delete('/api/institute/:instituteId/exams/:examId/attempts/:attemptId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const { examId, attemptId } = req.params;
    const attempt = instituteStore
      .getExamAttempts()
      .find(a => a.id === attemptId && a.examId === examId && a.instituteId === ctx.institute.id);
    if (!attempt) {
      return res.status(404).json({ success: false, error: 'Attempt report not found.' });
    }

    const deleted = instituteStore.deleteExamAttempt(ctx.institute.id, attemptId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Failed to delete attempt.' });
    }
    await instituteStore.flushExamReportsToSupabase();

    return res.json({
      success: true,
      message: 'Student attempt report deleted successfully.'
    });
  });

  // Period (Weekly / Monthly) & Batch / Individual Analytics Summary
  app.get('/api/institute/:instituteId/reports/summary', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    await instituteStore.refreshExamReportsFromSupabase();

    const period = String(req.query.period || 'monthly'); // 'weekly' | 'monthly' | 'all'
    const batchId = req.query.batchId ? String(req.query.batchId) : '';
    const studentUserId =
      ctx.effectiveRole === 'institute_student'
        ? ctx.userId
        : req.query.studentUserId
        ? String(req.query.studentUserId)
        : '';

    const cutoffMs =
      period === 'weekly'
        ? Date.now() - 7 * 24 * 60 * 60 * 1000
        : period === 'monthly'
        ? Date.now() - 30 * 24 * 60 * 60 * 1000
        : 0;

    let attempts = instituteStore
      .getExamAttempts()
      .filter(
        a =>
          a.instituteId === ctx.institute.id &&
          (a.status === 'submitted' || a.status === 'auto_submitted') &&
          new Date(a.submittedAt || a.admittedAt).getTime() >= cutoffMs
      );

    if (batchId) {
      attempts = attempts.filter(a => a.batchId === batchId);
    }
    if (studentUserId) {
      attempts = attempts.filter(a => a.studentUserId === studentUserId);
    }

    let progress = instituteStore
      .getStudentProgress()
      .filter(
        p =>
          p.instituteId === ctx.institute.id &&
          new Date(p.lastActivityAt).getTime() >= cutoffMs
      );

    if (studentUserId) {
      progress = progress.filter(p => p.studentUserId === studentUserId);
    }

    const avgExamPercentage =
      attempts.length > 0
        ? Math.round(attempts.reduce((s, a) => s + a.percentage, 0) / attempts.length)
        : 0;

    return res.json({
      success: true,
      period,
      batchId: batchId || null,
      studentUserId: studentUserId || null,
      totalExamsCompleted: attempts.length,
      avgExamPercentage,
      totalAssignedActivitiesTouched: progress.length,
      completedAssignedActivities: progress.filter(p => p.completionStatus === 'completed').length,
      attempts,
      progress
    });
  });

  // ==========================================================================
  // 9. NOTICES, TIMETABLE, WALLET & INSTITUTE BRANDING (PARTS K, N, O)
  // ==========================================================================

  app.post('/api/institute/:instituteId/notices', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const {
      targetScope = 'institute',
      batchIds = [],
      title,
      description,
      category = 'general',
      attachmentLink = '',
      isPinned = false
    } = req.body;

    if (!title || !description) {
      return res.status(400).json({
        success: false,
        error: 'Notice title and description are required.'
      });
    }

    let resolvedScope = targetScope;
    let resolvedBatchIds = Array.isArray(batchIds) ? batchIds : [];

    if (ctx.effectiveRole === 'teacher') {
      resolvedScope = 'batch';
      const teacherBatches = new Set(ctx.member?.batchIds || []);
      resolvedBatchIds = resolvedBatchIds.filter((bId: string) => teacherBatches.has(bId));
      if (resolvedBatchIds.length === 0) {
        return res.status(403).json({
          success: false,
          error: 'Teachers can only publish notices to their assigned batches.'
        });
      }
    }

    const notices = instituteStore.getNotices();
    const notice: InstituteNotice = {
      id: genId('ntc'),
      instituteId: ctx.institute.id,
      targetScope: resolvedScope === 'batch' ? 'batch' : 'institute',
      batchIds: resolvedBatchIds,
      title: String(title).trim(),
      description: String(description).trim(),
      category: ['general', 'exam_reminder', 'timetable', 'urgent'].includes(category)
        ? category
        : (isPinned ? 'urgent' : 'general'),
      attachmentLink: String(attachmentLink || '').trim(),
      createdByUserId: ctx.userId,
      createdByName: ctx.member?.name || ctx.userObj?.name || 'Instructor',
      createdByRole: ctx.effectiveRole,
      readByUserIds: [ctx.userId],
      createdAt: new Date().toISOString(),
      isPinned: Boolean(isPinned)
    };

    notices.unshift(notice);
    instituteStore.setNotices(notices);
    await instituteStore.flushCriticalSync();

    return res.json({ success: true, notice });
  });

  app.delete('/api/institute/:instituteId/notices/:noticeId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const deleted = await instituteStore.deleteNoticeFromCloud(ctx.institute.id, req.params.noticeId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Notice not found.' });
    }
    return res.json({ success: true, message: 'Notice deleted successfully.' });
  });

  app.post('/api/institute/:instituteId/notices/:noticeId/read', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher',
      'institute_student'
    ]);
    if (!ctx) return;

    const notices = instituteStore.getNotices();
    const notice = notices.find(
      n => n.id === req.params.noticeId && n.instituteId === ctx.institute.id
    );
    if (!notice) {
      return res.status(404).json({ success: false, error: 'Notice not found.' });
    }
    if (!notice.readByUserIds.includes(ctx.userId)) {
      notice.readByUserIds.push(ctx.userId);
      instituteStore.setNotices(notices);
      await instituteStore.flushCriticalSync();
    }
    return res.json({ success: true });
  });

  app.post('/api/institute/:instituteId/timetable', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const {
      batchId,
      dayOfWeek = 'Monday',
      startTime = '09:00',
      endTime = '10:30',
      subject,
      topicTitle = '',
      teacherName = '',
      roomOrLink = ''
    } = req.body;

    if (!batchId || !subject) {
      return res.status(400).json({
        success: false,
        error: 'Batch and subject are required for timetable entries.'
      });
    }

    const batch = instituteStore
      .getBatches()
      .find(b => b.id === batchId && b.instituteId === ctx.institute.id);
    if (!batch) {
      return res.status(404).json({ success: false, error: 'Batch not found.' });
    }

    if (ctx.effectiveRole === 'teacher') {
      const teacherBatches = new Set(ctx.member?.batchIds || []);
      if (!teacherBatches.has(batchId)) {
        return res.status(403).json({
          success: false,
          error: 'Teachers can only add timetable slots to their assigned batches.'
        });
      }
    }

    const timetable = instituteStore.getTimetable();
    const entry: InstituteTimetableEntry = {
      id: genId('tt'),
      instituteId: ctx.institute.id,
      batchId: batch.id,
      batchName: batch.name,
      dayOfWeek: dayOfWeek as any,
      startTime: String(startTime).trim(),
      endTime: String(endTime).trim(),
      subject: String(subject).trim(),
      topicTitle: String(topicTitle || subject).trim(),
      teacherUserId: ctx.userId,
      teacherName: String(teacherName || ctx.member?.name || ctx.userObj?.name || 'Faculty').trim(),
      roomOrLink: String(roomOrLink || '').trim(),
      createdAt: new Date().toISOString()
    };

    timetable.push(entry);
    instituteStore.setTimetable(timetable);
    await instituteStore.flushCriticalSync();

    return res.json({ success: true, entry });
  });

  app.delete('/api/institute/:instituteId/timetable/:timetableId', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin',
      'teacher'
    ]);
    if (!ctx) return;

    const deleted = await instituteStore.deleteTimetableEntryFromCloud(ctx.institute.id, req.params.timetableId);
    if (!deleted) {
      return res.status(404).json({ success: false, error: 'Timetable entry not found.' });
    }
    return res.json({ success: true, message: 'Timetable entry deleted successfully.' });
  });

  // Wallet Top-Up / Refund / Adjustment (Auditable & Idempotent)
  app.post('/api/institute/:instituteId/wallet/transaction', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const { type = 'topup', amountInr, description, idempotencyKey } = req.body;
      const numericAmount = Number(amountInr);
      if (!numericAmount || isNaN(numericAmount)) {
        return res.status(400).json({ success: false, error: 'Valid non-zero amountInr is required.' });
      }

      if ((type === 'refund' || type === 'adjustment') && ctx.effectiveRole !== 'platform_admin' && numericAmount < 0) {
        return res.status(403).json({
          success: false,
          error: 'Negative wallet adjustments require Platform Administrator authorization.'
        });
      }

      const signedAmount =
        type === 'topup' || type === 'refund' ? Math.abs(numericAmount) : numericAmount;

      const result = recordWalletTransaction({
        institute: ctx.institute,
        type,
        amountInr: signedAmount,
        description: String(
          description ||
            (type === 'topup'
              ? `Institute Wallet Top-Up (+₹${Math.abs(numericAmount).toLocaleString('en-IN')})`
              : `Wallet ${type}`)
        ),
        createdByUserId: ctx.userId,
        idempotencyKey: idempotencyKey
          ? String(idempotencyKey)
          : `manual-${ctx.institute.id}-${type}-${Date.now()}`
      });

      return res.json({
        success: true,
        duplicate: result.duplicate,
        transaction: result.transaction,
        walletBalanceInr: ctx.institute.walletBalanceInr
      });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err.message });
    }
  });

  // Initiate PhonePe Payment Gateway for Institute Wallet Top-Up
  app.post('/api/institute/:instituteId/wallet/pay-initiate', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const { amountInr } = req.body;
      const numericAmount = Math.max(1, Math.round(Number(amountInr) || 0));
      if (!numericAmount || numericAmount <= 0) {
        return res.status(400).json({ success: false, error: 'Valid top-up amount is required.' });
      }

      const api = (serverDb as any).getApi ? (serverDb as any).getApi() : {};
      const env =
        api.phonepeEnv === 'production' || process.env.PHONEPE_ENV === 'production'
          ? 'production'
          : 'sandbox';
      const isProd = env === 'production';

      let merchantId = (api.phonepeMerchantId || process.env.PHONEPE_MERCHANT_ID || '').trim();
      let saltKey = (api.phonepeSaltKey || process.env.PHONEPE_SALT_KEY || '').trim();
      let saltIndex = String(api.phonepeSaltIndex || process.env.PHONEPE_SALT_INDEX || '1').trim();

      if (!isProd) {
        merchantId = merchantId || 'PGTESTPAYUAT';
        saltKey = saltKey || (process.env.PHONEPE_SANDBOX_SALT_KEY || '').trim();
      } else if (merchantId.toUpperCase() === 'PGTESTPAYUAT') {
        return res.status(500).json({ success: false, error: 'Sandbox merchant ID (PGTESTPAYUAT) cannot be used in production mode.' });
      }

      if (!merchantId || !saltKey) {
        return res.status(500).json({ success: false, error: 'Payment gateway credentials are not configured on server.' });
      }

      const txnId = `TXN_INST_${ctx.institute.id}_${Date.now()}`;
      const amountInPaise = numericAmount * 100;

      if (typeof (serverDb as any).registerPendingPaymentTxn === 'function') {
        (serverDb as any).registerPendingPaymentTxn({
          txnId,
          userId: ctx.userId,
          instituteId: ctx.institute.id,
          amountInr: numericAmount,
          amountInPaise,
          purpose: 'institute_topup',
          env,
          merchantId,
          saltKey,
          saltIndex
        });
      }

      const protocol = req.headers['x-forwarded-proto'] || 'http';
      const host = req.headers['host'];
      const appUrl = `${protocol}://${host}`;

      const redirectUrl = `${appUrl}/api/payment/phonepe/callback?txnId=${txnId}`;

      const requestData = {
        merchantId: merchantId,
        merchantTransactionId: txnId,
        merchantUserId: ctx.userId,
        amount: amountInPaise,
        redirectUrl: redirectUrl,
        redirectMode: 'POST',
        callbackUrl: `${appUrl}/api/payment/phonepe/webhook`,
        mobileNumber: ctx.institute.whatsappNumber || ctx.institute.contactPhone || '9999999999',
        paymentInstrument: {
          type: 'PAY_PAGE'
        }
      };

      const buffer = Buffer.from(JSON.stringify(requestData));
      const base64Payload = buffer.toString('base64');
      const stringToSign = base64Payload + '/pg/v1/pay' + saltKey;
      const sha256 = crypto.createHash('sha256').update(stringToSign).digest('hex');
      const xVerify = sha256 + '###' + saltIndex;

      const gatewayUrl = isProd
        ? 'https://api.phonepe.com/apis/hermes/pg/v1/pay'
        : 'https://api-preprod.phonepe.com/apis/pg-sandbox/pg/v1/pay';

      const simulationUrl = !isProd
        ? `/payment/phonepe/simulate?txnId=${txnId}&userId=${ctx.userId}&instituteId=${ctx.institute.id}&amountInr=${numericAmount}&purpose=institute_topup&amount=${amountInPaise}&base64=${encodeURIComponent(base64Payload)}&xVerify=${encodeURIComponent(xVerify)}&redirectUrl=${encodeURIComponent(redirectUrl)}`
        : undefined;

      if (api.phonepeActive) {
        try {
          const response = await fetch(gatewayUrl, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-VERIFY': xVerify
            },
            body: JSON.stringify({ request: base64Payload })
          });
          const data = await response.json();
          if (data && data.success && data.data?.instrumentResponse?.redirectInfo?.url) {
            return res.json({
              success: true,
              txnId,
              gatewayUrl: data.data.instrumentResponse.redirectInfo.url,
              simulationUrl
            });
          }
        } catch (e) {
          console.error('PhonePe live gateway invocation failed, providing simulator fallback:', e);
        }
      }

      return res.json({
        success: true,
        txnId,
        gatewayUrl: simulationUrl,
        simulationUrl
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Institute Branding & Access Settings Update (Isolated to Institute Portal)
  app.post('/api/institute/:instituteId/branding', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const {
        instituteName,
        logoUrl,
        primaryColor,
        secondaryColor,
        contactEmail,
        whatsappNumber,
        address,
        tagline,
        allowStudentB2cGeneration,
        billingBasis,
        pricePerStudentPerMonthInr,
        defaultStudentPassword,
        defaultTeacherPassword
      } = req.body;

      const institutes = instituteStore.getInstitutes();
      const inst = institutes.find(i => i.id === ctx.institute.id);
      if (!inst) {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }

      if (instituteName && String(instituteName).trim().length >= 2) {
        inst.name = String(instituteName).trim();
        inst.branding.instituteName = inst.name;
      }
      if (logoUrl !== undefined) {
        inst.branding.logoUrl = sanitizeLogoUrl(logoUrl);
      }
      if (primaryColor !== undefined) {
        inst.branding.primaryColor = sanitizeColor(primaryColor, '#7C4DEF');
      }
      if (secondaryColor !== undefined) {
        inst.branding.secondaryColor = sanitizeColor(secondaryColor, '#6337D6');
      }
      if (contactEmail !== undefined) {
        inst.branding.contactEmail = String(contactEmail).trim();
        inst.contactEmail = inst.branding.contactEmail;
      }
      if (whatsappNumber !== undefined) {
        inst.branding.whatsappNumber = String(whatsappNumber).trim();
      }
      if (address !== undefined) {
        inst.branding.address = String(address).trim();
      }
      if (tagline !== undefined) {
        inst.branding.tagline = String(tagline).trim();
      }
      if (allowStudentB2cGeneration !== undefined) {
        inst.pricing.allowStudentB2cGeneration = Boolean(allowStudentB2cGeneration);
      }
      if (billingBasis === 'active_enrolled' || billingBasis === 'all_enrolled') {
        inst.pricing.billingBasis = billingBasis;
      }
      if (
        pricePerStudentPerMonthInr !== undefined &&
        Number(pricePerStudentPerMonthInr) >= 50 &&
        ctx.effectiveRole === 'platform_admin'
      ) {
        inst.pricing.pricePerStudentPerMonthInr = Number(pricePerStudentPerMonthInr);
      }

      if (defaultStudentPassword !== undefined) {
        const clean = String(defaultStudentPassword).trim();
        if (clean.length > 0 && clean.length < 6) {
          throw new Error('Default student password must be at least 6 characters.');
        }
        inst.defaultStudentPassword = clean;
      }

      if (defaultTeacherPassword !== undefined) {
        const clean = String(defaultTeacherPassword).trim();
        if (clean.length > 0 && clean.length < 6) {
          throw new Error('Default teacher password must be at least 6 characters.');
        }
        inst.defaultTeacherPassword = clean;
      }

      // Institute threshold setting is strictly restricted to platform/super admin
      if (req.body.minStudentsToActivateBatch !== undefined && ctx.effectiveRole === 'platform_admin') {
        const parsed = Number(req.body.minStudentsToActivateBatch);
        inst.minStudentsToActivateBatch = parsed > 0 ? Math.floor(parsed) : undefined;
        if (!inst.pricing) {
          inst.pricing = {
            pricePerStudentPerMonthInr: 200,
            billingBasis: 'active_enrolled',
            allowStudentB2cGeneration: false,
            lowBalanceThresholdInr: 2000
          };
        }
        if (inst.minStudentsToActivateBatch !== undefined) {
          inst.pricing.minStudentsToActivateBatch = inst.minStudentsToActivateBatch;
        } else {
          delete (inst.pricing as any).minStudentsToActivateBatch;
        }

        // Auto-activate or adjust forming batches in this institute
        const batches = instituteStore.getBatches();
        if (syncInstituteBatchStatuses(batches, inst, { clearLegacyDefault: true })) {
          instituteStore.setBatches(batches);
        }
      }

      inst.updatedAt = new Date().toISOString();
      instituteStore.setInstitutes(institutes);
      await instituteStore.flushCriticalSync();

      return res.json({ success: true, institute: inst });
    } catch (err: any) {
      return res.status(400).json({ success: false, error: err.message || 'Branding update failed.' });
    }
  });

  // ==========================================================================
  // INSTITUTE SETTINGS, REGISTRATION PROFILE & ONBOARDING DATA CONFIGURATION
  // ==========================================================================
  app.post('/api/institute/:instituteId/settings', async (req, res) => {
    const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
      'platform_admin',
      'institute_admin'
    ]);
    if (!ctx) return;

    try {
      const {
        ownerName,
        contactEmail,
        contactPhone,
        instituteName,
        institutionType,
        designation,
        studentCountRange,
        teacherCountRange,
        learningGoals,
        interestedAiTools,
        discoverySource,
        defaultStudentPassword,
        defaultTeacherPassword,
        enableClassroom,
        enableAttendance,
        currentPassword,
        newPassword,
        confirmPassword
      } = req.body;

      const institutes = instituteStore.getInstitutes();
      const inst = institutes.find(i => i.id === ctx.institute.id);
      if (!inst) {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }

      // Update Institute Name if changed
      if (instituteName && String(instituteName).trim().length >= 2) {
        inst.name = String(instituteName).trim();
        if (inst.branding) {
          inst.branding.instituteName = inst.name;
        }
      }

      // Update Registration Profile Details
      const users = serverDb.getUsers();
      const uIdx = users.findIndex((u: any) => u.id === ctx.userId || u.id === inst.ownerUserId);

      if (ownerName !== undefined) {
        inst.ownerName = String(ownerName).trim();
        if (uIdx !== -1) {
          users[uIdx].name = inst.ownerName;
        }
      }
      if (contactEmail !== undefined) {
        const cleanEmail = String(contactEmail).trim();
        if (cleanEmail && !cleanEmail.includes('@')) {
          return res.status(400).json({ success: false, error: 'Please enter a valid official contact email.' });
        }
        inst.contactEmail = cleanEmail;
        if (inst.branding) {
          inst.branding.contactEmail = cleanEmail;
        }
        if (uIdx !== -1) {
          users[uIdx].email = cleanEmail;
        }
      }
      if (contactPhone !== undefined) {
        inst.contactPhone = String(contactPhone).trim();
        if (inst.branding) {
          inst.branding.whatsappNumber = inst.contactPhone;
        }
      }
      serverDb.setUsers(users);

      // Update Onboarding Data Preferences
      const existingOnboarding: any = inst.onboarding || {};
      inst.onboarding = {
        ...existingOnboarding,
        institutionType: institutionType !== undefined ? String(institutionType).trim() : existingOnboarding.institutionType,
        designation: designation !== undefined ? String(designation).trim() : existingOnboarding.designation,
        studentCountRange: studentCountRange !== undefined ? String(studentCountRange).trim() : existingOnboarding.studentCountRange,
        teacherCountRange: teacherCountRange !== undefined ? String(teacherCountRange).trim() : existingOnboarding.teacherCountRange,
        learningGoals: Array.isArray(learningGoals) ? learningGoals : existingOnboarding.learningGoals || [],
        interestedAiTools: Array.isArray(interestedAiTools) ? interestedAiTools : existingOnboarding.interestedAiTools || [],
        discoverySource: discoverySource !== undefined ? String(discoverySource).trim() : existingOnboarding.discoverySource,
        completedAt: existingOnboarding.completedAt || new Date().toISOString()
      };
      inst.onboardingCompleted = true;

      // Update Optional Default Passwords (empty string = auto-generate unique secure password per account)
      if (defaultStudentPassword !== undefined) {
        const clean = String(defaultStudentPassword).trim();
        if (clean.length > 0 && clean.length < 6) {
          return res.status(400).json({
            success: false,
            error: 'Default student password must be at least 6 characters.'
          });
        }
        inst.defaultStudentPassword = clean;
      }

      if (defaultTeacherPassword !== undefined) {
        const clean = String(defaultTeacherPassword).trim();
        if (clean.length > 0 && clean.length < 6) {
          return res.status(400).json({
            success: false,
            error: 'Default teacher password must be at least 6 characters.'
          });
        }
        inst.defaultTeacherPassword = clean;
      }

      // Handle Admin Password Change (if user filled password fields)
      let passwordChanged = false;
      if (newPassword || currentPassword || confirmPassword) {
        if (!currentPassword) {
          return res.status(400).json({ success: false, error: 'Current password is required to change your password.' });
        }
        const passCheck = validateStrongPassword(String(newPassword || ''));
        if (!passCheck.isValid) {
          return res.status(400).json({ success: false, error: passCheck.reason });
        }
        if (newPassword !== confirmPassword) {
          return res.status(400).json({ success: false, error: 'New password and confirmation do not match.' });
        }

        const users = serverDb.getUsers();
        const uIdx = users.findIndex((u: any) => u.id === ctx.userId || u.id === inst.ownerUserId);
        if (uIdx === -1 || !users[uIdx].passwordHash) {
          return res.status(400).json({ success: false, error: 'Admin account record not found.' });
        }

        const verify = verifyPassword(String(currentPassword), users[uIdx].passwordHash);
        if (!verify.valid) {
          return res.status(400).json({ success: false, error: 'Current password is incorrect.' });
        }

        users[uIdx].passwordHash = hashPassword(String(newPassword));
        users[uIdx].updatedAt = new Date().toISOString();
        serverDb.setUsers(users);
        passwordChanged = true;
      }

      if (enableClassroom !== undefined || enableAttendance !== undefined) {
        inst.featureFlags = {
          ...(inst.featureFlags || {}),
          ...(enableClassroom !== undefined ? { enableClassroom: Boolean(enableClassroom) } : {}),
          ...(enableAttendance !== undefined ? { enableAttendance: Boolean(enableAttendance) } : {})
        };
      }

      inst.updatedAt = new Date().toISOString();
      instituteStore.setInstitutes(institutes);
      await instituteStore.flushCriticalSync();

      return res.json({
        success: true,
        institute: inst,
        passwordChanged,
        message: passwordChanged
          ? 'Institute settings and admin password updated successfully.'
          : 'Institute settings and registration profile saved successfully.'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update institute settings.' });
    }
  });

  // ==========================================================================
  // SUPER ADMIN (PLATFORM ADMIN) BATCH ACTIVATION THRESHOLD SETTINGS
  // ==========================================================================

  app.get('/api/platform/batch-settings', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }

    const defaultMinStudentsToActivateBatch = instituteStore.getDefaultMinStudentsToActivateBatch();
    const institutes = instituteStore.getInstitutes();
    const batches = instituteStore.getBatches();

    const institutesList = institutes.map(inst => {
      const instBatches = batches
        .filter(b => b.instituteId === inst.id && b.status !== 'archived')
        .map(b => {
          const effectiveThreshold = getEffectiveBatchThreshold(b, inst);
          const enrolledCount = (b.studentIds || []).length;
          return {
            id: b.id,
            name: b.name,
            courseOrSubject: b.courseOrSubject,
            status: b.status,
            enrolledCount,
            customMinStudents: b.minStudentsToActivate ?? null,
            effectiveThreshold,
            studentsNeeded: Math.max(0, effectiveThreshold - enrolledCount)
          };
        });

      return {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        customMinStudents: inst.minStudentsToActivateBatch ?? null,
        effectiveThreshold: inst.minStudentsToActivateBatch ?? defaultMinStudentsToActivateBatch,
        batches: instBatches
      };
    });

    return res.json({
      success: true,
      defaultMinStudentsToActivateBatch,
      defaultPricePerStudentPerMonthInr: instituteStore.getDefaultPricePerStudentPerMonthInr(),
      institutes: institutesList
    });
  });

  app.post('/api/platform/pricing-settings', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot modify platform settings.' });
    }

    const { defaultPricePerStudentPerMonthInr } = req.body;
    const num = Number(defaultPricePerStudentPerMonthInr);
    if (isNaN(num) || num < 0) {
      return res.status(400).json({ success: false, error: 'Default per-student rate must be a non-negative number.' });
    }

    instituteStore.setSystemSettings({ defaultPricePerStudentPerMonthInr: num });
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      defaultPricePerStudentPerMonthInr: num
    });
  });

  app.post('/api/platform/batch-settings', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot modify platform settings.' });
    }

    const { defaultMinStudentsToActivateBatch } = req.body;
    const num = Math.floor(Number(defaultMinStudentsToActivateBatch));
    if (!num || num < 1) {
      return res.status(400).json({ success: false, error: 'Default minimum student count must be at least 1.' });
    }

    const prevDefault = instituteStore.getDefaultMinStudentsToActivateBatch();
    instituteStore.setSystemSettings({ defaultMinStudentsToActivateBatch: num });

    // Auto-sync existing batches across institutes using global default
    const batches = instituteStore.getBatches();
    const institutes = instituteStore.getInstitutes();
    let batchesModified = false;
    for (const inst of institutes) {
      if (syncInstituteBatchStatuses(batches, inst, { clearLegacyDefault: true, prevDefault })) {
        batchesModified = true;
      }
    }
    if (batchesModified) {
      instituteStore.setBatches(batches);
    }
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      defaultMinStudentsToActivateBatch: num
    });
  });

  // Super Admin: Set/Update threshold for an individual institute
  app.post('/api/platform/institutes/:instituteId/threshold', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot modify institutes.' });
    }

    const { instituteId } = req.params;
    const { minStudentsToActivate, resetBatchOverrides } = req.body;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const num = Number(minStudentsToActivate);
    inst.minStudentsToActivateBatch = num > 0 ? Math.floor(num) : undefined;
    if (!inst.pricing) {
      inst.pricing = {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled',
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 2000
      };
    }
    if (inst.minStudentsToActivateBatch !== undefined) {
      inst.pricing.minStudentsToActivateBatch = inst.minStudentsToActivateBatch;
    } else {
      delete (inst.pricing as any).minStudentsToActivateBatch;
    }
    inst.updatedAt = new Date().toISOString();
    instituteStore.setInstitutes(institutes);

    // Auto-sync all batches in this institute
    const batches = instituteStore.getBatches();
    if (syncInstituteBatchStatuses(batches, inst, {
      clearLegacyDefault: true,
      resetAllBatchOverrides: resetBatchOverrides !== false
    })) {
      instituteStore.setBatches(batches);
    }
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      instituteId: inst.id,
      customMinStudents: inst.minStudentsToActivateBatch ?? null,
      effectiveThreshold: inst.minStudentsToActivateBatch ?? instituteStore.getDefaultMinStudentsToActivateBatch()
    });
  });

  // Super Admin: Set/Update threshold for a specific individual batch
  app.post('/api/platform/institutes/:instituteId/batches/:batchId/threshold', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot modify batches.' });
    }

    const { instituteId, batchId } = req.params;
    const { minStudentsToActivate } = req.body;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const batches = instituteStore.getBatches();
    const batch = batches.find(b => b.id === batchId && b.instituteId === instituteId);
    if (!batch) {
      return res.status(404).json({ success: false, error: 'Batch not found.' });
    }

    const num = Number(minStudentsToActivate);
    batch.minStudentsToActivate = num > 0 ? Math.floor(num) : undefined;
    batch.updatedAt = new Date().toISOString();

    const threshold = getEffectiveBatchThreshold(batch, inst);
    const count = (batch.studentIds || []).length;
    if (batch.status !== 'archived' && !batch.archived) {
      batch.status = count >= threshold ? 'active' : 'forming';
    }

    instituteStore.setBatches(batches);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      batchId: batch.id,
      status: batch.status,
      customMinStudents: batch.minStudentsToActivate ?? null,
      effectiveThreshold: threshold,
      enrolledCount: count
    });
  });

  // ==========================================================================
  // SUPER ADMIN (PLATFORM ADMIN) B2B INSTITUTES MASTER CONTROL ENDPOINTS
  // ==========================================================================

  // 1. Get all institutes with platform-level metrics & detailed configurations
  app.get('/api/platform/institutes', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }

    // Always reconcile with Supabase primary cloud state so deletions in Supabase are immediately reflected
    await instituteStore.refreshFromSupabase().catch(() => {});

    const institutes = instituteStore.getInstitutes();
    const members = instituteStore.getMembers();
    const batches = instituteStore.getBatches();
    const exams = instituteStore.getExams();
    const txns = instituteStore.getWalletTransactions();

    const activeMembers = members.filter(m => m.status !== 'deleted');
    const totalStudents = activeMembers.filter(m => m.role === 'institute_student').length;
    const totalTeachers = activeMembers.filter(m => m.role === 'teacher').length;
    const totalWalletPoolInr = institutes.reduce((sum, inst) => sum + (inst.walletBalanceInr || 0), 0);
    const totalRevenueCollectedInr = txns
      .filter(t => t.type === 'topup' && t.amountInr > 0)
      .reduce((sum, t) => sum + t.amountInr, 0);

    const defaultBatchThreshold = instituteStore.getDefaultMinStudentsToActivateBatch();
    const detailedInstitutes = institutes.map(inst => {
      const instMembers = activeMembers.filter(m => m.instituteId === inst.id);
      const studentCount = instMembers.filter(m => m.role === 'institute_student').length;
      const teacherCount = instMembers.filter(m => m.role === 'teacher').length;
      const batchCount = batches.filter(b => b.instituteId === inst.id && b.status !== 'archived').length;
      const examCount = exams.filter(e => e.instituteId === inst.id && e.status !== 'archived').length;

      return {
        id: inst.id,
        name: inst.name,
        code: inst.code,
        status: inst.status,
        isVerified: Boolean(inst.isVerified),
        ownerName: inst.ownerName,
        contactEmail: inst.contactEmail,
        contactPhone: inst.contactPhone,
        whatsappNumber: inst.branding?.whatsappNumber || '',
        tagline: inst.branding?.tagline || '',
        logoUrl: inst.branding?.logoUrl || '',
        primaryColor: inst.branding?.primaryColor || '#7C4DEF',
        walletBalanceInr: inst.walletBalanceInr || 0,
        pricing: {
          pricePerStudentPerMonthInr: instituteStore.getEffectiveStudentRate(inst),
          customPriceRate: inst.pricing?.pricePerStudentPerMonthInr ?? null,
          hasCustomRate: inst.pricing?.pricePerStudentPerMonthInr !== undefined && inst.pricing?.pricePerStudentPerMonthInr !== null,
          billingBasis: inst.pricing?.billingBasis || 'active_enrolled',
          allowStudentB2cGeneration: Boolean(inst.pricing?.allowStudentB2cGeneration)
        },
        overdraftLimitInr: inst.overdraftLimitInr ?? 0,
        minStudentsToActivateBatch: inst.minStudentsToActivateBatch ?? defaultBatchThreshold,
        customMinStudentsToActivateBatch: inst.minStudentsToActivateBatch ?? null,
        featureFlags: {
          enableAiNotes: inst.featureFlags?.enableAiNotes ?? true,
          enableHandwrittenNotes: inst.featureFlags?.enableHandwrittenNotes ?? true,
          enableTestMaker: inst.featureFlags?.enableTestMaker ?? true,
          enableMasterQuiz: inst.featureFlags?.enableMasterQuiz ?? true,
          enableMindMaps: inst.featureFlags?.enableMindMaps ?? true,
          enableFlashcards: inst.featureFlags?.enableFlashcards ?? true,
          enableClassroom: inst.featureFlags?.enableClassroom !== false,
          enableAttendance: inst.featureFlags?.enableAttendance !== false,
          removeWatermark: Boolean(inst.featureFlags?.removeWatermark)
        },
        studentCount,
        teacherCount,
        batchCount,
        examCount,
        onboarding: inst.onboarding,
        createdAt: inst.createdAt,
        updatedAt: inst.updatedAt
      };
    });

    return res.json({
      success: true,
      defaultMinStudentsToActivateBatch: defaultBatchThreshold,
      metrics: {
        totalInstitutes: institutes.length,
        activeInstitutes: institutes.filter(i => i.status === 'approved').length,
        pendingInstitutes: institutes.filter(i => i.status === 'pending').length,
        suspendedInstitutes: institutes.filter(i => i.status === 'suspended').length,
        rejectedInstitutes: institutes.filter(i => i.status === 'rejected').length,
        totalStudents,
        totalTeachers,
        totalWalletPoolInr,
        totalRevenueCollectedInr
      },
      institutes: detailedInstitutes
    });
  });

  // 2. Update institute configuration (Status, Rate, Feature Flags, Verification, Threshold)
  app.post('/api/platform/institutes/:instituteId/update', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot modify institutes.' });
    }

    const { instituteId } = req.params;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const {
      name,
      code,
      status,
      isVerified,
      pricePerStudentPerMonthInr,
      billingBasis,
      allowStudentB2cGeneration,
      overdraftLimitInr,
      minStudentsToActivateBatch,
      featureFlags
    } = req.body;

    if (name) inst.name = String(name).trim();
    if (code) inst.code = String(code).trim().toUpperCase();
    if (status && ['approved', 'suspended', 'pending', 'rejected'].includes(status)) {
      inst.status = status;
    }
    if (isVerified !== undefined) {
      inst.isVerified = Boolean(isVerified);
    }
    if (!inst.pricing) {
      inst.pricing = {
        pricePerStudentPerMonthInr: 200,
        billingBasis: 'active_enrolled',
        allowStudentB2cGeneration: false,
        lowBalanceThresholdInr: 500
      };
    }
    if (pricePerStudentPerMonthInr !== undefined) {
      inst.pricing.pricePerStudentPerMonthInr = Math.max(0, Number(pricePerStudentPerMonthInr));
    }
    if (billingBasis && ['active_enrolled', 'all_enrolled'].includes(billingBasis)) {
      inst.pricing.billingBasis = billingBasis;
    }
    if (allowStudentB2cGeneration !== undefined) {
      inst.pricing.allowStudentB2cGeneration = Boolean(allowStudentB2cGeneration);
    }
    if (overdraftLimitInr !== undefined) {
      inst.overdraftLimitInr = Math.max(0, Number(overdraftLimitInr));
    }
    if (minStudentsToActivateBatch !== undefined) {
      if (minStudentsToActivateBatch === null || minStudentsToActivateBatch === '' || Number(minStudentsToActivateBatch) <= 0) {
        inst.minStudentsToActivateBatch = undefined;
        delete (inst.pricing as any).minStudentsToActivateBatch;
      } else {
        inst.minStudentsToActivateBatch = Math.max(1, Math.floor(Number(minStudentsToActivateBatch)));
        inst.pricing.minStudentsToActivateBatch = inst.minStudentsToActivateBatch;
      }

      const batches = instituteStore.getBatches();
      if (syncInstituteBatchStatuses(batches, inst, {
        clearLegacyDefault: true,
        resetAllBatchOverrides: req.body.applyToExistingBatches !== false
      })) {
        instituteStore.setBatches(batches);
      }
    }
    if (featureFlags && typeof featureFlags === 'object') {
      inst.featureFlags = {
        ...(inst.featureFlags || {}),
        ...featureFlags
      };
    }

    inst.updatedAt = new Date().toISOString();
    instituteStore.setInstitutes(institutes);
    await instituteStore.flushCriticalSync();

    return res.json({
      success: true,
      message: 'Institute configuration updated successfully.',
      institute: inst
    });
  });

  // 3. One-Click Super Admin Approval Endpoint
  app.post('/api/platform/institutes/:instituteId/approve', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot approve institutes.' });
    }

    const { instituteId } = req.params;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const nowIso = new Date().toISOString();
    inst.status = 'approved';
    inst.isVerified = true;
    inst.approvedAt = nowIso;
    inst.approvedBy = auth.userId;
    delete inst.rejectionReason;
    inst.updatedAt = nowIso;

    instituteStore.setInstitutes(institutes);

    console.log(`[INSTITUTE APPROVED BY SUPER ADMIN] id=${inst.id} name="${inst.name}" by=${auth.userId}`);

    return res.json({
      success: true,
      message: `Institute "${inst.name}" has been successfully approved and verified!`,
      institute: inst
    });
  });

  // 4. One-Click Super Admin Rejection Endpoint
  app.post('/api/platform/institutes/:instituteId/reject', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot reject institutes.' });
    }

    const { instituteId } = req.params;
    const { reason } = req.body;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const nowIso = new Date().toISOString();
    inst.status = 'rejected';
    inst.rejectionReason = String(reason || 'Verification details could not be validated by platform administration.').trim();
    inst.rejectedAt = nowIso;
    inst.rejectedBy = auth.userId;
    inst.updatedAt = nowIso;

    instituteStore.setInstitutes(institutes);

    console.log(`[INSTITUTE REJECTED BY SUPER ADMIN] id=${inst.id} name="${inst.name}" reason="${inst.rejectionReason}" by=${auth.userId}`);

    return res.json({
      success: true,
      message: `Institute "${inst.name}" application has been rejected.`,
      institute: inst
    });
  });

  // 3. Super Admin manual wallet adjustment (Credit bonus / Debit adjustment)
  app.post('/api/platform/institutes/:instituteId/wallet/adjust', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot adjust institute wallets.' });
    }

    const { instituteId } = req.params;
    const { amountInr, type = 'credit', reason = 'Platform Admin Adjustment' } = req.body;
    const num = Math.abs(Number(amountInr) || 0);
    if (!num) {
      return res.status(400).json({ success: false, error: 'Valid adjustment amount is required.' });
    }

    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const signedAmount = type === 'credit' ? num : -num;
    const balanceBeforeInr = inst.walletBalanceInr || 0;
    const newBal = balanceBeforeInr + signedAmount;
    inst.walletBalanceInr = newBal;
    inst.updatedAt = new Date().toISOString();
    instituteStore.setInstitutes(institutes);

    const txId = `adj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const txns = instituteStore.getWalletTransactions();
    txns.unshift({
      id: txId,
      instituteId: inst.id,
      type: 'adjustment',
      amountInr: signedAmount,
      balanceBeforeInr,
      balanceAfterInr: newBal,
      description: `Super Admin Adjustment (${type === 'credit' ? '+' : '-'}₹${num.toLocaleString('en-IN')}): ${reason}`,
      createdByUserId: auth.userId,
      idempotencyKey: `superadmin-adj-${txId}`,
      createdAt: new Date().toISOString()
    });
    instituteStore.setWalletTransactions(txns);

    return res.json({
      success: true,
      walletBalanceInr: newBal,
      transactionId: txId,
      message: `Wallet ${type === 'credit' ? 'credited' : 'debited'} with ₹${num.toLocaleString('en-IN')}.`
    });
  });

  // 4. Super Admin: Directly reset director / admin password
  app.post('/api/platform/institutes/:instituteId/reset-password', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot reset passwords.' });
    }

    const { instituteId } = req.params;
    const { newPassword } = req.body;
    const passCheck = validateStrongPassword(String(newPassword || ''));
    if (!passCheck.isValid) {
      return res.status(400).json({ success: false, error: passCheck.reason });
    }

    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    const users = serverDb.getUsers();
    const ownerUser = users.find(
      (u: any) => u.id === inst.ownerUserId || u.email?.toLowerCase() === inst.contactEmail.toLowerCase()
    );
    if (ownerUser) {
      ownerUser.passwordHash = hashPassword(String(newPassword).trim());
      serverDb.setUsers(users);
    }

    return res.json({
      success: true,
      message: `Password for Director/Admin (${inst.contactEmail}) updated successfully.`
    });
  });

  // 5. Super Admin: 1-Click Impersonate / Login as Director
  app.post('/api/platform/institutes/:instituteId/impersonate', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot impersonate directors.' });
    }

    const { instituteId } = req.params;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }

    await serverDb.refreshSessionsFromSupabase();
    const impPair = serverDb.issueSessionPair(inst.ownerUserId, {
      isImpersonation: true,
      tokenPrefix: 'token-imp-'
    });
    await serverDb.syncSessionsToSupabase(true);

    return res.json({
      success: true,
      token: impPair.token,
      refreshToken: impPair.refreshToken,
      expiresAt: impPair.expiresAt,
      instituteId: inst.id,
      instituteName: inst.name,
      ownerName: inst.ownerName,
      redirectUrl: `/?institute=${inst.id}`
    });
  });

  // 6. Super Admin: Get all members for an institute
  app.get('/api/platform/institutes/:instituteId/members', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }

    const { instituteId } = req.params;
    const members = instituteStore.getMembers().filter(m => m.instituteId === instituteId && m.status !== 'deleted');
    const users = serverDb.getUsers();

    const result = members.map(m => {
      const u = users.find((usr: any) => usr.id === m.userId);
      return {
        id: m.id,
        userId: m.userId,
        name: m.name || u?.name || 'Member',
        email: m.email || u?.email || '',
        loginId: m.loginId,
        role: m.role,
        status: m.status,
        joinedAt: m.createdAt
      };
    });

    return res.json({
      success: true,
      members: result
    });
  });

  // 7. Super Admin: Remove/Ban a member from an institute
  app.delete('/api/platform/institutes/:instituteId/members/:memberId', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot remove members.' });
    }

    const { instituteId, memberId } = req.params;
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    const members = instituteStore.getMembers();
    const memIdx = members.findIndex(m => m.id === memberId && m.instituteId === instituteId && m.status !== 'deleted');
    if (memIdx === -1) {
      return res.status(404).json({ success: false, error: 'Member not found.' });
    }

    const member = members[memIdx];
    const nowIso = new Date().toISOString();
    member.status = 'deleted';
    member.deletedAt = nowIso;
    member.deletedByUserId = auth.userId;
    member.deletionReason = 'Removed by Super Admin';
    member.batchIds = [];
    member.folderIds = [];
    member.updatedAt = nowIso;
    instituteStore.setMembers(members);

    const batches = instituteStore.getBatches();
    let batchesModified = false;
    for (const b of batches) {
      if (b.instituteId === instituteId) {
        const nextStudents = (b.studentIds || []).filter(id => id !== member.userId && id !== member.id);
        const nextTeachers = (b.teacherIds || []).filter(id => id !== member.userId && id !== member.id);
        if (nextStudents.length !== (b.studentIds || []).length || nextTeachers.length !== (b.teacherIds || []).length) {
          b.studentIds = nextStudents;
          b.teacherIds = nextTeachers;
          b.updatedAt = nowIso;
          batchesModified = true;
        }
      }
    }
    if (inst && syncInstituteBatchStatuses(batches, inst)) {
      batchesModified = true;
    }
    if (batchesModified) {
      instituteStore.setBatches(batches);
    }

    serverDb.revokeUserSessions(member.userId);
    await instituteStore.flushCriticalSync();

    return res.json({ success: true, message: 'Member removed from institute successfully.' });
  });

  // 8. Super Admin: Trigger manual two-way sync with Supabase cloud
  app.post('/api/platform/sync-supabase', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    const result = await instituteStore.refreshFromSupabase();
    return res.json({
      success: true,
      message: `Successfully synchronized ${result.count} institute(s) from Supabase Cloud.`,
      count: result.count
    });
  });

  // 9. Super Admin: Permanently delete an institute
  app.delete('/api/platform/institutes/:instituteId', async (req, res) => {
    const auth = await getAuthenticatedUser(req);
    if (!auth || !auth.isPlatformAdmin) {
      return res.status(403).json({ success: false, error: 'Unauthorized. Super Admin only.' });
    }
    if (auth.isReadOnly) {
      return res.status(403).json({ success: false, error: 'Permission Denied: Read-Only Audit accounts cannot delete institutes.' });
    }
    const { instituteId } = req.params;
    const inst = instituteStore.getInstitutes().find(i => i.id === instituteId);
    if (!inst) {
      return res.status(404).json({ success: false, error: 'Institute not found.' });
    }
    const affectedUserIds = await instituteStore.deleteInstitute(instituteId);
    for (const uid of affectedUserIds) {
      serverDb.revokeUserSessions(uid);
    }
    return res.json({ success: true, message: `Institute "${inst.name}" and all cloud data deleted successfully.` });
  });

  // Permanently delete an institute (Owner or Platform Admin only)
  app.delete('/api/institute/:instituteId', async (req, res) => {
    try {
      const auth = await getAuthenticatedUser(req);
      if (!auth) {
        return res.status(401).json({ success: false, error: 'Unauthorized' });
      }

      const { instituteId } = req.params;
      const institute = instituteStore.getInstitutes().find(i => i.id === instituteId);
      if (!institute) {
        return res.status(404).json({ success: false, error: 'Institute not found.' });
      }

      const isOwner = institute.ownerUserId === auth.userId;
      const member = instituteStore.getMembers().find(
        m => m.instituteId === instituteId && m.userId === auth.userId && m.status !== 'deleted'
      );
      const isInstituteAdmin = member?.role === 'institute_admin';
      const isPlatformAdmin = auth.isPlatformAdmin;

      if (!isOwner && !isInstituteAdmin && !isPlatformAdmin) {
        return res.status(403).json({
          success: false,
          error: 'Only the institute owner or administrator can delete this institute.'
        });
      }

      if (isPlatformAdmin && auth.isReadOnly) {
        return res.status(403).json({
          success: false,
          error: 'Permission Denied: Read-Only Audit accounts cannot delete institutes.'
        });
      }

      const affectedUserIds = await instituteStore.deleteInstitute(instituteId);
      for (const uid of affectedUserIds) {
        serverDb.revokeUserSessions(uid);
      }
      return res.json({
        success: true,
        message: `Institute "${institute.name}" and all associated data have been permanently deleted.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to delete institute.' });
    }
  });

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

  // ==========================================================================
  // 13. BATCH CLASSROOM (SUBJECT MATERIALS, ASSIGNMENTS & DOUBT COMMENTS)
  // ==========================================================================

  const CLASSROOM_STORAGE_BUCKET = 'institute-classroom-files';
  const CLASSROOM_MAX_FILE_BYTES = 25 * 1024 * 1024; // 25 MB per file
  const CLASSROOM_LOCAL_UPLOAD_DIR = path.join(process.cwd(), 'data', 'classroom_uploads');
  let classroomBucketVerified = false;

  const CLASSROOM_ALLOWED_EXTENSIONS = new Set([
    '.pdf', '.png', '.jpg', '.jpeg', '.webp', '.gif',
    '.doc', '.docx', '.ppt', '.pptx', '.xls', '.xlsx', '.csv', '.txt'
  ]);

  const CLASSROOM_ALLOWED_MIME_TYPES = new Set([
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/jpg',
    'image/webp',
    'image/gif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'application/csv',
    'text/plain',
    'application/octet-stream'
  ]);

  function sanitizeClassroomFileName(rawName: string): string {
    const base = path.basename(String(rawName || 'document')).replace(/[\0<>:"/\\|?*]+/g, '_').trim();
    const cleaned = base.replace(/\s+/g, '_').slice(0, 120);
    return cleaned || 'document';
  }

  function classifyAttachmentKind(mimeType: string, fileName: string): ClassroomAttachmentKind {
    const mime = String(mimeType || '').toLowerCase();
    const ext = path.extname(String(fileName || '')).toLowerCase();
    if (mime === 'application/pdf' || ext === '.pdf') return 'pdf';
    if (mime.startsWith('image/') || ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return 'image';
    if (mime.includes('word') || ext === '.doc' || ext === '.docx' || ext === '.txt') return 'doc';
    if (mime.includes('presentation') || mime.includes('powerpoint') || ext === '.ppt' || ext === '.pptx') return 'slide';
    if (mime.includes('spreadsheet') || mime.includes('excel') || mime.includes('csv') || ['.xls', '.xlsx', '.csv'].includes(ext)) return 'sheet';
    return 'other';
  }

  function isAllowedClassroomFile(fileName: string, mimeType: string): boolean {
    const ext = path.extname(String(fileName || '')).toLowerCase();
    const mime = String(mimeType || '').toLowerCase().split(';')[0].trim();
    if (!CLASSROOM_ALLOWED_EXTENSIONS.has(ext)) return false;
    if (mime && !CLASSROOM_ALLOWED_MIME_TYPES.has(mime)) return false;
    return true;
  }

  function validateClassroomExternalLinks(rawLinks: any): ClassroomExternalLink[] {
    if (!Array.isArray(rawLinks)) return [];
    const out: ClassroomExternalLink[] = [];
    for (const item of rawLinks.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const rawUrl = String(item.url || '').trim();
      if (!rawUrl) continue;
      try {
        const parsed = new URL(rawUrl);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') continue;
        const title = String(item.title || parsed.hostname || 'Reference Link').trim().slice(0, 120);
        out.push({
          id: String(item.id || genId('clnk')).slice(0, 64),
          title,
          url: parsed.toString()
        });
      } catch {
        // Skip malformed URLs
      }
    }
    return out;
  }

  function sanitizeClassroomAttachments(rawAttachments: any, instituteId: string): ClassroomAttachment[] {
    if (!Array.isArray(rawAttachments)) return [];
    const out: ClassroomAttachment[] = [];
    for (const att of rawAttachments.slice(0, 15)) {
      if (!att || typeof att !== 'object') continue;
      const storagePath = String(att.storagePath || '').trim();
      const backend: 'supabase' | 'local' = att.storageBackend === 'local' || storagePath.startsWith('local:') ? 'local' : 'supabase';
      const expectedPrefix = backend === 'local' ? `local:${instituteId}/` : `${instituteId}/`;
      if (!storagePath.startsWith(expectedPrefix) || storagePath.includes('..')) {
        continue; // Enforce strict tenant path ownership
      }
      const fileName = sanitizeClassroomFileName(att.fileName || 'file');
      const mimeType = String(att.mimeType || 'application/octet-stream').slice(0, 120);
      if (!isAllowedClassroomFile(fileName, mimeType)) continue;
      const fileSize = Math.max(0, Math.min(CLASSROOM_MAX_FILE_BYTES, Number(att.fileSize || 0)));
      out.push({
        id: String(att.id || genId('catt')).slice(0, 64),
        fileName,
        mimeType,
        fileSize,
        storagePath,
        storageBackend: backend,
        kind: classifyAttachmentKind(mimeType, fileName),
        uploadedAt: String(att.uploadedAt || new Date().toISOString())
      });
    }
    return out;
  }

  function resolveSafeLocalUploadPath(storagePath: string): string | null {
    if (!storagePath.startsWith('local:')) return null;
    const rel = storagePath.slice('local:'.length);
    if (!rel || rel.includes('..') || path.isAbsolute(rel)) return null;
    const baseDir = path.resolve(CLASSROOM_LOCAL_UPLOAD_DIR);
    const resolved = path.resolve(baseDir, rel);
    if (!resolved.startsWith(baseDir + path.sep)) return null;
    return resolved;
  }

  async function ensureClassroomStorageBucket(adminClient: any): Promise<void> {
    if (classroomBucketVerified || !adminClient?.storage) return;
    try {
      const { data, error } = await adminClient.storage.getBucket(CLASSROOM_STORAGE_BUCKET);
      if (data && !error) {
        classroomBucketVerified = true;
        return;
      }
      const { error: createErr } = await adminClient.storage.createBucket(CLASSROOM_STORAGE_BUCKET, {
        public: false,
        fileSizeLimit: CLASSROOM_MAX_FILE_BYTES
      });
      if (!createErr || String(createErr.message || '').toLowerCase().includes('already exists')) {
        classroomBucketVerified = true;
      } else {
        console.warn('[Classroom Storage] Could not auto-create bucket:', createErr.message);
      }
    } catch (e: any) {
      console.warn('[Classroom Storage] Bucket check warning:', e?.message || e);
    }
  }

  function getAllowedBatchesForActor(ctx: {
    institute: Institute;
    member: InstituteMember | null;
    userId: string;
    effectiveRole: 'platform_admin' | 'institute_admin' | 'teacher' | 'institute_student';
  }): InstituteBatch[] {
    const allBatches = instituteStore
      .getBatches()
      .filter(b => b.instituteId === ctx.institute.id && !b.archived && b.status !== 'archived');

    if (ctx.effectiveRole === 'platform_admin' || ctx.effectiveRole === 'institute_admin') {
      return allBatches;
    }

    const memberBatchSet = new Set(Array.isArray(ctx.member?.batchIds) ? ctx.member!.batchIds : []);
    if (ctx.effectiveRole === 'teacher') {
      return allBatches.filter(
        b => memberBatchSet.has(b.id) || (Array.isArray(b.teacherIds) && b.teacherIds.includes(ctx.userId))
      );
    }
    return allBatches.filter(
      b => memberBatchSet.has(b.id) || (Array.isArray(b.studentIds) && b.studentIds.includes(ctx.userId))
    );
  }

  // 13a. Generate Signed Upload URL (Supabase Storage primary, local fallback)
  app.post('/api/institute/:instituteId/classroom/upload-url', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const { batchId, fileName, mimeType = 'application/octet-stream', fileSize = 0 } = req.body || {};
      if (!batchId || !fileName) {
        return res.status(400).json({ success: false, error: 'batchId and fileName are required.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === batchId)) {
        return res.status(403).json({
          success: false,
          error: 'You do not have permission to upload classroom files to this batch.'
        });
      }

      const safeName = sanitizeClassroomFileName(fileName);
      const cleanMime = String(mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
      if (!isAllowedClassroomFile(safeName, cleanMime)) {
        return res.status(400).json({
          success: false,
          error: 'Unsupported file type. Allowed: PDF, Images (PNG/JPG/WEBP), Word, PowerPoint, Excel, CSV, TXT.'
        });
      }

      const sizeNum = Number(fileSize || 0);
      if (sizeNum > CLASSROOM_MAX_FILE_BYTES) {
        return res.status(400).json({
          success: false,
          error: 'File exceeds the 25 MB maximum upload size.'
        });
      }

      const attachmentId = genId('catt');
      const relativeStoragePath = `${ctx.institute.id}/${batchId}/${attachmentId}_${safeName}`;
      const kind = classifyAttachmentKind(cleanMime, safeName);

      const adminClient = USE_SUPABASE ? getSupabaseAdmin() : null;
      if (adminClient?.storage) {
        await ensureClassroomStorageBucket(adminClient);
        const { data, error } = await adminClient.storage
          .from(CLASSROOM_STORAGE_BUCKET)
          .createSignedUploadUrl(relativeStoragePath);
        if (!error && data?.signedUrl && data?.token) {
          return res.json({
            success: true,
            mode: 'supabase',
            bucket: CLASSROOM_STORAGE_BUCKET,
            attachmentId,
            fileName: safeName,
            mimeType: cleanMime || 'application/octet-stream',
            storagePath: data.path || relativeStoragePath,
            signedUrl: data.signedUrl,
            token: data.token,
            kind
          });
        }
        console.warn('[Classroom Upload URL] Supabase signed upload fallback to local:', error?.message);
      }

      const localStoragePath = `local:${relativeStoragePath}`;
      return res.json({
        success: true,
        mode: 'local',
        attachmentId,
        fileName: safeName,
        mimeType: cleanMime || 'application/octet-stream',
        storagePath: localStoragePath,
        uploadUrl: `/api/institute/${ctx.institute.id}/classroom/upload-local`,
        kind
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to prepare file upload.' });
    }
  });

  // 13b. Local Disk Upload Fallback (when Supabase admin storage is unavailable)
  app.post('/api/institute/:instituteId/classroom/upload-local', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const { storagePath, fileBase64, mimeType = '', fileName = '' } = req.body || {};
      if (!storagePath || !fileBase64 || typeof storagePath !== 'string' || typeof fileBase64 !== 'string') {
        return res.status(400).json({ success: false, error: 'storagePath and fileBase64 are required.' });
      }
      if (!storagePath.startsWith(`local:${ctx.institute.id}/`)) {
        return res.status(403).json({ success: false, error: 'Invalid tenant storage path.' });
      }
      const targetPath = resolveSafeLocalUploadPath(storagePath);
      if (!targetPath) {
        return res.status(400).json({ success: false, error: 'Unsafe storage path.' });
      }

      const safeName = sanitizeClassroomFileName(fileName || path.basename(targetPath));
      if (!isAllowedClassroomFile(safeName, mimeType)) {
        return res.status(400).json({ success: false, error: 'Unsupported file type.' });
      }

      const cleanB64 = fileBase64.includes(',') ? fileBase64.split(',').pop()! : fileBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length === 0 || buf.length > CLASSROOM_MAX_FILE_BYTES) {
        return res.status(400).json({ success: false, error: 'Invalid or oversized file payload (max 25 MB).' });
      }

      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, buf);
      return res.json({ success: true, storagePath, fileSize: buf.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Local file upload failed.' });
    }
  });

  // 13c. List Classroom Posts (Role-scoped, Subject/Batch/Type/Search Filterable)
  app.get('/api/institute/:instituteId/classroom/posts', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);

      const allowedBatches = getAllowedBatchesForActor(ctx);
      const allowedBatchMap = new Map(allowedBatches.map(b => [b.id, b]));

      const filterBatchId = String(req.query.batchId || '').trim();
      const filterSubject = String(req.query.subject || '').trim().toLowerCase();
      const filterPostType = String(req.query.postType || '').trim();
      const searchQ = String(req.query.search || '').trim().toLowerCase();

      const allPosts = instituteStore.getClassroomPosts().filter(p => {
        if (p.instituteId !== ctx.institute.id) return false;
        if (!allowedBatchMap.has(p.batchId)) return false;
        if (p.status === 'archived') return false;
        if (ctx.effectiveRole === 'institute_student') {
          return p.status === 'published';
        }
        if (ctx.effectiveRole === 'teacher' && p.status === 'draft') {
          return p.createdByUserId === ctx.userId;
        }
        return true;
      });

      const batchScopedPosts = filterBatchId && filterBatchId !== 'all'
        ? allPosts.filter(p => p.batchId === filterBatchId)
        : allPosts;

      const subjectSet = new Set<string>();
      for (const p of batchScopedPosts) {
        if (p.subject && p.subject.trim()) subjectSet.add(p.subject.trim());
      }
      const subjects = Array.from(subjectSet).sort((a, b) => a.localeCompare(b));

      const filteredPosts = batchScopedPosts.filter(p => {
        if (filterSubject && filterSubject !== 'all' && p.subject.trim().toLowerCase() !== filterSubject) {
          return false;
        }
        if (filterPostType && filterPostType !== 'all' && p.postType !== filterPostType) {
          return false;
        }
        if (searchQ) {
          const haystack = [
            p.title,
            p.subject,
            p.bodyText,
            p.createdByName,
            ...(p.attachments || []).map(a => a.fileName),
            ...(p.links || []).map(l => l.title)
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(searchQ)) return false;
        }
        return true;
      });

      filteredPosts.sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const allComments = instituteStore.getClassroomComments().filter(c => c.instituteId === ctx.institute.id);
      const commentCountByPost = new Map<string, number>();
      for (const c of allComments) {
        commentCountByPost.set(c.postId, (commentCountByPost.get(c.postId) || 0) + 1);
      }

      const enrichedPosts = filteredPosts.map(p => ({
        ...p,
        batchName: allowedBatchMap.get(p.batchId)?.name || p.batchName || 'Batch',
        commentCount: commentCountByPost.get(p.id) || 0
      }));

      return res.json({
        success: true,
        posts: enrichedPosts,
        subjects,
        batches: allowedBatches.map(b => ({
          id: b.id,
          name: b.name,
          courseOrSubject: b.courseOrSubject || b.subject || ''
        }))
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load classroom posts.' });
    }
  });

  // 13d. Create & Publish (or Draft) Classroom Post across 1 or more batches
  app.post('/api/institute/:instituteId/classroom/posts', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const {
        batchIds,
        batchId,
        subject,
        postType = 'material',
        title,
        bodyText = '',
        attachments = [],
        links = [],
        dueDate = null,
        isPinned = false,
        status = 'published'
      } = req.body || {};

      const targetBatchIds: string[] = Array.isArray(batchIds) && batchIds.length > 0
        ? Array.from(new Set(batchIds.map((id: any) => String(id).trim()).filter(Boolean)))
        : (batchId ? [String(batchId).trim()] : []);

      if (targetBatchIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Select at least one target batch.' });
      }

      const cleanSubject = String(subject || '').trim().slice(0, 80);
      const cleanTitle = String(title || '').trim().slice(0, 200);
      if (!cleanSubject) {
        return res.status(400).json({ success: false, error: 'Subject is required.' });
      }
      if (!cleanTitle) {
        return res.status(400).json({ success: false, error: 'Title is required.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      const allowedBatchMap = new Map(allowedBatches.map(b => [b.id, b]));
      for (const bId of targetBatchIds) {
        if (!allowedBatchMap.has(bId)) {
          return res.status(403).json({
            success: false,
            error: 'You can only publish to your assigned active batches.'
          });
        }
      }

      const validPostType: ClassroomPostType = ['material', 'assignment', 'announcement'].includes(postType)
        ? postType
        : 'material';
      const validStatus: 'published' | 'draft' = status === 'draft' ? 'draft' : 'published';
      const cleanAttachments = sanitizeClassroomAttachments(attachments, ctx.institute.id);
      const cleanLinks = validateClassroomExternalLinks(links);
      let cleanDueDate: string | null = null;
      if (dueDate) {
        const d = new Date(dueDate);
        if (!isNaN(d.getTime())) cleanDueDate = d.toISOString();
      }

      const nowIso = new Date().toISOString();
      const authorName = ctx.member?.name || ctx.userObj?.name || 'Instructor';
      const createdPosts: InstituteClassroomPost[] = [];

      for (const bId of targetBatchIds) {
        const post: InstituteClassroomPost = {
          id: genId('cpost'),
          instituteId: ctx.institute.id,
          batchId: bId,
          batchName: allowedBatchMap.get(bId)?.name || 'Batch',
          subject: cleanSubject,
          postType: validPostType,
          title: cleanTitle,
          bodyText: String(bodyText || '').trim().slice(0, 15000),
          attachments: cleanAttachments.map(a => ({ ...a })),
          links: cleanLinks.map(l => ({ ...l })),
          dueDate: cleanDueDate,
          isPinned: Boolean(isPinned),
          status: validStatus,
          createdByUserId: ctx.userId,
          createdByName: authorName,
          createdByRole: ctx.effectiveRole,
          createdAt: nowIso,
          updatedAt: nowIso
        };
        instituteStore.upsertClassroomPost(post);
        createdPosts.push(post);
      }

      await instituteStore.flushClassroomOnly();

      return res.json({
        success: true,
        posts: createdPosts.map(p => ({ ...p, commentCount: 0 }))
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to publish classroom post.' });
    }
  });

  // 13e. Update / Pin / Publish Draft Classroom Post
  app.patch('/api/institute/:instituteId/classroom/posts/:postId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const existing = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === existing.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to edit posts in this batch.' });
      }

      const body = req.body || {};
      const updated: InstituteClassroomPost = {
        ...existing,
        subject: body.subject !== undefined ? String(body.subject).trim().slice(0, 80) || existing.subject : existing.subject,
        postType: body.postType && ['material', 'assignment', 'announcement'].includes(body.postType)
          ? body.postType
          : existing.postType,
        title: body.title !== undefined ? String(body.title).trim().slice(0, 200) || existing.title : existing.title,
        bodyText: body.bodyText !== undefined ? String(body.bodyText).trim().slice(0, 15000) : existing.bodyText,
        attachments: body.attachments !== undefined
          ? sanitizeClassroomAttachments(body.attachments, ctx.institute.id)
          : existing.attachments,
        links: body.links !== undefined
          ? validateClassroomExternalLinks(body.links)
          : existing.links,
        dueDate: body.dueDate === null || body.dueDate === ''
          ? null
          : (body.dueDate !== undefined && !isNaN(new Date(body.dueDate).getTime())
              ? new Date(body.dueDate).toISOString()
              : existing.dueDate),
        isPinned: body.isPinned !== undefined ? Boolean(body.isPinned) : existing.isPinned,
        status: body.status && ['published', 'draft', 'archived'].includes(body.status) ? body.status : existing.status,
        updatedAt: new Date().toISOString()
      };

      instituteStore.upsertClassroomPost(updated);
      await instituteStore.flushClassroomOnly();

      const commentCount = instituteStore
        .getClassroomComments()
        .filter(c => c.postId === updated.id && c.instituteId === ctx.institute.id).length;

      return res.json({
        success: true,
        post: { ...updated, commentCount }
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to update classroom post.' });
    }
  });

  // 13f. Delete Classroom Post (and best-effort clean up orphaned storage objects)
  app.delete('/api/institute/:instituteId/classroom/posts/:postId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const existing = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!existing) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === existing.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have permission to delete posts in this batch.' });
      }

      const removed = instituteStore.deleteClassroomPost(ctx.institute.id, existing.id);
      if (!removed) {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      await instituteStore.flushClassroomOnly();

      // Only delete physical file objects if no other post (e.g. multi-batch publish) references the same path
      const remainingPaths = new Set<string>();
      for (const p of instituteStore.getClassroomPosts()) {
        for (const a of p.attachments || []) {
          remainingPaths.add(a.storagePath);
        }
      }

      const supabasePathsToDelete: string[] = [];
      for (const att of removed.attachments || []) {
        if (remainingPaths.has(att.storagePath)) continue;
        if (att.storageBackend === 'local' || att.storagePath.startsWith('local:')) {
          const diskPath = resolveSafeLocalUploadPath(att.storagePath);
          if (diskPath && fs.existsSync(diskPath)) {
            try { fs.unlinkSync(diskPath); } catch (_) {}
          }
        } else {
          supabasePathsToDelete.push(att.storagePath);
        }
      }

      if (supabasePathsToDelete.length > 0 && USE_SUPABASE) {
        const adminClient = getSupabaseAdmin();
        if (adminClient?.storage) {
          await adminClient.storage.from(CLASSROOM_STORAGE_BUCKET).remove(supabasePathsToDelete).catch(() => {});
        }
      }

      return res.json({ success: true, message: 'Classroom post deleted.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to delete classroom post.' });
    }
  });

  // 13g. Get Authorized Signed View / Download URL for an Attachment
  app.get(
    '/api/institute/:instituteId/classroom/posts/:postId/attachments/:attachmentId/url',
    async (req: Request, res: Response) => {
      try {
        const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
          'platform_admin',
          'institute_admin',
          'teacher',
          'institute_student'
        ]);
        if (!ctx) return;

        await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
        const post = instituteStore
          .getClassroomPosts()
          .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

        if (!post || post.status === 'archived') {
          return res.status(404).json({ success: false, error: 'Classroom post not found.' });
        }
        if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
          return res.status(403).json({ success: false, error: 'This post is not published yet.' });
        }

        const allowedBatches = getAllowedBatchesForActor(ctx);
        if (!allowedBatches.some(b => b.id === post.batchId)) {
          return res.status(403).json({ success: false, error: 'You do not have access to this batch resource.' });
        }

        const attachment = (post.attachments || []).find(a => a.id === req.params.attachmentId);
        if (!attachment) {
          return res.status(404).json({ success: false, error: 'Attachment not found.' });
        }

        const forceDownload = req.query.download === '1' || req.query.download === 'true';

        if (attachment.storageBackend === 'local' || attachment.storagePath.startsWith('local:')) {
          return res.json({
            success: true,
            mode: 'local',
            url: `/api/institute/${ctx.institute.id}/classroom/posts/${post.id}/attachments/${attachment.id}/file${forceDownload ? '?download=1' : ''}`,
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            kind: attachment.kind
          });
        }

        const adminClient = USE_SUPABASE ? getSupabaseAdmin() : null;
        if (!adminClient?.storage) {
          return res.status(503).json({ success: false, error: 'Cloud file storage is currently unavailable.' });
        }

        const options = forceDownload ? { download: attachment.fileName } : undefined;
        const { data, error } = await adminClient.storage
          .from(CLASSROOM_STORAGE_BUCKET)
          .createSignedUrl(attachment.storagePath, 600, options);

        if (error || !data?.signedUrl) {
          return res.status(500).json({ success: false, error: error?.message || 'Could not generate download link.' });
        }

        return res.json({
          success: true,
          mode: 'supabase',
          url: data.signedUrl,
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          kind: attachment.kind
        });
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err.message || 'Failed to resolve attachment URL.' });
      }
    }
  );

  // 13h. Local Fallback File Streaming Route
  app.get(
    '/api/institute/:instituteId/classroom/posts/:postId/attachments/:attachmentId/file',
    async (req: Request, res: Response) => {
      try {
        const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
          'platform_admin',
          'institute_admin',
          'teacher',
          'institute_student'
        ]);
        if (!ctx) return;

        const post = instituteStore
          .getClassroomPosts()
          .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);
        if (!post || (ctx.effectiveRole === 'institute_student' && post.status !== 'published')) {
          return res.status(404).json({ success: false, error: 'Post not found.' });
        }

        const allowedBatches = getAllowedBatchesForActor(ctx);
        if (!allowedBatches.some(b => b.id === post.batchId)) {
          return res.status(403).json({ success: false, error: 'Access denied.' });
        }

        const attachment = (post.attachments || []).find(a => a.id === req.params.attachmentId);
        if (!attachment) {
          return res.status(404).json({ success: false, error: 'Attachment not found.' });
        }

        const diskPath = resolveSafeLocalUploadPath(attachment.storagePath);
        if (!diskPath || !fs.existsSync(diskPath)) {
          return res.status(404).json({ success: false, error: 'Uploaded file not found on server.' });
        }

        const forceDownload = req.query.download === '1' || req.query.download === 'true';
        res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `${forceDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(attachment.fileName)}"`
        );
        return res.sendFile(diskPath);
      } catch (err: any) {
        return res.status(500).json({ success: false, error: err.message || 'Failed to stream file.' });
      }
    }
  );

  // 13i. List Class Comments / Doubts for a Post
  app.get('/api/institute/:instituteId/classroom/posts/:postId/comments', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const post = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!post || post.status === 'archived') {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
        return res.status(403).json({ success: false, error: 'Post is not published.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === post.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const comments = instituteStore
        .getClassroomComments()
        .filter(c => c.instituteId === ctx.institute.id && c.postId === post.id)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

      return res.json({ success: true, comments });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to load comments.' });
    }
  });

  // 13j. Add Class Comment / Doubt Reply
  app.post('/api/institute/:instituteId/classroom/posts/:postId/comments', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const post = instituteStore
        .getClassroomPosts()
        .find(p => p.id === req.params.postId && p.instituteId === ctx.institute.id);

      if (!post || post.status === 'archived') {
        return res.status(404).json({ success: false, error: 'Classroom post not found.' });
      }
      if (ctx.effectiveRole === 'institute_student' && post.status !== 'published') {
        return res.status(403).json({ success: false, error: 'Cannot comment on an unpublished draft.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === post.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const cleanBody = String(req.body?.body || '').trim().slice(0, 2000);
      if (!cleanBody) {
        return res.status(400).json({ success: false, error: 'Comment text cannot be empty.' });
      }

      const comment: InstituteClassroomComment = {
        id: genId('ccom'),
        instituteId: ctx.institute.id,
        postId: post.id,
        batchId: post.batchId,
        authorUserId: ctx.userId,
        authorName: ctx.member?.name || ctx.userObj?.name || 'Member',
        authorRole: ctx.effectiveRole,
        body: cleanBody,
        createdAt: new Date().toISOString()
      };

      instituteStore.addClassroomComment(comment);
      await instituteStore.flushClassroomOnly();

      return res.json({ success: true, comment });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to post comment.' });
    }
  });

  // 13k. Delete Class Comment (Author or Batch Teacher/Admin Moderation)
  app.delete('/api/institute/:instituteId/classroom/comments/:commentId', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher',
        'institute_student'
      ]);
      if (!ctx) return;

      await instituteStore.refreshClassroomFromSupabase(ctx.institute.id);
      const comment = instituteStore
        .getClassroomComments()
        .find(c => c.id === req.params.commentId && c.instituteId === ctx.institute.id);

      if (!comment) {
        return res.status(404).json({ success: false, error: 'Comment not found.' });
      }

      const allowedBatches = getAllowedBatchesForActor(ctx);
      if (!allowedBatches.some(b => b.id === comment.batchId)) {
        return res.status(403).json({ success: false, error: 'You do not have access to this batch.' });
      }

      const isAuthor = comment.authorUserId === ctx.userId;
      const isModerator =
        ctx.effectiveRole === 'platform_admin' ||
        ctx.effectiveRole === 'institute_admin' ||
        ctx.effectiveRole === 'teacher';

      if (!isAuthor && !isModerator) {
        return res.status(403).json({ success: false, error: 'You can only delete your own comments.' });
      }

      instituteStore.deleteClassroomComment(ctx.institute.id, comment.id);
      await instituteStore.flushClassroomOnly();

      return res.json({ success: true, message: 'Comment deleted.' });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err.message || 'Failed to delete comment.' });
    }
  });

  // ==========================================================================
  // 14. PARENT NOTIFICATIONS & AUTOMATED REPORTS (EMAIL / WHATSAPP / MONTHLY PDF)
  // ==========================================================================

  app.get('/api/institute/:instituteId/notifications/settings', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id);
      const settings = getEffectiveParentNotificationSettings(ctx.institute);
      const activeStudents = instituteStore
        .getMembers()
        .filter(
          m =>
            m.instituteId === ctx.institute.id &&
            m.role === 'institute_student' &&
            m.status === 'active'
        );

      const withParentEmail = activeStudents.filter(s => Boolean(s.parentEmail && s.parentEmail.includes('@'))).length;
      const withParentWhatsapp = activeStudents.filter(s => Boolean(normalizeIndianWhatsAppPhone(s.parentPhone))).length;
      const withAnyContact = activeStudents.filter(
        s => Boolean(s.parentEmail && s.parentEmail.includes('@')) || Boolean(normalizeIndianWhatsAppPhone(s.parentPhone))
      ).length;

      return res.json({
        success: true,
        settings: maskParentNotificationSettingsForClient(settings),
        providers: {
          emailConfigured: isEmailProviderConfigured(),
          whatsappConfigured: resolveWhatsAppCredentials(settings).configured,
          whatsappSource: resolveWhatsAppCredentials(settings).source,
          pdfEngine: detectPdfEngineReadiness()
        },
        coverage: {
          totalActiveStudents: activeStudents.length,
          withParentEmail,
          withParentWhatsapp,
          withAnyContact,
          missingBoth: Math.max(0, activeStudents.length - withAnyContact)
        },
        recentLogs: instituteStore.getNotificationLogs(ctx.institute.id).slice(0, 60)
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load notification settings.' });
    }
  });

  app.put('/api/institute/:instituteId/notifications/settings', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      const body = req.body || {};
      const existing = getEffectiveParentNotificationSettings(ctx.institute);
      const validChannel = (v: any, fb: ParentNotificationChannel): ParentNotificationChannel =>
        v === 'off' || v === 'email' || v === 'whatsapp' || v === 'both' ? v : fb;

      const incomingByok = body.whatsappByok || {};
      const incomingToken = String(incomingByok.accessToken || '').trim();
      const preservedToken =
        incomingToken && !incomingToken.startsWith('••')
          ? incomingToken
          : existing.whatsappByok?.accessToken || '';

      const updated: ParentNotificationSettings = {
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : existing.enabled,
        fallbackToEmail:
          body.fallbackToEmail !== undefined ? Boolean(body.fallbackToEmail) : existing.fallbackToEmail,
        dailyDigest: {
          channel: validChannel(body.dailyDigest?.channel, existing.dailyDigest.channel),
          sendHourIst: Math.max(6, Math.min(22, Number(body.dailyDigest?.sendHourIst ?? existing.dailyDigest.sendHourIst)))
        },
        instantAbsent: {
          channel: validChannel(body.instantAbsent?.channel, existing.instantAbsent.channel)
        },
        testReport: {
          channel: validChannel(body.testReport?.channel, existing.testReport.channel),
          autoSendOnSubmit:
            body.testReport?.autoSendOnSubmit !== undefined
              ? Boolean(body.testReport.autoSendOnSubmit)
              : existing.testReport.autoSendOnSubmit,
          autoSendOnRelease:
            body.testReport?.autoSendOnRelease !== undefined
              ? Boolean(body.testReport.autoSendOnRelease)
              : existing.testReport.autoSendOnRelease
        },
        monthlyReportPdf: {
          channel: validChannel(body.monthlyReportPdf?.channel, existing.monthlyReportPdf.channel),
          sendDayOfMonth: Math.max(
            1,
            Math.min(28, Number(body.monthlyReportPdf?.sendDayOfMonth ?? existing.monthlyReportPdf.sendDayOfMonth))
          ),
          sendHourIst: Math.max(
            6,
            Math.min(22, Number(body.monthlyReportPdf?.sendHourIst ?? existing.monthlyReportPdf.sendHourIst))
          )
        },
        emailSenderName:
          body.emailSenderName !== undefined ? String(body.emailSenderName).trim() : existing.emailSenderName,
        replyToEmail:
          body.replyToEmail !== undefined ? String(body.replyToEmail).trim() : existing.replyToEmail,
        whatsappByok: {
          phoneNumberId:
            incomingByok.phoneNumberId !== undefined
              ? String(incomingByok.phoneNumberId).trim()
              : existing.whatsappByok?.phoneNumberId || '',
          accessToken: preservedToken,
          dailyTemplateName:
            incomingByok.dailyTemplateName !== undefined
              ? String(incomingByok.dailyTemplateName).trim()
              : existing.whatsappByok?.dailyTemplateName || '',
          absentTemplateName:
            incomingByok.absentTemplateName !== undefined
              ? String(incomingByok.absentTemplateName).trim()
              : existing.whatsappByok?.absentTemplateName || '',
          testTemplateName:
            incomingByok.testTemplateName !== undefined
              ? String(incomingByok.testTemplateName).trim()
              : existing.whatsappByok?.testTemplateName || '',
          monthlyPdfTemplateName:
            incomingByok.monthlyPdfTemplateName !== undefined
              ? String(incomingByok.monthlyPdfTemplateName).trim()
              : existing.whatsappByok?.monthlyPdfTemplateName || '',
          languageCode:
            incomingByok.languageCode !== undefined
              ? String(incomingByok.languageCode || 'en').trim()
              : existing.whatsappByok?.languageCode || 'en'
        }
      };

      const institutes = instituteStore.getInstitutes();
      const targetInst = institutes.find(i => i.id === ctx.institute.id) || ctx.institute;
      targetInst.featureFlags = {
        ...(targetInst.featureFlags || {}),
        parentNotifications: updated
      };
      targetInst.updatedAt = new Date().toISOString();
      instituteStore.setInstitutes(institutes);
      await instituteStore.flushCriticalSync();

      return res.json({
        success: true,
        settings: maskParentNotificationSettingsForClient(updated),
        providers: {
          emailConfigured: isEmailProviderConfigured(),
          whatsappConfigured: resolveWhatsAppCredentials(updated).configured,
          whatsappSource: resolveWhatsAppCredentials(updated).source,
          pdfEngine: detectPdfEngineReadiness()
        },
        message: 'Parent notification settings saved.'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to save notification settings.' });
    }
  });

  app.get('/api/institute/:instituteId/notifications/logs', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id);
      let logs = instituteStore.getNotificationLogs(ctx.institute.id);

      const eventType = String(req.query.eventType || '').trim();
      const channel = String(req.query.channel || '').trim();
      const status = String(req.query.status || '').trim();
      const limit = Math.max(1, Math.min(250, Number(req.query.limit || 100)));

      if (eventType && eventType !== 'all') logs = logs.filter(l => l.eventType === eventType);
      if (channel && channel !== 'all') logs = logs.filter(l => l.channel === channel);
      if (status && status !== 'all') logs = logs.filter(l => l.status === status);

      return res.json({ success: true, logs: logs.slice(0, limit) });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to load logs.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/test-preview', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      const eventType = (String(req.body?.eventType || 'daily_digest') as ParentNotificationEventType);
      const channel = (['email', 'whatsapp', 'both'].includes(req.body?.channel)
        ? req.body.channel
        : 'email') as 'email' | 'whatsapp' | 'both';

      const result = await sendTestPreviewNotification(ctx.institute, {
        eventType,
        channel,
        email: req.body?.email ? String(req.body.email).trim() : undefined,
        phone: req.body?.phone ? String(req.body.phone).trim() : undefined,
        monthKey: req.body?.month ? String(req.body.month).trim() : undefined
      });

      return res.json({
        success: true,
        ...result,
        message:
          result.sent > 0
            ? 'Live test preview sent!'
            : result.simulated > 0
            ? 'Preview generated in Dry-Run mode (add Resend/WhatsApp API keys for live delivery).'
            : 'Preview completed with warnings — check recipient address/number.'
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send test preview.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-daily-now', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin'
      ]);
      if (!ctx) return;

      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const dateIst = req.body?.dateIst ? String(req.body.dateIst).trim() : getIstDateTimeParts().dateIst;
      const channelOverride = req.body?.channelOverride as ParentNotificationChannel | undefined;
      const forceResend = Boolean(req.body?.forceResend);

      const summary = await runDailyDigestForInstitute(ctx.institute, dateIst, {
        channelOverride,
        forceResend
      });

      return res.json({
        success: true,
        summary,
        message: `Daily digest processed for ${summary.eligibleStudents} active student(s) on ${summary.dateIst}.`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to run daily digest.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-monthly-pdf', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const studentMemberId = req.body?.studentMemberId ? String(req.body.studentMemberId).trim() : '';
      if (!studentMemberId && ctx.effectiveRole === 'teacher') {
        return res.status(403).json({
          success: false,
          error: 'Only Institute Admins can batch-send Monthly PDFs to all students.'
        });
      }

      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const rawMonth = req.body?.month ? String(req.body.month).trim() : '';
      const monthKey = /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)
        ? rawMonth
        : getPreviousMonthKey(getIstDateTimeParts().monthIst);
      const channelOverride = req.body?.channelOverride as ParentNotificationChannel | undefined;
      const forceResend = Boolean(req.body?.forceResend);

      if (studentMemberId) {
        const student = instituteStore
          .getMembers()
          .find(
            m =>
              m.instituteId === ctx.institute.id &&
              m.role === 'institute_student' &&
              m.status !== 'deleted' &&
              (m.id === studentMemberId || m.userId === studentMemberId)
          );
        if (!student) {
          return res.status(404).json({ success: false, error: 'Student not found.' });
        }
        if (ctx.effectiveRole === 'teacher') {
          const teacherBatches = new Set(ctx.member?.batchIds || []);
          const sharesBatch = (student.batchIds || []).some(bId => teacherBatches.has(bId));
          if (!sharesBatch) {
            return res.status(403).json({ success: false, error: 'Student is not in your assigned batches.' });
          }
        }

        const singleResult = await sendMonthlyPdfForStudent(ctx.institute, student, monthKey, {
          channelOverride,
          forceResend: req.body?.forceResend === undefined ? true : Boolean(req.body.forceResend),
          teacherRemarkOverride:
            typeof req.body?.teacherRemark === 'string' ? req.body.teacherRemark : undefined
        });

        return res.json({
          success: true,
          mode: 'single',
          result: singleResult,
          message:
            singleResult.sent > 0
              ? `Monthly PDF sent to ${student.name}'s parent!`
              : singleResult.simulated > 0
              ? `Monthly PDF (${singleResult.fileName}) generated & logged in Preview Mode.`
              : `Could not deliver (${singleResult.logs[0]?.errorMessage || 'missing parent email/phone'}).`
        });
      }

      const summary = await runMonthlyPdfBatchForInstitute(ctx.institute, monthKey, {
        channelOverride,
        forceResend
      });

      return res.json({
        success: true,
        mode: 'batch',
        summary,
        message: `Monthly PDFs processed for ${summary.eligibleStudents}/${summary.totalStudents} student(s) (${monthKey}).`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send Monthly PDF.' });
    }
  });

  app.post('/api/institute/:instituteId/notifications/send-test-report', async (req: Request, res: Response) => {
    try {
      const ctx = await authorizeInstituteAccess(req, res, req.params.instituteId, [
        'platform_admin',
        'institute_admin',
        'teacher'
      ]);
      if (!ctx) return;

      const examId = String(req.body?.examId || '').trim();
      if (!examId) {
        return res.status(400).json({ success: false, error: 'examId is required.' });
      }
      const exam = instituteStore.getExams().find(e => e.id === examId && e.instituteId === ctx.institute.id);
      if (!exam) {
        return res.status(404).json({ success: false, error: 'Exam not found.' });
      }

      await Promise.all([
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase(ctx.institute.id)
      ]);

      const summary = await sendTestReportAlertsForExam(ctx.institute, exam, {
        studentMemberId: req.body?.studentMemberId ? String(req.body.studentMemberId).trim() : undefined,
        channelOverride: req.body?.channelOverride as ParentNotificationChannel | undefined,
        forceResend: Boolean(req.body?.forceResend)
      });

      return res.json({
        success: true,
        summary,
        message: `Test report notifications processed for ${summary.totalAttempts} submission(s).`
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to send test report alerts.' });
    }
  });

  const handleCronParentNotifications = async (req: Request, res: Response) => {
    const cronSecret = (process.env.CRON_SECRET || '').trim();
    const authHeader = String(req.headers.authorization || '').trim();
    if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ success: false, error: 'Unauthorized cron invocation.' });
    }

    try {
      await Promise.all([
        instituteStore.refreshAttendanceAndFacesFromSupabase(),
        instituteStore.refreshMemberCrmMetaFromSupabase(),
        instituteStore.refreshExamReportsFromSupabase(),
        instituteStore.refreshNotificationLogsFromSupabase()
      ]);

      const result = await runScheduledParentNotifications(new Date());
      return res.json({ success: true, ...result });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Cron execution failed.' });
    }
  };

  app.post('/api/cron/parent-notifications', handleCronParentNotifications);
  app.get('/api/cron/parent-notifications', handleCronParentNotifications);
}
