import React, { useEffect, useRef, useState, useCallback } from 'react';

export interface TransitionOrigin {
  x: number;
  y: number;
}

interface ThemeTransitionOverlayProps {
  active: boolean;
  targetTheme: 'light' | 'dark' | null;
  origin: TransitionOrigin | null;
  onCommitTheme: () => void;
  onComplete: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  maxLife: number;
  currentLife: number;
  drag: number;
  gravity: number;
}

interface TrailPoint {
  x: number;
  y: number;
  size: number;
  alpha: number;
  time: number;
}

export default function ThemeTransitionOverlay({
  active,
  targetTheme,
  origin,
  onCommitTheme,
  onComplete,
}: ThemeTransitionOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fallbackMaskRef = useRef<HTMLDivElement | null>(null);
  const animFrameId = useRef<number | null>(null);
  const [usingNativeVT, setUsingNativeVT] = useState(false);
  const committedRef = useRef(false);

  // Easing helpers
  const easeInQuad = (t: number) => t * t;
  const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
  const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);
  const easeInOutCubic = (t: number) =>
    t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const runAnimation = useCallback(() => {
    if (!active || !targetTheme) return;

    committedRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Viewport dimensions & DPR
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    // Suppress standard element transitions so clip-path reveal is crisp
    document.documentElement.setAttribute('data-theme-animating', 'true');

    // Targets & timings
    const isToDark = targetTheme === 'dark';
    const startTime = performance.now();

    // Coordinates
    const startX = origin?.x ?? (isToDark ? width * 0.85 : width * 0.5);
    const startY = origin?.y ?? (isToDark ? 36 : height + 40);

    // Meteor impact destination: central workspace area
    const meteorTargetX = width * 0.5;
    const meteorTargetY = Math.min(height * 0.52, Math.max(height * 0.42, 260));

    // Sun coordinates: starts offscreen at top-left corner, rises diagonally into upper-left region (never center)
    const sunStartX = -Math.max(width * 0.05, 45);
    const sunStartY = -Math.max(height * 0.05, 45);
    const sunTargetX = Math.min(Math.max(width * 0.16, 90), 260);
    const sunTargetY = Math.min(Math.max(height * 0.16, 80), 200);

    // Max radius for circle reveal (diagonal distance across the entire viewport)
    const revealCenterX = isToDark ? meteorTargetX : sunTargetX;
    const revealCenterY = isToDark ? meteorTargetY : sunTargetY;
    const maxRadius =
      Math.hypot(
        Math.max(revealCenterX, width - revealCenterX),
        Math.max(revealCenterY, height - revealCenterY)
      ) + 60;

    // Particle arrays
    const particles: Particle[] = [];
    const trailPoints: TrailPoint[] = [];

    // Pre-allocate sunrise motes in the upper-left region
    const sunMotes: { x: number; y: number; speedX: number; speedY: number; size: number; phase: number; alpha: number }[] = [];
    if (!isToDark) {
      for (let i = 0; i < 28; i++) {
        sunMotes.push({
          x: sunTargetX + (Math.random() - 0.25) * width * 0.65,
          y: sunTargetY + (Math.random() - 0.25) * height * 0.65,
          speedX: 0.2 + Math.random() * 0.5,
          speedY: 0.35 + Math.random() * 0.75,
          size: 1.5 + Math.random() * 2.2,
          phase: Math.random() * Math.PI * 2,
          alpha: 0.2 + Math.random() * 0.45,
        });
      }
    }

    // Bezier control point for meteor trajectory (natural swooping arc)
    const midX = (startX + meteorTargetX) / 2;
    const cpX = midX + (meteorTargetX >= startX ? -30 : 30);
    const cpY = Math.min(startY, meteorTargetY) - 100;

    let impactTriggered = false;
    let shockwaveRadius = 0;
    let fallbackMaskRadius = 0;

    const commitThemeAtPoint = () => {
      if (committedRef.current) return;
      committedRef.current = true;

      // Check if browser supports View Transitions API
      const docWithVT = document as any;
      if (typeof docWithVT.startViewTransition === 'function') {
        try {
          setUsingNativeVT(true);
          const vt = docWithVT.startViewTransition(() => {
            onCommitTheme();
          });

          if (vt.ready && typeof vt.ready.then === 'function') {
            vt.ready.then(() => {
              const revealDuration = isToDark ? 710 : 600;
              const easing = isToDark ? 'cubic-bezier(0.22, 1, 0.36, 1)' : 'cubic-bezier(0.2, 0.8, 0.25, 1)';
              document.documentElement.animate(
                [
                  { clipPath: `circle(0px at ${revealCenterX}px ${revealCenterY}px)` },
                  { clipPath: `circle(${maxRadius}px at ${revealCenterX}px ${revealCenterY}px)` },
                ],
                {
                  duration: revealDuration,
                  easing: easing,
                  pseudoElement: '::view-transition-new(root)',
                  fill: 'forwards',
                }
              );
            }).catch(() => {
              // fallback gracefully
            });
          }
          return;
        } catch (e) {
          console.warn('View Transitions failed, using fallback:', e);
        }
      }

      // Fallback: direct commit + fallback overlay mask
      setUsingNativeVT(false);
      onCommitTheme();
    };

    // Frame render loop
    const render = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, width, height);

      // -------------------------------------------------------------
      // METEOR IMPACT (Light -> Dark)
      // -------------------------------------------------------------
      if (isToDark) {
        // Timeline:
        // 0 - 160ms: Stage A — Ignition at toggle origin
        // 160 - 540ms: Stage B — Meteor Flight to workspace center
        // 540 - 750ms: Stage C — Impact Flash, Shockwave launch, spark burst
        // 540 - 1280ms: Stage D — Expanding Dark Reveal + shockwave ring
        // 1280 - 1380ms: Teardown & cleanup

        // Stage A: Ignition (0 - 160ms)
        if (elapsed < 160) {
          const p = elapsed / 160;
          // Pulsing ignition ring at start origin
          const ringRadius = 4 + p * 20;
          const ringAlpha = (1 - p) * 0.85;

          ctx.save();
          ctx.beginPath();
          ctx.arc(startX, startY, ringRadius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(124, 77, 239, ${ringAlpha})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // Violet-white bright core
          const coreGrad = ctx.createRadialGradient(startX, startY, 0, startX, startY, 12);
          coreGrad.addColorStop(0, '#FFFFFF');
          coreGrad.addColorStop(0.4, 'rgba(124, 77, 239, 0.9)');
          coreGrad.addColorStop(1, 'rgba(124, 77, 239, 0)');
          ctx.fillStyle = coreGrad;
          ctx.beginPath();
          ctx.arc(startX, startY, 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Stage B: Meteor Flight (160 - 540ms)
        if (elapsed >= 160 && elapsed < 540) {
          const flightProgress = (elapsed - 160) / 380;
          const tEased = easeInQuad(flightProgress);

          // Quadratic Bezier interpolation
          const curX =
            (1 - tEased) * (1 - tEased) * startX +
            2 * (1 - tEased) * tEased * cpX +
            tEased * tEased * meteorTargetX;
          const curY =
            (1 - tEased) * (1 - tEased) * startY +
            2 * (1 - tEased) * tEased * cpY +
            tEased * tEased * meteorTargetY;

          // Add trail point
          trailPoints.push({
            x: curX,
            y: curY,
            size: 6 + tEased * 4,
            alpha: 1,
            time: elapsed,
          });

          // Emit small flight trail sparks
          if (Math.random() < 0.65) {
            particles.push({
              x: curX + (Math.random() - 0.5) * 8,
              y: curY + (Math.random() - 0.5) * 8,
              vx: (Math.random() - 0.5) * 2 - (meteorTargetX - startX) * 0.003,
              vy: (Math.random() - 0.5) * 2 - (meteorTargetY - startY) * 0.003,
              size: 1.5 + Math.random() * 2,
              color: Math.random() > 0.4 ? '#A78BFA' : '#FBBF24',
              alpha: 0.9,
              maxLife: 260,
              currentLife: 0,
              drag: 0.95,
              gravity: 0.05,
            });
          }

          // Draw tapered tail
          ctx.save();
          for (let i = trailPoints.length - 1; i >= 0; i--) {
            const tp = trailPoints[i];
            const age = elapsed - tp.time;
            if (age > 220) {
              trailPoints.splice(i, 1);
              continue;
            }
            const tailAlpha = (1 - age / 220) * 0.75;
            const tailSize = tp.size * (1 - age / 220);

            const trailGrad = ctx.createRadialGradient(tp.x, tp.y, 0, tp.x, tp.y, tailSize * 2.2);
            trailGrad.addColorStop(0, `rgba(255, 255, 255, ${tailAlpha})`);
            trailGrad.addColorStop(0.35, `rgba(124, 77, 239, ${tailAlpha * 0.9})`);
            trailGrad.addColorStop(0.8, `rgba(251, 146, 60, ${tailAlpha * 0.6})`);
            trailGrad.addColorStop(1, 'rgba(124, 77, 239, 0)');

            ctx.fillStyle = trailGrad;
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, tailSize * 2.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Draw Meteor Head
          const headRadius = 14 + tEased * 6;
          const headGrad = ctx.createRadialGradient(curX, curY, 0, curX, curY, headRadius);
          headGrad.addColorStop(0, '#FFFFFF');
          headGrad.addColorStop(0.3, '#E9DFFF');
          headGrad.addColorStop(0.65, '#7C4DEF');
          headGrad.addColorStop(0.9, '#F59E0B');
          headGrad.addColorStop(1, 'rgba(124, 77, 239, 0)');

          ctx.fillStyle = headGrad;
          ctx.beginPath();
          ctx.arc(curX, curY, headRadius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Stage C: Impact & Shockwave launch (at 540ms)
        if (elapsed >= 540 && !impactTriggered) {
          impactTriggered = true;
          commitThemeAtPoint();

          // Generate 50 impact burst particles radiating outward
          const burstColors = ['#FFFFFF', '#C4B5FD', '#8B5CF6', '#7C4DEF', '#FBBF24', '#F97316'];
          for (let i = 0; i < 52; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 4 + Math.random() * 11;
            particles.push({
              x: meteorTargetX,
              y: meteorTargetY,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              size: 2 + Math.random() * 3.5,
              color: burstColors[Math.floor(Math.random() * burstColors.length)],
              alpha: 1,
              maxLife: 380 + Math.random() * 320,
              currentLife: 0,
              drag: 0.93,
              gravity: 0.12,
            });
          }
        }

        // Stage C & D: Impact Flash & Expanding Shockwave (540 - 1300ms)
        if (elapsed >= 540) {
          const impactElapsed = elapsed - 540;

          // Controlled Impact Flash (540 - 720ms)
          if (impactElapsed < 180) {
            const flashP = impactElapsed / 180;
            const flashAlpha = (1 - flashP) * 0.75;
            const flashRadius = 40 + flashP * 120;

            ctx.save();
            const flashGrad = ctx.createRadialGradient(
              meteorTargetX,
              meteorTargetY,
              0,
              meteorTargetX,
              meteorTargetY,
              flashRadius
            );
            flashGrad.addColorStop(0, `rgba(255, 255, 255, ${flashAlpha})`);
            flashGrad.addColorStop(0.4, `rgba(124, 77, 239, ${flashAlpha * 0.8})`);
            flashGrad.addColorStop(0.8, `rgba(251, 146, 60, ${flashAlpha * 0.4})`);
            flashGrad.addColorStop(1, 'rgba(124, 77, 239, 0)');

            ctx.fillStyle = flashGrad;
            ctx.beginPath();
            ctx.arc(meteorTargetX, meteorTargetY, flashRadius, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Shockwave Ring expansion (540 - 1280ms)
          const revealP = Math.min(impactElapsed / 710, 1);
          shockwaveRadius = easeOutCubic(revealP) * maxRadius;
          fallbackMaskRadius = shockwaveRadius;

          if (revealP < 1) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(meteorTargetX, meteorTargetY, shockwaveRadius, 0, Math.PI * 2);

            // Double shockwave aura
            const shockAlpha = (1 - revealP * 0.85);
            ctx.strokeStyle = `rgba(139, 92, 246, ${shockAlpha * 0.9})`;
            ctx.lineWidth = Math.max(3, 7 * (1 - revealP * 0.7));
            ctx.shadowColor = '#8B5CF6';
            ctx.shadowBlur = 12;
            ctx.stroke();

            // Inner warm amber edge
            ctx.beginPath();
            ctx.arc(meteorTargetX, meteorTargetY, Math.max(0, shockwaveRadius - 4), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 191, 36, ${shockAlpha * 0.6})`;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // -------------------------------------------------------------
      // SUNRISE REVEAL (Dark -> Light)
      // -------------------------------------------------------------
      else {
        // Timeline (1200ms total duration):
        // 0 - 200ms: Stage A — Subtle pre-dawn glow begins at top-left
        // 150 - 500ms: Stage B — Sun ascends diagonally into upper-left region (350ms travel)
        // 450 - 1050ms: Stage C & D — Theme commit at 450ms; warm sunlight spreads gradually across viewport (600ms reveal)
        // 1050 - 1200ms: Stage E — Settling smoothly into final light theme

        // Stage A: Pre-Dawn Glow at Top-Left (0 - 450ms)
        const dawnFadeIn = Math.min(elapsed / 150, 1);
        const dawnFadeOut = elapsed > 250 ? Math.max(0, 1 - (elapsed - 250) / 200) : 1;
        const dawnAlpha = dawnFadeIn * dawnFadeOut * 0.42;

        if (dawnAlpha > 0.005) {
          ctx.save();
          const dawnGlowRadius = Math.max(width, height) * 0.55;
          const dawnGrad = ctx.createRadialGradient(
            sunTargetX * 0.7,
            sunTargetY * 0.7,
            0,
            sunTargetX * 0.7,
            sunTargetY * 0.7,
            dawnGlowRadius
          );
          // Soft natural dawn tones blending toward the dark sky
          dawnGrad.addColorStop(0, `rgba(255, 237, 213, ${dawnAlpha * 0.85})`);
          dawnGrad.addColorStop(0.3, `rgba(251, 191, 36, ${dawnAlpha * 0.5})`);
          dawnGrad.addColorStop(0.65, `rgba(124, 77, 239, ${dawnAlpha * 0.2})`);
          dawnGrad.addColorStop(1, 'rgba(124, 77, 239, 0)');
          ctx.fillStyle = dawnGrad;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }

        // Stage B: Diagonal Sun Ascent & Rays (150ms - 500ms: 350ms duration)
        let currentSunX = sunStartX;
        let currentSunY = sunStartY;

        if (elapsed >= 150) {
          // Diagonal movement speed: exactly 350ms duration (150ms -> 500ms)
          const riseP = Math.min((elapsed - 150) / 350, 1);
          const riseEased = easeOutCubic(riseP);
          // Moves smoothly from top-left offscreen edge into upper-left quadrant (never center)
          currentSunX = sunStartX + riseEased * (sunTargetX - sunStartX);
          currentSunY = sunStartY + riseEased * (sunTargetY - sunStartY);

          // Trigger theme commit at 450ms (when sun is ~85% into position, spreading across the screen)
          if (elapsed >= 450 && !impactTriggered) {
            impactTriggered = true;
            commitThemeAtPoint();
          }

          // Rotating Soft Sunlight Beams
          ctx.save();
          ctx.translate(currentSunX, currentSunY);
          const rayRotation = (elapsed - 150) * 0.0006;
          ctx.rotate(rayRotation);

          const rayCount = 14;
          const rayFadeIn = Math.min((elapsed - 150) / 250, 1);
          const rayFadeOut = elapsed > 950 ? Math.max(0, 1 - (elapsed - 950) / 200) : 1;
          const rayAlpha = rayFadeIn * rayFadeOut * 0.24;

          if (rayAlpha > 0.005) {
            const rayLength = Math.max(width, height) * 0.65;
            for (let i = 0; i < rayCount; i++) {
              const angle = (i * Math.PI * 2) / rayCount;
              ctx.save();
              ctx.rotate(angle);
              const rayGrad = ctx.createLinearGradient(0, 0, 0, rayLength);
              // Natural sunlight tones (soft ivory cream, golden amber)
              rayGrad.addColorStop(0, `rgba(255, 250, 235, ${rayAlpha})`);
              rayGrad.addColorStop(0.4, `rgba(254, 240, 138, ${rayAlpha * 0.6})`);
              rayGrad.addColorStop(0.75, `rgba(251, 191, 36, ${rayAlpha * 0.2})`);
              rayGrad.addColorStop(1, 'rgba(254, 240, 138, 0)');

              ctx.fillStyle = rayGrad;
              ctx.beginPath();
              ctx.moveTo(-14, 24);
              ctx.lineTo(14, 24);
              ctx.lineTo(3, rayLength);
              ctx.lineTo(-3, rayLength);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            }
          }
          ctx.restore();

          // Luminous Soft Sun Core
          const sunRadius = 40 + riseEased * 12;
          const sunAlpha = elapsed > 1000 ? Math.max(0, 1 - (elapsed - 1000) / 180) : 1;
          ctx.save();
          const sunGrad = ctx.createRadialGradient(
            currentSunX,
            currentSunY,
            0,
            currentSunX,
            currentSunY,
            sunRadius * 2
          );
          // Soft natural sunlight gradient (no neon glow, elegant warm cream, golden amber, delicate peach)
          sunGrad.addColorStop(0, `rgba(255, 255, 252, ${sunAlpha})`);
          sunGrad.addColorStop(0.28, `rgba(254, 243, 199, ${sunAlpha * 0.95})`);
          sunGrad.addColorStop(0.58, `rgba(251, 191, 36, ${sunAlpha * 0.65})`);
          sunGrad.addColorStop(0.85, `rgba(249, 115, 22, ${sunAlpha * 0.2})`);
          sunGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');

          ctx.fillStyle = sunGrad;
          ctx.beginPath();
          ctx.arc(currentSunX, currentSunY, sunRadius * 2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Daylight Radial Reveal Shockwave (450ms - 1050ms)
        if (elapsed >= 450) {
          const daylightElapsed = elapsed - 450;
          const revealP = Math.min(daylightElapsed / 600, 1);
          shockwaveRadius = easeOutCubic(revealP) * maxRadius;
          fallbackMaskRadius = shockwaveRadius;

          if (revealP < 1) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(sunTargetX, sunTargetY, shockwaveRadius, 0, Math.PI * 2);

            // Warm golden daylight ring
            const waveAlpha = (1 - revealP) * 0.75;
            ctx.strokeStyle = `rgba(251, 191, 36, ${waveAlpha * 0.75})`;
            ctx.lineWidth = Math.max(3, 7 * (1 - revealP * 0.6));
            ctx.shadowColor = '#FBBF24';
            ctx.shadowBlur = 14;
            ctx.stroke();

            // Soft warm white inner halo
            ctx.beginPath();
            ctx.arc(sunTargetX, sunTargetY, Math.max(0, shockwaveRadius - 5), 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 253, 240, ${waveAlpha * 0.4})`;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        }

        // Render floating sun motes
        ctx.save();
        for (let i = 0; i < sunMotes.length; i++) {
          const mote = sunMotes[i];
          mote.y -= mote.speedY;
          mote.x += mote.speedX * 0.4;
          mote.phase += 0.025;
          const curAlpha = mote.alpha * (elapsed > 950 ? Math.max(0, 1 - (elapsed - 950) / 220) : 1);

          if (curAlpha > 0.005) {
            ctx.fillStyle = `rgba(254, 240, 138, ${curAlpha})`;
            ctx.beginPath();
            ctx.arc(mote.x + Math.sin(mote.phase) * 6, mote.y, mote.size, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // Update and render standard burst/trail particles
      ctx.save();
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.currentLife += 16;
        if (p.currentLife >= p.maxLife) {
          particles.splice(i, 1);
          continue;
        }

        p.vx *= p.drag;
        p.vy *= p.drag;
        p.vy += p.gravity;
        p.x += p.vx;
        p.y += p.vy;

        const lifeRatio = 1 - p.currentLife / p.maxLife;
        const currentAlpha = p.alpha * lifeRatio;

        ctx.fillStyle = p.color;
        ctx.globalAlpha = currentAlpha;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * lifeRatio, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Update CSS clip-path on fallback mask if native View Transition is not active
      if (fallbackMaskRef.current && fallbackMaskRadius > 0) {
        fallbackMaskRef.current.style.clipPath = `circle(${fallbackMaskRadius}px at ${revealCenterX}px ${revealCenterY}px)`;
      }

      // Check termination
      const totalDuration = isToDark ? 1350 : 1200;
      if (elapsed < totalDuration) {
        animFrameId.current = requestAnimationFrame(render);
      } else {
        // Complete transition cleanup
        cleanup();
      }
    };

    const cleanup = () => {
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
        animFrameId.current = null;
      }
      document.documentElement.removeAttribute('data-theme-animating');
      onComplete();
    };

    animFrameId.current = requestAnimationFrame(render);

    // Fail-safe timeout: guarantees transition ends even if tab goes to background
    const safetyTimer = setTimeout(() => {
      cleanup();
    }, 2000);

    return () => {
      clearTimeout(safetyTimer);
      if (animFrameId.current) {
        cancelAnimationFrame(animFrameId.current);
      }
      document.documentElement.removeAttribute('data-theme-animating');
    };
  }, [active, targetTheme, origin, onCommitTheme, onComplete]);

  useEffect(() => {
    if (active) {
      const clean = runAnimation();
      return () => {
        clean?.();
      };
    }
  }, [active, runAnimation]);

  if (!active || !targetTheme) return null;

  return (
    <div
      className="fixed inset-0 pointer-events-none z-[999999] overflow-hidden"
      aria-hidden="true"
    >
      {/* Fallback mask layer: used if browser does not support View Transitions API */}
      {!usingNativeVT && (
        <div
          ref={fallbackMaskRef}
          className={`absolute inset-0 transition-none pointer-events-none ${
            targetTheme === 'dark' ? 'bg-[#181818]' : 'bg-[#F7F2E9]'
          }`}
          style={{
            clipPath: 'circle(0px at 50% 50%)',
            willChange: 'clip-path',
            zIndex: 1,
          }}
        />
      )}

      {/* High-DPI hardware-accelerated Canvas for Meteor / Sun / Rays / Shockwaves / Sparks */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          zIndex: 2,
          willChange: 'transform, opacity',
        }}
      />
    </div>
  );
}
