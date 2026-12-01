import React from 'react';
import { Lock, Clock, Sparkles } from 'lucide-react';

interface TeacherPendingStateProps {
  featureName: string;
  title?: string;
  description?: string;
  mascotSrc?: string;
  noteTitle?: string;
}

export default function TeacherPendingState({
  featureName,
  title,
  description,
  mascotSrc,
  noteTitle
}: TeacherPendingStateProps) {
  const displayTitle = title || `Your Institute Teacher Has Not Assigned This ${featureName} Yet`;
  const displayDescription =
    description ||
    `Your instructor has not generated or published this ${featureName.toLowerCase()} for this study lesson yet. Once your teacher publishes it for your class, it will appear here automatically.`;

  return (
    <div className="w-full max-w-2xl mx-auto py-12 px-4 sm:px-6 text-center animate-fade-in space-y-6">
      {/* Mascot / Icon with Glow */}
      <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in">
        <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/25 blur-xl pointer-events-none" />
        {mascotSrc ? (
          <img src={mascotSrc}
            alt={featureName}
            className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.5)] select-none opacity-90"
          loading="lazy" decoding="async" />
        ) : (
          <div className="relative w-20 h-20 rounded-3xl bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/30 flex items-center justify-center text-[#7C4DEF] shadow-sm">
            <Lock className="w-9 h-9" />
          </div>
        )}
      </div>

      {/* Badge & Title */}
      <div className="space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#E9DFFF] text-[#7C4DEF] border border-[#7C4DEF]/30">
          <Lock className="h-3.5 w-3.5" />
          <span>Teacher Assignment Pending</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-[#171613] dark:text-white tracking-tight">
          {displayTitle}
        </h2>
        {noteTitle && (
          <p className="text-xs text-[#7C4DEF] font-medium tracking-wide uppercase">
            Lesson: {noteTitle}
          </p>
        )}
        <p className="text-sm text-[#625F58] dark:text-[#A8A29E] max-w-lg mx-auto leading-relaxed">
          {displayDescription}
        </p>
      </div>

      {/* Info Notice Card */}
      <div className="p-5 sm:p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1D1A] border border-[#E5DACE] dark:border-[#2A2926] shadow-xs text-left max-w-lg mx-auto space-y-3">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-[#E9DFFF] dark:bg-[#7C4DEF]/20 text-[#7C4DEF] shrink-0 mt-0.5">
            <Clock className="w-4 h-4" />
          </div>
          <div className="space-y-1">
            <h4 className="text-xs font-bold text-[#171613] dark:text-white">
              Curriculum Synchronized Access
            </h4>
            <p className="text-xs text-[#625F58] dark:text-[#A8A29E] leading-relaxed">
              In your institute portal, study tools, assessments, and learning materials are curated directly by your faculty to maintain academic standards. Please check back after class or request your teacher to publish this module.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
