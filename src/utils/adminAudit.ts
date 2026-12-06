import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../lib/supabase';

export interface AdminAuditEntry {
  actorId: string;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  method: string;
  path: string;
  targetType?: string | null;
  targetId?: string | null;
  instituteId?: string | null;
  statusCode: number;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, any>;
}

export interface AdminAuditRecord {
  id: string;
  created_at: string;
  actor_id: string;
  actor_email: string | null;
  actor_role: string;
  action: string;
  method: string;
  path: string;
  target_type: string | null;
  target_id: string | null;
  institute_id: string | null;
  status_code: number;
  request_id: string | null;
  ip_address: string | null;
  user_agent: string | null;
  metadata: Record<string, any>;
}

export interface QueryAdminAuditLogsParams {
  limit?: number;
  offset?: number;
  search?: string;
  targetType?: string;
  method?: string;
  instituteId?: string;
}

export interface QueryAdminAuditLogsResult {
  logs: AdminAuditRecord[];
  total: number;
  limit: number;
  offset: number;
  source: 'supabase' | 'memory_fallback';
  migrationPending: boolean;
}

export interface RouteAuditMatch {
  audit: boolean;
  targetType: string;
  targetId?: string;
  instituteId?: string;
  action: string;
}

const SENSITIVE_KEY_PATTERN = /pass|secret|token|apikey|api_key|geminikey|key|authorization|cookie|credential|hash|base64|signature|smtppass|private/i;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_MEMORY_AUDIT_LOGS = 250;

const memoryAuditRingBuffer: AdminAuditRecord[] = [];
let migrationPendingFlag = false;
let migrationWarnedOnce = false;

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '').toUpperCase();
  const message = String(error.message || '');
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    /admin_audit_logs/i.test(message) && /(does not exist|not found|could not find)/i.test(message)
  );
}

/**
 * Recursively strips sensitive keys (passwords, API keys, tokens, secrets, base64 payloads)
 * and bounds depth, key count, array length, and string length before persisting metadata.
 */
export function sanitizeAuditMetadata(raw: any, depth = 0): Record<string, any> {
  if (depth === 0) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }
  }
  const cleanValue = (val: any, currentDepth: number): any => {
    if (val === null || val === undefined) return val;
    if (typeof val === 'boolean' || typeof val === 'number') {
      return Number.isFinite(val) || typeof val === 'boolean' ? val : null;
    }
    if (typeof val === 'string') {
      if (val.length > 240) {
        return `${val.slice(0, 240)}... [truncated:${val.length}]`;
      }
      return val;
    }
    if (currentDepth >= 4) {
      return '[MAX_DEPTH]';
    }
    if (Array.isArray(val)) {
      const sliced = val.slice(0, 20).map((item) => cleanValue(item, currentDepth + 1));
      if (val.length > 20) {
        sliced.push(`[+${val.length - 20} more]`);
      }
      return sliced;
    }
    if (typeof val === 'object') {
      const out: Record<string, any> = {};
      const entries = Object.entries(val).slice(0, 25);
      for (const [k, v] of entries) {
        if (SENSITIVE_KEY_PATTERN.test(k)) {
          out[k] = '[REDACTED]';
        } else {
          out[k] = cleanValue(v, currentDepth + 1);
        }
      }
      const totalKeys = Object.keys(val).length;
      if (totalKeys > 25) {
        out.__truncatedKeys = totalKeys - 25;
      }
      return out;
    }
    return String(val).slice(0, 120);
  };

  return cleanValue(raw, depth) as Record<string, any>;
}

/**
 * Determines whether a request route & method represents a sensitive admin, platform,
 * or institute configuration mutation that should be recorded in `admin_audit_logs`.
 */
