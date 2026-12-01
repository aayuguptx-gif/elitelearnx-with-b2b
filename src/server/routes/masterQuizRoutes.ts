import type { Express } from "express";
import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { toUuid } from "../../utils/uuid";
import {
  registerLifecycleTimer,
  reapStaleMasterQuizState,
  reapEmptyLiveKitRooms
} from "../services/roomLifecycleManager";
import type {
  PersistentMasterQuizRoomRecord,
  PersistentMasterQuizParticipantRecord,
  PersistentMasterQuizQuestionSetRecord
} from "../../types";

export interface MasterQuizRouteDependencies {
  useSupabase: boolean;
  getAuthUserId: (req: any) => Promise<string | null>;
  getAuthoritativeSavedNote: (userId: string, noteId: string, fallback?: any) => Promise<any>;
  generateWithProviderFallback: (params: any) => Promise<any>;
  universalQuizQualityPrompt: string;
  getUserCredits?: (userId: string, req: any) => Promise<number>;
  handleCreditDeductionOnSuccess?: (userId: string, generationId: string, type: string, description: string, req: any, requiredCredits?: number) => Promise<number>;
}

// ============================================================================
// MASTER QUIZ BACKEND SYSTEM (PHASE 1 - TEMPORARY ROOM STATE MEMORY)
// ============================================================================

interface ParticipantQuestionSet {
  questions: any[];
  createdAt?: string;
  evaluationMap: Record<number, {
    canonicalCorrectText: string;
    correctOptionLetter: string;
    options: string[];
    explanation: string;
    topic: string;
    questionText: string;
  }>;
}

interface MasterQuizRoomState {
  code: string;
  hostUserId: string;
  hostName: string;
  title: string;
  roomType: 'instant' | 'scheduled';
  questionCount: 25 | 50;
  noteIds: string[];
  sourceNoteTitles: string[];
  scheduledStartTime?: string;
  status: 'CREATED' | 'WAITING' | 'READY' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED';
  questions: any[];
  participantQuestionSets: Record<string, ParticipantQuestionSet>;
  participants: {
    userId: string;
    displayName: string;
    joinedAt: string;
    status: 'JOINED' | 'SUBMITTED' | 'DISCONNECTED';
    score?: number;
    correctCount?: number;
    incorrectCount?: number;
    accuracy?: number;
    completionTimeSeconds?: number;
    submittedAt?: string;
    answers?: Record<number, string>;
  }[];
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}


export function registerMasterQuizRoutes(app: Express, deps: MasterQuizRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    getAuthUserId,
    getAuthoritativeSavedNote,
    generateWithProviderFallback,
    universalQuizQualityPrompt: UNIVERSAL_QUIZ_QUALITY_PROMPT,
    getUserCredits,
    handleCreditDeductionOnSuccess
  } = deps;

const masterQuizRooms: Record<string, MasterQuizRoomState> = {};
const masterQuizIndividualSessions: Record<string, ParticipantQuestionSet> = {};

// Issue #15: Singleton managed Master Quiz + LiveKit empty room reaper (cleared on shutdown/HMR)
registerLifecycleTimer("master-quiz-room-reaper", 10 * 60 * 1000, async () => {
  const summary = reapStaleMasterQuizState(masterQuizRooms, masterQuizIndividualSessions);
  const reapedLiveKit = await reapEmptyLiveKitRooms(900);
  if (summary.reapedRooms.length > 0 || summary.reapedIndividualSessions.length > 0 || reapedLiveKit.length > 0) {
    console.log(
      `[ROOM_REAPER] Reaped ${summary.reapedRooms.length} quiz rooms, ${summary.reapedIndividualSessions.length} individual sessions, ${reapedLiveKit.length} empty LiveKit rooms.`
    );
  }
});

// Authoritative Status Computation for Master Quiz Room
function computeAuthoritativeRoomStatus(room: {
  status: string;
  roomType: string;
  scheduledStartTime?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt?: string;
}): 'Upcoming' | 'Live' | 'Completed' | 'Expired' {
  if (room.status === 'COMPLETED' || room.completedAt) {
    return 'Completed';
  }
  if (room.status === 'EXPIRED') {
    return 'Expired';
  }
  if (room.roomType === 'scheduled' && room.scheduledStartTime) {
    const schedMs = new Date(room.scheduledStartTime).getTime();
    const nowMs = Date.now();
    if (schedMs > nowMs) {
      return 'Upcoming';
    }
    if (room.status === 'IN_PROGRESS' || room.startedAt) {
      return 'Live';
    }
    // If more than 24 hours passed after scheduled start without starting
    if (nowMs - schedMs > 24 * 60 * 60 * 1000) {
      return 'Expired';
    }
    return 'Live';
  }

  // Instant room
  if (room.status === 'IN_PROGRESS' || room.startedAt) {
    return 'Live';
  }
  if (room.status === 'WAITING' || room.status === 'CREATED' || room.status === 'READY') {
    const createdMs = room.createdAt ? new Date(room.createdAt).getTime() : 0;
    // Expire instant room if > 24 hours old and never started
    if (createdMs && Date.now() - createdMs > 24 * 60 * 60 * 1000) {
      return 'Expired';
    }
    return 'Live';
  }

  return 'Live';
}

// Persist Room to ServerStore and Supabase (Zero Participant Answers / Scores stored)
async function persistMasterQuizRoom(roomState: MasterQuizRoomState) {
  const persistentRoom: PersistentMasterQuizRoomRecord = {
    id: toUuid(roomState.code) || crypto.randomUUID(),
    roomCode: roomState.code,
    hostUserId: roomState.hostUserId,
    hostName: roomState.hostName,
    title: roomState.title,
    roomType: roomState.roomType,
    questionCount: roomState.questionCount,
    scheduledStartTime: roomState.scheduledStartTime,
    status: roomState.status,
    noteIds: roomState.noteIds,
    sourceNoteTitles: roomState.sourceNoteTitles,
    createdAt: roomState.createdAt,
    startedAt: roomState.startedAt,
    completedAt: roomState.completedAt
  };

  try {
    serverDb.saveMasterQuizRoom(persistentRoom);
  } catch (err) {
    console.warn("Failed saving room to serverDb:", err);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const sbPayload: any = {
        room_code: persistentRoom.roomCode,
        host_user_id: persistentRoom.hostUserId,
        host_name: persistentRoom.hostName,
        title: persistentRoom.title,
        room_type: persistentRoom.roomType,
        question_count: persistentRoom.questionCount,
        scheduled_start_at: persistentRoom.scheduledStartTime || null,
        status: persistentRoom.status,
        note_ids: persistentRoom.noteIds || [],
        source_note_titles: persistentRoom.sourceNoteTitles || [],
        started_at: persistentRoom.startedAt || null,
        completed_at: persistentRoom.completedAt || null,
        created_at: persistentRoom.createdAt
      };
      await client.from("master_quiz_rooms").upsert(sbPayload, { onConflict: "room_code" });
    } catch (e) {
      // Non-fatal if Supabase table is pending manual migration
    }
  }
}

