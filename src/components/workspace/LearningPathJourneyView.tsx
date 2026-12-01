import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  CheckCircle2, 
  Lock, 
  Award, 
  Sparkles, 
  ChevronRight, 
  PlayCircle,
  FileText,
  RotateCcw,
  Star
} from 'lucide-react';
import { LearningPathCourse, UserLearningProgress, LearningPathLesson } from '../../types';

export interface JourneyAnimationConfig {
  fromLessonId: string;
  toId: string; // lesson ID or 'master-test'
  completedScore?: number;
  xpEarned?: number;
}

interface LearningPathJourneyViewProps {
  course: LearningPathCourse;
  progress: UserLearningProgress;
  onSelectLesson: (lessonId: string) => void;
  onStartMasterTest: () => void;
  onOpenRevision?: () => void;
  pendingAnimation?: JourneyAnimationConfig | null;
  onClearAnimation?: () => void;
}

// Particle interface for celebratory burst
interface SparkParticle {
  id: number;
  x: number;
  y: number;
  angle: number;
  distance: number;
  size: number;
  color: string;
  delay: number;
}

export default function LearningPathJourneyView({
  course,
  progress,
  onSelectLesson,
  onStartMasterTest,
  onOpenRevision,
  pendingAnimation,
  onClearAnimation
}: LearningPathJourneyViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const nodeAnchorRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const masterTestAnchorRef = useRef<HTMLDivElement>(null);
  const activePathRef = useRef<SVGPathElement | null>(null);

  // Measured coordinates for node anchors (relative to container)
  const [anchorCoords, setAnchorCoords] = useState<Map<string, { x: number; y: number }>>(new Map());

  // Animation states
  const [isAnimatingTrail, setIsAnimatingTrail] = useState<boolean>(false);
  const [trailProgress, setTrailProgress] = useState<number>(0); // 0 to 1
  const [animatingSegment, setAnimatingSegment] = useState<{ fromId: string; toId: string } | null>(null);
  const [newlyUnlockedNodeId, setNewlyUnlockedNodeId] = useState<string | null>(null);
  const [showUnlockToast, setShowUnlockToast] = useState<{ title: string; subtitle?: string } | null>(null);
  const [particles, setParticles] = useState<SparkParticle[]>([]);
  const [screenReaderAnnouncement, setScreenReaderAnnouncement] = useState<string>('');

  // Check user motion preference
  const prefersReducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Measure anchor positions on mount and container resize
  const updateAnchorPositions = () => {
    if (!containerRef.current) return;
    const containerRect = containerRef.current.getBoundingClientRect();
    const newCoords = new Map<string, { x: number; y: number }>();

    // Measure lesson node anchors
    nodeAnchorRefs.current.forEach((el, id) => {
      if (el) {
        const rect = el.getBoundingClientRect();
        newCoords.set(id, {
          x: rect.left - containerRect.left + rect.width / 2,
          y: rect.top - containerRect.top + rect.height / 2
        });
      }
    });

    // Measure master test milestone anchor
    if (masterTestAnchorRef.current) {
      const rect = masterTestAnchorRef.current.getBoundingClientRect();
      newCoords.set('master-test', {
        x: rect.left - containerRect.left + rect.width / 2,
        y: rect.top - containerRect.top + rect.height / 2
      });
    }

    setAnchorCoords(newCoords);
  };

  useEffect(() => {
    updateAnchorPositions();
    const ro = new ResizeObserver(() => {
      updateAnchorPositions();
    });
    if (containerRef.current) {
      ro.observe(containerRef.current);
    }
    window.addEventListener('resize', updateAnchorPositions);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateAnchorPositions);
    };
  }, [course.lessons.length]);

  // Handle pending animation sequence triggered on lesson completion
  useEffect(() => {
    if (!pendingAnimation) return;

    const { fromLessonId, toId } = pendingAnimation;

    // Check if target node is valid
    const targetLesson = course.lessons.find(l => l.id === toId);
    const targetTitle = targetLesson ? targetLesson.title : (toId === 'master-test' ? 'Master Assessment' : 'Next Stage');

    // If user prefers reduced motion: immediately activate target node without trail
    if (prefersReducedMotion) {
      setNewlyUnlockedNodeId(toId);
      setShowUnlockToast({ title: targetTitle, subtitle: 'Lesson ready to study' });
      setScreenReaderAnnouncement(`Next lesson unlocked: ${targetTitle}`);
      const timer = setTimeout(() => {
        setNewlyUnlockedNodeId(null);
        setShowUnlockToast(null);
        if (onClearAnimation) onClearAnimation();
      }, 2500);
      return () => clearTimeout(timer);
    }

    // Phase 1: Small preparation delay, ensure anchor coordinates are fresh
    updateAnchorPositions();
    setAnimatingSegment({ fromId: fromLessonId, toId });
    setIsAnimatingTrail(true);
    setTrailProgress(0);

    let animationFrameId: number;
    const startTime = performance.now();
    const duration = 750; // 750ms trail travel (within 600-900ms spec)

    // Smooth cubic-bezier(0.2, 0.8, 0.25, 1) easing function
    const easeOutCubic = (t: number) => {
      return 1 - Math.pow(1 - t, 3);
    };

    const animateTrail = (currentTime: number) => {
      const elapsed = currentTime - startTime;
      const rawProgress = Math.min(1, elapsed / duration);
      const eased = easeOutCubic(rawProgress);

      setTrailProgress(eased);

      if (rawProgress < 1) {
        animationFrameId = requestAnimationFrame(animateTrail);
      } else {
        // Phase 2 complete -> Phase 3: Next Node Activation!
        setIsAnimatingTrail(false);
        setTrailProgress(1);
        setNewlyUnlockedNodeId(toId);
        setShowUnlockToast({ title: targetTitle, subtitle: 'Journey path unlocked' });
        setScreenReaderAnnouncement(`Success! Next lesson unlocked: ${targetTitle}`);

        // Generate 8 delicate sparkling burst particles around next node anchor
        const targetCoord = anchorCoords.get(toId);
        if (targetCoord) {
          const newParticles: SparkParticle[] = Array.from({ length: 8 }).map((_, i) => {
            const angle = (i * (360 / 8)) * (Math.PI / 180);
            return {
              id: Date.now() + i,
              x: targetCoord.x,
              y: targetCoord.y,
              angle,
              distance: 28 + Math.random() * 16,
              size: 4 + Math.random() * 3,
              color: i % 2 === 0 ? '#7C4DEF' : '#F59E0B',
              delay: i * 40
            };
          });
          setParticles(newParticles);
        }

        // Phase 4: Settle into normal state after spring duration (800ms)
        const settleTimer = setTimeout(() => {
          setNewlyUnlockedNodeId(null);
          setParticles([]);
          setAnimatingSegment(null);
          if (onClearAnimation) onClearAnimation();
        }, 1200);

        const toastTimer = setTimeout(() => {
          setShowUnlockToast(null);
        }, 3200);

        return () => {
          clearTimeout(settleTimer);
          clearTimeout(toastTimer);
        };
      }
    };

    animationFrameId = requestAnimationFrame(animateTrail);

    return () => {
      if (animationFrameId) cancelAnimationFrame(animationFrameId);
    };
  }, [pendingAnimation, anchorCoords, prefersReducedMotion]);

  // Total course completion calculations
  const completedCount = progress.completedLessonIds.length;
  const totalLessons = course.lessons.length;
  const progressPercent = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0;
  const allLessonsCompleted = completedCount === totalLessons;

  // Build connecting curve paths between consecutive nodes
  const connectorSegments = useMemo(() => {
    const segments: Array<{
      id: string;
      fromId: string;
      toId: string;
      pathD: string;
      isCompleted: boolean;
      isAvailable: boolean;
      p1: { x: number; y: number };
      p2: { x: number; y: number };
    }> = [];

    // Between consecutive lessons
    for (let i = 0; i < course.lessons.length - 1; i++) {
      const fromLesson = course.lessons[i];
      const toLesson = course.lessons[i + 1];
      const p1 = anchorCoords.get(fromLesson.id);
      const p2 = anchorCoords.get(toLesson.id);

      if (p1 && p2) {
        const dy = p2.y - p1.y;
        // Cubic Bézier curve with gentle S-curvature
        const pathD = `M ${p1.x} ${p1.y} C ${p1.x} ${p1.y + dy * 0.45}, ${p2.x} ${p2.y - dy * 0.45}, ${p2.x} ${p2.y}`;
        const isCompleted = progress.completedLessonIds.includes(fromLesson.id);
        const isAvailable = progress.unlockedLessonIds.includes(toLesson.id);

        segments.push({
          id: `${fromLesson.id}->${toLesson.id}`,
          fromId: fromLesson.id,
          toId: toLesson.id,
          pathD,
          isCompleted,
          isAvailable,
          p1,
          p2
        });
      }
    }

    // Between last lesson and Master Test milestone
    if (course.lessons.length > 0) {
      const lastLesson = course.lessons[course.lessons.length - 1];
      const p1 = anchorCoords.get(lastLesson.id);
      const p2 = anchorCoords.get('master-test');

      if (p1 && p2) {
        const dy = p2.y - p1.y;
        const pathD = `M ${p1.x} ${p1.y} C ${p1.x} ${p1.y + dy * 0.45}, ${p2.x} ${p2.y - dy * 0.45}, ${p2.x} ${p2.y}`;
        const isCompleted = progress.completedLessonIds.includes(lastLesson.id);

        segments.push({
          id: `${lastLesson.id}->master-test`,
          fromId: lastLesson.id,
          toId: 'master-test',
          pathD,
          isCompleted,
          isAvailable: allLessonsCompleted,
          p1,
          p2
        });
      }
    }

    return segments;
  }, [course.lessons, anchorCoords, progress.completedLessonIds, progress.unlockedLessonIds, allLessonsCompleted]);

  // Compute comet orb position along the active path
  const activeCometPosition = useMemo(() => {
    if (!isAnimatingTrail || !animatingSegment || !activePathRef.current) {
      return null;
    }
    try {
      const totalLen = activePathRef.current.getTotalLength();
      const currentPoint = activePathRef.current.getPointAtLength(trailProgress * totalLen);
      return { x: currentPoint.x, y: currentPoint.y };
    } catch {
      return null;
    }
  }, [isAnimatingTrail, trailProgress, animatingSegment]);

  return (
    <div className="space-y-6">
      
      {/* Accessible Screen Reader Announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {screenReaderAnnouncement}
      </div>

      {/* Header bar above the roadmap */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-[#E5DACE] dark:border-[#333333]">
        <div className="flex items-center gap-2">
          <div className="h-2 w-2 rounded-full bg-[#7C4DEF] animate-pulse" />
          <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-[#302A36] dark:text-white">
            Curriculum Journey Roadmap ({totalLessons} Milestone Lessons)
          </h3>
        </div>

        <div className="flex items-center gap-2.5">
          {progress.masterTestCompleted && onOpenRevision && (
            <button
              type="button"
              onClick={onOpenRevision}
              className="text-xs text-amber-800 dark:text-amber-300 hover:text-amber-900 font-semibold flex items-center gap-1.5 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800/40 cursor-pointer transition-all"
            >
              <FileText className="h-3.5 w-3.5" /> Course Quick Revision
            </button>
          )}
        </div>
      </div>

      {/* Floating Toast Notification on Unlock */}
      {showUnlockToast && (
        <div className="fixed bottom-6 right-6 z-50 animate-fade-in">
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-[#FFFCF7] dark:bg-[#222222] border border-[#7C4DEF]/40 shadow-[0_10px_30px_rgba(124,77,239,0.25)] text-left">
            <div className="h-9 w-9 rounded-xl bg-[#7C4DEF] text-white flex items-center justify-center shrink-0 shadow-sm animate-node-spring">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#7C4DEF]">
                <span>Journey Progression</span>
              </div>
              <h5 className="text-xs font-extrabold text-[#302A36] dark:text-white truncate max-w-[240px]">
                {showUnlockToast.title}
              </h5>
              <span className="text-[10px] text-[#766C78] dark:text-[#A8A29E]">
                {showUnlockToast.subtitle || 'Next lesson ready to begin'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Journey Map Container with SVG Connecting Trails Overlay */}
      <div 
        ref={containerRef}
        className="relative bg-transparent rounded-3xl p-1 sm:p-3"
      >
        {/* SVG Curved Connectors Overlay Layer */}
        <svg 
          className="absolute inset-0 w-full h-full pointer-events-none z-0"
          style={{ overflow: 'visible' }}
          aria-hidden="true"
        >
          <defs>
            {/* Glowing violet drop filter for the energy trail */}
            <filter id="violetGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Radiant gradient for the travelling energy orb */}
            <radialGradient id="energyOrbGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="40%" stopColor="#A881FF" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#7C4DEF" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* 1. Base Static Connector Paths */}
          {connectorSegments.map((segment) => {
            const isCompletedSegment = segment.isCompleted && segment.isAvailable;
            const isCurrentlyAnimating = animatingSegment?.fromId === segment.fromId && animatingSegment?.toId === segment.toId;

            return (
              <g key={segment.id}>
                {/* Background base track (Neutral) */}
                <path
                  d={segment.pathD}
                  fill="none"
                  stroke="currentColor"
                  className="text-[#E5DACE] dark:text-[#333333]"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="6 6"
                />

                {/* Completed Solid Violet Path */}
                {isCompletedSegment && !isCurrentlyAnimating && (
                  <path
                    d={segment.pathD}
                    fill="none"
                    stroke="#D8C9FF"
                    className="dark:stroke-[#5B3BA8]"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                )}
              </g>
            );
          })}

          {/* 2. Active Violet Energy Trail Travelling Along Connecting Path */}
          {connectorSegments.map((segment) => {
            const isCurrentlyAnimating = animatingSegment?.fromId === segment.fromId && animatingSegment?.toId === segment.toId;
            if (!isCurrentlyAnimating) return null;

            return (
              <g key={`animating-${segment.id}`}>
                {/* Active path reference used to measure length and animate dash offset */}
                <path
                  ref={activePathRef}
                  d={segment.pathD}
                  fill="none"
                  stroke="#7C4DEF"
                  strokeWidth="5"
                  strokeLinecap="round"
                  filter="url(#violetGlow)"
                  style={{
                    strokeDasharray: 400,
                    strokeDashoffset: 400 * (1 - trailProgress)
                  }}
                />

                {/* Additional soft ambient energy aura */}
                <path
                  d={segment.pathD}
                  fill="none"
                  stroke="#A881FF"
                  strokeWidth="9"
                  strokeLinecap="round"
                  opacity={0.35}
                  filter="url(#violetGlow)"
                  style={{
                    strokeDasharray: 400,
                    strokeDashoffset: 400 * (1 - trailProgress)
                  }}
                />
              </g>
            );
          })}

          {/* 3. Travelling Glowing Comet / Energy Particle */}
          {activeCometPosition && isAnimatingTrail && (
            <g transform={`translate(${activeCometPosition.x}, ${activeCometPosition.y})`}>
              {/* Outer atmospheric soft glow */}
              <circle r="14" fill="url(#energyOrbGlow)" />
              {/* Mid ring */}
              <circle r="7" fill="#7C4DEF" opacity="0.6" />
              {/* Brilliant white core */}
              <circle r="4" fill="#FFFFFF" stroke="#7C4DEF" strokeWidth="2" />
            </g>
          )}

          {/* 4. Particle Burst at Destination Node upon Arrival */}
          {particles.map((p) => {
            const rad = p.angle;
            const targetX = p.x + Math.cos(rad) * p.distance;
            const targetY = p.y + Math.sin(rad) * p.distance;

            return (
              <circle
                key={p.id}
                cx={p.x}
                cy={p.y}
                r={p.size}
                fill={p.color}
                className="animate-fade-in"
                style={{
                  transition: 'all 500ms cubic-bezier(0.2, 0.8, 0.25, 1)',
                  transform: `translate(${Math.cos(rad) * p.distance}px, ${Math.sin(rad) * p.distance}px) scale(0.2)`,
                  opacity: 0
                }}
              />
            );
          })}
        </svg>

        {/* Nodes Roadmap Stack */}
        <div className="relative z-10 space-y-4">
          {course.lessons.map((lesson, idx) => {
            const isUnlocked = progress.unlockedLessonIds.includes(lesson.id) || idx === 0;
            const isCompleted = progress.completedLessonIds.includes(lesson.id);
            const isNewlyUnlocked = newlyUnlockedNodeId === lesson.id;
            const score = progress.lessonScores[lesson.id];
            const attempts = progress.lessonAttempts[lesson.id] || 0;
            const isInProgress = attempts > 0 && !isCompleted;

            // Determine Visual State System (A: Locked, B: Available, C: In Progress, D: Completed, E: Newly Unlocked)
            let nodeState: 'locked' | 'available' | 'in_progress' | 'completed' | 'newly_unlocked' = 'locked';
            if (isNewlyUnlocked) {
              nodeState = 'newly_unlocked';
            } else if (isCompleted) {
              nodeState = 'completed';
            } else if (isInProgress) {
              nodeState = 'in_progress';
            } else if (isUnlocked) {
              nodeState = 'available';
            }

            return (
              <div
                key={lesson.id}
                onClick={() => {
                  if (isUnlocked) {
                    onSelectLesson(lesson.id);
                  }
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && isUnlocked) {
                    e.preventDefault();
                    onSelectLesson(lesson.id);
                  }
                }}
                tabIndex={isUnlocked ? 0 : -1}
                role="button"
                aria-label={`Lesson ${idx + 1}: ${lesson.title}. State: ${nodeState.replace('_', ' ')}. ${isCompleted ? `Score ${score}%` : ''}`}
                className={`group relative p-4 sm:p-5 rounded-3xl border transition-all duration-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 outline-none focus-visible:ring-2 focus-visible:ring-[#7C4DEF] ${
                  nodeState === 'newly_unlocked'
                    ? 'animate-node-spring animate-node-pulse bg-[#FFFCF7] dark:bg-[#222222] border-[#7C4DEF] shadow-[0_0_24px_rgba(124,77,239,0.35)] scale-[1.02] cursor-pointer'
                    : nodeState === 'completed'
                    ? 'bg-[#FFFCF7] dark:bg-[#222222] border-emerald-300 dark:border-emerald-700/50 hover:border-emerald-400 shadow-xs cursor-pointer'
                    : nodeState === 'in_progress'
                    ? 'bg-[#FFFCF7] dark:bg-[#222222] border-amber-300 dark:border-amber-600/50 shadow-xs cursor-pointer'
                    : nodeState === 'available'
                    ? 'bg-[#FFFCF7] dark:bg-[#222222] border-[#D8C9FF] dark:border-[#7C4DEF]/40 hover:border-[#7C4DEF] hover:-translate-y-0.5 hover:shadow-[0_6px_20px_rgba(124,77,239,0.18)] cursor-pointer'
                    : 'bg-[#F0EFEC] dark:bg-[#1C1A17] border-[#E5DACE] dark:border-[#2E2A24] opacity-60 cursor-not-allowed select-none'
                }`}
              >
                <div className="flex items-center gap-3.5 sm:gap-4 min-w-0">
                  {/* Visual Node Anchor Point (Position is tracked by SVG) */}
                  <div
                    ref={(el) => {
                      if (el) nodeAnchorRefs.current.set(lesson.id, el);
                      else nodeAnchorRefs.current.delete(lesson.id);
                    }}
                    className={`h-12 w-12 sm:h-13 sm:w-13 shrink-0 rounded-2xl flex items-center justify-center font-bold text-sm transition-transform duration-300 group-hover:scale-105 shadow-xs ${
                      nodeState === 'newly_unlocked'
                        ? 'bg-[#7C4DEF] text-white ring-4 ring-[#7C4DEF]/30 animate-pulse'
                        : nodeState === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                        : nodeState === 'in_progress'
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                        : nodeState === 'available'
                        ? 'bg-[#F2EDFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#D8C9FF] dark:border-[#7C4DEF]/40'
                        : 'bg-[#E5DACE]/60 dark:bg-[#26241F] text-[#766C78] dark:text-[#A8A29E] border border-[#E5DACE] dark:border-[#333333]'
                    }`}
                  >
                    {nodeState === 'completed' ? (
                      <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
                    ) : nodeState === 'newly_unlocked' ? (
                      <Sparkles className="h-6 w-6 text-white animate-spin" style={{ animationDuration: '3s' }} />
                    ) : isUnlocked ? (
                      <span className="font-mono text-base font-extrabold">{idx + 1}</span>
                    ) : (
                      <Lock className="h-4 w-4" />
                    )}
                  </div>

                  {/* Lesson Information */}
                  <div className="min-w-0 flex-1 text-left">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C3B1FF]">
                        Lesson {idx + 1}
                      </span>

                      {nodeState === 'newly_unlocked' && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#7C4DEF] text-white flex items-center gap-1 shadow-xs animate-bounce">
                          <Sparkles className="h-3 w-3" /> Unlocked!
                        </span>
                      )}

                      {score !== undefined && (
                        <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md bg-[#FAF8F5] dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#333333] text-[#302A36] dark:text-[#E2DDD3]">
                          Score: {score}%
                        </span>
                      )}

                      {nodeState === 'in_progress' && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/40">
                          In Progress
                        </span>
                      )}
                    </div>

                    <h4 className="text-sm sm:text-base font-extrabold text-[#302A36] dark:text-white mt-0.5 truncate group-hover:text-[#7C4DEF] transition-colors">
                      {lesson.title}
                    </h4>
                    <p className="text-xs text-[#766C78] dark:text-[#A8A29E] line-clamp-1 mt-0.5">
                      {lesson.subtitle || 'Master the progressive core concepts and reasoned assessment.'}
                    </p>
                  </div>
                </div>

                {/* Right Action / State Indicator */}
                <div className="flex items-center justify-end sm:justify-start gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E5DACE]/60 dark:border-[#333333]">
                  {isUnlocked && !isCompleted && (
                    <span className="px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold flex items-center gap-1.5 min-h-[38px] shadow-xs group-hover:scale-102 transition-all cursor-pointer">
                      <span>{isInProgress ? 'Resume Lesson' : 'Start Lesson'}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </span>
                  )}

                  {isCompleted && (
                    <div className="text-right">
                      <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Completed (+50 XP)
                      </span>
                      <span className="text-[10px] text-[#766C78] dark:text-[#A8A29E] block">Click to review</span>
                    </div>
                  )}

                  {!isUnlocked && (
                    <span className="text-xs text-[#766C78] dark:text-[#78716C] font-medium flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F5] dark:bg-[#201F1F] border border-[#E5DACE] dark:border-[#333333]">
                      <Lock className="h-3.5 w-3.5" /> Locked
                    </span>
                  )}
                </div>
              </div>
            );
          })}

          {/* Master Test Milestone Node (Final Destination) */}
          <div
            ref={masterTestAnchorRef}
            onClick={() => {
              if (allLessonsCompleted) {
                onStartMasterTest();
              }
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && allLessonsCompleted) {
                e.preventDefault();
                onStartMasterTest();
              }
            }}
            tabIndex={allLessonsCompleted ? 0 : -1}
            role="button"
            aria-label={`Master Assessment. Status: ${allLessonsCompleted ? 'Unlocked' : 'Locked'}. Reward: 150 XP`}
            className={`group relative p-5 sm:p-6 rounded-3xl border transition-all duration-300 flex flex-col sm:flex-row sm:items-center justify-between gap-4 outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
              newlyUnlockedNodeId === 'master-test'
                ? 'animate-node-spring animate-node-pulse bg-[#FFFCF7] dark:bg-[#222222] border-amber-500 shadow-[0_0_28px_rgba(245,158,11,0.35)] scale-[1.02] cursor-pointer'
                : allLessonsCompleted
                ? 'bg-[#FFFCF7] dark:bg-[#222222] border-amber-400/80 dark:border-amber-600/60 hover:border-amber-500 shadow-md cursor-pointer'
                : 'bg-[#F0EFEC] dark:bg-[#1C1A17] border-[#E5DACE] dark:border-[#2E2A24] opacity-70 cursor-not-allowed select-none'
            }`}
          >
            <div className="flex items-center gap-4 min-w-0">
              <div className={`h-13 w-13 shrink-0 rounded-2xl flex items-center justify-center font-bold text-sm shadow-xs ${
                progress.masterTestCompleted
                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40'
                  : allLessonsCompleted
                  ? 'bg-amber-500 text-white ring-4 ring-amber-500/20'
                  : 'bg-[#E5DACE]/60 dark:bg-[#26241F] text-[#766C78] dark:text-[#A8A29E] border border-[#E5DACE] dark:border-[#333333]'
              }`}>
                <Award className="h-6 w-6" />
              </div>

              <div className="text-left min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                    Grand Milestone Assessment
                  </span>
                  {allLessonsCompleted && !progress.masterTestCompleted && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-white animate-pulse">
                      Ready!
                    </span>
                  )}
                </div>
                <h4 className="text-base font-extrabold text-[#302A36] dark:text-white mt-0.5">
                  {course.masterTest?.title || 'Master Comprehensive Assessment'}
                </h4>
                <p className="text-xs text-[#766C78] dark:text-[#A8A29E] line-clamp-1 mt-0.5">
                  Verify end-to-end active recall mastery and claim +150 XP.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end sm:justify-start gap-3 shrink-0">
              {allLessonsCompleted ? (
                <button
                  type="button"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs flex items-center gap-1.5 shadow-sm transition-all active:scale-95 cursor-pointer"
                >
                  <Award className="h-4 w-4" />
                  <span>{progress.masterTestCompleted ? 'Retake Master Test' : 'Launch Master Test (+150 XP)'}</span>
                </button>
              ) : (
                <span className="text-xs text-[#766C78] dark:text-[#78716C] flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF8F5] dark:bg-[#201F1F] border border-[#E5DACE] dark:border-[#333333]">
                  <Lock className="h-3.5 w-3.5" /> Complete prior {totalLessons - completedCount} lessons
                </span>
              )}
            </div>
          </div>
        </div>

      </div>

    </div>
  );
}
