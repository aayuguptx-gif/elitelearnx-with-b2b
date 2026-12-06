import * as Sentry from '@sentry/node';
import { sanitizeAuditMetadata } from './adminAudit';

export interface ServerSentryContext {
  requestId?: string | null;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  userId?: string | null;
  extra?: Record<string, any>;
}

let sentryInitialized = false;

export function isSentryEnabled(): boolean {
  return Boolean(process.env.SENTRY_DSN && process.env.SENTRY_DSN.trim());
}

/**
 * Scrubs sensitive headers (authorization, cookie, API keys, PhonePe signatures)
 * and recursively redacts sensitive keys from request bodies and extra metadata.
 */
export function scrubServerSentryEvent(event: any): any {
  if (!event || typeof event !== 'object') return event;

  if (event.request && typeof event.request === 'object') {
    if (event.request.headers && typeof event.request.headers === 'object') {
      const scrubbedHeaders: Record<string, any> = {};
      for (const [k, v] of Object.entries(event.request.headers)) {
        if (/authorization|cookie|set-cookie|x-api-key|x-verify|x-secret|token/i.test(k)) {
          scrubbedHeaders[k] = '[REDACTED]';
        } else {
          scrubbedHeaders[k] = v;
        }
      }
      event.request.headers = scrubbedHeaders;
    }
    if (event.request.data && typeof event.request.data === 'object') {
      event.request.data = sanitizeAuditMetadata(event.request.data);
    }
  }

  if (event.extra && typeof event.extra === 'object') {
    event.extra = sanitizeAuditMetadata(event.extra);
  }

  if (event.user && typeof event.user === 'object') {
    // Strip email/IP PII if attached unexpectedly
    event.user = { id: event.user.id };
  }

  return event;
}

/**
 * Initializes backend Sentry error tracking if `SENTRY_DSN` is configured.
 * Safe and idempotent; becomes a no-op when `SENTRY_DSN` is unset.
 */
export function initServerSentry(): boolean {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return false;
  if (sentryInitialized) return true;

  const sampleRateRaw = Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1);
  const tracesSampleRate = Number.isFinite(sampleRateRaw)
    ? Math.min(1, Math.max(0, sampleRateRaw))
    : 0.1;

  Sentry.init({
    dsn,
    environment:
      process.env.SENTRY_ENVIRONMENT ||
      process.env.VERCEL_ENV ||
      process.env.NODE_ENV ||
      'development',
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    tracesSampleRate,
    beforeSend(event) {
      return scrubServerSentryEvent(event);
    },
  });

  sentryInitialized = true;
  return true;
}

/**
 * Captures a backend exception with request correlation tags when Sentry is enabled.
 */
export function captureServerException(error: unknown, context: ServerSentryContext = {}): void {
  if (!isSentryEnabled()) return;
  if (!sentryInitialized) {
    initServerSentry();
  }
  if (!sentryInitialized) return;

  try {
    Sentry.withScope((scope) => {
      if (context.requestId) scope.setTag('request_id', String(context.requestId));
      if (context.method) scope.setTag('http_method', String(context.method).toUpperCase());
      if (context.path) scope.setTag('route', String(context.path).slice(0, 200));
      if (typeof context.statusCode === 'number') {
        scope.setTag('status_code', String(context.statusCode));
      }
      if (context.userId) {
        scope.setUser({ id: String(context.userId) });
      }
      if (context.extra && typeof context.extra === 'object') {
        scope.setExtras(sanitizeAuditMetadata(context.extra));
      }
      Sentry.captureException(error instanceof Error ? error : new Error(String(error)));
    });
  } catch (_) {}
}

/**
 * Flushes pending Sentry events (important on Vercel serverless before response returns).
 */
export async function flushServerSentry(timeoutMs = 1200): Promise<boolean> {
  if (!sentryInitialized) return false;
  try {
    return await Sentry.flush(timeoutMs);
  } catch {
    return false;
  }
}

export function _resetServerSentryForTests() {
  sentryInitialized = false;
}