// Persist Participant to ServerStore and Supabase (PRIVACY: only membership info, no answers/scores)
async function persistMasterQuizParticipant(roomCode: string, participant: { userId: string; displayName: string; joinedAt: string; status: string }) {
  const roomId = toUuid(roomCode);
  const partRecord: PersistentMasterQuizParticipantRecord = {
    id: `${roomCode}_${participant.userId}`,
    roomId,
    roomCode,
    userId: participant.userId,
    displayName: participant.displayName,
    joinedAt: participant.joinedAt,
    status: (participant.status as any) || 'JOINED'
  };

  try {
    serverDb.saveMasterQuizParticipant(partRecord);
  } catch (err) {
    console.warn("Failed saving participant to serverDb:", err);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      let realRoomId: string | null = null;
      try {
        const { data: rRow } = await client.from("master_quiz_rooms").select("id").eq("room_code", roomCode).maybeSingle();
        if (rRow && rRow.id) realRoomId = rRow.id;
      } catch (_) {}

      const sbPayload: any = {
        room_code: roomCode,
        user_id: participant.userId,
        display_name: participant.displayName,
        joined_at: participant.joinedAt,
        status: participant.status || 'JOINED'
      };
      if (realRoomId) {
        sbPayload.room_id = realRoomId;
      }
      await client.from("master_quiz_participants").upsert(sbPayload, { onConflict: "room_code,user_id" });
    } catch (e) {
      console.warn("[MasterQuiz] Failed to sync participant to Supabase:", (e as any)?.message || e);
    }
  }
}

// Persist Master Quiz Question Set (Canonical Generated MCQs) to serverDb and Supabase with 15-Day Expiry
async function persistMasterQuizQuestionSet(params: {
  ownerId: string;
  roomCode?: string;
  quizMode: 'individual' | 'instant_room' | 'scheduled_room';
  questions: any[];
  questionCount: number;
  sourceNoteIds?: string[];
}): Promise<string> {
  const { ownerId, roomCode, quizMode, questions, questionCount, sourceNoteIds = [] } = params;
  const createdAtIso = new Date().toISOString();
  const expiresAtIso = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString();
  const setRecordId = roomCode ? toUuid(roomCode) : crypto.randomUUID();

  const record: PersistentMasterQuizQuestionSetRecord = {
    id: setRecordId,
    ownerId,
    roomCode,
    quizMode,
    questions,
    questionCount,
    sourceNoteIds,
    createdAt: createdAtIso,
    expiresAt: expiresAtIso
  };

  try {
    serverDb.saveMasterQuizQuestionSet(record);
  } catch (err) {
    console.warn("Failed saving question set to serverDb:", err);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const sbPayload: any = {
        id: setRecordId,
        owner_id: ownerId,
        room_code: roomCode || null,
        quiz_mode: quizMode,
        questions_json: questions,
        question_count: questionCount,
        source_note_ids: sourceNoteIds,
        created_at: createdAtIso,
        expires_at: expiresAtIso
      };
      await client.from("master_quiz_question_sets").upsert(sbPayload, { onConflict: roomCode ? "room_code" : "id" });
    } catch (e) {
      // Non-fatal if Supabase table is pending manual migration
    }
  }

  return setRecordId;
}

// Fetch Authoritative Generated Question Set from serverDb or Supabase (Validating 15-Day Expiry)
async function getAuthoritativeQuestionSet(roomCodeOrId: string): Promise<any[] | null> {
  if (!roomCodeOrId) return null;
  const nowIso = new Date().toISOString();

  // 1. Check local serverDb
  const localSet = serverDb.getMasterQuizQuestionSets().find(s => 
    (s.roomCode === roomCodeOrId || s.id === roomCodeOrId || (Boolean(s.roomCode) && s.roomCode!.toLowerCase() === roomCodeOrId.toLowerCase())) &&
    s.expiresAt > nowIso
  );

  if (localSet && Array.isArray(localSet.questions) && localSet.questions.length > 0) {
    return localSet.questions;
  }

  // 2. Check Supabase
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      let query = client.from("master_quiz_question_sets")
        .select("questions_json, expires_at")
        .gt("expires_at", nowIso);

      if (roomCodeOrId.startsWith("MQ-") || roomCodeOrId.includes("-")) {
        query = query.or(`room_code.eq.${roomCodeOrId.toUpperCase()},id.eq.${roomCodeOrId}`);
      } else {
        query = query.eq("id", roomCodeOrId);
      }

      const { data, error } = await query;
      if (data && data.length > 0 && !error) {
        const validSet = data.find((d: any) => d.questions_json && Array.isArray(d.questions_json) && d.questions_json.length > 0);
        if (validSet) {
          return validSet.questions_json;
        }
      }
    } catch (e) {
      // Non-fatal fallback
    }
  }

  return null;
}

// System Cleanup Function: Removes Expired Question Sets (> 15 Days)
async function cleanExpiredMasterQuizQuestionSets(): Promise<number> {
  const nowIso = new Date().toISOString();
  let deletedCount = 0;

  try {
    deletedCount += serverDb.cleanExpiredQuestionSets(nowIso);
  } catch (err) {
    console.warn("Failed cleaning local expired question sets:", err);
  }

  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data } = await client.from("master_quiz_question_sets")
        .delete()
        .lte("expires_at", nowIso)
        .select("id");
      if (data && Array.isArray(data)) {
        deletedCount += data.length;
      }
    } catch (e) {
      console.warn("Failed cleaning Supabase expired question sets:", e);
    }
  }

  return deletedCount;
}

// Hydrate in-memory room map from persistent storage on server boot
function hydrateMasterQuizRoomsFromStorage() {
  try {
    const savedRooms = serverDb.getMasterQuizRooms();
    const savedParticipants = serverDb.getMasterQuizParticipants();

    savedRooms.forEach(sr => {
      if (!masterQuizRooms[sr.roomCode]) {
        const parts = savedParticipants
          .filter(p => p.roomCode === sr.roomCode)
          .map(p => ({
            userId: p.userId,
            displayName: p.displayName,
            joinedAt: p.joinedAt,
            status: (p.status as any) || 'JOINED'
          }));

        masterQuizRooms[sr.roomCode] = {
          code: sr.roomCode,
          hostUserId: sr.hostUserId,
          hostName: sr.hostName,
          title: sr.title,
          roomType: sr.roomType,
          questionCount: sr.questionCount,
          noteIds: sr.noteIds || [],
          sourceNoteTitles: sr.sourceNoteTitles || [],
          scheduledStartTime: sr.scheduledStartTime,
          status: sr.status,
          questions: [],
          participantQuestionSets: {},
          participants: parts.length > 0 ? parts : [
            {
              userId: sr.hostUserId,
              displayName: sr.hostName,
              joinedAt: sr.createdAt,
              status: 'JOINED'
            }
          ],
          createdAt: sr.createdAt,
          startedAt: sr.startedAt,
          completedAt: sr.completedAt
        };
      }
    });
  } catch (err) {
    console.warn("Master Quiz hydration warning:", err);
  }
}

// Hydrate rooms once on route registration
hydrateMasterQuizRoomsFromStorage();

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "MQ-";
  for (let i = 0; i < 5; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function sanitizeAndEnforceMcqs(rawQuestions: any[], countNum: number, sourceTitles: string[]): any[] {
  let list = Array.isArray(rawQuestions) ? rawQuestions : [];
  const sanitized: any[] = [];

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

    let correctText = '';
    const rawAns = String(q.correctAnswer ?? q.correct_answer ?? q.correctOption ?? q.answer ?? '').trim();
    if (rawAns) {
      const matchOpt = rawOpts.find(o => o.toLowerCase() === rawAns.toLowerCase());
      if (matchOpt) {
        correctText = matchOpt;
      } else {
        const letterMatch = rawAns.match(/^(?:option\s*)?([A-D])\b/i);
        if (letterMatch) {
          const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (idx >= 0 && idx < rawOpts.length) correctText = rawOpts[idx];
        }
      }
    }
    if (!correctText) {
      correctText = rawOpts[0];
    }

    sanitized.push({
      id: sanitized.length + 1,
      question: qText,
      options: rawOpts,
      correctAnswer: correctText,
      explanation: String(q.explanation || `Core verified principle based on ${sourceTitles[0] || 'study notes'}.`),
      topic: String(q.topic || sourceTitles[sanitized.length % sourceTitles.length] || 'General Subject')
    });
  }

  while (sanitized.length < countNum) {
    const idx = sanitized.length + 1;
    const t = sourceTitles[idx % sourceTitles.length] || "Study Assessment";
    sanitized.push({
      id: idx,
      question: `Key concept synthesis question ${idx} regarding ${t}`,
      options: [
        `Primary validated principle ${idx}`,
        `Secondary operational detail ${idx}`,
        `Alternative theoretical construct ${idx}`,
        `Distractor premise ${idx}`
      ],
      correctAnswer: `Primary validated principle ${idx}`,
      explanation: `Verified fundamental principle from ${t}.`,
      topic: t
    });
  }

  return sanitized.slice(0, countNum);
}

