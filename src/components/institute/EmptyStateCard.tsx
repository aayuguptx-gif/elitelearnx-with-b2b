import React from 'react';
import { LucideIcon } from 'lucide-react';

export interface EmptyStateCardProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export function EmptyStateCard({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  compact = false,
}: EmptyStateCardProps) {
  return (
    <div
      className={`rounded-2xl border border-dashed border-[#D8CBBF] dark:border-[#3A3A3A] bg-[#FCF8F5]/80 dark:bg-[#1E1E1E]/70 flex flex-col items-center justify-center text-center ${
        compact ? 'p-5 space-y-2' : 'p-8 sm:p-10 space-y-3'
      }`}
    >
      <div
        className={`relative flex items-center justify-center rounded-2xl bg-[#E9DFFF]/70 dark:bg-[#7C4DEF]/20 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/20 ${
          compact ? 'w-10 h-10' : 'w-14 h-14'
        }`}
      >
        <Icon className={compact ? 'w-5 h-5' : 'w-7 h-7'} />
      </div>
      <div className="space-y-1 max-w-md">
        <h4 className={`font-bold text-[#171613] dark:text-white ${compact ? 'text-xs' : 'text-sm'}`}>
          {title}
        </h4>
        <p className="text-xs text-[#625F58] dark:text-[#A19D95] leading-relaxed">
          {description}
        </p>
      </div>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 px-4 py-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6839DC] text-white text-xs font-bold cursor-pointer transition-colors shadow-xs"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
