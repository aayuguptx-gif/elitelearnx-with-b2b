import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Maximize, ShieldAlert, AlertTriangle, Lock } from 'lucide-react';

/**
 * Cross-browser check whether the document is currently in full-screen mode.
 * Supports standard Fullscreen API, WebKit (Safari), Mozilla (Firefox), and MS.
 */
export function isBrowserFullscreen(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.fullscreenElement ||
    (document as any).webkitFullscreenElement ||
    (document as any).webkitCurrentFullScreenElement ||
    (document as any).mozFullScreenElement ||
    (document as any).msFullscreenElement ||
    (document as any).webkitIsFullScreen
  );
}

/**
 * Cross-browser request for full-screen on an element (defaults to documentElement).
 */
export async function requestBrowserFullscreen(element?: Element): Promise<void> {
  if (typeof document === 'undefined') return;
  const target: any = element || document.documentElement;
  if (!target) return;

  try {
    if (target.requestFullscreen) {
      await target.requestFullscreen();
    } else if (target.webkitRequestFullscreen) {
      await target.webkitRequestFullscreen();
    } else if (target.mozRequestFullScreen) {
      await target.mozRequestFullScreen();
    } else if (target.msRequestFullscreen) {
      await target.msRequestFullscreen();
    }
  } catch (err) {
    // Browser may reject if no user gesture was detected
    throw err;
  }
}

/**
 * Cross-browser exit full-screen.
 */
export async function exitBrowserFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc: any = document;
  if (!isBrowserFullscreen()) return;

  try {
    if (doc.exitFullscreen) {
      await doc.exitFullscreen();
    } else if (doc.webkitExitFullscreen) {
      await doc.webkitExitFullscreen();
    } else if (doc.mozCancelFullScreen) {
      await doc.mozCancelFullScreen();
    } else if (doc.msExitFullscreen) {
      await doc.msExitFullscreen();
    }
  } catch {
    // Silent catch if already exited
  }
}

/**
 * Optional full-screen request for normal website pages (post-login).
 * Completely disabled: Normal website browsing (Home, Institute, Admin, Settings, etc.)
 * must NEVER enter full-screen automatically.
 * Full screen is strictly reserved for:
 * 1. Quiz (Practice & Assessment)
 * 2. Learning Mode (Focus Study Session)
 * 3. Master Quiz (Multiplayer Live Contest)
 * 4. Test Time (Institute Scheduled/Instant Exam)
 */
export function requestOptionalFullscreen(): Promise<void> {
  // Disabled by design: keep general site in standard windowed layout
  return Promise.resolve();
}

export type ExamViolationReason =
  | 'fullscreen_exit'
  | 'tab_hidden'
  | 'window_blur'
  | 'split_screen'
  | 'multi_tab';

export function detectSplitScreenViewport(win: {
  innerWidth: number;
  innerHeight: number;
  screen?: { availWidth?: number; availHeight?: number };
}): boolean {
  const availW = win?.screen?.availWidth || 0;
  const availH = win?.screen?.availHeight || 0;
  // Ignore small mobile viewports where virtual keyboards shrink innerHeight
  if (availW < 900 || availH < 500) return false;
  return win.innerWidth < availW * 0.72 || win.innerHeight < availH * 0.72;
}

export interface StrictExamFullscreenOptions {
  examId: string | number;
  isActive: boolean;
  isSubmitted: boolean;
  onAutoSubmit: () => void;
}

export interface StrictExamFullscreenState {
  isFullscreen: boolean;
  hasActivated: boolean;
  violationCount: number;
  lastViolationReason: ExamViolationReason | null;
  showWarningModal: boolean;
  isAutoSubmitted: boolean;
  requestFullscreen: () => Promise<void>;
  exitFullscreen: () => Promise<void>;
  antiCheatingProps: {
    onCopy: (e: React.ClipboardEvent) => void;
    onCut: (e: React.ClipboardEvent) => void;
    onPaste: (e: React.ClipboardEvent) => void;
    onContextMenu: (e: React.MouseEvent) => void;
  };
}

