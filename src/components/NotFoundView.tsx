import React from 'react';
import { Sparkles, Home, ArrowLeft, Building2, HelpCircle, FileQuestion } from 'lucide-react';

interface NotFoundViewProps {
  onNavigateHome: () => void;
  onNavigateInstitute?: () => void;
}

export default function NotFoundView({ onNavigateHome, onNavigateInstitute }: NotFoundViewProps) {
  return (
    <div className="min-h-screen w-full bg-[#FCF8F5] dark:bg-[#181818] text-[#171613] dark:text-[#F4F0E8] flex flex-col justify-between antialiased p-4 sm:p-8">
      {/* Top Header */}
      <header className="w-full max-w-4xl mx-auto flex items-center justify-between py-4 border-b border-[#E5DACE] dark:border-[#2C2C2C]">
        <div 
          onClick={onNavigateHome}
          className="flex items-center gap-2 cursor-pointer select-none group"
        >
          <div className="w-8 h-8 rounded-xl bg-[#7C4DEF] text-white flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
            <Sparkles className="h-4 w-4" />
          </div>
          <span className="font-sans text-base font-bold text-[#171613] dark:text-white">
            Elite<span className="text-[#7C4DEF]">LearnX</span>
          </span>
        </div>

        <button
          type="button"
          onClick={onNavigateHome}
          className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to App</span>
        </button>
      </header>

      {/* Main 404 Hero */}
      <main className="w-full max-w-lg mx-auto text-center py-12 px-4 flex flex-col items-center">
        <div className="relative mb-6">
          <div className="w-24 h-24 rounded-3xl bg-[#7C4DEF]/10 dark:bg-[#7C4DEF]/20 border border-[#7C4DEF]/30 flex items-center justify-center text-[#7C4DEF] shadow-inner">
            <FileQuestion className="w-12 h-12" />
          </div>
          <span className="absolute -bottom-2 -right-2 px-2.5 py-0.5 rounded-full bg-[#7C4DEF] text-white text-[11px] font-black font-mono shadow-xs">
            404
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-black text-[#171613] dark:text-white tracking-tight mb-2">
          Page or Note Not Found
        </h1>
        <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95] max-w-md mb-8 leading-relaxed">
          The link you followed might be broken, expired, or the study material has been moved to another folder.
        </p>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center gap-3 w-full max-w-xs justify-center">
          <button
            type="button"
            onClick={onNavigateHome}
            className="w-full py-2.5 px-5 rounded-2xl bg-[#7C4DEF] hover:bg-[#683cd9] text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-98"
          >
            <Home className="w-4 h-4" />
            <span>Return to Dashboard</span>
          </button>

          {onNavigateInstitute && (
            <button
              type="button"
              onClick={onNavigateInstitute}
              className="w-full py-2.5 px-5 rounded-2xl bg-[#FFFFFF] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#383838] hover:bg-[#F0EFEC] dark:hover:bg-[#303030] text-[#171613] dark:text-white font-bold text-xs shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[#7C4DEF]" />
              <span>Institute Portal</span>
            </button>
          )}
        </div>

        <div className="mt-8 pt-6 border-t border-[#E5DACE] dark:border-[#2C2C2C] w-full flex items-center justify-center gap-4 text-[11px] text-[#8A867D]">
          <span className="flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-[#7C4DEF]" />
            <span>Need help? Contact support</span>
          </span>
          <span>•</span>
          <a href="mailto:support@elitelearnx.com" className="text-[#7C4DEF] hover:underline font-medium">
            support@elitelearnx.com
          </a>
        </div>
      </main>

      {/* Footer */}
      <footer className="w-full text-center py-4 text-[11px] text-[#8A867D]">
        © {new Date().getFullYear()} EliteLearnX. All rights reserved.
      </footer>
    </div>
  );
}
