import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary.tsx';
import './index.css';
import './utils/api';
import { initClientSentry, captureClientException } from './utils/sentryClient';

if (typeof window !== 'undefined') {
  const scheduleSentry = () => {
    try {
      initClientSentry();
    } catch (_) {}
  };
  if (typeof (window as any).requestIdleCallback === 'function') {
    (window as any).requestIdleCallback(scheduleSentry, { timeout: 2500 });
  } else {
    setTimeout(scheduleSentry, 1500);
  }
}

// =========================================================================
// Universal Image Anti-Theft & Right-Click Lock
// Intercepts context menu and dragstart globally on all images/pictures
// =========================================================================
if (typeof document !== 'undefined') {
  document.addEventListener(
    'contextmenu',
    (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'IMG' ||
          target.tagName === 'PICTURE' ||
          target.closest('img') ||
          target.closest('picture') ||
          target.hasAttribute('data-protected-image') ||
          target.closest('[data-protected-image]'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    },
    true
  );

  document.addEventListener(
    'dragstart',
    (e: DragEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'IMG' ||
          target.tagName === 'PICTURE' ||
          target.closest('img') ||
          target.closest('picture') ||
          target.hasAttribute('data-protected-image') ||
          target.closest('[data-protected-image]'))
      ) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    },
    true
  );
}

// =========================================================================
// Global Fetch Interceptor, Auto-Refresh & Illegal Invocation Protection
// =========================================================================
const originalFetch = typeof window !== 'undefined' && window.fetch ? window.fetch.bind(window) : undefined;

const AUTH_NO_REFRESH_PATHS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/refresh',
  '/api/auth/logout',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/institute/login',
  '/api/institute/register',
  '/api/institute/auth/member-login',
  '/api/institute/auth/'
];

let activeRefreshPromise: Promise<string | null> | null = null;
let lastExpiredDispatchAt = 0;

function extractBearerHeader(init?: RequestInit, reqInput?: RequestInfo | URL): string {
  const tryRead = (h?: HeadersInit): string => {
    if (!h) return '';
    if (h instanceof Headers) return h.get('Authorization') || h.get('authorization') || '';
    if (Array.isArray(h)) {
      const found = h.find(([k]) => String(k).toLowerCase() === 'authorization');
      return found ? String(found[1] || '') : '';
    }
    const rec = h as Record<string, string>;
    return rec.Authorization || rec.authorization || '';
  };
  const fromInit = tryRead(init?.headers);
  if (fromInit) return fromInit;
  if (typeof Request !== 'undefined' && reqInput instanceof Request) {
    return reqInput.headers.get('Authorization') || reqInput.headers.get('authorization') || '';
  }
  return '';
}

function replaceBearerHeader(args: Parameters<typeof fetch>, newToken: string): Parameters<typeof fetch> {
  const [input, init] = args;
  if (typeof Request !== 'undefined' && input instanceof Request) {
    const clonedHeaders = new Headers(input.headers);
    if (init?.headers) {
      new Headers(init.headers).forEach((v, k) => clonedHeaders.set(k, v));
    }
    clonedHeaders.set('Authorization', `Bearer ${newToken}`);
    return [new Request(input, { headers: clonedHeaders }), undefined];
  }
  const nextHeaders = new Headers(init?.headers || {});
  nextHeaders.set('Authorization', `Bearer ${newToken}`);
  return [input, { ...(init || {}), headers: nextHeaders }];
}

async function refreshAccessTokenOnce(): Promise<string | null> {
  if (!originalFetch) return null;
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const refreshToken = localStorage.getItem('refresh_token') || '';
      if (!refreshToken) return null;

      const res = await originalFetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken })
      });

      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data && data.token) {
        localStorage.setItem('token', data.token);
        if (data.refreshToken) localStorage.setItem('refresh_token', data.refreshToken);
        if (data.expiresAt) localStorage.setItem('token_expires_at', String(data.expiresAt));
        window.dispatchEvent(new CustomEvent('elite:token-refreshed', { detail: data }));
        return String(data.token);
      }
      return null;
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

if (typeof window !== 'undefined') {
  (window as any).__eliteRefreshSession = refreshAccessTokenOnce;
}