/**
 * Robust Strict Full-Screen Enforcement Hook:
 * - Uses browser Fullscreen API (standard + WebKit/Safari) fullscreenchange event as the SOLE authority.
 * - Counts actual state transitions from active exam Full Screen to exited Full Screen.
 * - Does not rely only on UI button click handlers.
 * - Ignores non-exit events (clicks, keypresses that don't exit fullscreen).
 * - Prevents duplicate violation counting for the same exit event.
 * - Violation 1: Warning modal requiring Full Screen re-entry.
 * - Violation 2: Automatic submission with saved answers.
 * 
 * Note on Technical Browser Boundaries:
 * Detection covers all exit mechanisms that invoke the browser Fullscreen API:
 * 1. Escape key press (native browser exit).
 * 2. In-app Full Screen toggle buttons calling exitFullscreen().
 * 3. Browser-provided exit controls (e.g. Safari esc overlay, Chrome exit button).
 * 4. Keyboard/system shortcuts that exit browser full-screen (e.g. F11, Cmd+Ctrl+F).
 * Note: OS-level window management gestures (e.g., three-finger spaces swipe on macOS)
 * that preserve browser fullscreen mode in a background virtual desktop cannot be forced to exit
 * by client scripts, but window blur / key deterrence are applied as defense-in-depth.
 */