function createParticipantQuestionSet(baseQuestions: any[]): ParticipantQuestionSet {
  // 1. Independently randomize question order per participant using Fisher-Yates
  const shuffledQList = [...baseQuestions];
  for (let i = shuffledQList.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffledQList[i], shuffledQList[j]] = [shuffledQList[j], shuffledQList[i]];
  }

  const clientQuestions: any[] = [];
  const evaluationMap: Record<number, {
    canonicalCorrectText: string;
    correctOptionLetter: string;
    options: string[];
    explanation: string;
    topic: string;
    questionText: string;
  }> = {};

  // 2. Independently randomize option positions (A, B, C, D) per question
  shuffledQList.forEach((q) => {
    const baseOpts = Array.isArray(q.options) && q.options.length >= 4 
      ? [...q.options.slice(0, 4)]
      : ['Option A', 'Option B', 'Option C', 'Option D'];

    let correctText = '';
    const rawAns = String(q.correctAnswer ?? '').trim();
    if (rawAns) {
      const matchOpt = baseOpts.find(o => o.trim().toLowerCase() === rawAns.toLowerCase());
      if (matchOpt) {
        correctText = matchOpt;
      } else {
        const letterMatch = rawAns.match(/^(?:option\s*)?([A-D])\b/i);
        if (letterMatch) {
          const lIdx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (lIdx >= 0 && lIdx < baseOpts.length) {
            correctText = baseOpts[lIdx];
          }
        }
      }
    }
    if (!correctText) {
      correctText = baseOpts[0];
    }

    // Fisher-Yates shuffle on options
    const shuffledOpts = [...baseOpts];
    for (let i = shuffledOpts.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledOpts[i], shuffledOpts[j]] = [shuffledOpts[j], shuffledOpts[i]];
    }

    let newCorrectIdx = shuffledOpts.findIndex(o => o.trim().toLowerCase() === correctText.trim().toLowerCase());
    if (newCorrectIdx === -1) {
      newCorrectIdx = 0;
      correctText = shuffledOpts[0];
    }
    const correctLetter = String.fromCharCode(65 + newCorrectIdx);

    // Client question: HIDE correctAnswer and explanation before submission!
    clientQuestions.push({
      id: q.id,
      question: q.question,
      options: shuffledOpts,
      topic: q.topic
    });

    evaluationMap[q.id] = {
      canonicalCorrectText: correctText,
      correctOptionLetter: correctLetter,
      options: shuffledOpts,
      explanation: q.explanation || "Verified concept from study notes.",
      topic: q.topic || "General Subject",
      questionText: q.question
    };
  });

  return {
    questions: clientQuestions,
    evaluationMap
  };
}

function getOrCreateParticipantQuestions(room: MasterQuizRoomState, userId: string): any[] {
  if (!room.participantQuestionSets) {
    room.participantQuestionSets = {};
  }
  // Return cached stable questions on refresh or polling
  if (room.participantQuestionSets[userId]) {
    return room.participantQuestionSets[userId].questions;
  }
  const participantSet = createParticipantQuestionSet(room.questions || []);
  room.participantQuestionSets[userId] = participantSet;
  return participantSet.questions;
}

