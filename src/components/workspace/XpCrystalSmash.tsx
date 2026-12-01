import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Trophy, Check } from 'lucide-react';

export interface XpCrystalSmashProps {
  earnedXp: number;
  previousTotalXp: number;
  newTotalXp: number;
  attemptId?: string;
  sourceTitle?: string;
  onComplete?: () => void;
  targetElementSelector?: string;
}

// Module-level registry to prevent replay of already-completed attempts
const processedAttemptIds = new Set<string>();

interface ShardDef {
  id: number;
  points: string;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  angle: number;
  distance: number;
  rotation: number;
  flightDelay: number;
  flightDuration: number;
  curvature: number;
}

// Pre-defined geometric faceted shards for the crystal shatter
const GENERATED_SHARDS: ShardDef[] = [
  // Large crown shards
  { id: 0, points: "15,0 30,22 18,34 0,16", width: 30, height: 34, fill: "#8A5CF6", stroke: "#DDD6FE", angle: -1.3, distance: 130, rotation: -95, flightDelay: 920, flightDuration: 580, curvature: -0.35 },
  { id: 1, points: "14,0 28,14 20,32 0,20", width: 28, height: 32, fill: "#7C4DEF", stroke: "#FFFFFF", angle: -0.9, distance: 155, rotation: 120, flightDelay: 950, flightDuration: 560, curvature: -0.25 },
  { id: 2, points: "16,0 32,20 16,36 0,18", width: 32, height: 36, fill: "#6337D6", stroke: "#C4B5FD", angle: -0.4, distance: 175, rotation: -140, flightDelay: 980, flightDuration: 550, curvature: -0.15 },
  { id: 3, points: "12,0 26,16 14,30 0,12", width: 26, height: 30, fill: "#9E75FF", stroke: "#EDE9FE", angle: 0.1, distance: 160, rotation: 85, flightDelay: 1010, flightDuration: 540, curvature: 0.1 },
  // Upper side facets
  { id: 4, points: "0,14 18,0 34,14 20,32", width: 34, height: 32, fill: "#5B21B6", stroke: "#A78BFA", angle: 0.6, distance: 165, rotation: 150, flightDelay: 1030, flightDuration: 550, curvature: 0.2 },
  { id: 5, points: "15,0 30,18 15,32 0,14", width: 30, height: 32, fill: "#7C4DEF", stroke: "#FFFFFF", angle: 1.1, distance: 145, rotation: -110, flightDelay: 1060, flightDuration: 560, curvature: 0.3 },
  { id: 6, points: "12,0 24,14 16,28 0,16", width: 24, height: 28, fill: "#6D28D9", stroke: "#DDD6FE", angle: 1.6, distance: 135, rotation: 90, flightDelay: 1090, flightDuration: 570, curvature: 0.25 },
  // Mid girdle facets
  { id: 7, points: "14,0 26,18 16,30 0,16", width: 26, height: 30, fill: "#8B5CF6", stroke: "#FFFFFF", angle: 2.1, distance: 150, rotation: -130, flightDelay: 1110, flightDuration: 550, curvature: 0.15 },
  { id: 8, points: "10,0 22,12 14,24 0,12", width: 22, height: 24, fill: "#4C1D95", stroke: "#C4B5FD", angle: 2.6, distance: 140, rotation: 160, flightDelay: 1130, flightDuration: 560, curvature: -0.1 },
  { id: 9, points: "12,0 24,16 12,28 0,14", width: 24, height: 28, fill: "#6337D6", stroke: "#A78BFA", angle: 3.0, distance: 135, rotation: -70, flightDelay: 1150, flightDuration: 570, curvature: -0.2 },
  // Lower pavilion shards
  { id: 10, points: "16,0 32,22 18,38 0,18", width: 32, height: 38, fill: "#7C4DEF", stroke: "#FFFFFF", angle: 3.5, distance: 160, rotation: 140, flightDelay: 1170, flightDuration: 550, curvature: -0.3 },
  { id: 11, points: "14,0 28,16 16,32 0,16", width: 28, height: 32, fill: "#8A5CF6", stroke: "#DDD6FE", angle: 3.9, distance: 170, rotation: -100, flightDelay: 1190, flightDuration: 540, curvature: -0.2 },
  { id: 12, points: "15,0 28,20 14,34 0,16", width: 28, height: 34, fill: "#5B21B6", stroke: "#C4B5FD", angle: 4.4, distance: 150, rotation: 125, flightDelay: 1210, flightDuration: 550, curvature: -0.1 },
  { id: 13, points: "12,0 24,14 14,26 0,14", width: 24, height: 26, fill: "#6D28D9", stroke: "#EDE9FE", angle: 4.9, distance: 145, rotation: -160, flightDelay: 1230, flightDuration: 560, curvature: 0.15 },
  // Brilliant core chips and sparkles
  { id: 14, points: "8,0 16,10 10,18 0,10", width: 16, height: 18, fill: "#C4B5FD", stroke: "#FFFFFF", angle: -2.1, distance: 120, rotation: 180, flightDelay: 960, flightDuration: 530, curvature: -0.3 },
  { id: 15, points: "10,0 18,12 10,20 0,10", width: 18, height: 20, fill: "#E9DFFF", stroke: "#7C4DEF", angle: -1.7, distance: 115, rotation: -120, flightDelay: 1000, flightDuration: 520, curvature: -0.25 },
  { id: 16, points: "9,0 18,9 9,18 0,9", width: 18, height: 18, fill: "#FFFFFF", stroke: "#8A5CF6", angle: 0.4, distance: 110, rotation: 140, flightDelay: 1040, flightDuration: 510, curvature: 0.2 },
  { id: 17, points: "8,0 16,8 8,16 0,8", width: 16, height: 16, fill: "#DDD6FE", stroke: "#6337D6", angle: 1.8, distance: 125, rotation: -90, flightDelay: 1080, flightDuration: 520, curvature: 0.1 },
  { id: 18, points: "10,0 20,12 12,22 0,12", width: 20, height: 22, fill: "#7C4DEF", stroke: "#FFFFFF", angle: -2.8, distance: 130, rotation: 110, flightDelay: 1120, flightDuration: 540, curvature: -0.2 },
  { id: 19, points: "9,0 18,10 10,19 0,10", width: 18, height: 19, fill: "#A78BFA", stroke: "#FFFFFF", angle: 2.3, distance: 118, rotation: -150, flightDelay: 1160, flightDuration: 530, curvature: 0.15 }
];

