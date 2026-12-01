import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { 
  Languages, 
  Check, 
  ChevronDown, 
  Search, 
  X, 
  Globe, 
  Sparkles,
  Edit3
} from 'lucide-react';

export interface LanguageItem {
  id: string;
  name: string;
  nativeName: string;
  category: 'popular' | 'regional' | 'global';
  hint?: string;
}

export const SUPPORTED_LANGUAGES: LanguageItem[] = [
  // Popular
  { id: 'English', name: 'English', nativeName: 'English', category: 'popular', hint: 'Global academic standard' },
  { id: 'Hinglish', name: 'Hinglish', nativeName: 'Hinglish', category: 'popular', hint: 'Bilingual Hindi + English mix' },
  { id: 'Hindi', name: 'Hindi', nativeName: 'हिन्दी', category: 'popular', hint: 'Official standard Hindi' },
  { id: 'Spanish', name: 'Spanish', nativeName: 'Español', category: 'popular', hint: 'Castilian & Latin American' },
  { id: 'French', name: 'French', nativeName: 'Français', category: 'popular', hint: 'French academic' },
  { id: 'German', name: 'German', nativeName: 'Deutsch', category: 'popular', hint: 'German standard' },

  // Indian Regional
  { id: 'Marathi', name: 'Marathi', nativeName: 'मराठी', category: 'regional', hint: 'Maharashtra' },
  { id: 'Bengali', name: 'Bengali', nativeName: 'বাংলা', category: 'regional', hint: 'West Bengal & Bangladesh' },
  { id: 'Tamil', name: 'Tamil', nativeName: 'தமிழ்', category: 'regional', hint: 'Tamil Nadu & Sri Lanka' },
  { id: 'Telugu', name: 'Telugu', nativeName: 'తెలుగు', category: 'regional', hint: 'Andhra Pradesh & Telangana' },
  { id: 'Gujarati', name: 'Gujarati', nativeName: 'ગુજરાતી', category: 'regional', hint: 'Gujarat' },
  { id: 'Urdu', name: 'Urdu', nativeName: 'اردو', category: 'regional', hint: 'Urdu academic script' },
  { id: 'Punjabi', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', category: 'regional', hint: 'Gurmukhi script' },
  { id: 'Kannada', name: 'Kannada', nativeName: 'ಕನ್ನಡ', category: 'regional', hint: 'Karnataka' },
  { id: 'Malayalam', name: 'Malayalam', nativeName: 'മലയാളം', category: 'regional', hint: 'Kerala' },

  // Global Languages
  { id: 'Japanese', name: 'Japanese', nativeName: '日本語', category: 'global', hint: 'Japanese kanji/kana' },
  { id: 'Mandarin', name: 'Mandarin Chinese', nativeName: '中文 (简体)', category: 'global', hint: 'Simplified Chinese' },
  { id: 'Arabic', name: 'Arabic', nativeName: 'العربية', category: 'global', hint: 'Modern Standard Arabic' },
  { id: 'Portuguese', name: 'Portuguese', nativeName: 'Português', category: 'global', hint: 'Brazil & Portugal' },
  { id: 'Russian', name: 'Russian', nativeName: 'Русский', category: 'global', hint: 'Russian Cyrillic' },
  { id: 'Korean', name: 'Korean', nativeName: '한국어', category: 'global', hint: 'Hangul script' },
  { id: 'Italian', name: 'Italian', nativeName: 'Italiano', category: 'global', hint: 'Standard Italian' },
  { id: 'Turkish', name: 'Turkish', nativeName: 'Türkçe', category: 'global', hint: 'Turkish' },
  { id: 'Dutch', name: 'Dutch', nativeName: 'Nederlands', category: 'global', hint: 'Netherlands & Flanders' },
  { id: 'Indonesian', name: 'Indonesian', nativeName: 'Bahasa Indonesia', category: 'global', hint: 'Bahasa Indonesia' },
];

export interface LanguageSelectorProps {
  value: string;
  customText?: string;
  onChange: (language: string, customText?: string) => void;
  variant?: 'compact' | 'expanded' | 'toolbar';
  className?: string;
  dropdownPlacement?: 'top' | 'bottom';
}

export default function LanguageSelector({
  value,
  customText = '',
  onChange,
  variant = 'compact',
  className = '',
  dropdownPlacement = 'top'
}: LanguageSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'popular' | 'regional' | 'global'>('all');
  const [isEditingCustom, setIsEditingCustom] = useState(false);
  const [tempCustomText, setTempCustomText] = useState(customText);
  const [dropdownCoords, setDropdownCoords] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    maxHeight: number;
    placement: 'top' | 'bottom';
  } | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const customInputRef = useRef<HTMLInputElement>(null);

  // Sync tempCustomText
  useEffect(() => {
    setTempCustomText(customText);
  }, [customText]);

  const computeCoords = useCallback(() => {
    if (!containerRef.current) return null;
    const rect = containerRef.current.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth;
    const vh = window.innerHeight || document.documentElement.clientHeight;

    // Dropdown width clamped between 260px and 320px, staying within available viewport width - 24px
    const dropdownWidth = Math.min(320, Math.max(260, vw - 24));

    // Calculate desired screen left clamped within [12px, vw - dropdownWidth - 12px]
    const desiredScreenLeft = Math.round(Math.max(12, Math.min(rect.left, vw - dropdownWidth - 12)));

    // Determine available vertical space
    const spaceAbove = rect.top - 12;
    const spaceBelow = vh - rect.bottom - 12;

    let effectivePlacement = dropdownPlacement;
    if (dropdownPlacement === 'top') {
      if (spaceAbove < 260 && spaceBelow > spaceAbove) {
        effectivePlacement = 'bottom';
      }
    } else {
      if (spaceBelow < 260 && spaceAbove > spaceBelow) {
        effectivePlacement = 'top';
      }
    }

    const availableVertical = effectivePlacement === 'top' ? spaceAbove : spaceBelow;
    const maxDropdownHeight = Math.min(480, Math.max(220, Math.floor(availableVertical - 8)));

    return {
      left: desiredScreenLeft,
      top: effectivePlacement === 'bottom' ? Math.round(rect.bottom + 8) : undefined,
      bottom: effectivePlacement === 'top' ? Math.round(vh - rect.top + 8) : undefined,
      width: dropdownWidth,
      maxHeight: maxDropdownHeight,
      placement: effectivePlacement
    };
  }, [dropdownPlacement]);

  // Dynamic positioning calculation for mobile and desktop viewport clamping
  useEffect(() => {
    if (!isOpen) return;

    const updatePosition = () => {
      const coords = computeCoords();
      if (coords) {
        setDropdownCoords(coords);
      }
    };

    updatePosition();
    window.addEventListener('resize', updatePosition, { passive: true });
    window.addEventListener('scroll', updatePosition, { passive: true, capture: true });

    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, computeCoords]);

  // Click / touch outside to dismiss
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setIsOpen(false);
        setIsEditingCustom(false);
      }
    }

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('touchstart', handleClickOutside);
      // Focus search input on open
      setTimeout(() => searchInputRef.current?.focus(), 50);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
        setIsEditingCustom(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Filtered languages
  const filteredLanguages = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return SUPPORTED_LANGUAGES.filter(item => {
      const matchesTab = activeTab === 'all' || item.category === activeTab;
      if (!matchesTab) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.nativeName.toLowerCase().includes(q) ||
        (item.hint && item.hint.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, activeTab]);

  // Active language label
  const activeLabel = useMemo(() => {
    if (value === 'Custom') {
      return customText ? `${customText}` : 'Custom Language';
    }
    const found = SUPPORTED_LANGUAGES.find(l => l.id.toLowerCase() === value.toLowerCase() || l.name.toLowerCase() === value.toLowerCase());
    if (found) {
      return found.id === 'English' ? 'English' : `${found.name}`;
    }
    return value || 'English';
  }, [value, customText]);

  const activeNativeLabel = useMemo(() => {
    if (value === 'Custom') return 'Custom';
    const found = SUPPORTED_LANGUAGES.find(l => l.id.toLowerCase() === value.toLowerCase() || l.name.toLowerCase() === value.toLowerCase());
    return found?.nativeName || '';
  }, [value]);

  const handleSelectLanguage = (langId: string) => {
    if (langId === 'Custom') {
      setIsEditingCustom(true);
      setTimeout(() => customInputRef.current?.focus(), 50);
    } else {
      onChange(langId, undefined);
      setIsOpen(false);
      setIsEditingCustom(false);
    }
  };

  const handleSaveCustom = () => {
    const trimmed = tempCustomText.trim();
    if (trimmed) {
      onChange('Custom', trimmed);
    }
    setIsOpen(false);
    setIsEditingCustom(false);
  };

  // If Expanded Variant (for Step 2 in CreateNotesView / Dashboard)
  if (variant === 'expanded') {
    return (
      <div className={`space-y-4 ${className}`}>
        {/* Category Filter Pills */}
        <div className="flex items-center gap-1.5 p-1 bg-[#211F1B] border border-[#3B372F] rounded-xl overflow-x-auto no-scrollbar max-w-full">
          {(['all', 'popular', 'regional', 'global'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-lg transition-all capitalize cursor-pointer whitespace-nowrap ${
                activeTab === tab
                  ? 'bg-[#F0EFEC] dark:bg-[#302D26] text-[#171613] dark:text-[#F4F0E8] border border-[#E5DACE] dark:border-[#3B372F] shadow-xs'
                  : 'text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F]'
              }`}
            >
              {tab === 'all' ? 'All Languages' : tab === 'regional' ? 'Indian & Regional' : tab}
            </button>
          ))}
        </div>

        {/* Grid of popular / filtered cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {filteredLanguages.slice(0, 11).map((item) => {
            const isSelected = value.toLowerCase() === item.id.toLowerCase() || value.toLowerCase() === item.name.toLowerCase();
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChange(item.id, undefined)}
                className={`flex flex-col text-left p-3 min-h-[64px] rounded-xl border transition-all cursor-pointer relative group ${
                  isSelected
                    ? 'bg-[#F0EFEC] dark:bg-[#302D26] border-2 border-[#7C4DEF] text-[#171613] dark:text-[#F4F0E8] shadow-xs ring-1 ring-[#7C4DEF]/40'
                    : 'bg-[#FFFFFF] dark:bg-[#26241F] border-[#E5DACE] dark:border-[#3B372F] hover:border-[#7C4DEF]/50 dark:hover:border-[#524C41] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] text-[#625F58] dark:text-[#B7AE9E]'
                }`}
              >
                <div className="flex items-center justify-between w-full mb-1">
                  <span className="text-xs font-semibold tracking-tight text-[#F4F0E8] group-hover:text-[#C3B1FF] transition-colors">
                    {item.name}
                  </span>
                  {isSelected && (
                    <span className="h-4 w-4 rounded-full bg-[#7C4DEF] text-white flex items-center justify-center">
                      <Check className="h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
                <span className="text-[11px] text-[#B7AE9E] font-sans">
                  {item.nativeName}
                </span>
                {item.hint && (
                  <span className="text-[9px] text-[#A69D8D] truncate mt-1">
                    {item.hint}
                  </span>
                )}
              </button>
            );
          })}

          {/* Custom Language Card */}
          <button
            type="button"
            onClick={() => {
              setIsEditingCustom(true);
              setIsOpen(true);
            }}
            className={`flex flex-col text-left p-3 min-h-[64px] rounded-xl border transition-all cursor-pointer group ${
              value === 'Custom'
                ? 'bg-[#302D26] border-[#7C4DEF] text-[#F4F0E8] shadow-md shadow-black/30 ring-1 ring-[#7C4DEF]/40'
                : 'bg-[#26241F] border-dashed border-[#3B372F] hover:border-[#7C4DEF] hover:bg-[#302D26] text-[#B7AE9E]'
            }`}
          >
            <div className="flex items-center justify-between w-full mb-1">
              <span className="text-xs font-semibold text-[#C3B1FF] flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-[#7C4DEF]" />
                Custom Language
              </span>
              {value === 'Custom' && (
                <span className="h-4 w-4 rounded-full bg-[#7C4DEF] text-white flex items-center justify-center">
                  <Check className="h-2.5 w-2.5" />
                </span>
              )}
            </div>
            <span className="text-[11px] text-[#B7AE9E] truncate">
              {customText ? `Custom: ${customText}` : 'Type any dialect or language...'}
            </span>
            <span className="text-[9px] text-[#A69D8D] mt-1">
              Any world language or regional dialect
            </span>
          </button>
        </div>

        {/* Custom Input when active */}
        {value === 'Custom' && (
          <div className="flex items-center gap-2 p-3 min-h-[44px] rounded-xl bg-[#211F1B] border border-[#7C4DEF]/50 shadow-[inset_0_1px_2px_rgba(0,0,0,0.3)]">
            <Edit3 className="h-4 w-4 text-[#7C4DEF] shrink-0" />
            <input
              type="text"
              placeholder="e.g. Sanskrit, Latin, Swedish, Bahasa..."
              value={tempCustomText}
              onChange={(e) => {
                setTempCustomText(e.target.value);
                onChange('Custom', e.target.value);
              }}
              className="flex-1 bg-transparent text-xs text-[#F4F0E8] placeholder-[#A69D8D] focus:outline-none"
            />
            {tempCustomText && (
              <button
                type="button"
                onClick={() => {
                  setTempCustomText('');
                  onChange('English', undefined);
                }}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#A69D8D] hover:text-[#F4F0E8] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  // Compact & Toolbar Variants (Sleek Trigger Button + Floating Popover)
  return (
    <div ref={containerRef} className={`relative inline-block text-left ${isOpen ? 'z-40' : 'z-10'} ${className}`}>
      
      {/* Aesthetic Trigger Button with Touch-Friendly Hitbox (min-h-[44px]) */}
      <button
        type="button"
        onClick={() => {
          if (!isOpen) {
            const coords = computeCoords();
            if (coords) setDropdownCoords(coords);
          }
          setIsOpen(prev => !prev);
        }}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        title="Select study notes language"
        className={`group inline-flex items-center gap-1.5 sm:gap-2 px-3 py-2 min-h-[44px] rounded-xl text-xs font-medium transition-all cursor-pointer select-none border active:scale-95 ${
          isOpen
            ? 'bg-[#F0E8DD] border-[#E5DACE] text-[#302A36] shadow-sm'
            : value !== 'English'
            ? 'bg-[#FFFCF7] border-[#E5DACE] text-[#302A36] hover:bg-[#F0E8DD] hover:border-[#E5DACE] shadow-xs'
            : 'bg-[#FFFCF7] border-[#E5DACE] text-[#766C78] hover:text-[#302A36] hover:border-[#E5DACE] hover:bg-[#F0E8DD]'
        }`}
      >
        <Languages className="h-4 w-4 shrink-0 text-[#766C78] group-hover:text-[#302A36] transition-colors" />
        
        <div className="flex items-center gap-1 truncate max-w-[100px] xs:max-w-[120px] sm:max-w-[150px]">
          <span className="font-semibold text-[#302A36] group-hover:text-[#302A36] tracking-tight truncate">
            {activeLabel}
          </span>
          {activeNativeLabel && activeNativeLabel !== activeLabel && (
            <span className="text-[10px] text-[#766C78] group-hover:text-[#302A36] hidden md:inline font-sans truncate">
              · {activeNativeLabel}
            </span>
          )}
        </div>

        <ChevronDown className={`h-3.5 w-3.5 text-[#766C78] transition-transform duration-200 shrink-0 ${
          isOpen ? 'rotate-180 text-[#302A36]' : 'group-hover:text-[#302A36]'
        }`} />
      </button>

      {/* Aesthetic Floating Popover Dropdown rendered via Portal with Viewport Clamping */}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={dropdownRef}
          style={{
            left: dropdownCoords ? `${dropdownCoords.left}px` : '12px',
            top: dropdownCoords?.top !== undefined ? `${dropdownCoords.top}px` : undefined,
            bottom: dropdownCoords?.bottom !== undefined ? `${dropdownCoords.bottom}px` : undefined,
            width: dropdownCoords ? `${dropdownCoords.width}px` : 'min(320px, calc(100vw - 24px))',
            maxHeight: dropdownCoords ? `${dropdownCoords.maxHeight}px` : '440px'
          }}
          className={`fixed z-[9999] rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_16px_36px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.06)] overflow-hidden p-3 space-y-2.5 animate-in fade-in zoom-in-95 duration-150 flex flex-col text-left ${
            (dropdownCoords?.placement || dropdownPlacement) === 'top' 
              ? 'origin-bottom' 
              : 'origin-top'
          }`}
          role="listbox"
          aria-label="Select study notes language"
        >
          {/* Header & Close */}
          <div className="flex items-center justify-between pb-2 border-b border-[#3B372F] shrink-0">
            <div className="flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-[#B7AE9E]" />
              <span className="text-xs font-semibold text-[#F4F0E8] tracking-tight">Study Notes Language</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] transition-colors cursor-pointer shrink-0"
              aria-label="Close language selector"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative flex items-center bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] rounded-xl px-3 py-2 min-h-[44px] focus-within:border-[#7C4DEF] transition-all shrink-0">
            <Search className="h-4 w-4 text-[#625F58] dark:text-[#B7AE9E] mr-2 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder="Search language or script..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent text-xs text-[#171613] dark:text-[#F4F0E8] placeholder-[#766C78] dark:placeholder-[#A69D8D] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#766C78] dark:text-[#A69D8D] hover:text-[#171613] dark:hover:text-[#F4F0E8] cursor-pointer shrink-0"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Category Tabs */}
          <div className="flex items-center gap-1 p-0.5 bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] rounded-lg overflow-x-auto no-scrollbar shrink-0">
            {(['all', 'popular', 'regional', 'global'] as const).map(tab => (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                className={`flex-1 min-h-[36px] py-1.5 px-2 text-[11px] font-semibold rounded-md transition-all capitalize cursor-pointer whitespace-nowrap ${
                  activeTab === tab
                    ? 'bg-[#FFFFFF] dark:bg-[#302D26] text-[#7C4DEF] dark:text-[#F4F0E8] border border-[#E5DACE] dark:border-[#3B372F] shadow-xs'
                    : 'text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F]'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'regional' ? 'Indian' : tab}
              </button>
            ))}
          </div>

          {/* Languages Scroll List with minimum 44px touch targets */}
          <div className="flex-1 min-h-[140px] overflow-y-auto space-y-1 pr-1 overscroll-contain">
            {filteredLanguages.map(item => {
              const isSelected = value.toLowerCase() === item.id.toLowerCase() || value.toLowerCase() === item.name.toLowerCase();
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectLanguage(item.id)}
                  className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-xl text-left transition-all cursor-pointer group active:scale-[0.99] ${
                    isSelected
                      ? 'bg-[#F0EFEC] dark:bg-[#302D26] border border-[#7C4DEF]/50 text-[#7C4DEF] dark:text-[#F4F0E8]'
                      : 'hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] text-[#625F58] dark:text-[#B7AE9E] border border-transparent hover:border-[#E5DACE] dark:hover:border-transparent'
                  }`}
                >
                  <div className="flex flex-col min-w-0 flex-1 pr-2 truncate">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold text-[#F4F0E8] group-hover:text-[#C3B1FF] transition-colors">
                        {item.name}
                      </span>
                      <span className="text-[10px] text-[#A69D8D] font-sans">
                        · {item.nativeName}
                      </span>
                    </div>
                    {item.hint && (
                      <span className="text-[10px] text-[#A69D8D] truncate mt-0.5">
                        {item.hint}
                      </span>
                    )}
                  </div>

                  {isSelected && (
                    <span className="h-5 w-5 rounded-full bg-[#7C4DEF] text-white flex items-center justify-center shrink-0 ml-2">
                      <Check className="h-3 w-3 stroke-[2.5]" />
                    </span>
                  )}
                </button>
              );
            })}

            {filteredLanguages.length === 0 && (
              <div className="py-6 text-center text-xs text-[#A69D8D]">
                No matching standard languages found.
                <button
                  type="button"
                  onClick={() => {
                    setTempCustomText(searchQuery);
                    setIsEditingCustom(true);
                  }}
                  className="block mx-auto mt-2 min-h-[44px] px-3 py-2 text-[#C3B1FF] hover:underline cursor-pointer"
                >
                  Use &quot;{searchQuery}&quot; as custom language
                </button>
              </div>
            )}
          </div>

          {/* Custom Language Section */}
          <div className="pt-2 border-t border-[#3B372F] shrink-0">
            {!isEditingCustom && value !== 'Custom' ? (
              <button
                type="button"
                onClick={() => {
                  setIsEditingCustom(true);
                  setTimeout(() => customInputRef.current?.focus(), 50);
                }}
                className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium text-[#C3B1FF] hover:text-[#F4F0E8] bg-[#211F1B] hover:bg-[#302D26] border border-[#3B372F] transition-all cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="h-3.5 w-3.5 text-[#7C4DEF]" />
                  <span>Other / Custom Language...</span>
                </div>
                <span className="text-[10px] text-[#A69D8D]">Specify any</span>
              </button>
            ) : (
              <div className="space-y-2 p-2.5 rounded-xl bg-[#211F1B] border border-[#7C4DEF]/40 animate-in fade-in duration-100">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#C3B1FF] flex items-center gap-1.5">
                    <Edit3 className="h-3 w-3 text-[#7C4DEF]" />
                    Enter Custom Language
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingCustom(false)}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#A69D8D] hover:text-[#F4F0E8]"
                    aria-label="Cancel custom language input"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={customInputRef}
                    type="text"
                    placeholder="e.g. Sanskrit, Latin, Swedish, Bahasa..."
                    value={tempCustomText}
                    onChange={(e) => setTempCustomText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleSaveCustom();
                      }
                    }}
                    className="flex-1 bg-[#171613] border border-[#3B372F] rounded-lg px-3 py-2 text-xs text-[#F4F0E8] placeholder-[#A69D8D] focus:outline-none focus:border-[#7C4DEF] min-h-[44px]"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCustom}
                    disabled={!tempCustomText.trim()}
                    className="px-4 py-2 min-h-[44px] bg-[#7C4DEF] hover:bg-[#6b3fe0] disabled:opacity-40 rounded-lg text-xs font-bold text-white transition-all cursor-pointer shrink-0 shadow-sm"
                  >
                    Apply
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