export function useStrictExamFullscreen({
  examId,
  isActive,
  isSubmitted,
  onAutoSubmit
}: StrictExamFullscreenOptions): StrictExamFullscreenState {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => isBrowserFullscreen());
  const [hasActivated, setHasActivated] = useState<boolean>(() => isBrowserFullscreen());
  const [violationCount, setViolationCount] = useState<number>(0);
  const [lastViolationReason, setLastViolationReason] = useState<ExamViolationReason | null>(null);
  const [showWarningModal, setShowWarningModal] = useState<boolean>(false);
  const [isAutoSubmitted, setIsAutoSubmitted] = useState<boolean>(false);

  // References to ensure fresh state across asynchronous browser events
  const prevExamIdRef = useRef<string | number>(examId);
  const autoSubmitCalledRef = useRef<boolean>(false);
  const wasInFullscreenRef = useRef<boolean>(isBrowserFullscreen());
  const hasActivatedRef = useRef<boolean>(isBrowserFullscreen());
  const lastViolationAtRef = useRef<number>(0);
  const onAutoSubmitRef = useRef(onAutoSubmit);
  onAutoSubmitRef.current = onAutoSubmit;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;
  const isSubmittedRef = useRef(isSubmitted);
  isSubmittedRef.current = isSubmitted;

  const triggerViolation = useCallback((reason: ExamViolationReason = 'fullscreen_exit') => {
    if (!isActiveRef.current || isSubmittedRef.current || autoSubmitCalledRef.current) return;
    const now = Date.now();
    // Guard against duplicate triggers when fullscreen exit + visibilitychange + blur fire together
    if (now - lastViolationAtRef.current < 1500) return;
    lastViolationAtRef.current = now;
    setLastViolationReason(reason);

    setViolationCount((prev) => {
      if (prev === 0) {
        setShowWarningModal(true);
        return 1;
      } else {
        autoSubmitCalledRef.current = true;
        setShowWarningModal(false);
        setIsAutoSubmitted(true);
        try {
          onAutoSubmitRef.current();
        } catch (err) {
          console.error('Error during automatic exam submission on violation 2:', err);
        }
        return 2;
      }
    });
  }, []);

  // Reset violation tracking when genuinely new exam session begins
  useEffect(() => {
    if (prevExamIdRef.current !== examId) {
      prevExamIdRef.current = examId;
      setViolationCount(0);
      setShowWarningModal(false);
      setIsAutoSubmitted(false);
      autoSubmitCalledRef.current = false;
      const currentlyFs = isBrowserFullscreen();
      wasInFullscreenRef.current = currentlyFs;
      hasActivatedRef.current = currentlyFs;
      lastViolationAtRef.current = 0;
      setIsFullscreen(currentlyFs);
      setHasActivated(currentlyFs);
    }
  }, [examId]);

  // Request fullscreen with user interaction
  const requestFullscreen = useCallback(async () => {
    try {
      if (!isBrowserFullscreen()) {
        await requestBrowserFullscreen();
      }
      wasInFullscreenRef.current = true;
      hasActivatedRef.current = true;
      setIsFullscreen(true);
      setHasActivated(true);
      setShowWarningModal(false);
    } catch (err) {
      console.warn('Fullscreen activation error:', err);
    }
  }, []);

  // Exit fullscreen programmatically
  const exitFullscreen = useCallback(async () => {
    try {
      await exitBrowserFullscreen();
    } catch (err) {
      console.warn('Fullscreen exit error:', err);
    }
  }, []);

  // Auto-exit fullscreen when component unmounts (leaving quiz/exam/mode back to dashboard/home)
  useEffect(() => {
    return () => {
      if (isBrowserFullscreen()) {
        exitBrowserFullscreen().catch(() => {});
      }
    };
  }, []);

  // Primary Detection Mechanism: Browser Fullscreen API events
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleFullscreenChange = () => {
      const currentFs = isBrowserFullscreen();
      const previouslyInFs = wasInFullscreenRef.current;

      // Update UI state
      setIsFullscreen(currentFs);

      // Transition A: ENTERED full-screen (start or re-entry after warning)
      if (currentFs) {
        wasInFullscreenRef.current = true;
        hasActivatedRef.current = true;
        setHasActivated(true);
        setShowWarningModal(false);
        return;
      }

      // Transition B: EXITED full-screen (from full-screen to non-fullscreen)
      if (!currentFs && previouslyInFs) {
        wasInFullscreenRef.current = false;
        triggerViolation('fullscreen_exit');
      }
    };

    // Defense-in-depth: detect tab switches, window blur (extensions/popups), split-screen resize, and multi-tab opens
    const handleVisibilityChange = () => {
      if (!hasActivatedRef.current || !isActiveRef.current || isSubmittedRef.current) return;
      if (document.hidden) {
        triggerViolation('tab_hidden');
      }
    };

    const handleWindowBlur = () => {
      if (!hasActivatedRef.current || !isActiveRef.current || isSubmittedRef.current) return;
      // Delay slightly so legitimate fullscreen browser prompts settle first
      setTimeout(() => {
        if (!hasActivatedRef.current || !isActiveRef.current || isSubmittedRef.current) return;
        if (!document.hasFocus() || document.hidden) {
          triggerViolation(document.hidden ? 'tab_hidden' : 'window_blur');
        }
      }, 150);
    };

    const handleViewportResize = () => {
      if (!hasActivatedRef.current || !isActiveRef.current || isSubmittedRef.current) return;
      if (typeof window !== 'undefined' && detectSplitScreenViewport(window)) {
        triggerViolation('split_screen');
      }
    };

    // Multi-tab lock via BroadcastChannel (detects opening another exam/notes tab)
    let bc: BroadcastChannel | null = null;
    const tabInstanceId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel('elitelearnx_exam_focus_guard');
        bc.postMessage({ type: 'EXAM_TAB_ACTIVE', examId, tabInstanceId });
        bc.onmessage = (evt) => {
          if (
            evt?.data?.type === 'EXAM_TAB_ACTIVE' &&
            evt?.data?.tabInstanceId !== tabInstanceId &&
            hasActivatedRef.current &&
            isActiveRef.current &&
            !isSubmittedRef.current
          ) {
            triggerViolation('multi_tab');
          }
        };
      } catch {
        // Ignore BroadcastChannel restriction in sandboxed environments
      }
    }

    // Periodic focus & split-screen heartbeat (catches extension overlays / silent focus steal)
    const heartbeat = window.setInterval(() => {
      if (!hasActivatedRef.current || !isActiveRef.current || isSubmittedRef.current) return;
      if (document.hidden) {
        triggerViolation('tab_hidden');
      } else if (!document.hasFocus()) {
        triggerViolation('window_blur');
      } else if (detectSplitScreenViewport(window)) {
        triggerViolation('split_screen');
      }
    }, 2000);

    // Listen across all standard and vendor-prefixed browser Fullscreen events
    const events = [
      'fullscreenchange',
      'webkitfullscreenchange',
      'mozfullscreenchange',
      'MSFullscreenChange'
    ];

    events.forEach(evt => {
      document.addEventListener(evt, handleFullscreenChange, false);
      window.addEventListener(evt, handleFullscreenChange, false);
    });
    document.addEventListener('visibilitychange', handleVisibilityChange, false);
    window.addEventListener('blur', handleWindowBlur, false);
    window.addEventListener('resize', handleViewportResize, false);
    window.addEventListener('pagehide', handleVisibilityChange, false);

    return () => {
      events.forEach(evt => {
        document.removeEventListener(evt, handleFullscreenChange, false);
        window.removeEventListener(evt, handleFullscreenChange, false);
      });
      document.removeEventListener('visibilitychange', handleVisibilityChange, false);
      window.removeEventListener('blur', handleWindowBlur, false);
      window.removeEventListener('resize', handleViewportResize, false);
      window.removeEventListener('pagehide', handleVisibilityChange, false);
      window.clearInterval(heartbeat);
      if (bc) {
        try { bc.close(); } catch {}
      }
    };
  }, [examId, triggerViolation]);

  // Anti-cheating keyboard shortcuts deterrence (Print, Copy, Inspect, DevTools, Save)
  useEffect(() => {
    if (!isActive || isSubmitted) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const isCmdOrCtrl = e.metaKey || e.ctrlKey;
      const keyLower = (e.key || '').toLowerCase();

      // Deter PrintScreen, F12 DevTools
      if (e.key === 'F12' || e.key === 'PrintScreen') {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Deter DevTools (Ctrl/Cmd + Shift + I / J / C) or Mac Option+Cmd+I/J/C
      if (isCmdOrCtrl && (e.shiftKey || e.altKey) && ['i', 'j', 'c'].includes(keyLower)) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }

      // Deter Print (Ctrl/Cmd+P), View Source / Save (Ctrl/Cmd+U/S), Copy (Ctrl/Cmd+C)
      if (isCmdOrCtrl && ['p', 'u', 's', 'c'].includes(keyLower)) {
        e.preventDefault();
        e.stopPropagation();
        return false;
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isActive, isSubmitted]);

  const antiCheatingProps = {
    onCopy: (e: React.ClipboardEvent) => {
      if (isActive && !isSubmitted) {
        e.preventDefault();
      }
    },
    onCut: (e: React.ClipboardEvent) => {
      if (isActive && !isSubmitted) {
        e.preventDefault();
      }
    },
    onPaste: (e: React.ClipboardEvent) => {
      if (isActive && !isSubmitted) {
        e.preventDefault();
      }
    },
    onContextMenu: (e: React.MouseEvent) => {
      if (isActive && !isSubmitted) {
        e.preventDefault();
      }
    }
  };

  return {
    isFullscreen,
    hasActivated,
    violationCount,
    lastViolationReason,
    showWarningModal,
    isAutoSubmitted,
    requestFullscreen,
    exitFullscreen,
    antiCheatingProps
  };
}

