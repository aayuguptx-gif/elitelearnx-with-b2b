export interface ClientSentryUser {
  id: string;
  role?: string;
}

type SentryReactModule = typeof import('@sentry/react');

const SENSITIVE_KEY_PATTERN = /pass|secret|token|apikey|api_key|geminikey|authorization|cookie|credential|hash|base64|signature|private/i;

let sentryPromise: Promise<SentryReactModule | null> | null = null;
let sentryMod: SentryReactModule | null = null;
let pendingUser: ClientSentryUser | null = null;
const pendingErrors: Array<{ error: unknown; context?: Record<string, any> }> = [];

function getClientDsn(): string {
  try {
    return String((import.meta as any)?.env?.VITE_SENTRY_DSN || '').trim();
  } catch {
    return '';
  }
}

function getClientMode(): string {
  try {
    return String((import.meta as any)?.env?.MODE || 'production');
  } catch {
    return 'production';
  }
}

function scrubExtra(raw: any, depth = 0): any {
  if (raw === null || raw === undefined) return raw;
  if (typeof raw === 'string') return raw.length > 300 ? `${raw.slice(0, 300)}...` : raw;
  if (typeof raw !== 'object' || depth >= 3) return raw;
  if (Array.isArray(raw)) return raw.slice(0, 15).map((item) => scrubExtra(item, depth + 1));
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(raw).slice(0, 20)) {
    out[k] = SENSITIVE_KEY_PATTERN.test(k) ? '[REDACTED]' : scrubExtra(v, depth + 1);
  }
  return out;
}

export function isClientSentryEnabled(): boolean {
  return Boolean(getClientDsn());
}

/**
 * Lazily loads `@sentry/react` and initializes client crash tracking ONLY when `VITE_SENTRY_DSN` is set.
 */
export function initClientSentry(): void {
  const dsn = getClientDsn();
  if (!dsn || typeof window === 'undefined') return;
  if (sentryPromise) return;

  sentryPromise = import('@sentry/react')
    .then((mod) => {
      mod.init({
        dsn,
        environment: getClientMode(),
        beforeSend(event: any) {
          if (event?.request?.headers) {
            event.request.headers = scrubExtra(event.request.headers);
          }
          if (event?.extra) {
            event.extra = scrubExtra(event.extra);
          }
          if (event?.user) {
            event.user = event.user.id ? { id: String(event.user.id) } : undefined;
          }
          return event;
        },
      });
      sentryMod = mod;
      if (pendingUser) {
        mod.setUser({ id: pendingUser.id });
        if (pendingUser.role) {
          mod.setTag('user_role', pendingUser.role);
        }
      }
      while (pendingErrors.length > 0) {
        const queued = pendingErrors.shift();
        if (queued) {
          captureLoadedException(mod, queued.error, queued.context);
        }
      }
      return mod;
    })
    .catch(() => null);
}

function captureLoadedException(mod: SentryReactModule, error: unknown, context?: Record<string, any>) {
  try {
    mod.withScope((scope) => {
      if (context) {
        scope.setExtras(scrubExtra(context));
      }
      mod.captureException(error instanceof Error ? error : new Error(String(error)));
    });
  } catch (_) {}
}

export function captureClientException(error: unknown, context?: Record<string, any>): void {
  if (!isClientSentryEnabled()) return;
  if (sentryMod) {
    captureLoadedException(sentryMod, error, context);
    return;
  }
  if (pendingErrors.length < 10) {
    pendingErrors.push({ error, context });
  }
  initClientSentry();
}

export function setClientSentryUser(user: ClientSentryUser | null): void {
  pendingUser = user;
  if (!isClientSentryEnabled()) return;
  if (sentryMod) {
    if (user) {
      sentryMod.setUser({ id: user.id });
      if (user.role) {
        sentryMod.setTag('user_role', user.role);
      }
    } else {
      sentryMod.setUser(null);
    }
  }
}