// Helper to parse scheduled date and time with robust multi-format support
function parseScheduledDateTimeServer(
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

  // Parse time component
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

  // Parse date component
  let year = 0;
  let month = 0; // 1-12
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
      const candA = new Date(year, second - 1, first, hours, minutes);
      const candB = new Date(year, first - 1, second, hours, minutes);
      const tenDaysMs = 10 * 24 * 60 * 60 * 1000;

      const aInWindow = candA.getTime() > referenceNowMs && candA.getTime() <= referenceNowMs + tenDaysMs;
      const bInWindow = candB.getTime() > referenceNowMs && candB.getTime() <= referenceNowMs + tenDaysMs;

      if (aInWindow && !bInWindow) {
        day = first;
        month = second;
      } else if (bInWindow && !aInWindow) {
        month = first;
        day = second;
      } else {
        day = first;
        month = second;
      }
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

// Authoritatively resolve accessible study notes in folder for a specific user
async function resolveNotesInFolderForUser(userId: string, folderId: string): Promise<string[]> {
  if (!folderId || folderId === 'unfiled') return [];
  const client = (USE_SUPABASE && !userId.startsWith("guest-session-")) ? (supabaseAdmin || supabase) : null;
  const userUuid = toUuid(userId);
  const targetFolderUuid = toUuid(folderId);

  if (client) {
    const { data: fDb } = await client.from("folders").select("id, user_id").or(`id.eq.${folderId},id.eq.${targetFolderUuid}`).maybeSingle();
    let folderBelongs = Boolean(fDb && (fDb.user_id === userId || fDb.user_id === userUuid));
    if (!folderBelongs) {
      const localF = serverDb.getFolders().find(f => (f.id === folderId || f.id === targetFolderUuid) && (f.userId === userId || f.userId === userUuid));
      if (localF) folderBelongs = true;
    }
    if (!folderBelongs) {
      return [];
    }

    const [nRes, iRes] = await Promise.all([
      client.from("notes").select("id, is_deleted, user_id").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("is_deleted", false),
      client.from("folder_items").select("content_id, folder_id, user_id, content_type").or(`user_id.eq.${userId},user_id.eq.${userUuid}`).eq("content_type", "note")
    ]);

    let validItems = (iRes.data || []).filter((fi: any) => 
      fi.folder_id === folderId || fi.folder_id === targetFolderUuid || (toUuid(fi.folder_id) && toUuid(fi.folder_id) === targetFolderUuid)
    );
    if (validItems.length === 0) {
      const localItems = serverDb.getFolderItems().filter(i => 
        (i.userId === userId || i.userId === userUuid) && i.contentType === 'note' && (i.folderId === folderId || i.folderId === targetFolderUuid || toUuid(i.folderId) === targetFolderUuid)
      );
      validItems = localItems.map(i => ({ content_id: i.contentId, folder_id: i.folderId }));
    }
    const itemIds = new Set(validItems.map((fi: any) => fi.content_id));

    let candidateNotes = (nRes.data || []).filter((n: any) => (itemIds.has(n.id) || (toUuid(n.id) && itemIds.has(toUuid(n.id)!))) && !n.is_deleted);
    if (candidateNotes.length === 0) {
      candidateNotes = serverDb.getNotes().filter(n => (n.userId === userId || n.userId === userUuid) && !n.isDeleted && (itemIds.has(n.id) || (toUuid(n.id) && itemIds.has(toUuid(n.id)!))));
    }
    return candidateNotes.map((n: any) => n.id);
  } else {
    const localF = serverDb.getFolders().find(f => (f.id === folderId || f.id === targetFolderUuid) && f.userId === userId);
    if (!localF) return [];

    const items = serverDb.getFolderItems().filter(i => 
      i.userId === userId && i.contentType === 'note' && (i.folderId === folderId || i.folderId === targetFolderUuid || toUuid(i.folderId) === targetFolderUuid)
    );
    const itemIds = new Set(items.map(i => i.contentId));
    return serverDb.getNotes().filter(n => n.userId === userId && !n.isDeleted && itemIds.has(n.id)).map(n => n.id);
  }
}



// 1. Generate Individual or Room Question Set
app.post("/api/master-quiz/generate", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const { selectedNoteIds, folderId, questionCount = 25 } = req.body;
  let resolvedNoteIds: string[] = Array.isArray(selectedNoteIds) ? [...selectedNoteIds] : [];

  if (resolvedNoteIds.length < 2 && folderId) {
    const folderNoteIds = await resolveNotesInFolderForUser(userId, folderId);
    if (folderNoteIds.length > resolvedNoteIds.length) {
      resolvedNoteIds = folderNoteIds;
    }
  }

  if (resolvedNoteIds.length < 2) {
    return res.status(400).json({ 
      error: folderId 
        ? "Selected folder must contain at least 2 Study Notes. Please add more notes to this folder or select notes manually."
        : "At least 2 Study Notes must be selected for Master Quiz."
    });
  }

  const MAX_MASTER_QUIZ_NOTES = 5;
  if (resolvedNoteIds.length > MAX_MASTER_QUIZ_NOTES) {
    return res.status(400).json({
      error: `Master Quiz allows combining a maximum of ${MAX_MASTER_QUIZ_NOTES} Study Notes at once to preserve question quality and prevent model overload.`
    });
  }

  if (![25, 50].includes(Number(questionCount))) {
    return res.status(400).json({ error: "Master Quiz question count must be exactly 25 or 50 questions." });
  }

  const countNum = Number(questionCount);
  const requiredCredits = countNum === 50 ? 2 : 1;
  if (getUserCredits) {
    const remainingCredits = await getUserCredits(userId, req);
    if (remainingCredits < requiredCredits) {
      return res.status(403).json({
        error: "OUT_OF_CREDITS",
        message: `You need ${requiredCredits} study credits to generate a Master Quiz (${countNum} questions), but you only have ${remainingCredits} credits.`,
        requiredCredits,
        creditsRemaining: remainingCredits
      });
    }
  }

  const notesTextArr: string[] = [];
  const titlesArr: string[] = [];

  for (const nId of resolvedNoteIds) {
    const note = await getAuthoritativeSavedNote(userId, nId, {});
    if (note && note.notesText && note.notesText.trim().length > 50) {
      notesTextArr.push(`--- STUDY NOTE: ${note.title} ---\n${note.notesText}`);
      titlesArr.push(note.title);
    }
  }

  if (notesTextArr.length < 2) {
    return res.status(400).json({ error: "Minimum 2 valid saved Study Notes with content are required." });
  }

  const rawCombined = notesTextArr.join("\n\n");
  const MAX_COMBINED_CHARS = 40000;
  const combinedContent = rawCombined.length > MAX_COMBINED_CHARS
    ? rawCombined.slice(0, MAX_COMBINED_CHARS) + "\n\n[Content truncated to prevent model overload]"
    : rawCombined;

  try {
    const aiPrompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

Generate exactly ${countNum} high-quality Multiple Choice Questions (MCQs) covering the provided study notes.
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
      feature: "quiz",
      prompt: aiPrompt
    });

    let parsedQuestions: any[] = genRes.data || [];
    if (!Array.isArray(parsedQuestions) && typeof parsedQuestions === 'object' && parsedQuestions !== null) {
      const objAny = parsedQuestions as any;
      if (Array.isArray(objAny.questions)) {
        parsedQuestions = objAny.questions;
      } else if (Array.isArray(objAny.mcqs)) {
        parsedQuestions = objAny.mcqs;
      }
    }

    const sanitizedQuestions = sanitizeAndEnforceMcqs(parsedQuestions, countNum, titlesArr);
    const participantSet = createParticipantQuestionSet(sanitizedQuestions);
    participantSet.createdAt = new Date().toISOString();
    const quizId = `mq-indiv-${Date.now()}`;
    masterQuizIndividualSessions[userId] = participantSet;
    masterQuizIndividualSessions[quizId] = participantSet;

    await persistMasterQuizQuestionSet({
      ownerId: userId,
      roomCode: quizId,
      quizMode: 'individual',
      questions: sanitizedQuestions,
      questionCount: countNum,
      sourceNoteIds: resolvedNoteIds
    });

    if (handleCreditDeductionOnSuccess) {
      await handleCreditDeductionOnSuccess(
        userId,
        quizId,
        "master_quiz",
        `Master Quiz (${countNum} Questions)`,
        req,
        requiredCredits
      );
    }

    let finalCredits = 0;
    if (getUserCredits) {
      finalCredits = await getUserCredits(userId, req);
    }

    return res.json({
      id: quizId,
      title: `Master Quiz (${countNum} Questions)`,
      questionCount: countNum,
      questions: participantSet.questions,
      sourceNoteTitles: titlesArr,
      creditsRemaining: finalCredits
    });
  } catch (err: any) {
    console.error("Master Quiz generation error:", err);
    return res.status(500).json({ error: "Failed to generate Master Quiz questions. Please try again." });
  }
});

