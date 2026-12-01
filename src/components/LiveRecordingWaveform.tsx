import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Check } from 'lucide-react';

interface LiveRecordingWaveformProps {
  isRecording: boolean;
  isPaused: boolean;
  duration: number;
  onTogglePause: () => void;
  onDone: () => void;
  barCount?: number;
  accentColor?: string;
}

export default function LiveRecordingWaveform({
  isRecording,
  isPaused,
  duration,
  onTogglePause,
  onDone,
  barCount = 36,
  accentColor = '#ff6a3d'
}: LiveRecordingWaveformProps) {
  const [bars, setBars] = useState<number[]>(() => Array(barCount).fill(3.5));
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Format timer: MM:SS
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Audio amplitude & waveform visualization loop
  useEffect(() => {
    if (!isRecording) {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        try { audioContextRef.current.close(); } catch (e) {}
        audioContextRef.current = null;
      }
      setBars(Array(barCount).fill(3.5));
      return;
    }

    if (isPaused) {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      setBars(Array(barCount).fill(3.5));
      return;
    }

    let isCancelled = false;

    // Organic envelope weights: bell-shaped natural acoustic curve with slight micro-variations
    const organicWeights = [
      0.35, 0.45, 0.55, 0.7, 0.85, 1.0, 1.15, 1.25, 1.35, 1.45, 1.5, 1.55,
      1.5, 1.45, 1.35, 1.2, 1.05, 0.95, 1.1, 1.25, 1.4, 1.5, 1.45, 1.35,
      1.2, 1.05, 0.9, 0.75, 0.65, 0.5, 0.4, 0.35, 0.3, 0.28, 0.25, 0.22
    ];

    const initAudio = async () => {
      try {
        if (!streamRef.current) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (isCancelled) {
            stream.getTracks().forEach(t => t.stop());
            return;
          }
          streamRef.current = stream;
        }

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;

        const source = ctx.createMediaStreamSource(streamRef.current);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.75;
        source.connect(analyser);
        analyserRef.current = analyser;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let tick = 0;

        const render = () => {
          if (isCancelled) return;
          tick += 0.04;

          if (analyserRef.current) {
            analyserRef.current.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i++) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length;
            const norm = Math.min(1, avg / 95); // 0.0 (silence) to 1.0 (speech)

            const newBars = Array.from({ length: barCount }, (_, idx) => {
              const weight = organicWeights[idx % organicWeights.length] || 1.0;
              if (norm < 0.04) {
                // Natural silence: settle gently at resting height with subtle organic idle shimmer
                return 3.5 + Math.sin(tick + idx * 0.45) * 0.8;
              }
              // Active voice: responsive height modulation
              const dynamic = 3.5 + (norm * 18 * weight) + Math.sin(tick * 2.8 + idx * 0.65) * 1.8;
              return Math.max(3, Math.min(22, dynamic));
            });

            setBars(newBars);
          }

          animationFrameRef.current = requestAnimationFrame(render);
        };

        render();
      } catch (err) {
        // Fallback: smooth lightweight animation if direct microphone stream is unavailable
        let tick = 0;
        const fallbackRender = () => {
          if (isCancelled) return;
          tick += 0.06;
          const newBars = Array.from({ length: barCount }, (_, idx) => {
            const weight = organicWeights[idx % organicWeights.length] || 1.0;
            const h = 3.5 + (Math.sin(tick * 1.6 + idx * 0.45) * 4 + Math.cos(tick * 2.1 + idx * 0.6) * 3) * weight;
            return Math.max(3, Math.min(18, h));
          });
          setBars(newBars);
          animationFrameRef.current = requestAnimationFrame(fallbackRender);
        };
        fallbackRender();
      }
    };

    initAudio();

    return () => {
      isCancelled = true;
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isRecording, isPaused, barCount]);

  if (!isRecording) return null;

  return (
    <div className="w-full mb-3 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-2xl bg-[#26241F] border border-[#3B372F] flex items-center justify-between gap-3 shadow-[0_8px_24px_rgba(0,0,0,0.35),inset_0_1px_0_rgba(255,255,255,0.06)] select-none">
      
      {/* 1. Left Indicator + Live Timer: [ ● 00:21 ] */}
      <div className="flex items-center gap-2 shrink-0">
        <span className="relative flex h-2 w-2">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${isPaused ? 'bg-amber-400' : 'bg-red-400'} opacity-75`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${isPaused ? 'bg-amber-500' : 'bg-red-500'}`} />
        </span>
        <span className="font-mono text-xs font-semibold text-[#F4F0E8] tracking-wider">
          {formatTime(duration)}
        </span>
      </div>

      {/* 2. Center: Compact Horizontal Waveform with many thin vertical bars */}
      <div className="flex-1 flex items-center justify-center gap-[2.5px] sm:gap-[3px] px-2 h-7 overflow-hidden">
        {bars.map((height, idx) => (
          <div
            key={idx}
            className="w-[2px] rounded-full transition-all duration-75"
            style={{
              height: `${isPaused ? 3.5 : Math.max(3, Math.round(height))}px`,
              backgroundColor: isPaused ? '#524C41' : accentColor
            }}
          />
        ))}
      </div>

      {/* 3. Right: [ Pause / Resume ] [ Done ] Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onTogglePause}
          className="px-2.5 py-1 rounded-lg bg-[#211F1B] hover:bg-[#302D26] border border-[#3B372F] text-[#F4F0E8] text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer active:scale-95"
          title={isPaused ? "Resume recording" : "Pause recording"}
        >
          {isPaused ? <Play className="h-3 w-3 text-[#B7AE9E]" /> : <Pause className="h-3 w-3 text-[#B7AE9E]" />}
          <span>{isPaused ? 'Resume' : 'Pause'}</span>
        </button>

        <button
          type="button"
          onClick={onDone}
          className="px-3 py-1 rounded-lg bg-[#7C4DEF] text-white hover:bg-[#6b3fe0] text-xs font-semibold transition-all shadow-sm border border-[#C3B1FF]/30 flex items-center gap-1 cursor-pointer active:scale-95"
          title="Finish recording and use notes transcript"
        >
          <Check className="h-3 w-3" />
          <span>Done</span>
        </button>
      </div>

    </div>
  );
}
