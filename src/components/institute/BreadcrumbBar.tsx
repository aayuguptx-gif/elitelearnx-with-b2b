import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';

export interface BreadcrumbItem {
  label: string;
  onClick?: () => void;
}

interface BreadcrumbBarProps {
  items: BreadcrumbItem[];
  canGoBack: boolean;
  onBack: () => void;
  backLabel?: string;
  accentColor?: string;
}

/**
 * Accessible breadcrumb trail and back-navigation bar for Institute Portal views.
 */
export const BreadcrumbBar: React.FC<BreadcrumbBarProps> = ({
  items,
  canGoBack,
  onBack,
  backLabel = 'Back',
  accentColor = '#7C4DEF'
}) => {
  if (items.length === 0 && !canGoBack) return null;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5DACE]/80 dark:border-[#2E2E2E]">
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        {canGoBack && (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] hover:bg-[#F0EFEC] dark:hover:bg-[#2A2A2A] text-xs font-semibold text-[#171613] dark:text-[#F3F1EC] transition-colors cursor-pointer shrink-0"
            title={backLabel}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{backLabel}</span>
          </button>
        )}

        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex items-center flex-wrap gap-1 text-xs">
            {items.map((item, idx) => {
              const isLast = idx === items.length - 1;
              return (
                <li key={`${item.label}-${idx}`} className="inline-flex items-center gap-1 min-w-0 max-w-full">
                  {idx > 0 && (
                    <ChevronRight className="h-3.5 w-3.5 text-[#9C978E] dark:text-[#706B63] shrink-0" />
                  )}
                  {item.onClick && !isLast ? (
                    <button
                      type="button"
                      onClick={item.onClick}
                      className="px-2 py-1 rounded-lg text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252525] font-medium transition-colors cursor-pointer truncate max-w-[160px] sm:max-w-[220px]"
                    >
                      {item.label}
                    </button>
                  ) : (
                    <span
                      aria-current={isLast ? 'page' : undefined}
                      style={isLast ? { color: accentColor } : undefined}
                      className={`px-2 py-1 rounded-lg truncate max-w-[180px] sm:max-w-[260px] ${
                        isLast
                          ? 'font-bold bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE]/80 dark:border-[#2E2E2E]'
                          : 'font-medium text-[#625F58] dark:text-[#A19D95]'
                      }`}
                    >
                      {item.label}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </nav>
      </div>
    </div>
  );
};