if (originalFetch) {
  try {
    const wrappedFetch = async function (...args: Parameters<typeof fetch>) {
      const requestUrl = typeof args[0] === 'string'
        ? args[0]
        : (args[0] instanceof URL ? args[0].href : (typeof Request !== 'undefined' && args[0] instanceof Request ? args[0].url : ""));
      const isApi = requestUrl.includes('/api/');

      let response: Response;
      try {
        response = await originalFetch(...args);
      } catch (fetchErr) {
        if (isApi) {
          console.warn("[GlobalFetch] Network request to API failed:", requestUrl, fetchErr);
        }
        throw fetchErr;
      }

      // Only intercept API calls
      if (!isApi) {
        return response;
      }

      // Auto-refresh on 401 and handle clean session expiration
      const isExcludedAuthRoute = AUTH_NO_REFRESH_PATHS.some(p => requestUrl.includes(p));
      const sentBearer = extractBearerHeader(args[1], args[0]);
      const cleanToken = sentBearer.replace(/^Bearer\s+/i, '').trim();
      if (response.status === 401 && !isExcludedAuthRoute && cleanToken.length > 0) {
        const refreshedToken = await refreshAccessTokenOnce();
        if (refreshedToken) {
          try {
            response = await originalFetch(...replaceBearerHeader(args, refreshedToken));
          } catch (retryErr) {
            throw retryErr;
          }
        }

        if (response.status === 401) {
          try {
            localStorage.removeItem('token');
            localStorage.removeItem('refresh_token');
            localStorage.removeItem('token_expires_at');
          } catch (_) {}
          const now = Date.now();
          if (now - lastExpiredDispatchAt > 2000) {
            lastExpiredDispatchAt = now;
            window.dispatchEvent(new CustomEvent('elite:session-expired', {
              detail: { message: 'Your session has expired. Please log in again.' }
            }));
          }
        }
      }

      const contentType = response.headers.get("content-type") || "";
      const isHtmlExportRoute = requestUrl.includes("/api/notes/download/");
      if (isHtmlExportRoute) {
        return response;
      }

      if (contentType.includes("text/html")) {
        console.error("API_RETURNED_HTML_INSTEAD_OF_JSON", requestUrl);
        showFetchHtmlErrorBanner();
        
        // Return a synthetic JSON Response so downstream component parsing code doesn't crash
        return new Response(JSON.stringify({ 
          success: false,
          error: {
            code: "BACKEND_UNAVAILABLE",
            message: "The processing server temporarily disconnected. Please retry."
          }
        }), {
          status: response.status || 503,
          headers: { "Content-Type": "application/json" }
        });
      }

      // Safely wrap API responses in a Proxy to intercept .json() without breaking WebIDL getters
      return new Proxy(response, {
        get(target, prop, receiver) {
          if (prop === 'json') {
            return async function () {
              if (typeof (window as any).parseApiResponse === "function") {
                try {
                  const cloned = target.clone();
                  return await (window as any).parseApiResponse(cloned);
                } catch (e) {
                  // If clone failed, proceed with direct parse
                }
              }
              if (contentType.includes("text/html")) {
                console.error("API_RETURNED_HTML_INSTEAD_OF_JSON", target.url);
                showFetchHtmlErrorBanner();
                return { error: "Backend API route unavailable. Please restart the server." };
              }
              try {
                return await target.json();
              } catch (err) {
                if (contentType.includes("text/html") || target.status === 404) {
                  console.error("API_RETURNED_HTML_INSTEAD_OF_JSON_OR_PARSE_ERROR", target.url, err);
                  showFetchHtmlErrorBanner();
                  return { error: "Backend API route unavailable. Please restart the server." };
                }
                throw err;
              }
            };
          }
          
          // Pass target as receiver to avoid illegal invocation on WebIDL getters (ok, status, headers)
          const value = Reflect.get(target, prop, target);
          if (typeof value === 'function') {
            return value.bind(target);
          }
          return value;
        }
      });
    };

    try {
      Object.defineProperty(window, 'fetch', {
        value: wrappedFetch,
        writable: true,
        configurable: true
      });
    } catch (_defErr) {
      (window as any).fetch = wrappedFetch;
    }
  } catch (err) {
    console.warn("[GlobalFetch] Could not reassign window.fetch (readonly property in preview environment):", err);
  }
}