// 2. Create Master Quiz Room
app.post("/api/master-quiz/rooms/create", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const userObj = serverDb.getUsers().find((u: any) => u.id === userId);
  const hostName = userObj?.name || userObj?.email?.split("@")[0] || "Student Host";

  const { title, roomType = "instant", scheduledStartTime, scheduledDate, scheduledTime, folderId, selectedNoteIds, questionCount = 25 } = req.body;
  let resolvedNoteIds: string[] = Array.isArray(selectedNoteIds) ? [...selectedNoteIds] : [];

  if (resolvedNoteIds.length < 2 && folderId) {
    const folderNoteIds = await resolveNotesInFolderForUser(userId, folderId);
    if (folderNoteIds.length > resolvedNoteIds.length) {
      resolvedNoteIds = folderNoteIds;
    }
  }

  if (resolvedNoteIds.length < 2) {
    return res.status(400).json({ 
      error: folderId 
        ? "Selected folder must contain at least 2 Study Notes. Please add more notes to this folder or select notes manually."
        : "At least 2 Study Notes required to create a Master Quiz room."
    });
  }

  const MAX_MASTER_QUIZ_NOTES = 5;
  if (resolvedNoteIds.length > MAX_MASTER_QUIZ_NOTES) {
    return res.status(400).json({
      error: `Master Quiz rooms can combine a maximum of ${MAX_MASTER_QUIZ_NOTES} Study Notes at once to preserve question quality and prevent model overload.`
    });
  }

  const countNum = Number(questionCount) === 50 ? 50 : 25;
  const requiredCredits = countNum === 50 ? 2 : 1;
  if (getUserCredits) {
    const remainingCredits = await getUserCredits(userId, req);
    if (remainingCredits < requiredCredits) {
      return res.status(403).json({
        error: "OUT_OF_CREDITS",
        message: `You need ${requiredCredits} study credits to create a Master Quiz Room (${countNum} questions), but you only have ${remainingCredits} credits.`,
        requiredCredits,
        creditsRemaining: remainingCredits
      });
    }
  }

  let finalScheduledISO: string | undefined = undefined;

  if (roomType === "scheduled") {
    let parsed: any = null;

    if (scheduledStartTime) {
      const d = new Date(scheduledStartTime);
      if (!isNaN(d.getTime())) {
        const schedMs = d.getTime();
        const nowMs = Date.now();
        const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
        if (schedMs <= nowMs) {
          return res.status(400).json({ error: "Scheduled start time must be in the future." });
        }
        if (schedMs > nowMs + tenDaysMs) {
          return res.status(400).json({ error: "Rooms cannot be scheduled more than 10 days in advance." });
        }
        finalScheduledISO = d.toISOString();
      } else {
        const datePart = String(scheduledStartTime).includes('T') ? String(scheduledStartTime).split('T')[0] : String(scheduledStartTime).split(' ')[0];
        const timePart = String(scheduledStartTime).includes('T') ? String(scheduledStartTime).split('T')[1] : (String(scheduledStartTime).split(' ').slice(1).join(' ') || '12:00');
        parsed = parseScheduledDateTimeServer(datePart, timePart);
      }
    } else if (scheduledDate && scheduledTime) {
      parsed = parseScheduledDateTimeServer(scheduledDate, scheduledTime);
    } else {
      return res.status(400).json({ error: "Please specify both date and start time for the scheduled room." });
    }

    if (!finalScheduledISO) {
      if (parsed && parsed.isValid) {
        finalScheduledISO = parsed.isoString;
      } else {
        return res.status(400).json({ error: parsed?.error || "Please specify both date and start time for the scheduled room." });
      }
    }
  }

  const notesTextArr: string[] = [];
  const titlesArr: string[] = [];

  for (const nId of resolvedNoteIds) {
    const note = await getAuthoritativeSavedNote(userId, nId, {});
    if (note && note.notesText && note.notesText.trim().length > 50) {
      notesTextArr.push(`--- STUDY NOTE: ${note.title} ---\n${note.notesText}`);
      titlesArr.push(note.title);
    }
  }

  if (notesTextArr.length < 2) {
    return res.status(400).json({ error: "Minimum 2 valid Study Notes required to create room." });
  }

  const rawCombined = notesTextArr.join("\n\n");
  const MAX_COMBINED_CHARS = 40000;
  const combinedContent = rawCombined.length > MAX_COMBINED_CHARS
    ? rawCombined.slice(0, MAX_COMBINED_CHARS) + "\n\n[Content truncated to prevent model overload]"
    : rawCombined;

  let questions: any[] = [];
  try {
    const aiPrompt = `${UNIVERSAL_QUIZ_QUALITY_PROMPT}

Generate exactly ${countNum} high-quality Multiple Choice Questions (MCQs) covering the provided study notes.
Format as JSON array with id, question, options (4), correctAnswer, explanation, topic.

SOURCE:
${combinedContent}
`;
    const genRes = await generateWithProviderFallback({
      feature: "quiz",
      prompt: aiPrompt
    });
    questions = genRes.data || [];
    if (!Array.isArray(questions) && typeof questions === 'object' && questions !== null) {
      const objAny = questions as any;
      if (Array.isArray(objAny.questions)) questions = objAny.questions;
      else if (Array.isArray(objAny.mcqs)) questions = objAny.mcqs;
    }
  } catch (err) {
    console.warn("Room question generation fallback:", err);
  }

  const sanitizedQuestions = sanitizeAndEnforceMcqs(questions, countNum, titlesArr);

  let code = generateRoomCode();
  while (masterQuizRooms[code]) {
    code = generateRoomCode();
  }

  const roomState: MasterQuizRoomState = {
    code,
    hostUserId: userId,
    hostName,
    title: title || `${hostName}'s Master Quiz Challenge`,
    roomType,
    questionCount: countNum,
    noteIds: resolvedNoteIds,
    sourceNoteTitles: titlesArr,
    scheduledStartTime: finalScheduledISO,
    status: 'WAITING',
    questions: sanitizedQuestions,
    participantQuestionSets: {},
    participants: [
      {
        userId,
        displayName: hostName,
        joinedAt: new Date().toISOString(),
        status: 'JOINED'
      }
    ],
    createdAt: new Date().toISOString()
  };

  masterQuizRooms[code] = roomState;
  persistMasterQuizRoom(roomState).catch(e => console.warn("Error persisting room:", e));
  persistMasterQuizParticipant(code, roomState.participants[0]).catch(e => console.warn("Error persisting host participant:", e));
  await persistMasterQuizQuestionSet({
    ownerId: userId,
    roomCode: code,
    quizMode: roomType === 'scheduled' ? 'scheduled_room' : 'instant_room',
    questions: sanitizedQuestions,
    questionCount: countNum,
    sourceNoteIds: resolvedNoteIds
  });

  if (handleCreditDeductionOnSuccess) {
    await handleCreditDeductionOnSuccess(
      userId,
      code,
      "master_quiz_room",
      `Master Quiz Room (${roomState.title})`,
      req,
      requiredCredits
    );
  }

  let finalCredits = 0;
  if (getUserCredits) {
    finalCredits = await getUserCredits(userId, req);
  }

  return res.json({
    success: true,
    creditsRemaining: finalCredits,
    room: {
      ...roomState,
      questions: undefined,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${code}`
    }
  });
});

// 3. Join Room
app.post("/api/master-quiz/rooms/join", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const { roomCode, displayName } = req.body;
  if (!roomCode) {
    return res.status(400).json({ error: "Room code is required." });
  }

  const upperCode = roomCode.toUpperCase();
  let room = masterQuizRooms[upperCode];

  if (!room) {
    const savedRoom = serverDb.getMasterQuizRooms().find(r => r.roomCode === upperCode);
    if (savedRoom) {
      const savedParts = serverDb.getMasterQuizParticipants().filter(p => p.roomCode === upperCode);
      room = {
        code: savedRoom.roomCode,
        hostUserId: savedRoom.hostUserId,
        hostName: savedRoom.hostName,
        title: savedRoom.title,
        roomType: savedRoom.roomType,
        questionCount: savedRoom.questionCount,
        noteIds: savedRoom.noteIds || [],
        sourceNoteTitles: savedRoom.sourceNoteTitles || [],
        scheduledStartTime: savedRoom.scheduledStartTime,
        status: savedRoom.status,
        questions: [],
        participantQuestionSets: {},
        participants: savedParts.map(p => ({
          userId: p.userId,
          displayName: p.displayName,
          joinedAt: p.joinedAt,
          status: p.status as any
        })),
        createdAt: savedRoom.createdAt,
        startedAt: savedRoom.startedAt,
        completedAt: savedRoom.completedAt
      };
      masterQuizRooms[upperCode] = room;
    }
  }

  if (!room) {
    return res.status(404).json({ error: "Master Quiz room not found or code expired." });
  }

  if (room.status === 'EXPIRED') {
    return res.status(400).json({ error: "This room has expired." });
  }

  if ((!room.questions || room.questions.length === 0) && room.code) {
    const savedQs = await getAuthoritativeQuestionSet(room.code);
    if (savedQs && savedQs.length > 0) {
      room.questions = savedQs;
    }
  }

  const cleanName = displayName?.trim() || "Student";
  const existingPart = room.participants.find(p => p.userId === userId);
  const MAX_MASTER_QUIZ_PARTICIPANTS = 10;

  if (!existingPart) {
    if (room.participants.length >= MAX_MASTER_QUIZ_PARTICIPANTS) {
      return res.status(400).json({ error: `This Master Quiz room is full (maximum ${MAX_MASTER_QUIZ_PARTICIPANTS} participants allowed).` });
    }
    room.participants.push({
      userId,
      displayName: cleanName,
      joinedAt: new Date().toISOString(),
      status: 'JOINED'
    });
  } else {
    existingPart.displayName = cleanName;
  }

  const joinedPart = existingPart || room.participants[room.participants.length - 1];
  persistMasterQuizParticipant(room.code, joinedPart).catch(e => console.warn("Error persisting participant:", e));
  persistMasterQuizRoom(room).catch(e => console.warn("Error updating room:", e));

  const participantQuestions = room.status === 'IN_PROGRESS' 
    ? getOrCreateParticipantQuestions(room, userId)
    : undefined;

  return res.json({
    success: true,
    room: {
      ...room,
      questions: participantQuestions,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${room.code}`
    }
  });
});