export default function XpCrystalSmash({
  earnedXp,
  previousTotalXp,
  newTotalXp,
  attemptId,
  sourceTitle,
  onComplete,
  targetElementSelector = '#header-xp-counter, [data-xp-counter="true"]'
}: XpCrystalSmashProps) {
  // Stable ref for onComplete callback so parent re-renders never cancel active timers
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // Phase state machine:
  // 'materialize' (0-250ms) -> 'fracture' (250-600ms) -> 'smash' (600-950ms)
  // -> 'flight' (950-1750ms) -> 'impact' (1500-2250ms) -> 'done'
  const [phase, setPhase] = useState<'materialize' | 'fracture' | 'smash' | 'flight' | 'impact' | 'done'>('materialize');
  const [displayedTotalXp, setDisplayedTotalXp] = useState<number>(previousTotalXp);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  });

  // Calculate coordinates immediately on mount with accurate viewport fallbacks
  const [targetCoords, setTargetCoords] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 0, y: 0 };
    const el = document.querySelector(targetElementSelector);
    if (el) {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return { x: Math.max(window.innerWidth - 80, 200), y: 40 };
  });

  const [centerCoords, setCenterCoords] = useState<{ x: number; y: number }>(() => {
    if (typeof window === 'undefined') return { x: 0, y: 0 };
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const crystalCenterRef = useRef<HTMLDivElement>(null);

  // Re-measure dynamic target on window resize or orientation change
  useEffect(() => {
    const resolveTarget = () => {
      let targetEl: HTMLElement | null = null;
      if (targetElementSelector) {
        targetEl = document.querySelector(targetElementSelector);
      }
      if (targetEl) {
        const rect = targetEl.getBoundingClientRect();
        setTargetCoords({
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2
        });
      } else {
        setTargetCoords({
          x: Math.max(window.innerWidth - 80, 200),
          y: 40
        });
      }

      if (crystalCenterRef.current) {
        const cRect = crystalCenterRef.current.getBoundingClientRect();
        setCenterCoords({
          x: cRect.left + cRect.width / 2,
          y: cRect.top + cRect.height / 2
        });
      } else {
        setCenterCoords({
          x: window.innerWidth / 2,
          y: window.innerHeight / 2
        });
      }
    };

    resolveTarget();
    window.addEventListener('resize', resolveTarget);
    return () => {
      window.removeEventListener('resize', resolveTarget);
    };
  }, [targetElementSelector]);

  // Main Choreography Sequencer
  useEffect(() => {
    // If this attempt was already completely finished in a prior run, dismiss quietly
    if (attemptId && processedAttemptIds.has(attemptId)) {
      onCompleteRef.current?.();
      return;
    }

    if (reducedMotion) {
      // Reduced motion flow: Gentle fade-in, brief settle, smoothly show award, increment counter
      const rTimer = setTimeout(() => {
        setPhase('impact');
        setDisplayedTotalXp(newTotalXp);
      }, 500);

      const rDoneTimer = setTimeout(() => {
        setPhase('done');
        if (attemptId) processedAttemptIds.add(attemptId);
        onCompleteRef.current?.();
      }, 1600);

      return () => {
        clearTimeout(rTimer);
        clearTimeout(rDoneTimer);
      };
    }

    // Full Cinematic Sequence:
    // 0ms: Materialize
    // 250ms: Fracture & Anticipation
    const fractureTimer = setTimeout(() => {
      setPhase('fracture');
    }, 260);

    // 600ms: Smash (shatter into geometric shards & reveal reward)
    const smashTimer = setTimeout(() => {
      setPhase('smash');
    }, 620);

    // 950ms: Flight (shards curve towards XP counter)
    const flightTimer = setTimeout(() => {
      setPhase('flight');
    }, 950);

    // 1500ms: Impact on target counter & start count-up
    let countRafId: number;
    const impactTimer = setTimeout(() => {
      setPhase('impact');

      // Trigger ripple/pulse on DOM target counter if available
      const targetEl = document.querySelector(targetElementSelector);
      if (targetEl) {
        targetEl.classList.add('ring-4', 'ring-[#7C4DEF]/50', 'scale-110');
        setTimeout(() => {
          targetEl.classList.remove('ring-4', 'ring-[#7C4DEF]/50', 'scale-110');
        }, 600);
      }

      // Smooth count-up animation
      const startVal = previousTotalXp;
      const endVal = newTotalXp;
      const duration = 650;
      const startTime = performance.now();

      const animateCount = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const ease = 1 - Math.pow(1 - progress, 3);
        const curr = Math.round(startVal + (endVal - startVal) * ease);
        setDisplayedTotalXp(curr);

        if (progress < 1) {
          countRafId = requestAnimationFrame(animateCount);
        } else {
          setDisplayedTotalXp(endVal);
        }
      };
      countRafId = requestAnimationFrame(animateCount);
    }, 1520);

    // 2350ms: Complete and clean unmount
    const doneTimer = setTimeout(() => {
      setPhase('done');
      if (attemptId) processedAttemptIds.add(attemptId);
      onCompleteRef.current?.();
    }, 2350);

    return () => {
      clearTimeout(fractureTimer);
      clearTimeout(smashTimer);
      clearTimeout(flightTimer);
      clearTimeout(impactTimer);
      clearTimeout(doneTimer);
      if (countRafId) cancelAnimationFrame(countRafId);
    };
  }, [attemptId, reducedMotion, previousTotalXp, newTotalXp, targetElementSelector]);

  if (phase === 'done') return null;

  // Viewport destination delta from crystal center to header counter
  const deltaX = targetCoords.x - (centerCoords.x || window.innerWidth / 2);
  const deltaY = targetCoords.y - (centerCoords.y || window.innerHeight / 2);

  const celebrationPortal = (
    <div
      ref={containerRef}
      aria-live="polite"
      aria-atomic="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center pointer-events-none select-none overflow-hidden"
    >
      {/* Semi-transparent dark cinematic veil (backdrop blur) */}
      <div 
        className={`absolute inset-0 bg-black/45 backdrop-blur-[3px] transition-opacity duration-500 ${
          phase === 'impact' ? 'opacity-0' : 'opacity-100'
        }`}
      />

      {/* Screen reader text */}
      <span className="sr-only">
        Authoritative XP Award Confirmed: Earned {earnedXp} XP. New lifetime total: {newTotalXp} XP.
      </span>

      {/* Origin Center Reference */}
      <div ref={crystalCenterRef} className="relative flex flex-col items-center justify-center">

        {/* ========================================================================= */}
        {/* PHASE A & B: 3D Faceted Violet Crystal with Lighting and Fractures */}
        {/* ========================================================================= */}
        {phase !== 'smash' && phase !== 'flight' && phase !== 'impact' && (
          <div
            className={`relative flex items-center justify-center transition-all duration-300 ${
              phase === 'materialize'
                ? 'scale-100 opacity-100 animate-crystal-appear'
                : phase === 'fracture'
                ? 'scale-[0.98] animate-crystal-tremor'
                : 'scale-110 opacity-0'
            }`}
            style={{ width: 240, height: 280 }}
          >
            {/* Luminous Ambient Violet Glow behind Crystal */}
            <div
              className={`absolute inset-0 m-auto w-48 h-48 rounded-full pointer-events-none transition-all duration-300 ${
                phase === 'fracture'
                  ? 'bg-[#7C4DEF]/60 blur-3xl scale-125'
                  : 'bg-[#7C4DEF]/35 blur-2xl scale-100'
              }`}
            />

            {/* Faceted 3D Crystal SVG */}
            <svg
              viewBox="0 0 240 280"
              className="w-full h-full drop-shadow-[0_12px_32px_rgba(124,77,239,0.55)] relative z-10"
            >
              <defs>
                {/* Facet Shading Gradients */}
                <linearGradient id="facetTopLeft" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#C4B5FD" />
                  <stop offset="100%" stopColor="#7C4DEF" />
                </linearGradient>
                <linearGradient id="facetTopCenter" x1="30%" y1="0%" x2="70%" y2="100%">
                  <stop offset="0%" stopColor="#EDE9FE" />
                  <stop offset="50%" stopColor="#A78BFA" />
                  <stop offset="100%" stopColor="#6337D6" />
                </linearGradient>
                <linearGradient id="facetTopRight" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#8B5CF6" />
                  <stop offset="100%" stopColor="#4C1D95" />
                </linearGradient>

                <linearGradient id="facetMidTable" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#DDD6FE" />
                  <stop offset="40%" stopColor="#9333EA" />
                  <stop offset="100%" stopColor="#581C87" />
                </linearGradient>
                <linearGradient id="facetCoreCenter" x1="50%" y1="20%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="#FFFFFF" />
                  <stop offset="30%" stopColor="#C4B5FD" />
                  <stop offset="70%" stopColor="#7C4DEF" />
                  <stop offset="100%" stopColor="#3B0764" />
                </linearGradient>
                <linearGradient id="facetMidLeft" x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#7C4DEF" />
                  <stop offset="100%" stopColor="#4C1D95" />
                </linearGradient>
                <linearGradient id="facetMidRight" x1="100%" y1="50%" x2="0%" y2="50%">
                  <stop offset="0%" stopColor="#6D28D9" />
                  <stop offset="100%" stopColor="#3B0764" />
                </linearGradient>

                <linearGradient id="facetBottomLeft" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#7C4DEF" />
                  <stop offset="100%" stopColor="#3B0764" />
                </linearGradient>
                <linearGradient id="facetBottomCenter" x1="50%" y1="0%" x2="50%" y2="100%">
                  <stop offset="0%" stopColor="#9333EA" />
                  <stop offset="100%" stopColor="#2E1065" />
                </linearGradient>
                <linearGradient id="facetBottomRight" x1="100%" y1="0%" x2="0%" y2="100%">
                  <stop offset="0%" stopColor="#6337D6" />
                  <stop offset="100%" stopColor="#1E1B4B" />
                </linearGradient>

                {/* Specular Filter */}
                <filter id="crystalGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>

              {/* Back Geometry Silhouette (Depth Layer) */}
              <polygon points="120,20 195,85 210,140 185,185 120,256 55,185 30,140 45,85" fill="#2E1065" opacity="0.8" />

              {/* Upper Crown Facets */}
              <polygon points="120,20 45,85 75,75" fill="url(#facetTopLeft)" />
              <polygon points="120,20 75,75 120,70" fill="url(#facetTopCenter)" />
              <polygon points="120,20 120,70 165,75" fill="url(#facetTopCenter)" />
              <polygon points="120,20 165,75 195,85" fill="url(#facetTopRight)" />

              {/* Upper Table & Mid Girdle Facets */}
              <polygon points="45,85 30,140 60,135 75,75" fill="url(#facetMidLeft)" />
              <polygon points="75,75 60,135 100,120 120,70" fill="url(#facetMidTable)" />
              <polygon points="120,70 100,120 140,120" fill="url(#facetCoreCenter)" />
              <polygon points="120,70 140,120 180,135 165,75" fill="url(#facetMidTable)" />
              <polygon points="165,75 180,135 210,140 195,85" fill="url(#facetMidRight)" />

              {/* Central Brilliant Core Gem */}
              <polygon points="100,120 80,160 120,185 160,160 140,120" fill="url(#facetCoreCenter)" />
              <polygon points="60,135 30,140 55,185 80,160 100,120" fill="url(#facetMidLeft)" />
              <polygon points="140,120 160,160 185,185 210,140 180,135" fill="url(#facetMidRight)" />

              {/* Lower Pavilion Facets (Tapering to Culet) */}
              <polygon points="30,140 55,185 85,220 60,215" fill="url(#facetBottomLeft)" />
              <polygon points="55,185 85,220 120,256 80,160" fill="url(#facetBottomLeft)" />
              <polygon points="80,160 120,185 120,256" fill="url(#facetBottomCenter)" />
              <polygon points="120,185 160,160 120,256" fill="url(#facetBottomCenter)" />
              <polygon points="160,160 120,256 155,220 185,185" fill="url(#facetBottomRight)" />
              <polygon points="210,140 185,185 155,220 180,215" fill="url(#facetBottomRight)" />

              {/* Specular Crisp Reflective Edge Lines */}
              <line x1="120" y1="20" x2="120" y2="70" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.8" />
              <line x1="120" y1="70" x2="100" y2="120" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.75" />
              <line x1="100" y1="120" x2="140" y2="120" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.9" />
              <line x1="120" y1="70" x2="140" y2="120" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.75" />
              <line x1="100" y1="120" x2="120" y2="185" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.85" />
              <line x1="140" y1="120" x2="120" y2="185" stroke="#FFFFFF" strokeWidth="1" strokeOpacity="0.85" />
              <line x1="120" y1="185" x2="120" y2="256" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.85" />
              <line x1="75" y1="75" x2="165" y2="75" stroke="#DDD6FE" strokeWidth="0.8" strokeOpacity="0.6" />
              <line x1="60" y1="135" x2="180" y2="135" stroke="#DDD6FE" strokeWidth="0.8" strokeOpacity="0.6" />
              <line x1="80" y1="160" x2="160" y2="160" stroke="#C4B5FD" strokeWidth="0.8" strokeOpacity="0.6" />

              {/* Specular Highlight Sheen on Upper Table */}
              <ellipse cx="120" cy="85" rx="16" ry="6" fill="#FFFFFF" fillOpacity="0.35" transform="rotate(-15 120 85)" />

              {/* ========================================================================= */}
              {/* PHASE B: Luminous Violet & White Fracture Lines Propagation */}
              {/* ========================================================================= */}
              {phase === 'fracture' && (
                <g className="animate-crack-burst">
                  {/* Central Spine Fracture */}
                  <path
                    d="M 120,20 L 116,55 L 123,72 L 105,115 L 124,145 L 112,185 L 122,225 L 120,256"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    filter="url(#crystalGlow)"
                    className="drop-shadow-[0_0_8px_#FFFFFF]"
                  />
                  {/* Left Branching Cracks */}
                  <path
                    d="M 116,55 L 75,75 L 50,110 L 30,140"
                    fill="none"
                    stroke="#E9DFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    filter="url(#crystalGlow)"
                  />
                  <path
                    d="M 105,115 L 80,160 L 55,185"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    filter="url(#crystalGlow)"
                  />
                  {/* Right Branching Cracks */}
                  <path
                    d="M 123,72 L 165,75 L 190,110 L 210,140"
                    fill="none"
                    stroke="#E9DFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    filter="url(#crystalGlow)"
                  />
                  <path
                    d="M 124,145 L 160,160 L 185,185"
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    filter="url(#crystalGlow)"
                  />
                  {/* Lower Pavilion Cracks */}
                  <path
                    d="M 112,185 L 85,220"
                    fill="none"
                    stroke="#E9DFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 122,225 L 155,220"
                    fill="none"
                    stroke="#E9DFFF"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </g>
              )}
            </svg>
          </div>
        )}

        {/* ========================================================================= */}
        {/* PHASE C & E: 20 Faceted Geometric Shards Shatter & Flight to XP Counter */}
        {/* ========================================================================= */}
        {(phase === 'smash' || phase === 'flight' || phase === 'impact') && !reducedMotion && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            {/* Initial Luminous Shockwave Ring at Epicenter */}
            <div className="absolute w-24 h-24 rounded-full border-2 border-[#E9DFFF] bg-[#7C4DEF]/30 animate-ring-expand pointer-events-none" />

            {GENERATED_SHARDS.map((shard) => {
              const isFlight = phase === 'flight' || phase === 'impact';
              const isImpact = phase === 'impact';

              // Initial explosion target
              const burstX = Math.cos(shard.angle) * shard.distance;
              const burstY = Math.sin(shard.angle) * shard.distance;

              // Arc curved control factor for natural curve to header
              const arcOffset = shard.curvature * 80;

              return (
                <div
                  key={shard.id}
                  className="absolute transition-transform will-change-transform"
                  style={{
                    width: shard.width,
                    height: shard.height,
                    transform: isImpact
                      ? `translate(${deltaX}px, ${deltaY}px) scale(0) rotate(${shard.rotation * 3}deg)`
                      : isFlight
                      ? `translate(${deltaX + arcOffset}px, ${deltaY}px) scale(0.2) rotate(${shard.rotation * 2}deg)`
                      : `translate(${burstX}px, ${burstY}px) scale(1) rotate(${shard.rotation}deg)`,
                    transitionProperty: 'transform, opacity',
                    transitionDuration: isImpact ? '250ms' : isFlight ? `${shard.flightDuration}ms` : '350ms',
                    transitionTimingFunction: isFlight ? 'cubic-bezier(0.38, 0.05, 0.15, 1)' : 'cubic-bezier(0.12, 0.8, 0.32, 1)',
                    transitionDelay: isFlight ? `${shard.flightDelay - 950}ms` : '0ms',
                    opacity: isImpact ? 0 : 1
                  }}
                >
                  <svg
                    viewBox={`0 0 ${shard.width} ${shard.height}`}
                    className="w-full h-full drop-shadow-[0_2px_8px_rgba(124,77,239,0.6)]"
                  >
                    <polygon
                      points={shard.points}
                      fill={shard.fill}
                      stroke={shard.stroke}
                      strokeWidth="1.2"
                    />
                  </svg>
                </div>
              );
            })}
          </div>
        )}

        {/* ========================================================================= */}
        {/* PHASE D & E: Authoritative Reward Reveal (+N XP) Card */}
        {/* ========================================================================= */}
        {(phase === 'smash' || phase === 'flight' || phase === 'impact' || reducedMotion) && (
          <div
            className={`relative z-20 flex flex-col items-center justify-center p-6 sm:p-7 rounded-3xl bg-[#FFFCF7]/95 dark:bg-[#18181B]/95 border border-[#7C4DEF]/40 shadow-[0_16px_48px_rgba(124,77,239,0.35)] backdrop-blur-md max-w-sm w-full mx-4 text-center transform transition-all duration-500 ${
              phase === 'impact'
                ? 'scale-100 opacity-90'
                : 'scale-100 opacity-100 animate-reward-card-pop'
            }`}
          >
            {/* Luminous Pulsing Border Glow */}
            <div className="absolute inset-0 rounded-3xl bg-gradient-to-b from-[#7C4DEF]/15 to-transparent pointer-events-none" />

            {/* Micro Sparkle Icon */}
            <div className="relative mb-2 flex items-center justify-center">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#7C4DEF] to-[#6337D6] flex items-center justify-center text-white shadow-[0_6px_20px_rgba(124,77,239,0.45)]">
                <Trophy className="w-7 h-7 text-[#E9DFFF]" />
              </div>
            </div>

            {/* Authoritative Earned XP Badge */}
            <div className="space-y-1 relative z-10">
              <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#E9DFFF] dark:bg-[#7C4DEF]/25 text-[#7C4DEF] dark:text-[#C4B5FD] font-black text-2xl tracking-wider font-mono shadow-sm border border-[#7C4DEF]/30">
                <span>+{earnedXp} XP</span>
                <Sparkles className="w-5 h-5 text-[#7C4DEF] dark:text-[#C4B5FD] animate-spin" />
              </div>

              <h4 className="text-sm font-bold text-[#171613] dark:text-[#F4F0E8] pt-1">
                {sourceTitle ? `${sourceTitle} Completed!` : 'Quiz Successfully Completed!'}
              </h4>
              <p className="text-xs text-[#625F58] dark:text-[#A8A29E] font-medium">
                Crystal shattered &amp; XP delivered to your profile
              </p>
            </div>

            {/* Real-time Count-up Display into Student's Lifetime Total */}
            <div className="mt-4 pt-3 border-t border-[#E5DACE] dark:border-zinc-800 w-full flex items-center justify-between px-3 font-mono text-xs">
              <span className="text-[#625F58] dark:text-[#A8A29E] font-semibold">Total Lifetime XP</span>
              <span className={`font-black text-base font-mono transition-transform duration-200 ${
                phase === 'impact' ? 'text-[#7C4DEF] scale-110' : 'text-[#7C4DEF]'
              }`}>
                {displayedTotalXp.toLocaleString()} XP
              </span>
            </div>

            {/* Visual confirmation badge */}
            <div className="mt-2.5 flex items-center gap-1.5 text-[11px] font-mono text-[#065F46] dark:text-[#34D399]">
              <Check className="w-3.5 h-3.5" />
              <span>Confirmed on EliteLearnX Ledger</span>
            </div>
          </div>
        )}

      </div>
    </div>
  );

  // Render directly into document.body via Portal to escape any parent CSS overflow, transform, or stacking context
  if (typeof document !== 'undefined') {
    return createPortal(celebrationPortal, document.body);
  }

  return celebrationPortal;
}