export function shouldAuditRoute(method: string, rawPath: string): RouteAuditMatch {
  const upperMethod = String(method || 'GET').toUpperCase();
  if (!MUTATING_METHODS.has(upperMethod)) {
    return { audit: false, targetType: '', action: '' };
  }

  const path = String(rawPath || '').split('?')[0].replace(/\/+$/, '') || '/';

  // 1. Super Admin routes: /api/admin/*
  if (path.startsWith('/api/admin/')) {
    const subPath = path.slice('/api/admin/'.length);
    const segments = subPath.split('/').filter(Boolean);
    const segment0 = segments[0] || 'admin';
    let targetType = segment0;
    if (segment0 === 'users') targetType = 'users';
    else if (segment0 === 'content') targetType = 'content';
    else if (segment0 === 'plans') targetType = 'plans';
    else if (segment0 === 'coupons') targetType = 'coupons';
    else if (segment0 === 'rules') targetType = 'rules';
    else if (segment0 === 'config') targetType = 'config';
    else if (segment0 === 'cms') targetType = 'cms';
    else if (segment0 === 'settings') targetType = 'settings';
    else if (segment0 === 'gemini-keys') targetType = 'gemini-keys';
    else if (segment0 === 'emergency') targetType = 'emergency';

    const actionSlug = segments.join('.') || 'mutate';
    return {
      audit: true,
      targetType,
      action: `admin.${actionSlug}.${upperMethod.toLowerCase()}`,
    };
  }

  // 2. Platform B2B Super Admin routes: /api/platform/*
  if (path.startsWith('/api/platform/')) {
    const subPath = path.slice('/api/platform/'.length);
    const segments = subPath.split('/').filter(Boolean);
    let targetType = segments[0] || 'platform';
    let instituteId: string | undefined;
    let targetId: string | undefined;

    if (segments[0] === 'institutes') {
      targetType = 'institute';
      if (segments[1]) {
        instituteId = segments[1];
        targetId = segments[1];
      }
      if (segments[2] === 'members') {
        targetType = 'member';
        if (segments[3]) targetId = segments[3];
      } else if (segments[2] === 'wallet') {
        targetType = 'wallet';
      } else if (segments[2] === 'batches') {
        targetType = 'batch_settings';
        if (segments[3]) targetId = segments[3];
      }
    } else if (segments[0] === 'pricing-settings') {
      targetType = 'pricing';
    } else if (segments[0] === 'batch-settings') {
      targetType = 'batch_settings';
    } else if (segments[0] === 'sync-supabase') {
      targetType = 'sync';
    }

    const actionSuffix = segments
      .filter((seg, idx) => !(idx === 1 && instituteId && seg === instituteId) && !(idx === 3 && targetId && seg === targetId))
      .join('.');

    return {
      audit: true,
      targetType,
      targetId,
      instituteId,
      action: `platform.${actionSuffix || 'mutate'}.${upperMethod.toLowerCase()}`,
    };
  }

  // 3. Sensitive Institute Admin configuration/member/wallet/batch/exam mutations
  const instMatch = path.match(/^\/api\/institute\/([^/]+)\/(settings|notifications\/settings|members|wallet|batches|exams)(?:\/([^/]+))?/);
  if (instMatch) {
    const instituteId = decodeURIComponent(instMatch[1]);
    const section = instMatch[2].replace(/\//g, '.');
    const subTarget = instMatch[3] ? decodeURIComponent(instMatch[3]) : undefined;
    const targetType =
      section === 'notifications.settings'
        ? 'notification_settings'
        : section === 'settings'
        ? 'institute_settings'
        : section;

    return {
      audit: true,
      targetType,
      targetId: subTarget || instituteId,
      instituteId,
      action: `institute.${section}.${upperMethod.toLowerCase()}`,
    };
  }

  return { audit: false, targetType: '', action: '' };
}

function pushMemoryAudit(record: AdminAuditRecord) {
  memoryAuditRingBuffer.unshift(record);
  if (memoryAuditRingBuffer.length > MAX_MEMORY_AUDIT_LOGS) {
    memoryAuditRingBuffer.length = MAX_MEMORY_AUDIT_LOGS;
  }
}

/**
 * Records an admin/platform/institute audit entry to the in-memory ring buffer
 * and asynchronously persists it to Supabase `admin_audit_logs` via `supabaseAdmin`.
 */
export async function recordAdminAuditLog(entry: AdminAuditEntry): Promise<AdminAuditRecord> {
  const sanitizedMetadata = sanitizeAuditMetadata(entry.metadata || {});
  const record: AdminAuditRecord = {
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
    actor_id: String(entry.actorId || 'unknown'),
    actor_email: entry.actorEmail ? String(entry.actorEmail) : null,
    actor_role: String(entry.actorRole || 'super_admin'),
    action: String(entry.action || 'admin.action'),
    method: String(entry.method || 'POST').toUpperCase(),
    path: String(entry.path || '/'),
    target_type: entry.targetType ? String(entry.targetType) : null,
    target_id: entry.targetId ? String(entry.targetId) : null,
    institute_id: entry.instituteId ? String(entry.instituteId) : null,
    status_code: Number.isFinite(entry.statusCode) ? Math.floor(entry.statusCode) : 200,
    request_id: entry.requestId ? String(entry.requestId) : null,
    ip_address: entry.ipAddress ? String(entry.ipAddress).slice(0, 64) : null,
    user_agent: entry.userAgent ? String(entry.userAgent).slice(0, 200) : null,
    metadata: sanitizedMetadata,
  };

  pushMemoryAudit(record);

  console.info(
    `[ADMIN_AUDIT] reqId=${record.request_id || '-'} actor=${record.actor_email || record.actor_id} method=${record.method} path=${record.path} target=${record.target_type || '-'}:${record.target_id || '-'} status=${record.status_code}`
  );

  if (supabaseAdmin) {
    try {
      const { error } = await supabaseAdmin.from('admin_audit_logs').insert([
        {
          id: record.id,
          created_at: record.created_at,
          actor_id: record.actor_id,
          actor_email: record.actor_email,
          actor_role: record.actor_role,
          action: record.action,
          method: record.method,
          path: record.path,
          target_type: record.target_type,
          target_id: record.target_id,
          institute_id: record.institute_id,
          status_code: record.status_code,
          request_id: record.request_id,
          ip_address: record.ip_address,
          user_agent: record.user_agent,
          metadata: record.metadata,
        },
      ]);
      if (error) {
        if (isMissingTableError(error)) {
          migrationPendingFlag = true;
          if (!migrationWarnedOnce) {
            migrationWarnedOnce = true;
            console.warn(
              '[ADMIN_AUDIT] Supabase table public.admin_audit_logs not found yet. Using in-memory ring buffer until migration 20261207_admin_audit_logs.sql is applied.'
            );
          }
        } else {
          console.warn('[ADMIN_AUDIT] Supabase insert warning:', error.message || error);
        }
      } else {
        migrationPendingFlag = false;
      }
    } catch (err: any) {
      console.warn('[ADMIN_AUDIT] Unexpected insert error:', err?.message || err);
    }
  }

  return record;
}

function queryMemoryFallback(params: {
  limit: number;
  offset: number;
  search: string;
  targetType: string;
  method: string;
  instituteId: string;
  migrationPending: boolean;
}): QueryAdminAuditLogsResult {
  const q = params.search.toLowerCase();
  const filtered = memoryAuditRingBuffer.filter((row) => {
    if (params.method && row.method !== params.method) return false;
    if (params.targetType && row.target_type !== params.targetType) return false;
    if (params.instituteId && row.institute_id !== params.instituteId) return false;
    if (q) {
      const haystack = `${row.actor_email || ''} ${row.actor_id} ${row.action} ${row.path} ${row.target_type || ''} ${row.target_id || ''} ${row.request_id || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return {
    logs: filtered.slice(params.offset, params.offset + params.limit),
    total: filtered.length,
    limit: params.limit,
    offset: params.offset,
    source: 'memory_fallback',
    migrationPending: params.migrationPending,
  };
}

/**
 * Queries persisted audit logs from Supabase `admin_audit_logs` with safe filters and pagination,
 * falling back transparently to the in-memory ring buffer if Supabase or the migration is absent.
 */
export async function queryAdminAuditLogs(
  params: QueryAdminAuditLogsParams = {}
): Promise<QueryAdminAuditLogsResult> {
  const rawLimit = Number(params.limit);
  const limit = Number.isFinite(rawLimit) ? Math.min(200, Math.max(1, Math.floor(rawLimit))) : 50;
  const rawOffset = Number(params.offset);
  const offset = Number.isFinite(rawOffset) ? Math.max(0, Math.floor(rawOffset)) : 0;

  const method = typeof params.method === 'string' ? params.method.trim().toUpperCase() : '';
  const targetType = typeof params.targetType === 'string' ? params.targetType.trim() : '';
  const instituteId = typeof params.instituteId === 'string' ? params.instituteId.trim() : '';
  const search = typeof params.search === 'string' ? params.search.replace(/[%_,()]/g, ' ').trim().slice(0, 100) : '';

  if (!supabaseAdmin) {
    return queryMemoryFallback({
      limit,
      offset,
      search,
      targetType,
      method,
      instituteId,
      migrationPending: true,
    });
  }

  try {
    const buildBaseQuery = (withCount: boolean, headOnly = false) => {
      let query = supabaseAdmin!
        .from('admin_audit_logs')
        .select('*', withCount ? { count: 'exact', head: headOnly } : undefined);

      if (method && MUTATING_METHODS.has(method)) {
        query = query.eq('method', method);
      }
      if (targetType) {
        query = query.eq('target_type', targetType);
      }
      if (instituteId) {
        query = query.eq('institute_id', instituteId);
      }
      if (search) {
        const pattern = `%${search}%`;
        query = query.or(
          `actor_email.ilike.${pattern},action.ilike.${pattern},path.ilike.${pattern},target_id.ilike.${pattern},request_id.ilike.${pattern}`
        );
      }
      return query;
    };

    const { data, count, error } = await buildBaseQuery(true, false)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      if (error.code === 'PGRST103') {
        const { count: trueCount, error: countError } = await buildBaseQuery(true, true);
        if (!countError) {
          return {
            logs: [],
            total: typeof trueCount === 'number' ? trueCount : 0,
            limit,
            offset,
            source: 'supabase',
            migrationPending: false,
          };
        }
      }
      if (isMissingTableError(error)) {
        migrationPendingFlag = true;
        return queryMemoryFallback({
          limit,
          offset,
          search,
          targetType,
          method,
          instituteId,
          migrationPending: true,
        });
      }
      throw error;
    }

    migrationPendingFlag = false;
    return {
      logs: Array.isArray(data) ? (data as AdminAuditRecord[]) : [],
      total: typeof count === 'number' ? count : Array.isArray(data) ? data.length : 0,
      limit,
      offset,
      source: 'supabase',
      migrationPending: false,
    };
  } catch (err: any) {
    console.warn('[ADMIN_AUDIT] Query error, falling back to memory:', err?.message || err);
    return queryMemoryFallback({
      limit,
      offset,
      search,
      targetType,
      method,
      instituteId,
      migrationPending: migrationPendingFlag,
    });
  }
}

export interface AdminAuditMiddlewareDeps {
  getAuthUserId: (req: Request) => Promise<string | null>;
  resolveActorInfo: (
    userId: string
  ) => Promise<{ email?: string | null; role?: string | null } | null>;
}

/**
 * Express middleware that automatically records audit events after response completion
 * for admin, platform, and sensitive institute configuration mutations.
 */
export function createAdminAuditMiddleware(deps: AdminAuditMiddlewareDeps) {
  return function adminAuditMiddleware(req: Request, res: Response, next: NextFunction) {
    const match = shouldAuditRoute(req.method, req.originalUrl || req.path || '');
    if (!match.audit) {
      return next();
    }

    // Capture sanitized body snapshot early in case later handlers mutate req.body
    const bodySnapshot = sanitizeAuditMetadata(req.body || {});
    const reqPath = (req.originalUrl || req.path || '/').split('?')[0];
    const reqMethod = String(req.method || 'POST').toUpperCase();
    const requestId = (req as any).requestId || null;
    const ipAddress = req.ip || req.socket?.remoteAddress || null;
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null;

    res.on('finish', () => {
      if (res.statusCode === 401) {
        return;
      }

      void (async () => {
        try {
          const reqAny = req as any;
          let actorId: string | null = reqAny.adminUserId || null;
          let actorEmail: string | null = reqAny.adminEmail || null;
          let actorRole: string | null = reqAny.adminUserId ? 'super_admin' : null;

          if (!actorId) {
            actorId = await deps.getAuthUserId(req).catch(() => null);
          }
          if (!actorId) {
            return;
          }

          if (!actorEmail || !actorRole) {
            const resolved = await deps.resolveActorInfo(actorId).catch(() => null);
            if (resolved) {
              actorEmail = actorEmail || resolved.email || null;
              actorRole = actorRole || resolved.role || null;
            }
          }

          const targetId =
            match.targetId ||
            (typeof bodySnapshot.targetUserId === 'string'
              ? bodySnapshot.targetUserId
              : typeof bodySnapshot.userId === 'string'
              ? bodySnapshot.userId
              : typeof bodySnapshot.noteId === 'string'
              ? bodySnapshot.noteId
              : typeof bodySnapshot.id === 'string'
              ? bodySnapshot.id
              : undefined);

          await recordAdminAuditLog({
            actorId,
            actorEmail,
            actorRole: actorRole || (reqPath.startsWith('/api/institute/') ? 'institute_admin' : 'super_admin'),
            action: match.action,
            method: reqMethod,
            path: reqPath,
            targetType: match.targetType,
            targetId: targetId || null,
            instituteId: match.instituteId || null,
            statusCode: res.statusCode,
            requestId,
            ipAddress,
            userAgent,
            metadata: {
              ...bodySnapshot,
              ...(typeof bodySnapshot.action === 'string' ? { subAction: bodySnapshot.action } : {}),
            },
          });
        } catch (err: any) {
          console.warn('[ADMIN_AUDIT] Middleware record failure:', err?.message || err);
        }
      })();
    });

    next();
  };
}

export function _resetMemoryAuditLogsForTests() {
  memoryAuditRingBuffer.length = 0;
  migrationPendingFlag = false;
  migrationWarnedOnce = false;
}