// 4. Fetch Created Rooms (Persistent Master Quiz History - Only rooms hosted by current user)
app.get("/api/master-quiz/rooms/created", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

  const roomMap = new Map<string, any>();

  // 1. Load from local ServerStore
  serverDb.getMasterQuizRooms().forEach(r => {
    if (r.hostUserId === userId) {
      roomMap.set(r.roomCode, {
        code: r.roomCode,
        title: r.title,
        roomType: r.roomType,
        questionCount: r.questionCount,
        hostUserId: r.hostUserId,
        hostName: r.hostName,
        scheduledStartTime: r.scheduledStartTime,
        status: r.status,
        createdAt: r.createdAt,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
        sourceNoteTitles: r.sourceNoteTitles || [],
        participantCount: 1
      });
    }
  });

  // 2. Load from Supabase if available
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: sbRooms } = await client.from("master_quiz_rooms").select("*").eq("host_user_id", userId);
      if (sbRooms && Array.isArray(sbRooms)) {
        sbRooms.forEach((sr: any) => {
          if (!roomMap.has(sr.room_code)) {
            roomMap.set(sr.room_code, {
              code: sr.room_code,
              title: sr.title,
              roomType: sr.room_type,
              questionCount: sr.question_count,
              hostUserId: sr.host_user_id,
              hostName: sr.host_name,
              scheduledStartTime: sr.scheduled_start_at,
              status: sr.status,
              createdAt: sr.created_at,
              startedAt: sr.started_at,
              completedAt: sr.completed_at,
              sourceNoteTitles: sr.source_note_titles || [],
              participantCount: 1
            });
          }
        });
      }
    } catch (e) {}
  }

  // 3. Merge live in-memory room state (newest active state)
  Object.values(masterQuizRooms).forEach(liveRoom => {
    if (liveRoom.hostUserId === userId) {
      const existing = roomMap.get(liveRoom.code) || {};
      roomMap.set(liveRoom.code, {
        ...existing,
        code: liveRoom.code,
        title: liveRoom.title,
        roomType: liveRoom.roomType,
        questionCount: liveRoom.questionCount,
        hostUserId: liveRoom.hostUserId,
        hostName: liveRoom.hostName,
        scheduledStartTime: liveRoom.scheduledStartTime,
        status: liveRoom.status,
        createdAt: liveRoom.createdAt,
        startedAt: liveRoom.startedAt,
        completedAt: liveRoom.completedAt,
        sourceNoteTitles: liveRoom.sourceNoteTitles || [],
        participantCount: liveRoom.participants ? liveRoom.participants.length : 1
      });
    }
  });

  // 4. Update participant count from persistent participant records
  const allParts = serverDb.getMasterQuizParticipants();
  roomMap.forEach((room, code) => {
    if (masterQuizRooms[code]?.participants) {
      room.participantCount = masterQuizRooms[code].participants.length;
    } else {
      const pCount = allParts.filter(p => p.roomCode === code).length;
      if (pCount > room.participantCount) {
        room.participantCount = pCount;
      }
    }
  });

  // 5. Convert to array, compute status, search and filter
  let rooms = Array.from(roomMap.values()).map(r => {
    const computedStatus = computeAuthoritativeRoomStatus(r);
    return {
      ...r,
      computedStatus,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${r.code}`
    };
  });

  if (search) {
    rooms = rooms.filter(r => 
      r.title.toLowerCase().includes(search) || 
      r.code.toLowerCase().includes(search)
    );
  }

  if (statusFilter && statusFilter !== 'All') {
    rooms = rooms.filter(r => r.computedStatus.toLowerCase() === statusFilter.toLowerCase());
  }

  // Sort newest first
  rooms.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalCount = rooms.length;
  const paginated = rooms.slice((page - 1) * limit, page * limit);

  return res.json({
    success: true,
    rooms: paginated,
    totalCount,
    page,
    limit
  });
});

// 5. Fetch Joined Rooms (Persistent Master Quiz History - Rooms joined by current user, excluding rooms hosted by self)
app.get("/api/master-quiz/rooms/joined", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 20));

  // Find all roomCodes joined by this user
  const joinedCodesMap = new Map<string, { joinedAt: string }>();

  // In-memory
  Object.values(masterQuizRooms).forEach(r => {
    if (r.hostUserId !== userId) {
      const part = r.participants?.find(p => p.userId === userId);
      if (part) {
        joinedCodesMap.set(r.code, { joinedAt: part.joinedAt });
      }
    }
  });

  // serverDb participants
  serverDb.getMasterQuizParticipants().forEach(p => {
    if (p.userId === userId) {
      if (!joinedCodesMap.has(p.roomCode)) {
        joinedCodesMap.set(p.roomCode, { joinedAt: p.joinedAt });
      }
    }
  });

  // Supabase participants if available
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const { data: sbParts } = await client.from("master_quiz_participants").select("*").eq("user_id", userId);
      if (sbParts && Array.isArray(sbParts)) {
        sbParts.forEach((sp: any) => {
          if (!joinedCodesMap.has(sp.room_code)) {
            joinedCodesMap.set(sp.room_code, { joinedAt: sp.joined_at });
          }
        });
      }
    } catch (e) {}
  }

  // Resolve room metadata for each joined room code (strictly excluding rooms hosted by current user)
  const roomMap = new Map<string, any>();

  // serverDb rooms
  const allDbRooms = serverDb.getMasterQuizRooms();
  allDbRooms.forEach(r => {
    if (joinedCodesMap.has(r.roomCode) && r.hostUserId !== userId) {
      const joinedInfo = joinedCodesMap.get(r.roomCode)!;
      roomMap.set(r.roomCode, {
        code: r.roomCode,
        title: r.title,
        roomType: r.roomType,
        questionCount: r.questionCount,
        hostUserId: r.hostUserId,
        hostName: r.hostName,
        scheduledStartTime: r.scheduledStartTime,
        status: r.status,
        createdAt: r.createdAt,
        joinedAt: joinedInfo.joinedAt,
        startedAt: r.startedAt,
        completedAt: r.completedAt,
        sourceNoteTitles: r.sourceNoteTitles || [],
        participantCount: 1
      });
    }
  });

  // Supabase rooms
  if (USE_SUPABASE) {
    try {
      const client = supabaseAdmin || supabase;
      const codes = Array.from(joinedCodesMap.keys());
      if (codes.length > 0) {
        const { data: sbRooms } = await client.from("master_quiz_rooms").select("*").in("room_code", codes);
        if (sbRooms && Array.isArray(sbRooms)) {
          sbRooms.forEach((sr: any) => {
            if (sr.host_user_id !== userId && !roomMap.has(sr.room_code)) {
              const joinedInfo = joinedCodesMap.get(sr.room_code)!;
              roomMap.set(sr.room_code, {
                code: sr.room_code,
                title: sr.title,
                roomType: sr.room_type,
                questionCount: sr.question_count,
                hostUserId: sr.host_user_id,
                hostName: sr.host_name,
                scheduledStartTime: sr.scheduled_start_at,
                status: sr.status,
                createdAt: sr.created_at,
                joinedAt: joinedInfo.joinedAt,
                startedAt: sr.started_at,
                completedAt: sr.completed_at,
                sourceNoteTitles: sr.source_note_titles || [],
                participantCount: 1
              });
            }
          });
        }
      }
    } catch (e) {}
  }

  // In-memory rooms
  Object.values(masterQuizRooms).forEach(liveRoom => {
    if (joinedCodesMap.has(liveRoom.code) && liveRoom.hostUserId !== userId) {
      const joinedInfo = joinedCodesMap.get(liveRoom.code)!;
      roomMap.set(liveRoom.code, {
        code: liveRoom.code,
        title: liveRoom.title,
        roomType: liveRoom.roomType,
        questionCount: liveRoom.questionCount,
        hostUserId: liveRoom.hostUserId,
        hostName: liveRoom.hostName,
        scheduledStartTime: liveRoom.scheduledStartTime,
        status: liveRoom.status,
        createdAt: liveRoom.createdAt,
        joinedAt: joinedInfo.joinedAt,
        startedAt: liveRoom.startedAt,
        completedAt: liveRoom.completedAt,
        sourceNoteTitles: liveRoom.sourceNoteTitles || [],
        participantCount: liveRoom.participants ? liveRoom.participants.length : 1
      });
    }
  });

  // Update participant count
  const allParts = serverDb.getMasterQuizParticipants();
  roomMap.forEach((room, code) => {
    if (masterQuizRooms[code]?.participants) {
      room.participantCount = masterQuizRooms[code].participants.length;
    } else {
      const pCount = allParts.filter(p => p.roomCode === code).length;
      if (pCount > room.participantCount) {
        room.participantCount = pCount;
      }
    }
  });

  let rooms = Array.from(roomMap.values()).map(r => {
    const computedStatus = computeAuthoritativeRoomStatus(r);
    return {
      ...r,
      computedStatus,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${r.code}`
    };
  });

  if (search) {
    rooms = rooms.filter(r => 
      r.title.toLowerCase().includes(search) || 
      r.code.toLowerCase().includes(search)
    );
  }

  if (statusFilter && statusFilter !== 'All') {
    rooms = rooms.filter(r => r.computedStatus.toLowerCase() === statusFilter.toLowerCase());
  }

  // Sort newest joined first
  rooms.sort((a, b) => new Date(b.joinedAt || b.createdAt).getTime() - new Date(a.joinedAt || a.createdAt).getTime());

  const totalCount = rooms.length;
  const paginated = rooms.slice((page - 1) * limit, page * limit);

  return res.json({
    success: true,
    rooms: paginated,
    totalCount,
    page,
    limit
  });
});

