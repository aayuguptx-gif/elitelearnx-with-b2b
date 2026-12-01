import React from 'react';

// 1. SIGNATURE HERO: STACKED BOOKS + POTTED PLANT + FLOATING SPARKLES
export function EliteBookPlantHero({ className = "w-28 h-28 sm:w-32 sm:h-32" }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="heroHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E9DFFF" stopOpacity="0.85" />
          <stop offset="70%" stopColor="#F2EDFF" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="bookViolet" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8E62FF" />
          <stop offset="100%" stopColor="#6337D6" />
        </linearGradient>
        <linearGradient id="bookPeach" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFDAC9" />
          <stop offset="100%" stopColor="#E98D76" />
        </linearGradient>
        <linearGradient id="bookMint" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#EBF8F0" />
          <stop offset="100%" stopColor="#BCE2CE" />
        </linearGradient>
        <linearGradient id="potGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F4A28C" />
          <stop offset="100%" stopColor="#D96F54" />
        </linearGradient>
        <linearGradient id="leafGrad1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#52C485" />
          <stop offset="100%" stopColor="#2F855A" />
        </linearGradient>
        <linearGradient id="leafGrad2" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#68D391" />
          <stop offset="100%" stopColor="#38A169" />
        </linearGradient>
        <filter id="subtleShadow" x="-10%" y="-10%" width="120%" height="130%" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#302A36" floodOpacity="0.08" />
        </filter>
      </defs>

      {/* Atmospheric Soft Halo */}
      <circle cx="100" cy="105" r="82" fill="url(#heroHalo)" />

      {/* Floating Accent Dots */}
      <circle cx="42" cy="54" r="3.5" fill="#DCEDE2" />
      <circle cx="168" cy="116" r="4" fill="#F9E1D7" />
      <circle cx="148" cy="46" r="2.5" fill="#E9DFFF" />

      {/* STACKED BOOKS (Lower base) */}
      <g filter="url(#subtleShadow)">
        {/* Book 1 - Bottom: Violet Spine */}
        <g transform="translate(32, 126)">
          <path d="M4 0H124C126.2 0 128 1.8 128 4V18C128 20.2 126.2 22 124 22H4C1.8 22 0 20.2 0 18V4C0 1.8 1.8 0 4 0Z" fill="url(#bookViolet)" />
          {/* Inner pages block */}
          <rect x="8" y="4" width="114" height="14" rx="2" fill="#FFFCF7" />
          <line x1="12" y1="7" x2="116" y2="7" stroke="#E5DACE" strokeWidth="1" />
          <line x1="12" y1="11" x2="116" y2="11" stroke="#E5DACE" strokeWidth="1" />
          <line x1="12" y1="15" x2="116" y2="15" stroke="#E5DACE" strokeWidth="1" />
          {/* Left Bookmark tab */}
          <path d="M0 4C0 1.8 1.8 0 4 0H12V22H4C1.8 22 0 20.2 0 18V4Z" fill="#6337D6" />
          <line x1="6" y1="4" x2="6" y2="18" stroke="#A78BFA" strokeWidth="1.5" strokeLinecap="round" />
        </g>

        {/* Book 2 - Middle: Peach / Coral Cover */}
        <g transform="translate(42, 106)">
          <path d="M4 0H112C114.2 0 116 1.8 116 4V17C116 19.2 114.2 21 112 21H4C1.8 21 0 19.2 0 17V4C0 1.8 1.8 0 4 0Z" fill="url(#bookPeach)" />
          <rect x="7" y="3.5" width="103" height="14" rx="2" fill="#FFFCF7" />
          <line x1="12" y1="7" x2="104" y2="7" stroke="#E5DACE" strokeWidth="1" />
          <line x1="12" y1="11" x2="104" y2="11" stroke="#E5DACE" strokeWidth="1" />
          <line x1="12" y1="15" x2="104" y2="15" stroke="#E5DACE" strokeWidth="1" />
          {/* Spine Accent */}
          <path d="M0 4C0 1.8 1.8 0 4 0H10V21H4C1.8 21 0 19.2 0 17V4Z" fill="#D96F54" />
          {/* Hanging Ribbon Bookmark */}
          <path d="M72 18V32L77 28L82 32V18H72Z" fill="#7C4DEF" />
        </g>

        {/* Book 3 - Top: Soft Mint / Sage Journal */}
        <g transform="translate(50, 88)">
          <path d="M4 0H100C102.2 0 104 1.8 104 4V16C104 18.2 102.2 20 100 20H4C1.8 20 0 18.2 0 16V4C0 1.8 1.8 0 4 0Z" fill="url(#bookMint)" />
          <rect x="6" y="3" width="92" height="14" rx="2" fill="#FFFCF7" />
          <line x1="10" y1="7" x2="92" y2="7" stroke="#E5DACE" strokeWidth="1" />
          <line x1="10" y1="11" x2="92" y2="11" stroke="#E5DACE" strokeWidth="1" />
          {/* Spine detail */}
          <path d="M0 4C0 1.8 1.8 0 4 0H8V20H4C1.8 20 0 18.2 0 16V4Z" fill="#38A169" />
          {/* Gold Star foil stamp */}
          <circle cx="56" cy="10" r="3" fill="#E98D76" />
        </g>
      </g>

      {/* POTTED PLANT on Top of Books */}
      <g transform="translate(102, 34)" filter="url(#subtleShadow)">
        {/* Ceramic Terracotta Pot */}
        <path d="M12 40L16 62C16.4 64.2 18.2 65.8 20.4 65.8H39.6C41.8 65.8 43.6 64.2 44 62L48 40H12Z" fill="url(#potGrad)" />
        {/* Pot Rim */}
        <rect x="9" y="36" width="42" height="6" rx="2.5" fill="#F4A28C" stroke="#D96F54" strokeWidth="1" />
        {/* Soil surface */}
        <ellipse cx="30" cy="38" rx="17" ry="2.5" fill="#766C78" opacity="0.4" />

        {/* Organic Curved Stems */}
        <path d="M30 38C29 26 21 17 12 14" stroke="#2F855A" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M30 38C31 24 38 15 48 11" stroke="#2F855A" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M30 38C30 22 28 10 30 4" stroke="#38A169" strokeWidth="2.8" strokeLinecap="round" />

        {/* Leaf 1 (Left branch) */}
        <path d="M12 14C5 11 2 17 6 22C11 26 15 19 12 14Z" fill="url(#leafGrad1)" />
        <path d="M12 14C8 18 8 20 7 21" stroke="#FFFCF7" strokeWidth="1" strokeLinecap="round" opacity="0.6" />

        {/* Leaf 2 (Right branch) */}
        <path d="M48 11C54 7 58 13 54 18C49 22 45 16 48 11Z" fill="url(#leafGrad2)" />
        <path d="M48 11C51 14 51 16 52 17" stroke="#FFFCF7" strokeWidth="1" strokeLinecap="round" opacity="0.6" />

        {/* Leaf 3 (Top sprout) */}
        <path d="M30 4C23 -1 27 -7 35 -3C42 1 36 8 30 4Z" fill="url(#leafGrad1)" />
        <path d="M30 4C32 1 34 0 35 -1" stroke="#FFFCF7" strokeWidth="1" strokeLinecap="round" opacity="0.6" />

        {/* Mini Accent Leaf */}
        <path d="M22 26C18 24 19 28 22 29C25 30 25 27 22 26Z" fill="#81E6D9" />
      </g>

      {/* REFINED FLOATING SPARKLES (EliteLearnX Signature Brand Accent) */}
      {/* Sparkle 1 - Primary Violet (Top Left) */}
      <g transform="translate(34, 40)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
        <circle cx="10" cy="10" r="2.2" fill="#FFFCF7" />
      </g>

      {/* Sparkle 2 - Warm Peach (Top Right) */}
      <g transform="translate(152, 60) scale(0.75)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#E98D76" />
        <circle cx="10" cy="10" r="2.2" fill="#FFFCF7" />
      </g>

      {/* Sparkle 3 - Soft Lavender (Bottom Right) */}
      <g transform="translate(156, 126) scale(0.6)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 2. NOTES WORKSPACE: OPEN STUDY NOTEBOOK + WOODEN PENCIL + BOOKMARK
export function EliteNotesIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="notesHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E9DFFF" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="52" fill="url(#notesHalo)" />

      {/* Open Notebook Spread */}
      <g transform="translate(14, 26)">
        {/* Book cover base */}
        <rect x="2" y="4" width="88" height="64" rx="6" fill="#F0E8DD" stroke="#E5DACE" strokeWidth="2" />
        
        {/* Left Page */}
        <path d="M8 8C8 5.8 9.8 4 12 4H46V64H12C9.8 64 8 62.2 8 60V8Z" fill="#FFFCF7" />
        <line x1="16" y1="18" x2="38" y2="18" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        <line x1="16" y1="28" x2="40" y2="28" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        <line x1="16" y1="38" x2="36" y2="38" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        <line x1="16" y1="48" x2="30" y2="48" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />

        {/* Right Page */}
        <path d="M46 4H80C82.2 4 84 5.8 84 8V60C84 62.2 82.2 64 80 64H46V4Z" fill="#FFFCF7" />
        <line x1="52" y1="18" x2="76" y2="18" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        <line x1="52" y1="28" x2="74" y2="28" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        <line x1="52" y1="38" x2="70" y2="38" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />

        {/* Center Spine Stitch */}
        <line x1="46" y1="4" x2="46" y2="64" stroke="#E5DACE" strokeWidth="2" />

        {/* Violet Ribbon Bookmark */}
        <path d="M68 4V24L73 20L78 24V4H68Z" fill="#7C4DEF" />
      </g>

      {/* Crafted Pencil with Eraser */}
      <g transform="translate(68, 58) rotate(-35)">
        <rect x="0" y="0" width="8" height="34" rx="2" fill="#E98D76" />
        {/* Eraser */}
        <rect x="0" y="-8" width="8" height="7" rx="2" fill="#F9E1D7" />
        <rect x="0" y="-3" width="8" height="3" fill="#B7AE9E" />
        {/* Pencil lead tip */}
        <polygon points="0,34 4,44 8,34" fill="#F0E8DD" />
        <polygon points="2,40 4,44 6,40" fill="#302A36" />
      </g>

      {/* Floating Sparkle */}
      <g transform="translate(18, 22) scale(0.6)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 3. HANDWRITTEN NOTES WORKSPACE: LINED SPIRAL PAD + GEL PEN + INK CURVE
export function EliteHandwrittenIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="hwHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#DCEDE2" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#hwHalo)" />

      {/* Spiral Notepad */}
      <g transform="translate(24, 20)">
        <rect x="0" y="6" width="70" height="82" rx="7" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="2" />
        
        {/* Spiral Binder Loops */}
        {[8, 20, 32, 44, 56].map((x, i) => (
          <g key={i} transform={`translate(${x}, 0)`}>
            <rect x="0" y="2" width="5" height="9" rx="2.5" fill="#766C78" />
            <circle cx="2.5" cy="11" r="1.5" fill="#E5DACE" />
          </g>
        ))}

        {/* Margin Rule Line (Red/Peach) */}
        <line x1="18" y1="16" x2="18" y2="82" stroke="#E98D76" strokeWidth="1.5" opacity="0.6" />

        {/* Lined paper lines */}
        <line x1="22" y1="28" x2="62" y2="28" stroke="#E9DFFF" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="22" y1="42" x2="62" y2="42" stroke="#E9DFFF" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="22" y1="56" x2="62" y2="56" stroke="#E9DFFF" strokeWidth="1.5" strokeLinecap="round" />
        <line x1="22" y1="70" x2="52" y2="70" stroke="#E9DFFF" strokeWidth="1.5" strokeLinecap="round" />

        {/* Simulated Cursive Strokes in Gel Pen Blue/Violet */}
        <path d="M22 26Q26 23 30 26T38 26T46 25" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
        <path d="M22 40Q28 37 34 40T44 39T56 40" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
        <path d="M22 54Q27 51 32 54T40 53" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />

        {/* Highlighter Wash */}
        <rect x="22" y="37" width="24" height="6" rx="2" fill="#FEEBC8" opacity="0.6" />
      </g>

      {/* Gel Pen */}
      <g transform="translate(74, 52) rotate(-40)">
        <rect x="0" y="0" width="6" height="38" rx="2" fill="#7C4DEF" />
        <rect x="0" y="8" width="6" height="4" fill="#C3B1FF" />
        <polygon points="0,38 3,46 6,38" fill="#F0E8DD" />
        <circle cx="3" cy="46" r="1" fill="#7C4DEF" />
        {/* Pen clip */}
        <path d="M0 6H-2V16H0" stroke="#FFFCF7" strokeWidth="1.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

// 4. QUIZ WORKSPACE: ASSESSMENT SHEET + STAR CHECKMARKS + PENCIL
export function EliteQuizIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="quizHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#DCEDE2" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="52" fill="url(#quizHalo)" />

      {/* Quiz Document Card */}
      <g transform="translate(26, 18)">
        {/* Under-shadow card */}
        <rect x="6" y="8" width="62" height="74" rx="8" fill="#F0E8DD" />
        <rect x="0" y="0" width="64" height="76" rx="8" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="2" />

        {/* Header bar */}
        <rect x="10" y="10" width="28" height="6" rx="3" fill="#E9DFFF" />
        <circle cx="50" cy="13" r="5" fill="#7C4DEF" />
        <text x="50" y="17" fill="#FFFCF7" fontSize="8" fontWeight="bold" textAnchor="middle">?</text>

        {/* Row 1 - Answered & Checked */}
        <g transform="translate(10, 24)">
          <rect x="0" y="0" width="10" height="10" rx="3" fill="#DCEDE2" stroke="#38A169" strokeWidth="1.5" />
          <path d="M2.5 5L4.5 7L7.5 3" stroke="#2F855A" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="16" y1="5" x2="42" y2="5" stroke="#302A36" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Row 2 - Option B */}
        <g transform="translate(10, 40)">
          <rect x="0" y="0" width="10" height="10" rx="3" fill="#F2EDFF" stroke="#7C4DEF" strokeWidth="1.5" />
          <circle cx="5" cy="5" r="2.5" fill="#7C4DEF" />
          <line x1="16" y1="5" x2="38" y2="5" stroke="#766C78" strokeWidth="2" strokeLinecap="round" />
        </g>

        {/* Row 3 - Option C */}
        <g transform="translate(10, 56)">
          <rect x="0" y="0" width="10" height="10" rx="3" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="1.5" />
          <line x1="16" y1="5" x2="32" y2="5" stroke="#E5DACE" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>

      {/* Floating Sparkle & Check Badge */}
      <g transform="translate(86, 26)">
        <circle cx="10" cy="10" r="10" fill="#E98D76" />
        <path d="M7 10L9 12L13 8" stroke="#FFFCF7" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {/* Floating Sparkle (Left) */}
      <g transform="translate(12, 65) scale(0.65)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 5. FLASHCARDS WORKSPACE: LAYERED STUDY CARDS WITH STARRY ACCENT
