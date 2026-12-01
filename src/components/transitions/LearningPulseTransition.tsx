import React, { useEffect, useState } from 'react';

interface LearningPulseTransitionProps {
  onComplete?: () => void;
  noteTitle?: string;
}

export default function LearningPulseTransition({
  onComplete,
  noteTitle
}: LearningPulseTransitionProps) {
  const [phase, setPhase] = useState<'line' | 'xfold' | 'wave' | 'settle' | 'done'>('line');
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    // Check reduced motion preference
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setReducedMotion(true);
      if (onComplete) onComplete();
      return;
    }

    // Phase Timeline:
    // 0ms: Line starts
    // 180ms: X-Fold forms
    // 340ms: Knowledge book-wave expands & reveals workspace
    // 600ms: Workspace settlement & dissolve
    // 820ms: Complete and unmount

    const t1 = setTimeout(() => setPhase('xfold'), 180);
    const t2 = setTimeout(() => setPhase('wave'), 340);
    const t3 = setTimeout(() => setPhase('settle'), 600);
    const t4 = setTimeout(() => {
      setPhase('done');
      if (onComplete) onComplete();
    }, 820);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      clearTimeout(t4);
    };
  }, [onComplete]);

  if (reducedMotion || phase === 'done') {
    return null;
  }

  return (
    <div 
      aria-hidden="true"
      className={`fixed inset-0 z-50 pointer-events-none flex items-center justify-center overflow-hidden transition-opacity duration-300 ${
        phase === 'settle' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Theme-aware Background Stage with Asymmetric Book-Wave Reveal Clip */}
      <div 
        className="absolute inset-0 bg-[#F7F2E9] dark:bg-[#120E22] transition-all duration-500 ease-out"
        style={{
          clipPath: phase === 'wave' || phase === 'settle' 
            ? 'ellipse(180% 140% at 50% 50%)' 
            : 'ellipse(0% 0% at 50% 50%)',
          transition: 'clip-path 500ms cubic-bezier(0.16, 1, 0.3, 1)'
        }}
      />

      {/* Primary SVG Container for The Learning Line & X-Fold */}
      <svg 
        className="relative z-10 w-full h-full max-w-5xl max-h-[600px] pointer-events-none select-none"
        viewBox="0 0 1000 600"
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          {/* Violet Stroke Gradients */}
          <linearGradient id="violetGradientLeft" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#7C4DEF" stopOpacity="0.2" />
            <stop offset="50%" stopColor="#7C4DEF" stopOpacity="1" />
            <stop offset="100%" stopColor="#6337D6" stopOpacity="1" />
          </linearGradient>

          <linearGradient id="violetGradientRight" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#6337D6" stopOpacity="1" />
            <stop offset="50%" stopColor="#7C4DEF" stopOpacity="1" />
            <stop offset="100%" stopColor="#7C4DEF" stopOpacity="0.2" />
          </linearGradient>

          {/* Center Glow Filter */}
          <filter id="centerGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>

          {/* Knowledge Wave Horizontal Glow Gradient */}
          <radialGradient id="waveGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#7C4DEF" stopOpacity="0.3" />
            <stop offset="60%" stopColor="#E9DFFF" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#7C4DEF" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Phase A: Horizontal Learning Line */}
        {phase === 'line' && (
          <path
            d="M 50 300 L 950 300"
            stroke="url(#violetGradientLeft)"
            strokeWidth="3.5"
            strokeLinecap="round"
            className="animate-pulse"
            style={{
              strokeDasharray: '900',
              strokeDashoffset: '0',
              transition: 'all 180ms ease-out'
            }}
          />
        )}

        {/* Phase B & C: Book-Page X-Fold Gestures */}
        {(phase === 'xfold' || phase === 'wave' || phase === 'settle') && (
          <g className="transition-all duration-300">
            {/* Left Page Arch Stroke */}
            <path
              d={
                phase === 'xfold'
                  ? "M 100 300 Q 300 280 500 300 T 900 300 M 350 180 Q 450 250 500 300 T 650 420"
                  : "M 150 300 Q 350 240 500 300 T 850 300 M 380 200 Q 460 260 500 300 T 620 400"
              }
              stroke="url(#violetGradientLeft)"
              strokeWidth={phase === 'settle' ? "1.5" : "4"}
              strokeLinecap="round"
              fill="none"
              filter="url(#centerGlow)"
              style={{
                transition: 'all 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                opacity: phase === 'settle' ? 0.3 : 1
              }}
            />

            {/* Right Page Arch Stroke (Intersecting X-Fold) */}
            <path
              d={
                phase === 'xfold'
                  ? "M 350 420 Q 450 350 500 300 T 650 180"
                  : "M 380 400 Q 460 340 500 300 T 620 200"
              }
              stroke="url(#violetGradientRight)"
              strokeWidth={phase === 'settle' ? "1.5" : "4"}
              strokeLinecap="round"
              fill="none"
              filter="url(#centerGlow)"
              style={{
                transition: 'all 300ms cubic-bezier(0.16, 1, 0.3, 1)',
                opacity: phase === 'settle' ? 0.3 : 1
              }}
            />

            {/* Center Intersection Glow Pulse */}
            <circle
              cx="500"
              cy="300"
              r={phase === 'wave' ? "24" : "12"}
              fill="none"
              stroke="#E9DFFF"
              strokeWidth="2"
              className="animate-ping"
              style={{ opacity: phase === 'settle' ? 0 : 0.8 }}
            />

            <circle
              cx="500"
              cy="300"
              r={phase === 'wave' ? "6" : "8"}
              fill="#FFFFFF"
              filter="url(#centerGlow)"
              style={{ opacity: phase === 'settle' ? 0 : 1 }}
            />
          </g>
        )}

        {/* Phase C: Knowledge Wave Horizontal Light Sweep */}
        {(phase === 'wave' || phase === 'settle') && (
          <ellipse
            cx="500"
            cy="300"
            rx={phase === 'settle' ? "480" : "240"}
            ry={phase === 'settle' ? "320" : "160"}
            fill="url(#waveGlow)"
            style={{
              transition: 'all 450ms cubic-bezier(0.16, 1, 0.3, 1)',
              opacity: phase === 'settle' ? 0 : 0.85
            }}
          />
        )}
      </svg>

      {/* Subtle Subtext Indicator during Wave */}
      {noteTitle && phase !== 'settle' && (
        <div className="absolute bottom-12 left-1/2 -translate-x-1/2 z-20 text-center pointer-events-none animate-fade-in">
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-bold bg-[#7C4DEF]/15 dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#E9DFFF] border border-[#7C4DEF]/30 backdrop-blur-md shadow-sm">
            <span className="w-1.5 h-1.5 rounded-full bg-[#7C4DEF] dark:bg-[#E9DFFF] animate-ping" />
            <span>Opening {noteTitle}</span>
          </span>
        </div>
      )}
    </div>
  );
}