export interface StrictExamFullscreenModalsProps {
  examTitle: string;
  hasActivated: boolean;
  isFullscreen: boolean;
  violationCount: number;
  showWarningModal: boolean;
  isAutoSubmitted: boolean;
  isSubmitted: boolean;
  onRequestFullscreen: () => void;
  onExitExam?: () => void;
}

/**
 * Reusable Full Screen Enforcement Modals:
 * 1. Pre-Exam Activation Gate (compulsory full-screen to start)
 * 2. Violation 1 of 2 Warning Modal (re-enter full screen)
 * 3. Violation 2 Auto-Submitted Notification Modal
 */
export function StrictExamFullscreenModals({
  examTitle,
  hasActivated,
  isFullscreen,
  violationCount,
  showWarningModal,
  isAutoSubmitted,
  isSubmitted,
  onRequestFullscreen,
  onExitExam
}: StrictExamFullscreenModalsProps) {
  // 1. Mandatory Pre-Exam Activation Gate
  if (!hasActivated && !isFullscreen && !isSubmitted) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in select-none">
        <div className="max-w-md w-full bg-white dark:bg-[#202020] border-2 border-[#7C4DEF]/40 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/30 flex items-center justify-center mx-auto text-[#7C4DEF] dark:text-[#C3B1FF]">
            <Lock className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-[#7C4DEF] dark:text-[#C3B1FF] bg-[#E9DFFF]/60 dark:bg-[#7C4DEF]/20 px-3 py-1 rounded-full">
              Exam Security Protocol
            </span>
            <h2 className="text-xl font-extrabold text-[#171613] dark:text-white">
              Full-Screen Mode Required
            </h2>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              To preserve assessment integrity for <strong className="text-[#171613] dark:text-white">{examTitle}</strong>, this test must be completed in mandatory full-screen mode.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] text-left text-xs space-y-2 text-[#625F58] dark:text-[#D8D2C5]">
            <div className="flex items-center gap-2 text-[#171613] dark:text-white font-bold">
              <ShieldAlert className="w-4 h-4 text-[#7C4DEF] shrink-0" />
              <span>Full-Screen Rules:</span>
            </div>
            <ul className="list-disc pl-5 space-y-1 text-[11px]">
              <li><strong>First exit:</strong> Security violation warning logged (1 of 2).</li>
              <li><strong>Second exit:</strong> Automatic test submission with saved answers.</li>
              <li>Clipboard copy/paste and screenshot shortcuts are restricted.</li>
            </ul>
          </div>

          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={onRequestFullscreen}
              className="w-full py-3.5 px-4 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
            >
              <Maximize className="w-4 h-4" />
              <span>Enter Full Screen & Start Exam</span>
            </button>
            {onExitExam && (
              <button
                type="button"
                onClick={() => {
                  if (isBrowserFullscreen()) {
                    exitBrowserFullscreen().catch(() => {});
                  }
                  onExitExam();
                }}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white transition-colors cursor-pointer"
              >
                Cancel & Return
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // 2. First Violation Warning Modal
  if (showWarningModal && !isAutoSubmitted && !isSubmitted) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in select-none">
        <div className="max-w-md w-full bg-white dark:bg-[#202020] border-2 border-amber-500 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 dark:bg-amber-950/50 border border-amber-400 flex items-center justify-center mx-auto text-amber-600 dark:text-amber-400 animate-bounce">
            <AlertTriangle className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-amber-700 dark:text-amber-300 bg-amber-100 dark:bg-amber-900/40 px-3 py-1 rounded-full border border-amber-300 dark:border-amber-700">
              Security Violation 1 of 2
            </span>
            <h2 className="text-xl font-extrabold text-[#171613] dark:text-white">
              Full-Screen Exit Detected
            </h2>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              You exited full-screen mode during an active assessment. This has been recorded as violation <strong>1 of 2</strong>.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-left text-xs space-y-1.5 text-rose-800 dark:text-rose-200">
            <div className="flex items-center gap-2 font-bold text-rose-900 dark:text-rose-100">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>Final Warning:</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              Exiting full-screen a <strong>second time</strong> will immediately lock and automatically submit your assessment with your current saved answers.
            </p>
          </div>

          <button
            type="button"
            onClick={onRequestFullscreen}
            className="w-full py-3.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Maximize className="w-4 h-4" />
            <span>Re-Enter Full Screen & Resume Exam</span>
          </button>
        </div>
      </div>
    );
  }

  // 3. Second Violation Auto-Submitted Notification Modal
  if (isAutoSubmitted) {
    return (
      <div className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in select-none">
        <div className="max-w-md w-full bg-white dark:bg-[#202020] border-2 border-rose-500 rounded-3xl p-6 sm:p-8 text-center space-y-6 shadow-2xl">
          <div className="w-16 h-16 rounded-2xl bg-rose-100 dark:bg-rose-950/50 border border-rose-400 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-8 h-8" />
          </div>

          <div className="space-y-2">
            <span className="text-[11px] font-bold tracking-wider uppercase text-rose-700 dark:text-rose-300 bg-rose-100 dark:bg-rose-900/40 px-3 py-1 rounded-full border border-rose-300 dark:border-rose-700">
              Exam Terminated (Violation 2 of 2)
            </span>
            <h2 className="text-xl font-extrabold text-[#171613] dark:text-white">
              Assessment Automatically Submitted
            </h2>
            <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
              Full-screen mode was exited a second time. Per institutional examination security rules, your assessment has been automatically locked and submitted.
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-[#FCF8F5] dark:bg-[#2A2A2A] border border-[#E5DACE] dark:border-[#383838] text-xs text-[#625F58] dark:text-[#A19D95] text-left space-y-1">
            <p>✓ All successfully saved answers were preserved.</p>
            <p>✓ Unanswered questions remain unanswered.</p>
            <p>✓ Your submission is currently being processed.</p>
          </div>
        </div>
      </div>
    );
  }

  return null;
}