export function EliteFlashcardIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="fcHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#F9E1D7" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#fcHalo)" />

      {/* Back Card (Rotated Mint) */}
      <g transform="translate(24, 28) rotate(-10 35 25)">
        <rect x="0" y="0" width="70" height="48" rx="8" fill="#DCEDE2" stroke="#BCE2CE" strokeWidth="2" />
        <circle cx="12" cy="12" r="3" fill="#38A169" />
      </g>

      {/* Middle Card (Rotated Lavender) */}
      <g transform="translate(26, 30) rotate(6 35 25)">
        <rect x="0" y="0" width="70" height="48" rx="8" fill="#F2EDFF" stroke="#E9DFFF" strokeWidth="2" />
        <line x1="12" y1="18" x2="48" y2="18" stroke="#7C4DEF" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="12" y1="28" x2="36" y2="28" stroke="#A78BFA" strokeWidth="2" strokeLinecap="round" />
      </g>

      {/* Front Primary Card (Clean White with Violet Key Concept) */}
      <g transform="translate(25, 36)">
        <rect x="0" y="0" width="70" height="50" rx="8" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="2" />
        
        {/* Term headline */}
        <rect x="12" y="12" width="26" height="6" rx="3" fill="#E9DFFF" />
        <line x1="12" y1="26" x2="56" y2="26" stroke="#302A36" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="12" y1="34" x2="44" y2="34" stroke="#766C78" strokeWidth="2" strokeLinecap="round" />

        {/* Star Rating on Card */}
        <circle cx="58" cy="36" r="4" fill="#E98D76" />
      </g>

      {/* Floating Sparkle */}
      <g transform="translate(90, 20) scale(0.7)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 6. LEARNING PATH: STEPPING MILESTONES + SPROUTING PROGRESS PLANT
