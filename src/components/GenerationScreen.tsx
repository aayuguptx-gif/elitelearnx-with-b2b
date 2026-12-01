import React, { useState, useEffect } from 'react';
import { Check, AlertCircle, RotateCcw, ArrowLeft, Sparkles, BookOpen } from 'lucide-react';
import { useSiteConfig } from '../context/SiteConfigContext';

export interface GenerationStep {
  id: string;
  label: string;
  status: 'completed' | 'active' | 'pending';
}

interface GenerationScreenProps {
  topicTitle: string;
  progress: number;
  currentStepText?: string;
  steps?: GenerationStep[];
  error?: string | null;
  user?: any;
  onNavigateHome?: () => void;
  onRetry?: () => void;
  onCancel?: () => void;
}

export default function GenerationScreen({
  topicTitle,
  progress,
  currentStepText,
  steps = [
    { id: '1', label: 'Preparing your learning space', status: progress > 20 ? 'completed' : 'active' },
    { id: '2', label: 'Reading & parsing content', status: progress > 40 ? 'completed' : progress > 20 ? 'active' : 'pending' },
    { id: '3', label: 'Analyzing core concepts', status: progress > 65 ? 'completed' : progress > 40 ? 'active' : 'pending' },
    { id: '4', label: 'Structuring key takeaways', status: progress > 88 ? 'completed' : progress > 65 ? 'active' : 'pending' },
    { id: '5', label: 'Synthesizing study notes', status: progress >= 100 ? 'completed' : progress > 88 ? 'active' : 'pending' }
  ],
  error,
  onRetry,
  onCancel
}: GenerationScreenProps) {
  const { cms } = useSiteConfig();
  const brandName = cms.siteName || 'EliteLearnX';
  // Smoothly clamped progress value (0 to 100)
  const clampedProgress = Math.min(100, Math.max(0, Math.round(progress)));

  // Derived status text label based on progress if none supplied
  const getDynamicLabel = () => {
    if (currentStepText) return currentStepText;
    if (clampedProgress >= 100) return 'Ready to learn!';
    if (clampedProgress >= 95) return 'Final touches...';
    if (clampedProgress >= 66) return 'Almost there...';
    if (clampedProgress >= 31) return 'Getting everything ready...';
    return 'Preparing your learning space...';
  };

  const statusLabel = getDynamicLabel();

  return (
    <div className="min-h-[calc(100vh-4rem)] flex flex-col items-center justify-between px-4 py-8 sm:py-12 bg-[#F7F2E9] dark:bg-[#1E1D1D] text-[#222222] dark:text-[#F7F2E9] select-none overflow-hidden relative transition-colors">
      
      {/* Big Round Spread of #7C4DEF behind Mascot (Larger and more spread out) */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[380px] h-[380px] sm:w-[650px] sm:h-[650px] rounded-full bg-[#7C4DEF] opacity-40 dark:opacity-50 blur-[90px] pointer-events-none animate-pulse-glow" />

      {/* Top Topic / Subject Header Badge */}
      <div className="z-10 animate-fade-in pt-2">
        <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white/80 dark:bg-zinc-800/80 border border-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] font-bold text-xs sm:text-sm shadow-xs backdrop-blur-md">
          <Sparkles className="h-4 w-4 text-[#7C4DEF] dark:text-[#C3B1FF]" />
          <span className="truncate max-w-[260px] sm:max-w-md font-semibold tracking-tight text-[#222222] dark:text-[#F7F2E9]">
            {topicTitle || 'Creating Study Workspace'}
          </span>
        </div>
      </div>

      {/* Center Whimsical Purple Mascot Visual with Big Round #7C4DEF Spread */}
      <div className="relative z-10 flex flex-col items-center justify-center my-auto py-4">
        
        <div className="relative animate-mascot-entrance">
          
          {/* Large Round #7C4DEF Spread Backdrop with Smooth Edges */}
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[340px] h-[340px] sm:w-[520px] sm:h-[520px] rounded-full bg-gradient-to-tr from-[#7C4DEF] via-[#8B5CF6] to-[#7C4DEF] opacity-45 dark:opacity-60 blur-[75px] pointer-events-none" />

          {/* Main Mascot Illustration */}
          <div className="animate-mascot-float relative z-10">
            <img src={cms.generatingMascotImageUrl || "/assets/aistudio/Whimsical_Purple_Learning_Assistant-2_0c2647fd.png"}
              alt={`${brandName} Learning Assistant`}
              className="w-auto h-auto max-h-[300px] sm:max-h-[420px] max-w-[90vw] sm:max-w-[560px] object-contain drop-shadow-[0_25px_45px_rgba(124,77,239,0.35)] select-none"
            loading="lazy" decoding="async" />
          </div>

          {/* Floating Sparkles Accents */}
          <div className="absolute top-6 left-2 sm:-left-6 text-[#7C4DEF] animate-bounce pointer-events-none opacity-90 z-20">
            <Sparkles className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="absolute bottom-12 right-2 sm:-right-6 text-[#6337D6] animate-pulse pointer-events-none opacity-90 z-20">
            <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>

        </div>

      </div>

      {/* Bottom Progress & Error Overlay Container */}
      <div className="z-10 w-full max-w-md mx-auto space-y-4 pb-4">
        
        {error ? (
          /* Error State Card */
          <div className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1D1D] border border-[#FBE8E6] dark:border-rose-950/40 shadow-lg text-center space-y-4 animate-fade-in">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FBE8E6] text-[#B42318]">
              <AlertCircle className="h-6 w-6" />
            </div>

            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#171613]">
                Synthesis Interrupted
              </h3>
              <p className="text-xs text-[#625F58] leading-relaxed">
                {error}
              </p>
            </div>

            <div className="flex items-center justify-center gap-3 pt-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Try Again</span>
                </button>
              )}

              {onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[42px] px-4 py-2.5 rounded-xl bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-semibold border border-[#E5DACE] transition-all flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Return Home</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Live Progress Bar & Percentage Card */
          <div className="p-5 sm:p-6 rounded-3xl bg-[#FFFFFF]/90 dark:bg-[#1E1D1D] border border-[#E5DACE] dark:border-[#333333] shadow-lg backdrop-blur-md space-y-3">
            
            {/* Status Text & Step Counter */}
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-[#7C4DEF] dark:text-[#C3B1FF] tracking-tight truncate max-w-[240px]">
                {statusLabel}
              </span>
              <span className="text-[11px] font-semibold text-[#8A867D] dark:text-[#B7AE9E] uppercase tracking-wider shrink-0">
                {clampedProgress === 100 ? 'Complete' : 'Processing'}
              </span>
            </div>

            {/* Rounded Violet Progress Bar Track */}
            <div className="relative w-full h-3 sm:h-3.5 bg-[#E9DFFF] dark:bg-[#2A2633] rounded-full overflow-hidden border border-[#7C4DEF]/20 p-0.5">
              <div 
                className="h-full bg-gradient-to-r from-[#7C4DEF] to-[#6337D6] rounded-full transition-all duration-500 ease-out relative overflow-hidden shadow-xs"
                style={{ width: `${clampedProgress}%` }}
              >
                {/* Moving Highlight Shine Effect */}
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-shimmer" />
              </div>
            </div>

            {/* Percentage Display */}
            <div className="flex items-center justify-between pt-1 text-xs text-[#625F58] dark:text-[#B7AE9E]">
              <span className="font-extrabold text-[#302A36] dark:text-[#F7F2E9] text-lg sm:text-xl tracking-tight tabular-nums font-mono">
                {clampedProgress}%
              </span>
              <span className="text-[11px] font-medium text-[#8A867D] dark:text-[#A8A29E]">
                {brandName} AI Engine
              </span>
            </div>

          </div>
        )}

      </div>

      {/* Embedded Animation Styles */}
      <style>{`
        @keyframes mascotEntrance {
          0% { opacity: 0; transform: scale(0.88) translateY(24px); }
          60% { opacity: 1; transform: scale(1.02) translateY(-4px); }
          100% { opacity: 1; transform: scale(1) translateY(0); }
        }

        @keyframes mascotFloat {
          0%, 100% { transform: translateY(0px) rotate(0deg); }
          50% { transform: translateY(-10px) rotate(0.5deg); }
        }

        @keyframes pulseGlow {
          0%, 100% { opacity: 0.15; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 0.28; transform: translate(-50%, -50%) scale(1.08); }
        }

        @keyframes shimmerSweep {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(200%); }
        }

        .animate-mascot-entrance {
          animation: mascotEntrance 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }

        .animate-mascot-float {
          animation: mascotFloat 4s ease-in-out infinite;
        }

        .animate-pulse-glow {
          animation: pulseGlow 3.5s ease-in-out infinite;
        }

        .animate-shimmer {
          animation: shimmerSweep 2.2s infinite linear;
        }

        @media (prefers-reduced-motion: reduce) {
          .animate-mascot-entrance,
          .animate-mascot-float,
          .animate-pulse-glow,
          .animate-shimmer {
            animation: none !important;
            transform: none !important;
          }
        }
      `}</style>

    </div>
  );
}
