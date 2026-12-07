import React, { Component, ErrorInfo, ReactNode } from 'react';
import { captureClientException } from '../utils/sentryClient';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

function isStaleChunkError(error: unknown): boolean {
  const msg = (error as any)?.message || String(error || '');
  return /valid JavaScript MIME type|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(
    msg
  );
}

export default class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error caught by ErrorBoundary:", error, errorInfo);
    if (isStaleChunkError(error) && typeof window !== 'undefined') {
      try {
        const key = 'elx_chunk_reload_at';
        const last = Number(sessionStorage.getItem(key) || '0');
        if (!Number.isFinite(last) || Date.now() - last > 15_000) {
          sessionStorage.setItem(key, String(Date.now()));
          window.location.reload();
          return;
        }
      } catch {}
    }
    captureClientException(error, {
      componentStack: errorInfo?.componentStack,
      source: 'ErrorBoundary',
    });
    this.setState({
      error,
      errorInfo
    });
  }

  private handleReset = () => {
    localStorage.clear();
    window.location.href = '/';
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 font-sans">
          <div className="w-full max-w-3xl bg-slate-900 border border-red-500/30 rounded-2xl p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-red-500 via-amber-500 to-red-500" />
            
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-red-400">
                <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/>
                  <line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-white">Application Render Crash</h1>
                <p className="text-slate-400 text-sm">React caught an uncaught exception during render.</p>
              </div>
            </div>

            <div className="bg-slate-950 rounded-xl p-5 border border-slate-800 mb-6 overflow-auto max-h-96">
              <div className="text-red-400 font-mono text-sm font-semibold mb-2">
                {this.state.error?.name}: {this.state.error?.message}
              </div>
              {this.state.error?.stack && (
                <pre className="text-xs font-mono text-slate-400 whitespace-pre-wrap leading-relaxed">
                  {this.state.error.stack}
                </pre>
              )}
            </div>

            <div className="space-y-4 mb-8">
              <h2 className="text-sm font-semibold text-slate-300 uppercase tracking-wider">Troubleshooting Diagnostics:</h2>
              <ul className="text-sm text-slate-400 space-y-2 list-disc pl-5">
                <li>Check browser localStorage consistency or stale sessions.</li>
                <li>Ensure API endpoints are reachable and not returning HTML.</li>
                <li>If the problem persists, please contact administrator support.</li>
              </ul>
            </div>

            <div className="flex flex-wrap gap-4">
              <button 
                onClick={this.handleReload}
                className="px-5 py-2.5 bg-slate-800 hover:bg-slate-700 active:bg-slate-900 border border-slate-700 hover:border-slate-600 rounded-xl font-medium transition duration-200 text-sm flex items-center gap-2 cursor-pointer"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/>
                  <path d="M16 3h5v5"/>
                  <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/>
                  <path d="M8 21H3v-5"/>
                </svg>
                Reload Page
              </button>
              
              <button 
                onClick={this.handleReset}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 active:bg-red-700 rounded-xl font-medium transition duration-200 text-sm flex items-center gap-2 cursor-pointer text-white"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18"/>
                  <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                  <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                </svg>
                Clear Data & Reset
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