export function EliteLearningPathIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="lpHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E9DFFF" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#lpHalo)" />

      {/* Curved Learning Pathway */}
      <path d="M22 86C38 86 42 56 60 56C78 56 82 28 98 28" stroke="#E5DACE" strokeWidth="4" strokeLinecap="round" strokeDasharray="5 5" />

      {/* Step 1 Node (Base Milestone) */}
      <g transform="translate(14, 76)">
        <circle cx="10" cy="10" r="10" fill="#7C4DEF" />
        <text x="10" y="14" fill="#FFFCF7" fontSize="10" fontWeight="bold" textAnchor="middle">1</text>
      </g>

      {/* Step 2 Node (Midpoint Lesson) */}
      <g transform="translate(50, 46)">
        <circle cx="10" cy="10" r="10" fill="#E98D76" />
        <text x="10" y="14" fill="#FFFCF7" fontSize="10" fontWeight="bold" textAnchor="middle">2</text>
      </g>

      {/* Step 3 Node (Goal Mastery with Sprout Plant) */}
      <g transform="translate(86, 18)">
        <circle cx="12" cy="12" r="12" fill="#DCEDE2" stroke="#38A169" strokeWidth="2" />
        {/* Little blooming sprout */}
        <path d="M12 18V9" stroke="#2F855A" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 9C9 6 6 9 8 12C10 14 12 11 12 9Z" fill="#38A169" />
        <path d="M12 9C15 6 18 9 16 12C14 14 12 11 12 9Z" fill="#48BB78" />
      </g>

      {/* Star celebration sparkle */}
      <g transform="translate(74, 10) scale(0.6)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 7. MIND MAPS: BRANCHING KNOWLEDGE NODES + SPARK