// 6. Fetch Room Details (Permitted Room Metadata & Participant List - Safe privacy metadata only)
app.get("/api/master-quiz/rooms/:roomCode/details", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const code = req.params.roomCode.toUpperCase();
  let room = masterQuizRooms[code];

  if (!room) {
    const savedRoom = serverDb.getMasterQuizRooms().find(r => r.roomCode === code);
    if (savedRoom) {
      const savedParts = serverDb.getMasterQuizParticipants().filter(p => p.roomCode === code);
      room = {
        code: savedRoom.roomCode,
        hostUserId: savedRoom.hostUserId,
        hostName: savedRoom.hostName,
        title: savedRoom.title,
        roomType: savedRoom.roomType,
        questionCount: savedRoom.questionCount,
        noteIds: savedRoom.noteIds || [],
        sourceNoteTitles: savedRoom.sourceNoteTitles || [],
        scheduledStartTime: savedRoom.scheduledStartTime,
        status: savedRoom.status,
        questions: [],
        participantQuestionSets: {},
        participants: savedParts.map(p => ({
          userId: p.userId,
          displayName: p.displayName,
          joinedAt: p.joinedAt,
          status: p.status as any
        })),
        createdAt: savedRoom.createdAt,
        startedAt: savedRoom.startedAt,
        completedAt: savedRoom.completedAt
      };
    }
  }

  if (!room) {
    return res.status(404).json({ error: "Master Quiz room not found or code expired." });
  }

  const isHost = room.hostUserId === userId;
  const isParticipant = room.participants?.some(p => p.userId === userId);
  if (!isHost && !isParticipant) {
    return res.status(403).json({ error: "Access denied. You are neither the host nor a participant of this room." });
  }

  const computedStatus = computeAuthoritativeRoomStatus(room);

  // Return safe participant metadata only (Strictly NO answers, NO scores, NO performance metrics)
  const safeParticipants = (room.participants || []).map(p => ({
    displayName: p.displayName,
    joinedAt: p.joinedAt,
    status: p.status
  }));

  return res.json({
    success: true,
    room: {
      code: room.code,
      title: room.title,
      roomType: room.roomType,
      questionCount: room.questionCount,
      hostUserId: room.hostUserId,
      hostName: room.hostName,
      scheduledStartTime: room.scheduledStartTime,
      status: room.status,
      computedStatus,
      participantCount: room.participants ? room.participants.length : 1,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      completedAt: room.completedAt,
      sourceNoteTitles: room.sourceNoteTitles || [],
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${room.code}`
    },
    participants: safeParticipants
  });
});

// 7. Get Room State
app.get("/api/master-quiz/rooms/:roomCode", async (req: any, res: any) => {
  const code = req.params.roomCode.toUpperCase();
  let room = masterQuizRooms[code];

  if (!room) {
    const savedRoom = serverDb.getMasterQuizRooms().find(r => r.roomCode === code);
    if (savedRoom) {
      const savedParts = serverDb.getMasterQuizParticipants().filter(p => p.roomCode === code);
      room = {
        code: savedRoom.roomCode,
        hostUserId: savedRoom.hostUserId,
        hostName: savedRoom.hostName,
        title: savedRoom.title,
        roomType: savedRoom.roomType,
        questionCount: savedRoom.questionCount,
        noteIds: savedRoom.noteIds || [],
        sourceNoteTitles: savedRoom.sourceNoteTitles || [],
        scheduledStartTime: savedRoom.scheduledStartTime,
        status: savedRoom.status,
        questions: [],
        participantQuestionSets: {},
        participants: savedParts.map(p => ({
          userId: p.userId,
          displayName: p.displayName,
          joinedAt: p.joinedAt,
          status: p.status as any
        })),
        createdAt: savedRoom.createdAt,
        startedAt: savedRoom.startedAt,
        completedAt: savedRoom.completedAt
      };
      masterQuizRooms[code] = room;
    }
  }

  if (!room) {
    return res.status(404).json({ error: "Master Quiz room not found or code expired." });
  }

  if ((!room.questions || room.questions.length === 0) && room.code) {
    const savedQs = await getAuthoritativeQuestionSet(room.code);
    if (savedQs && savedQs.length > 0) {
      room.questions = savedQs;
    }
  }

  let userId = await getAuthUserId(req);

  let participantQuestions = undefined;
  if (room.status === 'IN_PROGRESS' && userId) {
    participantQuestions = getOrCreateParticipantQuestions(room, userId);
  }

  return res.json({
    room: {
      code: room.code,
      hostUserId: room.hostUserId,
      hostName: room.hostName,
      title: room.title,
      roomType: room.roomType,
      questionCount: room.questionCount,
      scheduledStartTime: room.scheduledStartTime,
      status: room.status,
      participants: room.participants,
      createdAt: room.createdAt,
      startedAt: room.startedAt,
      completedAt: room.completedAt,
      questions: participantQuestions,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${room.code}`
    }
  });
});

// 5. Host Starts Room
app.post("/api/master-quiz/rooms/:roomCode/start", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);

  const code = req.params.roomCode.toUpperCase();
  const room = masterQuizRooms[code];
  if (!room) return res.status(404).json({ error: "Room not found" });

  if (room.hostUserId !== userId) {
    return res.status(403).json({ error: "Only the room host can start the quiz." });
  }

  if ((!room.questions || room.questions.length === 0) && room.code) {
    const savedQs = await getAuthoritativeQuestionSet(room.code);
    if (savedQs && savedQs.length > 0) {
      room.questions = savedQs;
    }
  }

  room.status = 'IN_PROGRESS';
  room.startedAt = new Date().toISOString();
  persistMasterQuizRoom(room).catch(e => console.warn("Error persisting room start:", e));

  const hostQuestions = getOrCreateParticipantQuestions(room, userId);

  return res.json({
    success: true,
    room: {
      ...room,
      questions: hostQuestions,
      joiningUrl: `${req.protocol}://${req.get('host')}?room=${room.code}`
    }
  });
});

