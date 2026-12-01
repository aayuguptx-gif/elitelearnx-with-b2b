import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

interface ThemeToggleProps {
  variant?: 'button' | 'menu-item' | 'icon-only';
  className?: string;
  showLabel?: boolean;
}

export default function ThemeToggle({ variant = 'button', className = '', showLabel = true }: ThemeToggleProps) {
  const { theme, toggleTheme, isTransitioning } = useTheme();
  const isDark = theme === 'dark';

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (isTransitioning) return;
    const rect = e.currentTarget.getBoundingClientRect();
    toggleTheme({
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    });
  };

  if (variant === 'menu-item') {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={isTransitioning}
        className={`group w-full text-left px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer text-[#171613] hover:bg-[#F0EFEC] active:scale-[0.99] dark:text-white dark:hover:bg-[#2A2A2A] disabled:opacity-75 disabled:cursor-not-allowed ${className}`}
        aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
      >
        <div className="flex items-center gap-2">
          <span key={theme} className="theme-toggle-icon shrink-0">
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400 stroke-[2] transition-transform duration-300 group-hover:rotate-45" />
            ) : (
              <Moon className="h-4 w-4 text-[#7C4DEF] stroke-[2] transition-transform duration-300 group-hover:-rotate-12" />
            )}
          </span>
          <span>{isDark ? 'Light Theme' : 'Dark Theme'}</span>
        </div>
        <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-[#F0EFEC] border border-[#E5DACE] text-[#625F58] dark:bg-[#222222] dark:border-[#333333] dark:text-[#A19D95]">
          {isDark ? 'Dark' : 'Light'}
        </span>
      </button>
    );
  }

  if (variant === 'icon-only') {
    return (
      <button
        type="button"
        onClick={handleClick}
        disabled={isTransitioning}
        className={`group p-2 rounded-xl border border-[#E5DACE] bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] transition-all cursor-pointer shadow-xs flex items-center justify-center active:scale-95 dark:bg-[#222222] dark:border-[#333333] dark:text-white dark:hover:bg-[#2A2A2A] disabled:opacity-75 disabled:cursor-not-allowed ${className}`}
        title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
        aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
      >
        <span key={theme} className="theme-toggle-icon shrink-0">
          {isDark ? (
            <Sun className="h-4 w-4 text-amber-400 stroke-[2] transition-transform duration-300 group-hover:rotate-45" />
          ) : (
            <Moon className="h-4 w-4 text-[#7C4DEF] stroke-[2] transition-transform duration-300 group-hover:-rotate-12" />
          )}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isTransitioning}
      className={`group flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[#E5DACE] bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-semibold transition-all cursor-pointer shadow-xs active:scale-95 dark:bg-[#222222] dark:border-[#333333] dark:text-white dark:hover:bg-[#2A2A2A] disabled:opacity-75 disabled:cursor-not-allowed ${className}`}
      title={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
      aria-label={`Switch to ${isDark ? 'Light' : 'Dark'} Mode`}
    >
      <span key={theme} className="theme-toggle-icon shrink-0">
        {isDark ? (
          <Sun className="h-3.5 w-3.5 text-amber-400 stroke-[2] transition-transform duration-300 group-hover:rotate-45" />
        ) : (
          <Moon className="h-3.5 w-3.5 text-[#7C4DEF] stroke-[2] transition-transform duration-300 group-hover:-rotate-12" />
        )}
      </span>
      {showLabel && (
        <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
      )}
    </button>
  );
}