export function EliteMindMapIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="mmHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#DCEDE2" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#mmHalo)" />

      {/* Curved Node Connectors */}
      <path d="M60 60C45 60 38 42 32 36" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
      <path d="M60 60C75 60 82 42 88 36" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
      <path d="M60 60C60 76 60 82 60 92" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
      <path d="M60 60C46 64 34 76 26 84" stroke="#E98D76" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 3" />
      <path d="M60 60C74 64 86 76 94 84" stroke="#38A169" strokeWidth="1.8" strokeLinecap="round" strokeDasharray="3 3" />

      {/* Outer Child Nodes */}
      <circle cx="32" cy="36" r="10" fill="#F2EDFF" stroke="#7C4DEF" strokeWidth="2" />
      <circle cx="88" cy="36" r="10" fill="#DCEDE2" stroke="#38A169" strokeWidth="2" />
      <circle cx="60" cy="92" r="10" fill="#F9E1D7" stroke="#E98D76" strokeWidth="2" />
      <circle cx="26" cy="84" r="7" fill="#FFFCF7" stroke="#E98D76" strokeWidth="1.5" />
      <circle cx="94" cy="84" r="7" fill="#FFFCF7" stroke="#38A169" strokeWidth="1.5" />

      {/* Center Core Concept Node (Violet Raised) */}
      <circle cx="60" cy="60" r="16" fill="#7C4DEF" />
      <circle cx="60" cy="60" r="13" fill="#6337D6" />
      {/* Spark symbol inside center */}
      <path d="M60 52L61.5 58.5L68 60L61.5 61.5L60 68L58.5 61.5L52 60L58.5 58.5L60 52Z" fill="#FFFCF7" />
    </svg>
  );
}