// System Cron Endpoint: 15-Day Expired Question Sets Cleanup
app.post("/api/master-quiz/cron/clean-expired-question-sets", async (req: any, res: any) => {
  try {
    const deletedCount = await cleanExpiredMasterQuizQuestionSets();
    return res.json({
      success: true,
      deletedCount,
      message: `System cleanup completed: ${deletedCount} expired question set(s) removed.`
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Failed to clean expired question sets." });
  }
});

// 6. Submit Quiz (Server-side score calculation with accurate option remapping)
app.post("/api/master-quiz/rooms/:roomCode/submit", async (req: any, res: any) => {
  let userId = await getAuthUserId(req);
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  const userObj = serverDb.getUsers().find((u: any) => u.id === userId);
  const displayName = userObj?.name || userObj?.email?.split("@")[0] || "Student";

  const code = req.params.roomCode.toUpperCase();
  const { answers = {}, completionTimeSeconds = 0, questionsPayload } = req.body;

  let participantSet: ParticipantQuestionSet | undefined;
  let isRoomMode = false;

  if (code !== 'INDIVIDUAL' && masterQuizRooms[code]) {
    participantSet = masterQuizRooms[code].participantQuestionSets?.[userId];
    isRoomMode = true;
  } else {
    participantSet = masterQuizIndividualSessions[userId] || masterQuizIndividualSessions[code];
  }

  let questionsToIterate: any[] = [];
  if (participantSet && participantSet.questions.length > 0) {
    questionsToIterate = participantSet.questions;
  } else if (code !== 'INDIVIDUAL' && masterQuizRooms[code]) {
    questionsToIterate = masterQuizRooms[code].questions || [];
  } else if (questionsPayload && Array.isArray(questionsPayload)) {
    questionsToIterate = questionsPayload;
  }

  if (!questionsToIterate || questionsToIterate.length === 0) {
    return res.status(400).json({ error: "No question set found for evaluation." });
  }

  let correctCount = 0;
  let incorrectCount = 0;

  const topicMap: Record<string, { correct: number; total: number }> = {};
  const questionReview: any[] = [];

  questionsToIterate.forEach((q) => {
    const evalInfo = participantSet?.evaluationMap?.[q.id];
    const topic = evalInfo?.topic || q.topic || "General Assessment";
    if (!topicMap[topic]) topicMap[topic] = { correct: 0, total: 0 };
    topicMap[topic].total += 1;

    const userAns = answers[q.id] ? String(answers[q.id]).trim() : '';
    let isCorrect = false;
    let canonicalCorrect = '';
    let explanation = '';
    let optionsForReview: string[] = [];

    if (evalInfo) {
      canonicalCorrect = evalInfo.canonicalCorrectText;
      explanation = evalInfo.explanation;
      optionsForReview = evalInfo.options;

      if (userAns) {
        const matchText = userAns.toLowerCase() === evalInfo.canonicalCorrectText.toLowerCase();
        const matchLetter = userAns.toUpperCase() === evalInfo.correctOptionLetter ||
                            userAns.toUpperCase() === `OPTION ${evalInfo.correctOptionLetter}`;
        isCorrect = matchText || matchLetter;
      }
    } else {
      canonicalCorrect = String(q.correctAnswer || (q.options ? q.options[0] : '')).trim();
      explanation = q.explanation || "Correct answer from study notes.";
      optionsForReview = q.options || [];

      if (userAns && canonicalCorrect) {
        isCorrect = userAns.toLowerCase() === canonicalCorrect.toLowerCase();
      }
    }

    if (isCorrect) {
      correctCount += 1;
      topicMap[topic].correct += 1;
    } else {
      incorrectCount += 1;
    }

    questionReview.push({
      questionId: q.id,
      question: q.question || evalInfo?.questionText,
      options: optionsForReview,
      userAnswer: userAns || "Unanswered",
      correctAnswer: canonicalCorrect,
      isCorrect: !!isCorrect,
      explanation,
      topic
    });
  });

  const totalQuestions = questionsToIterate.length;
  const score = correctCount * 10;
  const accuracy = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const topicPerformance = Object.keys(topicMap).map((t) => ({
    topic: t,
    correct: topicMap[t].correct,
    total: topicMap[t].total,
    percentage: Math.round((topicMap[t].correct / topicMap[t].total) * 100)
  }));

  const weakTopics = topicPerformance.filter((tp) => tp.percentage < 60).map((tp) => tp.topic);

  if (isRoomMode && masterQuizRooms[code]) {
    const room = masterQuizRooms[code];
    let part = room.participants.find(p => p.userId === userId);
    if (!part) {
      part = { userId, displayName, joinedAt: new Date().toISOString(), status: 'SUBMITTED' };
      room.participants.push(part);
    }

    part.status = 'SUBMITTED';
    part.score = score;
    part.correctCount = correctCount;
    part.incorrectCount = incorrectCount;
    part.accuracy = accuracy;
    part.completionTimeSeconds = completionTimeSeconds;
    part.submittedAt = new Date().toISOString();
    part.answers = answers;

    const allSubmitted = room.participants.length > 0 && room.participants.every(p => p.status === 'SUBMITTED');
    if (allSubmitted) {
      room.status = 'COMPLETED';
      room.completedAt = new Date().toISOString();
    }

    persistMasterQuizParticipant(code, {
      userId,
      displayName,
      joinedAt: part.joinedAt,
      status: 'SUBMITTED'
    }).catch(e => console.warn("Error updating participant submission:", e));

    persistMasterQuizRoom(room).catch(e => console.warn("Error persisting room submission status:", e));
  }

  const resultPayload = {
    userId,
    displayName,
    roomCode: isRoomMode ? code : undefined,
    totalQuestions,
    score,
    correctCount,
    incorrectCount,
    accuracy,
    completionTimeSeconds,
    submittedAt: new Date().toISOString(),
    topicPerformance,
    weakTopics,
    questionReview
  };

  return res.json({
    success: true,
    result: resultPayload
  });
});

// 7. Get Room Leaderboard
app.get("/api/master-quiz/rooms/:roomCode/leaderboard", async (req: any, res: any) => {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const code = req.params.roomCode.toUpperCase();
  const room = masterQuizRooms[code];
  if (!room) return res.status(404).json({ error: "Room not found" });

  const userUuid = toUuid(userId);
  const isHostOrParticipant =
    room.hostUserId === userId ||
    room.hostUserId === userUuid ||
    room.participants.some(p => p.userId === userId || p.userId === userUuid);
  if (!isHostOrParticipant) {
    return res.status(403).json({ error: "Access denied. Only room participants can view this leaderboard." });
  }

  const submittedParts = room.participants
    .filter(p => p.status === 'SUBMITTED' && typeof p.score === 'number')
    .sort((a, b) => {
      if ((b.score || 0) !== (a.score || 0)) {
        return (b.score || 0) - (a.score || 0);
      }
      return (a.completionTimeSeconds || 0) - (b.completionTimeSeconds || 0);
    });

  const leaderboard = submittedParts.map((p, idx) => ({
    rank: idx + 1,
    isCurrentUser: p.userId === userId || p.userId === userUuid,
    displayName: p.displayName,
    score: p.score || 0,
    correctCount: p.correctCount || 0,
    incorrectCount: p.incorrectCount || 0,
    accuracy: p.accuracy || 0,
    completionTimeSeconds: p.completionTimeSeconds || 0,
    submittedAt: p.submittedAt || new Date().toISOString()
  }));

  return res.json({ leaderboard });
});

}
