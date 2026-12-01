import React, { useState } from 'react';
import {
  ChevronLeft,
  ArrowRight,
  Check,
  Sparkles,
  Building2,
  GraduationCap,
  Users,
  Target,
  FileText,
  PenTool,
  HelpCircle,
  Layers,
  Network,
  Brain,
  Trophy,
  Palette,
  Image as ImageIcon,
  Quote,
  Search,
  Share2,
  Instagram,
  Linkedin,
  Youtube,
  School,
  Briefcase,
  Crown,
  ShieldCheck,
  BookOpen,
  BookMarked,
  Laptop,
  Smile,
  Feather,
  CheckSquare,
  AlertCircle,
  Loader2,
  CheckCircle2
} from 'lucide-react';

interface InstituteOnboardingFlowProps {
  institute: {
    id: string;
    name: string;
    code?: string;
    status?: string;
    ownerName?: string;
    contactEmail?: string;
    branding?: {
      instituteName?: string;
      logoUrl?: string;
      primaryColor?: string;
      secondaryColor?: string;
      tagline?: string;
    };
  };
  onComplete: (updatedInstitute: any) => void;
  onCancel?: () => void;
}

export default function InstituteOnboardingFlow({
  institute,
  onComplete,
  onCancel
}: InstituteOnboardingFlowProps) {
  // Step 1 to 9 (Main Questions + Branding), Step 10 (Celebration)
  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // ----------------------------------------------------
  // PREDEFINED OPTIONS
  // ----------------------------------------------------
  const institutionTypeOptions = [
    { label: 'School', icon: School, desc: 'K-12, High School, or CBSE/ICSE Board' },
    { label: 'College / University', icon: GraduationCap, desc: 'Higher education & undergraduate degree programs' },
    { label: 'Coaching Institute', icon: Building2, desc: 'Competitive exam prep (JEE, NEET, CUET, UPSC)' },
    { label: 'Training Institute', icon: Laptop, desc: 'Vocational, technical, or professional skill academy' },
    { label: 'Other', icon: Layers, desc: 'Other educational organizations' }
  ];

  const designationOptions = [
    { label: 'Director', icon: Crown },
    { label: 'Principal', icon: AwardIcon },
    { label: 'HOD', icon: Briefcase },
    { label: 'Institute Owner', icon: Building2 },
    { label: 'Administrator', icon: ShieldCheck },
    { label: 'Teacher', icon: BookMarked },
    { label: 'Other', icon: Users }
  ];

  const studentCountOptions = [
    { label: 'Below 100', desc: 'Starting or boutique batch' },
    { label: '100–500', desc: 'Growing institute' },
    { label: '500–1,000', desc: 'Established campus' },
    { label: '1,000–5,000', desc: 'Multi-branch institute' },
    { label: '5,000–10,000', desc: 'Large regional network' },
    { label: '10,000+', desc: 'Statewide or national footprint' }
  ];

  const teacherCountOptions = [
    { label: '1–10', desc: 'Core faculty team' },
    { label: '11–25', desc: 'Specialized subject mentors' },
    { label: '26–50', desc: 'Departmental faculty' },
    { label: '51–100', desc: 'Large academic wing' },
    { label: '101–250', desc: 'Multi-center teaching staff' },
    { label: '250+', desc: 'Enterprise academic faculty' }
  ];

  const learningGoalOptions = [
    { label: 'Improve student academic performance', icon: Target },
    { label: 'Personalized AI-powered learning', icon: Brain },
    { label: 'Digitalize institute education', icon: Laptop },
    { label: 'Improve student engagement', icon: Smile },
    { label: 'Simplify teaching and content creation', icon: Feather },
    { label: 'Better examination and assessment', icon: CheckSquare }
  ];

  const aiToolOptions = [
    { label: 'AI Notes', icon: FileText, desc: 'Instant structured summary notes from any syllabus' },
    { label: 'AI Handwritten Notes', icon: PenTool, desc: 'Authentic student-style handwritten notes' },
    { label: 'AI Quiz', icon: HelpCircle, desc: 'Automated MCQ, assertion-reason & subjective quiz generation' },
    { label: 'AI Flashcards', icon: Layers, desc: 'Interactive spaced repetition study cards' },
    { label: 'AI Mind Maps', icon: Network, desc: 'Visual concept hierarchies and flow diagrams' },
    { label: 'AI Learning Mode', icon: Brain, desc: 'Interactive step-by-step master lessons' },
    { label: 'Master Quiz', icon: Trophy, desc: 'Synchronized live classroom quiz battles & rankings' }
  ];

  const discoveryOptions = [
    { label: 'Google Search', icon: Search },
    { label: 'Social Media', icon: Share2 },
    { label: 'Instagram', icon: Instagram },
    { label: 'LinkedIn', icon: Linkedin },
    { label: 'YouTube', icon: Youtube },
    { label: 'Friend / Referral', icon: Users },
    { label: 'College / Institute Recommendation', icon: School },
    { label: 'Other', icon: Sparkles }
  ];

  const colorPresets = [
    { label: 'Elite Purple', hex: '#7C4DEF' },
    { label: 'Royal Blue', hex: '#2563EB' },
    { label: 'Emerald Green', hex: '#059669' },
    { label: 'Crimson Red', hex: '#DC2626' },
    { label: 'Amber Gold', hex: '#D97706' },
    { label: 'Midnight Slate', hex: '#1F2937' }
  ];

  // ----------------------------------------------------
  // STATE MANAGEMENT
  // ----------------------------------------------------
  // Q1: Institute Name (Pre-filled from registration)
  const [instituteName, setInstituteName] = useState<string>(
    institute?.name || institute?.branding?.instituteName || ''
  );

  // Q2: Institution Type
  const [institutionType, setInstitutionType] = useState<string>('Coaching Institute');
  const [customInstitutionType, setCustomInstitutionType] = useState<string>('');

  // Q3: Designation
  const [designation, setDesignation] = useState<string>('Director');
  const [customDesignation, setCustomDesignation] = useState<string>('');

  // Q4: Student Count Range
  const [studentCountRange, setStudentCountRange] = useState<string>('100–500');

  // Q5: Teacher Count Range
  const [teacherCountRange, setTeacherCountRange] = useState<string>('1–10');

  // Q6: Learning Goals (Multi-select)
  const [learningGoals, setLearningGoals] = useState<string[]>([
    'Improve student academic performance',
    'Personalized AI-powered learning',
    'Better examination and assessment'
  ]);

  // Q7: AI Tools Interest (Multi-select)
  const [interestedAiTools, setInterestedAiTools] = useState<string[]>([
    'AI Notes',
    'AI Quiz',
    'Master Quiz'
  ]);

  // Q8: Discovery Source
  const [discoverySource, setDiscoverySource] = useState<string>('Google Search');
  const [customDiscoverySource, setCustomDiscoverySource] = useState<string>('');

  // Step 9: Branding (3 questions)
  const [brandColor, setBrandColor] = useState<string>(
    institute?.branding?.primaryColor || '#7C4DEF'
  );
  const [tagline, setTagline] = useState<string>(
    institute?.branding?.tagline || 'Excellence in JEE, NEET & Board Preparation'
  );
  const [logoUrl, setLogoUrl] = useState<string>(
    institute?.branding?.logoUrl || ''
  );

  // ----------------------------------------------------
  // VALIDATION & HELPERS
  // ----------------------------------------------------
  const toggleGoal = (goal: string) => {
    setLearningGoals(prev =>
      prev.includes(goal) ? prev.filter(g => g !== goal) : [...prev, goal]
    );
  };

  const toggleTool = (tool: string) => {
    setInterestedAiTools(prev =>
      prev.includes(tool) ? prev.filter(t => t !== tool) : [...prev, tool]
    );
  };

  const canContinue = (): boolean => {
    switch (step) {
      case 1:
        return instituteName.trim().length >= 2;
      case 2:
        return institutionType !== 'Other' || customInstitutionType.trim().length > 0;
      case 3:
        return designation !== 'Other' || customDesignation.trim().length > 0;
      case 4:
        return studentCountRange.length > 0;
      case 5:
        return teacherCountRange.length > 0;
      case 6:
        return learningGoals.length > 0;
      case 7:
        return interestedAiTools.length > 0;
      case 8:
        return discoverySource !== 'Other' || customDiscoverySource.trim().length > 0;
      case 9:
        return true; // Branding is optional / has defaults
      default:
        return true;
    }
  };

  const getResolvedValues = () => {
    const resolvedType =
      institutionType === 'Other' && customInstitutionType.trim()
        ? customInstitutionType.trim()
        : institutionType;

    const resolvedDesig =
      designation === 'Other' && customDesignation.trim()
        ? customDesignation.trim()
        : designation;

    const resolvedDiscovery =
      discoverySource === 'Other' && customDiscoverySource.trim()
        ? customDiscoverySource.trim()
        : discoverySource;

    return {
      instituteName: instituteName.trim() || institute.name,
      institutionType: resolvedType,
      designation: resolvedDesig,
      studentCountRange,
      teacherCountRange,
      learningGoals,
      interestedAiTools,
      discoverySource: resolvedDiscovery,
      brandColor: brandColor || '#7C4DEF',
      tagline: tagline.trim(),
      logoUrl: logoUrl.trim()
    };
  };

  // Submit and save onboarding
  const handleSaveAndFinish = async () => {
    setSaving(true);
    setError('');
    try {
      const payload = getResolvedValues();
      const token = localStorage.getItem('token') || '';

      const res = await fetch(`/api/institute/${institute.id}/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      if (!res.ok || data.success === false) {
        throw new Error(data.error || 'Failed to save institute onboarding profile.');
      }

      setSaving(false);
      setStep(10); // Show celebration screen
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Could not complete onboarding.');
    }
  };

  const handleContinue = () => {
    if (!canContinue()) return;
    setError('');
    if (step < 9) {
      setStep(step + 1);
    } else if (step === 9) {
      handleSaveAndFinish();
    }
  };

  const handleBack = () => {
    if (step > 1 && step <= 9) {
      setError('');
      setStep(step - 1);
    }
  };

  const handleOpenDashboard = () => {
    const resolved = getResolvedValues();
    const updated = {
      ...institute,
      name: resolved.instituteName,
      branding: {
        ...(institute.branding || {}),
        instituteName: resolved.instituteName,
        primaryColor: resolved.brandColor,
        tagline: resolved.tagline,
        logoUrl: resolved.logoUrl
      },
      onboardingCompleted: true
    };
    onComplete(updated);
  };

  // =========================================================================
  // STEP 10: CELEBRATION / SUCCESS SCREEN
  // =========================================================================
  if (step === 10) {
    const resolved = getResolvedValues();
    const initialLetter = (resolved.instituteName || 'E').charAt(0).toUpperCase();

    return (
      <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col justify-center items-center px-4 py-8 animate-fade-in text-center selection:bg-[#E9DFFF]">
        <div className="w-full max-w-md mx-auto space-y-6">
          {/* Branded Identity Badge */}
          <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
            {resolved.logoUrl ? (
              <img 
                src={resolved.logoUrl}
                alt={resolved.instituteName}
                loading="lazy"
                decoding="async"
                className="w-20 h-20 rounded-2xl object-cover border-2 shadow-md"
                style={{ borderColor: resolved.brandColor }}
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            ) : (
              <div
                className="w-20 h-20 rounded-2xl flex items-center justify-center text-white font-extrabold text-3xl shadow-lg transition-transform"
                style={{ backgroundColor: resolved.brandColor }}
              >
                {initialLetter}
              </div>
            )}
            <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-emerald-500 border-2 border-white flex items-center justify-center text-white shadow-xs">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
              {institute?.status === 'pending' ? 'Onboarding Complete!' : `You're all set, ${resolved.instituteName}!`}
            </h2>
            <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95] max-w-sm mx-auto leading-relaxed">
              {institute?.status === 'pending'
                ? 'Your institute profile and scale details have been saved. Submit your application for Super Admin verification.'
                : 'Your institutional workspace has been fully configured with your custom branding and academic scale.'}
            </p>
          </div>

          {/* Quick Summary Card */}
          <div className="bg-[#FFFFFF] dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-5 text-left space-y-3 text-xs shadow-sm">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] uppercase tracking-wider">
                Institution Type
              </span>
              <span className="font-bold text-[#171613] dark:text-white">
                {resolved.institutionType}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2.5 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] uppercase tracking-wider">
                Leadership Role
              </span>
              <span className="font-semibold text-[#171613] dark:text-white">
                {resolved.designation}
              </span>
            </div>

            <div className="flex items-center justify-between pb-2.5 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] uppercase tracking-wider">
                Student & Faculty Scale
              </span>
              <span className="font-semibold text-[#171613] dark:text-white">
                {resolved.studentCountRange} students • {resolved.teacherCountRange} faculty
              </span>
            </div>

            <div className="flex items-center justify-between pb-2.5 border-b border-[#E5DACE] dark:border-[#2E2E2E]">
              <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] uppercase tracking-wider">
                Primary Brand Color
              </span>
              <div className="flex items-center gap-1.5 font-bold font-mono text-[11px]">
                <div
                  className="w-3.5 h-3.5 rounded-full border border-black/10 shadow-xs"
                  style={{ backgroundColor: resolved.brandColor }}
                />
                <span style={{ color: resolved.brandColor }}>{resolved.brandColor}</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[#625F58] dark:text-[#A19D95] font-mono text-[10px] uppercase tracking-wider">
                Active AI Tools
              </span>
              <span className="font-semibold text-[#171613] dark:text-white truncate max-w-[200px]">
                {resolved.interestedAiTools.slice(0, 2).join(', ')}
                {resolved.interestedAiTools.length > 2
                  ? ` +${resolved.interestedAiTools.length - 2}`
                  : ''}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenDashboard}
            className="w-full py-3.5 px-6 rounded-xl text-white font-bold text-sm shadow-md hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-center gap-2"
            style={{ backgroundColor: resolved.brandColor }}
          >
            <span>{institute?.status === 'pending' ? 'Submit Application for Review' : 'Open Institute Dashboard'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STEPS 1 TO 9: MAIN QUESTIONS
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col justify-between px-4 sm:px-6 py-6 sm:py-10 animate-fade-in selection:bg-[#E9DFFF]">
      {/* ---------------------------------------------------- */}
      {/* TOP NAVIGATION & COMPACT PROGRESS BAR */}
      {/* ---------------------------------------------------- */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-between gap-4">
        {step > 1 ? (
          <button
            type="button"
            onClick={handleBack}
            className="p-2 sm:p-2.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1A1A1A] hover:bg-[#F0EFEC] dark:hover:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 shadow-xs"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="text-xs font-semibold text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white px-2 py-1 cursor-pointer"
          >
            Exit
          </button>
        ) : (
          <div className="w-10 h-10 shrink-0" />
        )}

        {/* Compact Progress Indicator */}
        <div className="flex-1 max-w-xs sm:max-w-sm flex flex-col items-center gap-1.5">
          <div className="w-full h-1.5 sm:h-2 bg-[#F0EFEC] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300 ease-out"
              style={{
                width: `${(step / 9) * 100}%`,
                backgroundColor: brandColor || '#7C4DEF'
              }}
            />
          </div>
          <span className="text-[11px] font-mono text-[#8A867D] dark:text-[#7A766F] font-semibold">
            Question {step} of 9
          </span>
        </div>

        {/* Skip action for optional branding step */}
        {step === 9 ? (
          <button
            type="button"
            onClick={handleSaveAndFinish}
            disabled={saving}
            className="text-xs text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white underline cursor-pointer shrink-0 min-h-[44px] px-2 flex items-center font-medium"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Use Defaults'}
          </button>
        ) : (
          <div className="w-10 h-10 shrink-0" />
        )}
      </div>

      {/* ---------------------------------------------------- */}
      {/* MAIN CENTERED CONTENT CONTAINER */}
      {/* ---------------------------------------------------- */}
      <div className="w-full max-w-xl mx-auto my-auto py-6 sm:py-8 flex flex-col items-center text-center space-y-6">
        {/* Step Icon Badge */}
        <div className="relative mb-1">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-sm transition-transform hover:scale-105"
            style={{ backgroundColor: brandColor || '#7C4DEF' }}
          >
            {step === 1 && <Building2 className="w-8 h-8 stroke-[2.2]" />}
            {step === 2 && <School className="w-8 h-8 stroke-[2.2]" />}
            {step === 3 && <Briefcase className="w-8 h-8 stroke-[2.2]" />}
            {step === 4 && <Users className="w-8 h-8 stroke-[2.2]" />}
            {step === 5 && <GraduationCap className="w-8 h-8 stroke-[2.2]" />}
            {step === 6 && <Target className="w-8 h-8 stroke-[2.2]" />}
            {step === 7 && <Brain className="w-8 h-8 stroke-[2.2]" />}
            {step === 8 && <Search className="w-8 h-8 stroke-[2.2]" />}
            {step === 9 && <Palette className="w-8 h-8 stroke-[2.2]" />}
          </div>
        </div>

        {/* Headings */}
        <div className="space-y-1.5 max-w-md">
          {step === 1 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                What is your institute's name?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Enter the official name of your institution, coaching academy, or school.
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                What type of institution do you operate?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                We'll customize your batch management and academic workflow accordingly.
              </p>
            </>
          )}

          {step === 3 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                What is your designation?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Select your leadership role within the institution.
              </p>
            </>
          )}

          {step === 4 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                How many students are currently enrolled?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Approximate student strength across all classes and branches.
              </p>
            </>
          )}

          {step === 5 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                How many teachers are associated with your institute?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Faculty members who will teach, manage notes, or schedule exams.
              </p>
            </>
          )}

          {step === 6 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                What are your primary learning goals?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Select all that apply. We'll tailor your institute's AI dashboard.
              </p>
            </>
          )}

          {step === 7 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                Which AI learning tools interest you?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Choose the AI capabilities your students and teachers will use most.
              </p>
            </>
          )}

          {step === 8 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                How did you hear about EliteLearnX?
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Help us understand how institutional educators discover our platform.
              </p>
            </>
          )}

          {step === 9 && (
            <>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] dark:text-white font-sans">
                Customize Your Institute Branding
              </h1>
              <p className="text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95]">
                Set your brand color, tagline, and logo so your portal and exams match your institute.
              </p>
            </>
          )}
        </div>

        {/* ---------------------------------------------------- */}
        {/* STEP-SPECIFIC INTERACTIVE INPUTS */}
        {/* ---------------------------------------------------- */}
        <div className="w-full space-y-3">
          {/* STEP 1: Institute Name Input */}
          {step === 1 && (
            <div className="w-full max-w-md mx-auto space-y-2">
              <input
                type="text"
                autoFocus
                required
                value={instituteName}
                onChange={e => setInstituteName(e.target.value)}
                placeholder="e.g. Apex Resonance Academy"
                className="w-full px-4 py-3.5 rounded-xl border border-[#E5DACE] dark:border-[#2E2E2E] bg-white dark:bg-[#1A1A1A] text-sm text-[#171613] dark:text-white placeholder-[#A19D95] outline-none focus:border-[#7C4DEF] focus:ring-2 focus:ring-[#7C4DEF]/20 transition-all text-center font-semibold"
              />
              <p className="text-[11px] text-[#8A867D] dark:text-[#7A766F]">
                This will appear on student reports, exam portals, and certificates.
              </p>
            </div>
          )}

          {/* STEP 2: Institution Type */}
          {step === 2 && (
            <div className="grid grid-cols-1 gap-2.5 max-w-md mx-auto text-left">
              {institutionTypeOptions.map(opt => {
                const IconComponent = opt.icon;
                const isSelected = institutionType === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setInstitutionType(opt.label)}
                    className={`p-3.5 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#7C4DEF] text-white'
                            : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <IconComponent className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs sm:text-sm font-bold">{opt.label}</div>
                        <div className="text-[11px] text-[#8A867D] dark:text-[#7A766F]">{opt.desc}</div>
                      </div>
                    </div>
                    {isSelected && (
                      <div className="w-5 h-5 rounded-full bg-[#7C4DEF] flex items-center justify-center text-white shrink-0">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}

              {institutionType === 'Other' && (
                <input
                  type="text"
                  autoFocus
                  value={customInstitutionType}
                  onChange={e => setCustomInstitutionType(e.target.value)}
                  placeholder="Specify institution type..."
                  className="w-full mt-2 px-3.5 py-2.5 rounded-xl border border-[#7C4DEF] bg-white dark:bg-[#1A1A1A] text-xs text-[#171613] dark:text-white outline-none"
                />
              )}
            </div>
          )}

          {/* STEP 3: Designation */}
          {step === 3 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md mx-auto text-left">
              {designationOptions.map(opt => {
                const IconComponent = opt.icon;
                const isSelected = designation === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setDesignation(opt.label)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#7C4DEF] text-white'
                            : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-bold">{opt.label}</span>
                    </div>
                    {isSelected && (
                      <div className="w-4 h-4 rounded-full bg-[#7C4DEF] flex items-center justify-center text-white shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}

              {designation === 'Other' && (
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    autoFocus
                    value={customDesignation}
                    onChange={e => setCustomDesignation(e.target.value)}
                    placeholder="Specify your designation..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#7C4DEF] bg-white dark:bg-[#1A1A1A] text-xs text-[#171613] dark:text-white outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* STEP 4: Student Count Range */}
          {step === 4 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md mx-auto text-left">
              {studentCountOptions.map(opt => {
                const isSelected = studentCountRange === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setStudentCountRange(opt.label)}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-xs sm:text-sm font-bold font-mono">{opt.label}</span>
                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-[#7C4DEF] flex items-center justify-center text-white shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-[#8A867D] dark:text-[#7A766F]">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 5: Teacher Count Range */}
          {step === 5 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-md mx-auto text-left">
              {teacherCountOptions.map(opt => {
                const isSelected = teacherCountRange === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setTeacherCountRange(opt.label)}
                    className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <span className="text-xs sm:text-sm font-bold font-mono">{opt.label}</span>
                      {isSelected && (
                        <div className="w-4 h-4 rounded-full bg-[#7C4DEF] flex items-center justify-center text-white shrink-0">
                          <Check className="w-2.5 h-2.5 stroke-[3]" />
                        </div>
                      )}
                    </div>
                    <span className="text-[10px] text-[#8A867D] dark:text-[#7A766F]">{opt.desc}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 6: Primary Learning Goals (Multi-select) */}
          {step === 6 && (
            <div className="grid grid-cols-1 gap-2 max-w-md mx-auto text-left">
              {learningGoalOptions.map(opt => {
                const IconComponent = opt.icon;
                const isSelected = learningGoals.includes(opt.label);
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => toggleGoal(opt.label)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#7C4DEF] text-white'
                            : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-semibold">{opt.label}</span>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                        isSelected
                          ? 'bg-[#7C4DEF] border-[#7C4DEF] text-white'
                          : 'border-[#E5DACE] dark:border-[#3E3E3E] bg-white dark:bg-[#252525]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 7: AI Learning Tools of Interest (Multi-select) */}
          {step === 7 && (
            <div className="grid grid-cols-1 gap-2 max-w-md mx-auto text-left">
              {aiToolOptions.map(opt => {
                const IconComponent = opt.icon;
                const isSelected = interestedAiTools.includes(opt.label);
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => toggleTool(opt.label)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#7C4DEF] text-white'
                            : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <IconComponent className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className="text-[10px] text-[#8A867D] dark:text-[#7A766F]">{opt.desc}</div>
                      </div>
                    </div>
                    <div
                      className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                        isSelected
                          ? 'bg-[#7C4DEF] border-[#7C4DEF] text-white'
                          : 'border-[#E5DACE] dark:border-[#3E3E3E] bg-white dark:bg-[#252525]'
                      }`}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* STEP 8: How did you hear about EliteLearnX? */}
          {step === 8 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-md mx-auto text-left">
              {discoveryOptions.map(opt => {
                const IconComponent = opt.icon;
                const isSelected = discoverySource === opt.label;
                return (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => setDiscoverySource(opt.label)}
                    className={`p-3 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${
                      isSelected
                        ? 'bg-[#F4EFFE] dark:bg-[#7C4DEF]/20 border-2 border-[#7C4DEF] text-[#7C4DEF] dark:text-[#C3B1FF] shadow-xs'
                        : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#2E2E2E] hover:border-[#7C4DEF] hover:bg-[#FAF8F5] dark:hover:bg-[#222222] text-[#171613] dark:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div
                        className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-[#7C4DEF] text-white'
                            : 'bg-[#F0EFEC] dark:bg-[#252525] text-[#625F58] dark:text-[#A19D95]'
                        }`}
                      >
                        <IconComponent className="w-3.5 h-3.5" />
                      </div>
                      <span className="text-xs font-semibold">{opt.label}</span>
                    </div>
                    {isSelected && (
                      <div className="w-4 h-4 rounded-full bg-[#7C4DEF] flex items-center justify-center text-white shrink-0">
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </div>
                    )}
                  </button>
                );
              })}

              {discoverySource === 'Other' && (
                <div className="sm:col-span-2">
                  <input
                    type="text"
                    autoFocus
                    value={customDiscoverySource}
                    onChange={e => setCustomDiscoverySource(e.target.value)}
                    placeholder="Tell us how you found us..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#7C4DEF] bg-white dark:bg-[#1A1A1A] text-xs text-[#171613] dark:text-white outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* STEP 9: BRANDING (3 Questions / Fields) */}
          {step === 9 && (
            <div className="w-full max-w-md mx-auto space-y-4 text-left">
              {/* Field 1: Brand Primary Color */}
              <div className="bg-white dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-4 space-y-2.5 shadow-xs">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
                    <Palette className="w-4 h-4 text-[#7C4DEF]" />
                    <span>Brand Primary Color</span>
                  </label>
                  <span className="text-[11px] font-mono font-bold" style={{ color: brandColor }}>
                    {brandColor}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {colorPresets.map(preset => (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() => setBrandColor(preset.hex)}
                      className={`w-8 h-8 rounded-full border-2 transition-transform cursor-pointer flex items-center justify-center ${
                        brandColor.toLowerCase() === preset.hex.toLowerCase()
                          ? 'scale-110 border-black dark:border-white shadow-xs'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                      title={preset.label}
                    >
                      {brandColor.toLowerCase() === preset.hex.toLowerCase() && (
                        <Check className="w-4 h-4 text-white stroke-[3]" />
                      )}
                    </button>
                  ))}

                  {/* Custom Color Picker */}
                  <div className="relative">
                    <input
                      type="color"
                      value={brandColor}
                      onChange={e => setBrandColor(e.target.value)}
                      className="w-8 h-8 rounded-full border border-[#E5DACE] cursor-pointer opacity-0 absolute inset-0"
                      title="Choose custom color"
                    />
                    <div
                      className="w-8 h-8 rounded-full border-2 border-dashed border-[#8A867D] flex items-center justify-center text-[10px] font-bold text-[#8A867D] hover:border-black pointer-events-none"
                    >
                      +
                    </div>
                  </div>
                </div>
              </div>

              {/* Field 2: Institute Motto / Tagline */}
              <div className="bg-white dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-4 space-y-2 shadow-xs">
                <label className="text-xs font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
                  <Quote className="w-4 h-4 text-[#7C4DEF]" />
                  <span>Institute Motto / Tagline</span>
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={e => setTagline(e.target.value)}
                  placeholder="e.g. Excellence in JEE, NEET & Board Preparation"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DACE] dark:border-[#2E2E2E] bg-[#FFFCF7] dark:bg-[#252525] text-xs text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                />
              </div>

              {/* Field 3: Institute Logo Link (URL) */}
              <div className="bg-white dark:bg-[#1A1A1A] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-4 space-y-2.5 shadow-xs">
                <label className="text-xs font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#7C4DEF]" />
                  <span>Institute Logo Image Link (URL)</span>
                </label>
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <input
                      type="url"
                      value={logoUrl}
                      onChange={e => setLogoUrl(e.target.value)}
                      placeholder="https://example.com/logo.png"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DACE] dark:border-[#2E2E2E] bg-[#FFFCF7] dark:bg-[#252525] text-xs text-[#171613] dark:text-white outline-none focus:border-[#7C4DEF]"
                    />
                    <p className="text-[10px] text-[#8A867D] dark:text-[#7A766F] mt-1">
                      Optional — leave blank to use the default branded badge.
                    </p>
                  </div>

                  {/* Logo Live Preview */}
                  <div
                    className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border overflow-hidden shadow-xs"
                    style={{ borderColor: brandColor }}
                  >
                    {logoUrl ? (
                      <img 
                        src={logoUrl}
                        alt="Logo Preview"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div
                        className="w-full h-full flex items-center justify-center text-white font-extrabold text-sm"
                        style={{ backgroundColor: brandColor }}
                      >
                        {(instituteName || 'E').charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Error message */}
        {error && (
          <div className="p-3 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs flex items-center gap-2 max-w-md w-full">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* ---------------------------------------------------- */}
        {/* BOTTOM ACTION BUTTON */}
        {/* ---------------------------------------------------- */}
        <div className="pt-2 w-full max-w-md">
          <button
            type="button"
            disabled={!canContinue() || saving}
            onClick={handleContinue}
            className={`w-full py-3.5 px-8 rounded-xl font-bold text-sm shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer ${
              canContinue() && !saving
                ? 'text-white hover:brightness-110 active:scale-[0.99]'
                : 'bg-[#DCD7D0] dark:bg-[#333333] text-[#8A867D] cursor-not-allowed'
            }`}
            style={canContinue() && !saving ? { backgroundColor: brandColor || '#7C4DEF' } : {}}
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving Profile...</span>
              </>
            ) : step === 9 ? (
              <>
                <span>Finish Setup & Open Dashboard</span>
                <CheckCircle2 className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>

      {/* ---------------------------------------------------- */}
      {/* FOOTER METADATA */}
      {/* ---------------------------------------------------- */}
      <div className="w-full max-w-2xl mx-auto text-center py-2">
        <span className="text-[11px] text-[#A19D95] dark:text-[#666666] font-mono">
          EliteLearnX Institutional Engine • Protected Academic Workspace
        </span>
      </div>
    </div>
  );
}

function AwardIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <circle cx="12" cy="8" r="6" />
      <path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11" />
    </svg>
  );
}