// 8. AI TEACHER DRAWER: CONVERSATION SPEECH BUBBLE + OPEN MENTOR BEACON
export function EliteAITeacherIllustration({ className = "w-16 h-16" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="aiHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E9DFFF" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="50" cy="50" r="42" fill="url(#aiHalo)" />

      {/* Dialogue Bubble */}
      <g transform="translate(18, 16)">
        <path d="M8 0H56C60.4 0 64 3.6 64 8V42C64 46.4 60.4 50 56 50H26L14 60V50H8C3.6 50 0 46.4 0 42V8C0 3.6 3.6 0 8 0Z" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="2" />
        
        {/* Mentor spark eye / smile */}
        <circle cx="24" cy="24" r="4" fill="#7C4DEF" />
        <circle cx="40" cy="24" r="4" fill="#7C4DEF" />
        <path d="M26 34C28 37 36 37 38 34" stroke="#7C4DEF" strokeWidth="2.5" strokeLinecap="round" />

        {/* Sparkle antenna */}
        <g transform="translate(48, 8) scale(0.65)">
          <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#E98D76" />
        </g>
      </g>
    </svg>
  );
}

// 9. CREDITS & PLANS: RADIANT LEARNING STAR COIN + LAUREL SPRIG
export function EliteCreditsIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="credHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FEEBC8" stopOpacity="0.75" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#credHalo)" />

      {/* Outer Coin Ring */}
      <circle cx="60" cy="60" r="32" fill="#F9E1D7" stroke="#E98D76" strokeWidth="2" />
      <circle cx="60" cy="60" r="26" fill="#7C4DEF" />
      <circle cx="60" cy="60" r="23" fill="#6337D6" />

      {/* Central Star Emblem */}
      <path d="M60 44L63.5 54.5L74 57L65.5 63L68.5 73.5L60 67.5L51.5 73.5L54.5 63L46 57L56.5 54.5L60 44Z" fill="#FFFCF7" />

      {/* Leaf sprig accent */}
      <path d="M30 68C26 62 28 50 34 44" stroke="#38A169" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="44" r="2.5" fill="#DCEDE2" />
      <circle cx="28" cy="54" r="2.5" fill="#48BB78" />

      {/* Sparkle */}
      <g transform="translate(82, 34) scale(0.6)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#E98D76" />
      </g>
    </svg>
  );
}