function showFetchHtmlErrorBanner() {
  if (document.getElementById("backend-unavailable-banner")) return;
  const banner = document.createElement("div");
  banner.id = "backend-unavailable-banner";
  banner.style.position = "fixed";
  banner.style.top = "20px";
  banner.style.left = "50%";
  banner.style.transform = "translateX(-50%)";
  banner.style.backgroundColor = "#ef4444";
  banner.style.color = "#ffffff";
  banner.style.padding = "12px 24px";
  banner.style.borderRadius = "8px";
  banner.style.boxShadow = "0 4px 12px rgba(0,0,0,0.15)";
  banner.style.zIndex = "999999";
  banner.style.fontFamily = "sans-serif";
  banner.style.fontSize = "14px";
  banner.style.fontWeight = "bold";
  banner.style.display = "flex";
  banner.style.alignItems = "center";
  banner.style.gap = "12px";
  
  const span = document.createElement("span");
  span.innerText = "Backend API route unavailable. Please restart the server.";
  banner.appendChild(span);

  const btn = document.createElement("button");
  btn.innerText = "×";
  btn.style.background = "none";
  btn.style.border = "none";
  btn.style.color = "white";
  btn.style.cursor = "pointer";
  btn.style.fontWeight = "bold";
  btn.style.fontSize = "18px";
  btn.style.padding = "0 4px";
  btn.onclick = () => banner.remove();
  banner.appendChild(btn);

  document.body.appendChild(banner);
}

function isStaleChunkError(err: unknown): boolean {
  const msg =
    typeof err === 'string'
      ? err
      : (err as any)?.message || String(err || '');
  return /valid JavaScript MIME type|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
    msg
  );
}

function tryRecoverFromStaleChunk(): boolean {
  try {
    const key = 'elx_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (!Number.isFinite(last) || Date.now() - last > 15_000) {
      sessionStorage.setItem(key, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {}
  return false;
}

if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event: Event) => {
    event.preventDefault();
    tryRecoverFromStaleChunk();
  });
}

// Global fail-safe: prevent any uncaught top-level error from causing a blank white screen
window.addEventListener('error', (event) => {
  if (isStaleChunkError(event.error || event.message) && tryRecoverFromStaleChunk()) {
    return;
  }
  captureClientException(event.error || new Error(event.message || 'Unhandled window error'), {
    source: 'window.error',
    filename: event.filename,
    lineno: event.lineno,
    colno: event.colno,
  });
  const root = document.getElementById('root');
  if (root && (!root.children || root.children.length === 0)) {
    root.innerHTML = `
      <div style="min-height: 100vh; background-color: #F7F2E9; color: #302A36; display: flex; align-items: center; justify-content: center; font-family: sans-serif; padding: 24px;">
        <div style="max-width: 500px; background-color: #FFFCF7; border: 1px solid #E5DACE; border-radius: 16px; padding: 32px; box-shadow: 0 10px 30px rgba(48,42,54,0.08); text-align: center;">
          <h2 style="font-size: 20px; font-weight: bold; margin-bottom: 8px; color: #E98D76;">Startup Notice</h2>
          <p style="font-size: 13px; color: #766C78; margin-bottom: 24px; line-height: 1.5;">${event.message || 'An unexpected error occurred while starting EliteLearnX.'}</p>
          <button onclick="localStorage.clear(); window.location.reload();" style="padding: 10px 20px; background-color: #7C4DEF; color: white; border: none; border-radius: 10px; font-weight: bold; font-size: 13px; cursor: pointer; box-shadow: 0 4px 12px rgba(124,77,239,0.3);">
            Reset Cache & Reload
          </button>
        </div>
      </div>
    `;
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (isStaleChunkError(event.reason) && tryRecoverFromStaleChunk()) {
    event.preventDefault();
    return;
  }
  captureClientException(event.reason || new Error('Unhandled Promise rejection'), {
    source: 'window.unhandledrejection',
  });
});

import { ThemeProvider } from './context/ThemeContext.tsx';
import { SiteConfigProvider } from './context/SiteConfigContext.tsx';

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <ErrorBoundary>
        <ThemeProvider>
          <SiteConfigProvider>
            <App />
          </SiteConfigProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </StrictMode>,
  );
}
