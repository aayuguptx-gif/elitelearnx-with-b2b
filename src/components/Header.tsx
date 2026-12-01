import React, { useState, useRef, useEffect } from 'react';
import { 
  Sparkles, 
  User as UserIcon, 
  LogOut, 
  BookOpen, 
  Search, 
  History, 
  Zap, 
  Brain, 
  Clock, 
  Coins, 
  Shield, 
  KeyRound,
  ExternalLink,
  ChevronDown
} from 'lucide-react';
import { User as UserType } from '../types';
import { useSiteConfig } from '../context/SiteConfigContext';

interface HeaderProps {
  user: UserType | null;
  onNavigate: (page: string) => void;
  onLogout: () => void;
  activePage: string;
  onSearchClick?: () => void;
}

export default function Header({ user, onNavigate, onLogout, activePage, onSearchClick }: HeaderProps) {
  const { cms } = useSiteConfig();
  const brandName = cms.siteName || 'EliteLearnX';
  const brandPrimaryText = cms.siteNamePrimary !== undefined ? cms.siteNamePrimary : 'Elite';
  const brandAccentText = cms.siteNameAccent !== undefined ? cms.siteNameAccent : 'LearnX';
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : 'A';
  const remainingCredits = user?.creditsRemaining !== undefined ? user.creditsRemaining : 10;

  const isB2bUser = Boolean(
    (user as any)?.isInstituteMember ||
    (user as any)?.instituteRole ||
    (user as any)?.instituteId ||
    (user as any)?.roleType === 'institute_student' ||
    (user as any)?.roleType === 'teacher' ||
    (user as any)?.roleType === 'institute_admin' ||
    ['institute_admin', 'teacher', 'institute_student'].includes((user as any)?.role) ||
    ((user as any)?.affiliation && (user as any).affiliation !== 'B2C') ||
    (typeof window !== 'undefined' && localStorage.getItem('elite_portal_mode') === 'b2b')
  );

  return (
    <header className="sticky top-0 z-50 w-full border-b border-white/[0.08] bg-[#0b0f17]/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl h-14 items-center justify-between px-4 sm:px-6 lg:px-8">
        
        {/* Brand / Logo */}
        <div 
          onClick={() => onNavigate((user as any)?.roleType === 'institute_admin' ? 'institute' : 'home')} 
          className="flex items-center gap-2.5 cursor-pointer group select-none"
          id="nav-logo"
        >
          {cms.logoType === 'image' && (cms.fullLogoUrl || cms.logoUrl) ? (
            <img 
              src={cms.fullLogoUrl || cms.logoUrl} 
              alt={brandName} 
              className="h-8 max-h-9 w-auto max-w-[200px] sm:max-w-[240px] object-contain transition-transform group-hover:scale-105" 
            />
          ) : cms.logoType === 'text' ? (
            <span className="font-sans text-base font-bold tracking-tight text-white flex items-center gap-0.5">
              {brandPrimaryText || brandAccentText ? (
                <>
                  {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                </>
              ) : (
                brandName
              )}
            </span>
          ) : (
            <>
              {cms.logoUrl ? (
                <img src={cms.logoUrl} alt={brandName} className="h-7 w-7 object-contain rounded-lg transition-transform group-hover:scale-105" />
              ) : (
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7C4DEF] shadow-sm text-white transition-transform group-hover:scale-105">
                  <BookOpen className="h-3.5 w-3.5 text-white" />
                </div>
              )}
              <span className="font-sans text-base font-bold tracking-tight text-white flex items-center gap-0.5">
                {brandPrimaryText || brandAccentText ? (
                  <>
                    {brandPrimaryText}<span className="text-[#7C4DEF]">{brandAccentText}</span>
                  </>
                ) : (
                  brandName
                )}
              </span>
            </>
          )}
        </div>

        {/* Right Actions: Search + Account Profile */}
        <div className="flex items-center gap-2.5">

          {/* Quick Search Action */}
          <button
            onClick={() => {
              if (onSearchClick) {
                onSearchClick();
              } else {
                onNavigate('history');
              }
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl text-[#625F58] dark:text-zinc-400 hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#161f30] active:scale-95 transition-all cursor-pointer"
            title="Search study notes & history"
            id="nav-search-btn"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Account Profile Avatar & Dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(prev => !prev)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1 rounded-full hover:ring-2 hover:ring-purple-500/40 active:scale-95 transition-all cursor-pointer focus:outline-none"
              id="nav-account-avatar-btn"
              aria-label="Account menu"
            >
              <div className="h-8 w-8 rounded-full bg-gradient-to-br from-purple-600 to-indigo-600 flex items-center justify-center text-xs text-white font-bold shadow-sm shadow-purple-600/30">
                {userInitial}
              </div>
            </button>

            {/* Dropdown Menu */}
            {dropdownOpen && (
              <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#E5DACE] bg-[#FFFCF7] backdrop-blur-2xl shadow-xl p-1.5 text-xs text-[#302A36] z-50 animate-fade-in divide-y divide-[#E5DACE]">
                
                {/* User Info Header */}
                <div className="p-2.5 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#302A36] truncate max-w-[150px]">
                      {user?.name || 'Student'}
                    </span>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-medium bg-[#7C4DEF]/10 text-[#7C4DEF] border border-[#7C4DEF]/20">
                      {user?.plan || 'Free'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#766C78] truncate">
                    {user?.email || ''}
                  </p>
                </div>

                {/* Credits Indicator */}
                <div className="p-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Coins className="h-3.5 w-3.5 text-[#766C78]" />
                    <span className="text-[#302A36] font-medium">Credits:</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#302A36] font-mono">{remainingCredits}</span>
                    {!isB2bUser && (
                      <button
                        onClick={() => {
                          setDropdownOpen(false);
                          onNavigate('credits');
                        }}
                        className="text-[10px] text-[#7C4DEF] hover:text-[#302A36] font-medium underline cursor-pointer"
                      >
                        Top up
                      </button>
                    )}
                  </div>
                </div>

                {/* Account Navigation Links */}
                <div className="py-1">
                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      onNavigate('profile');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#262421] hover:text-[#302A36] dark:hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer group"
                  >
                    <UserIcon className="h-3.5 w-3.5 text-[#766C78] group-hover:text-[#302A36] dark:group-hover:text-white" />
                    <span>Account</span>
                  </button>

                  {!isB2bUser && (
                    <button
                      onClick={() => {
                        setDropdownOpen(false);
                        onNavigate('history');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#262421] hover:text-[#302A36] dark:hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer group"
                    >
                      <History className="h-3.5 w-3.5 text-[#766C78] group-hover:text-[#302A36] dark:group-hover:text-white" />
                      <span>All History</span>
                    </button>
                  )}

                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      onNavigate('xp');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#262421] hover:text-[#302A36] dark:hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer group"
                  >
                    <Zap className="h-3.5 w-3.5 text-[#766C78] group-hover:text-[#302A36] dark:group-hover:text-white" />
                    <span>XP & Progress</span>
                  </button>

                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      onNavigate('weak-points');
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#262421] hover:text-[#302A36] dark:hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer group"
                  >
                    <Brain className="h-3.5 w-3.5 text-[#766C78] group-hover:text-[#302A36] dark:group-hover:text-white" />
                    <span>Weak Points</span>
                  </button>

                  {!isB2bUser && (
                    <button
                      onClick={() => {
                        setDropdownOpen(false);
                        onNavigate('credits');
                      }}
                      className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#262421] hover:text-[#302A36] dark:hover:text-white flex items-center gap-2.5 transition-colors cursor-pointer group"
                    >
                      <Coins className="h-3.5 w-3.5 text-[#766C78] group-hover:text-[#302A36] dark:group-hover:text-white" />
                      <span>Credits & Plan</span>
                    </button>
                  )}
                </div>

                {/* Auth Controls */}
                <div className="pt-1">
                  <button
                    onClick={() => {
                      setDropdownOpen(false);
                      onLogout();
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-red-50 hover:text-[#ff0032] flex items-center gap-2.5 text-[#ff0032] transition-colors cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Log Out</span>
                  </button>
                </div>

              </div>
            )}
          </div>

        </div>

      </div>
    </header>
  );
}