// 10. ONBOARDING WELCOME: GENTLE GROWING SPROUT & NOTEBOOK
export function EliteOnboardingWelcomeIllustration({ className = "w-20 h-20" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <defs>
        <radialGradient id="onbHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#E9DFFF" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#F7F2E9" stopOpacity="0" />
        </radialGradient>
      </defs>

      <circle cx="60" cy="60" r="50" fill="url(#onbHalo)" />

      {/* Stacked books with leaf */}
      <g transform="translate(26, 44)">
        <rect x="0" y="24" width="68" height="16" rx="4" fill="#7C4DEF" />
        <rect x="6" y="28" width="58" height="8" rx="2" fill="#FFFCF7" />

        <rect x="6" y="10" width="56" height="16" rx="4" fill="#FFFCF7" stroke="#E5DACE" strokeWidth="2" />
        <rect x="12" y="14" width="46" height="8" rx="2" fill="#DCEDE2" />

        {/* Growing sprout on top */}
        <path d="M34 10V-4" stroke="#2F855A" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M34 -4C28 -8 26 -2 30 2C34 6 36 -1 34 -4Z" fill="#38A169" />
        <path d="M34 -4C40 -8 42 -2 38 2C34 6 32 -1 34 -4Z" fill="#48BB78" />
      </g>

      {/* Floating Sparkles */}
      <g transform="translate(18, 30) scale(0.65)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#E98D76" />
      </g>
      <g transform="translate(86, 32) scale(0.65)">
        <path d="M10 0L12.5 7.5L20 10L12.5 12.5L10 20L7.5 12.5L0 10L7.5 7.5L10 0Z" fill="#7C4DEF" />
      </g>
    </svg>
  );
}

// 11. REUSABLE SPROUT PROGRESS ICON
export function EliteSproutIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
      <path d="M12 21V12" stroke="#7C4DEF" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 12C12 7 7 4 3 4C3 9 7 14 12 12Z" fill="#DCEDE2" stroke="#7C4DEF" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 15C12 10 17 7 21 7C21 12 17 17 12 15Z" fill="#E9DFFF" stroke="#7C4DEF" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

// 12. BACKWARD-COMPATIBILITY EXPORT
export const EliteEmptyNotesIllustration = EliteNotesIllustration;

// 13. SUBJECT-AWARE ILLUSTRATION BADGE (Matching Image 1: squircle + vector art by subject)
export type SubjectType = 'analytics' | 'quiz' | 'mindmap' | 'learning_path' | 'science' | 'media' | 'notes';

export function getSubjectType(title: string = '', noteRef?: any): SubjectType {
  const t = (title || '').toLowerCase();
  
  if (t.includes('quiz') || t.includes('test') || t.includes('exam') || t.includes('mcq') || t.includes('assessment') || (noteRef?.quiz && noteRef.quiz.length > 0)) {
    return 'quiz';
  }
  if (t.includes('mindmap') || t.includes('mind_map') || t.includes('mind map') || t.includes('concept') || t.includes('network') || (noteRef?.mindmap && noteRef.mindmap.nodes && noteRef.mindmap.nodes.length > 0)) {
    return 'mindmap';
  }
  if (t.includes('learning_path') || t.includes('learning path') || t.includes('roadmap') || t.includes('path') || t.includes('curriculum') || t.includes('web development') || t.includes('journey') || (noteRef?.learningPath && noteRef.learningPath.steps && noteRef.learningPath.steps.length > 0)) {
    return 'learning_path';
  }
  if (t.includes('cellular') || t.includes('respiration') || t.includes('biology') || t.includes('bio') || t.includes('chem') || t.includes('physics') || t.includes('science') || t.includes('dna') || t.includes('anatomy') || t.includes('genetics')) {
    return 'science';
  }
  if (t.includes('rick astley') || t.includes('never gonna give you up') || t.includes('youtube') || t.includes('video') || t.includes('audio') || t.includes('music') || t.includes('song') || t.includes('remaster') || noteRef?.youtubeUrl) {
    return 'media';
  }
  if (t.includes('analytic') || t.includes('forecast') || t.includes('demand') || t.includes('account') || t.includes('business') || t.includes('finance') || t.includes('market') || t.includes('ledger') || t.includes('economy') || t.includes('stats')) {
    return 'analytics';
  }
  
  return 'notes';
}

