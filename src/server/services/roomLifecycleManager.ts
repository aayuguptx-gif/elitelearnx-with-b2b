import { RoomServiceClient } from "livekit-server-sdk";

const GLOBAL_TIMERS_KEY = "__elite_lifecycle_timers__";

function getTimerRegistry(): Map<string, NodeJS.Timeout> {
  const g = globalThis as any;
  if (!g[GLOBAL_TIMERS_KEY]) {
    g[GLOBAL_TIMERS_KEY] = new Map<string, NodeJS.Timeout>();
  }
  return g[GLOBAL_TIMERS_KEY];
}

/**
 * Registers a named background interval, clearing any prior handle with the same name
 * so HMR / re-initialization never leaks duplicate zombie timers.
 */
export function registerLifecycleTimer(
  name: string,
  intervalMs: number,
  fn: () => void | Promise<void>
): NodeJS.Timeout {
  const registry = getTimerRegistry();
  const existing = registry.get(name);
  if (existing) {
    clearInterval(existing);
  }
  let running = false;
  const handle = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      await fn();
    } catch (err) {
      console.warn(`[LIFECYCLE_TIMER:${name}] Error:`, err);
    } finally {
      running = false;
    }
  }, intervalMs);
  handle.unref();
  registry.set(name, handle);
  return handle;
}

export function stopAllLifecycleTimers(): number {
  const registry = getTimerRegistry();
  let stopped = 0;
  for (const [, handle] of registry.entries()) {
    clearInterval(handle);
    stopped++;
  }
  registry.clear();
  return stopped;
}

export function getActiveLifecycleTimerNames(): string[] {
  return Array.from(getTimerRegistry().keys());
}

export interface ReapableQuizRoom {
  status: string;
  roomType?: string;
  scheduledStartTime?: string;
  createdAt?: string;
  completedAt?: string;
  participants?: unknown[];
}

export interface ReapableIndividualSession {
  createdAt?: string;
}

export interface RoomReapSummary {
  reapedRooms: string[];
  reapedIndividualSessions: string[];
}

const EMPTY_WAITING_ROOM_TTL_MS = 45 * 60 * 1000; // 45 minutes
const COMPLETED_EMPTY_ROOM_TTL_MS = 30 * 60 * 1000; // 30 minutes
const HARD_ROOM_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const INDIVIDUAL_SESSION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export function reapStaleMasterQuizState(
  rooms: Record<string, ReapableQuizRoom>,
  individualSessions: Record<string, ReapableIndividualSession>,
  nowMs = Date.now()
): RoomReapSummary {
  const reapedRooms: string[] = [];
  const reapedIndividualSessions: string[] = [];

  for (const [code, room] of Object.entries(rooms)) {
    const createdMs = Date.parse(room.createdAt || "") || 0;
    const completedMs = Date.parse(room.completedAt || "") || createdMs;
    const participantCount = Array.isArray(room.participants) ? room.participants.length : 0;

    // 1. Hard TTL (>12 hours old)
    if (createdMs > 0 && nowMs - createdMs >= HARD_ROOM_TTL_MS) {
      delete rooms[code];
      reapedRooms.push(code);
      continue;
    }

    // 2. Completed or Expired with 0 active participants after 30m grace
    if (
      (room.status === "COMPLETED" || room.status === "EXPIRED") &&
      participantCount === 0 &&
      completedMs > 0 &&
      nowMs - completedMs >= COMPLETED_EMPTY_ROOM_TTL_MS
    ) {
      delete rooms[code];
      reapedRooms.push(code);
      continue;
    }

    // 3. Empty waiting/created room idle >45m (skip upcoming scheduled rooms)
    const schedMs = room.scheduledStartTime ? Date.parse(room.scheduledStartTime) || 0 : 0;
    const isFutureScheduled = room.roomType === "scheduled" && schedMs > nowMs;
    if (
      !isFutureScheduled &&
      participantCount === 0 &&
      createdMs > 0 &&
      nowMs - createdMs >= EMPTY_WAITING_ROOM_TTL_MS
    ) {
      delete rooms[code];
      reapedRooms.push(code);
    }
  }

  for (const [sessionId, session] of Object.entries(individualSessions)) {
    const createdMs = Date.parse(session?.createdAt || "") || 0;
    if (createdMs > 0 && nowMs - createdMs >= INDIVIDUAL_SESSION_TTL_MS) {
      delete individualSessions[sessionId];
      reapedIndividualSessions.push(sessionId);
    }
  }

  return { reapedRooms, reapedIndividualSessions };
}

function getLiveKitRoomServiceClient(): RoomServiceClient | null {
  const rawUrl = process.env.LIVEKIT_URL || process.env.LIVEKIT_HOST || "";
  const apiKey = process.env.LIVEKIT_API_KEY || "";
  const apiSecret = process.env.LIVEKIT_API_SECRET || "";
  if (!rawUrl || !apiKey || !apiSecret) return null;

  const httpUrl = rawUrl
    .replace(/^wss:\/\//i, "https://")
    .replace(/^ws:\/\//i, "http://");
  return new RoomServiceClient(httpUrl, apiKey, apiSecret);
}

/**
 * Reaps empty LiveKit rooms older than `emptyMaxAgeSec` (default 15 minutes)
 * so abandoned voice sessions do not linger on the LiveKit server.
 */
export async function reapEmptyLiveKitRooms(emptyMaxAgeSec = 900): Promise<string[]> {
  const client = getLiveKitRoomServiceClient();
  if (!client) return [];

  const deleted: string[] = [];
  try {
    const rooms = await client.listRooms();
    const nowSec = Math.floor(Date.now() / 1000);
    for (const room of rooms) {
      const createdSec = Number(room.creationTime || 0);
      if (room.numParticipants === 0 && createdSec > 0 && nowSec - createdSec >= emptyMaxAgeSec) {
        try {
          await client.deleteRoom(room.name);
          deleted.push(room.name);
        } catch (delErr) {
          console.warn(`[LIVEKIT_REAPER] Failed deleting empty room ${room.name}:`, delErr);
        }
      }
    }
  } catch (err) {
    console.warn("[LIVEKIT_REAPER] Failed listing LiveKit rooms:", err);
  }
  return deleted;
}