export function SubjectIllustrationBadge({
  title = '',
  noteRef,
  className = "w-10 h-10 sm:w-11 sm:h-11"
}: {
  title?: string;
  noteRef?: any;
  className?: string;
}) {
  const subject = getSubjectType(title, noteRef);

  switch (subject) {
    // 1. BUSINESS ANALYTICS / DEMAND FORECASTING / FINANCE (Image 1, Row 1)
    case 'analytics':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#F2EDFF] text-[#7C4DEF] border border-[#E9DFFF] shadow-[0_2px_8px_rgba(124,77,239,0.08)] dark:bg-[#7C4DEF]/15 dark:text-[#C3B1FF] dark:border-[#7C4DEF]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Business & Analytics"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path 
              d="M6 3.5H14L18.5 8V19C18.5 20.1 17.6 21 16.5 21H6C4.9 21 4 20.1 4 19V5.5C4 4.4 4.9 3.5 6 3.5Z" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
            />
            <path 
              d="M14 3.5V8H18.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
            />
            <path 
              d="M7.5 12H14.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <path 
              d="M7.5 16H14.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <rect x="9.5" y="14.5" width="2.2" height="3" rx="1.1" fill="currentColor" />
          </svg>
        </div>
      );

    // 2. QUIZ / ASSESSMENT (Image 1, Row 2)
    case 'quiz':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#F2EDFF] text-[#7C4DEF] border border-[#E9DFFF] shadow-[0_2px_8px_rgba(124,77,239,0.08)] dark:bg-[#7C4DEF]/15 dark:text-[#C3B1FF] dark:border-[#7C4DEF]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Quiz Assessment"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect 
              x="4" 
              y="3.5" 
              width="16" 
              height="17.5" 
              rx="2.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
            />
            {/* Checklist tree lines */}
            <path 
              d="M7.5 8H9M7.5 12H9M7.5 16H9" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <path 
              d="M11.5 8H16.5M11.5 12H16.5M11.5 16H14.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            {/* Small active checkmark indicator */}
            <path 
              d="M13 11.5L14 12.5L16 10.5" 
              stroke="currentColor" 
              strokeWidth="1.8" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
            />
          </svg>
        </div>
      );

    // 3. MIND MAP / IDEA NETWORK (Image 1, Row 3)
    case 'mindmap':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#F2EDFF] text-[#7C4DEF] border border-[#E9DFFF] shadow-[0_2px_8px_rgba(124,77,239,0.08)] dark:bg-[#7C4DEF]/15 dark:text-[#C3B1FF] dark:border-[#7C4DEF]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Digital Mindmap"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            {/* Smooth curved connecting branches */}
            <path 
              d="M12 12C9.5 12 8 9.5 6.5 6.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <path 
              d="M12 12C9.5 12 8 14.5 6.5 17.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <path 
              d="M12 12C14.5 12 16 9.5 17.5 6.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <path 
              d="M12 12C14.5 12 16 14.5 17.5 17.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            {/* Center hub */}
            <circle cx="12" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.9" fill="currentColor" fillOpacity="0.25" />
            {/* Satellite nodes */}
            <circle cx="6.5" cy="6.5" r="2.2" stroke="currentColor" strokeWidth="1.9" fill="currentColor" />
            <circle cx="6.5" cy="17.5" r="2.2" stroke="currentColor" strokeWidth="1.9" fill="currentColor" />
            <circle cx="17.5" cy="6.5" r="2.2" stroke="currentColor" strokeWidth="1.9" fill="currentColor" />
            <circle cx="17.5" cy="17.5" r="2.2" stroke="currentColor" strokeWidth="1.9" fill="currentColor" />
          </svg>
        </div>
      );

    // 4. LEARNING PATH / ROADMAP (Image 1, Row 4)
    case 'learning_path':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#F9E1D7] text-[#E98D76] border border-[#F3C5B5] shadow-[0_2px_8px_rgba(233,141,118,0.12)] dark:bg-[#E98D76]/20 dark:text-[#F3C5B5] dark:border-[#E98D76]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Learning Path"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            {/* Flagpole */}
            <path 
              d="M7 4.5V20" 
              stroke="currentColor" 
              strokeWidth="2" 
              strokeLinecap="round" 
            />
            {/* Waving pennant flag */}
            <path 
              d="M7 5H15.5C16.8 5 17.6 6.2 17 7.3L16 9L17 10.7C17.6 11.8 16.8 13 15.5 13H7" 
              stroke="currentColor" 
              strokeWidth="2" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              fill="currentColor" 
              fillOpacity="0.2" 
            />
            {/* Curved stepping path at base */}
            <path 
              d="M7 19.5C10.5 19.5 11.5 16.5 15 16.5C17.5 16.5 18.5 18 20 18" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
            <circle cx="19.5" cy="18" r="1.5" fill="currentColor" />
          </svg>
        </div>
      );

    // 5. SCIENCE / BIOLOGY / CELLULAR RESPIRATION
    case 'science':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#DCEDE2] text-[#10B981] border border-[#C2E3CD] shadow-[0_2px_8px_rgba(16,185,129,0.1)] dark:bg-[#10B981]/15 dark:text-[#6EE7B7] dark:border-[#10B981]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Science & Biology"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path 
              d="M12 21V11" 
              stroke="currentColor" 
              strokeWidth="2" 
              strokeLinecap="round" 
            />
            <path 
              d="M12 13C8.5 13 6 9.5 6 6C9.5 6 12 8.5 12 13Z" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinejoin="round" 
              fill="currentColor" 
              fillOpacity="0.25" 
            />
            <path 
              d="M12 15C15.5 15 18 11.5 18 8C14.5 8 12 10.5 12 15Z" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinejoin="round" 
              fill="currentColor" 
              fillOpacity="0.2" 
            />
            {/* Sparkle */}
            <path 
              d="M18.5 4L19.2 5.8L21 6.5L19.2 7.2L18.5 9L17.8 7.2L16 6.5L17.8 5.8L18.5 4Z" 
              fill="currentColor" 
            />
          </svg>
        </div>
      );

    // 6. MEDIA / VIDEO / AUDIO / MUSIC (e.g. Rick Astley, YouTube)
    case 'media':
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#FFE4E6] text-[#F43F5E] border border-[#FECDD3] shadow-[0_2px_8px_rgba(244,63,94,0.1)] dark:bg-[#F43F5E]/15 dark:text-[#FDA4AF] dark:border-[#F43F5E]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Video & Media"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect 
              x="3.5" 
              y="5" 
              width="17" 
              height="14" 
              rx="3" 
              stroke="currentColor" 
              strokeWidth="1.9" 
            />
            <path 
              d="M10 9.5L15 12L10 14.5V9.5Z" 
              fill="currentColor" 
              stroke="currentColor" 
              strokeWidth="1.5" 
              strokeLinejoin="round" 
            />
            <circle cx="17" cy="8" r="1" fill="currentColor" />
          </svg>
        </div>
      );

    // 7. DEFAULT / COMPREHENSIVE STUDY NOTES
    default:
      return (
        <div 
          className={`flex shrink-0 items-center justify-center rounded-2xl bg-[#F2EDFF] text-[#7C4DEF] border border-[#E9DFFF] shadow-[0_2px_8px_rgba(124,77,239,0.08)] dark:bg-[#7C4DEF]/15 dark:text-[#C3B1FF] dark:border-[#7C4DEF]/30 transition-transform group-hover:scale-105 ${className}`}
          title="Study Notes"
        >
          <svg className="h-5 w-5 sm:h-5.5 sm:w-5.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path 
              d="M6 3.5H14L18.5 8V19C18.5 20.1 17.6 21 16.5 21H6C4.9 21 4 20.1 4 19V5.5C4 4.4 4.9 3.5 6 3.5Z" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
            />
            <path 
              d="M14 3.5V8H18.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
              strokeLinejoin="round" 
            />
            <path 
              d="M7.5 12.5H14.5M7.5 16.5H12.5" 
              stroke="currentColor" 
              strokeWidth="1.9" 
              strokeLinecap="round" 
            />
          </svg>
        </div>
      );
  }
}

