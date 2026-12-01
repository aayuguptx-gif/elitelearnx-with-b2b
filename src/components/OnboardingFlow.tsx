import React, { useState } from 'react';
import { 
  ChevronLeft, 
  ArrowRight, 
  Check, 
  Sparkles, 
  GraduationCap, 
  BookOpen, 
  Languages, 
  ClipboardCheck, 
  Megaphone, 
  Loader2,
  CheckCircle2,
  User as UserIcon,
  Globe
} from 'lucide-react';
import { User } from '../types';
import { EliteOnboardingWelcomeIllustration } from './illustrations/EliteIllustrations';

interface OnboardingFlowProps {
  user: User;
  onComplete: (updatedUser: User) => void;
}

export default function OnboardingFlow({ user, onComplete }: OnboardingFlowProps) {
  // Step 1 to 6, plus step 7 (success)
  const [step, setStep] = useState<number>(1);

  // Predefined options lists
  const userTypeOptions = [
    'Undergraduate',
    'High School',
    'Middle School',
    'Graduate Student',
    'Professional',
    'Educator',
    'Other'
  ];

  const studyFieldOptions = [
    'Business & Finance',
    'Computer Science & Technology',
    'Science & Mathematics',
    'Arts & Humanities',
    'Other'
  ];

  const languageOptions = [
    'English',
    'Hindi',
    'Hinglish',
    'Other'
  ];

  const prepGoalOptions = [
    'College / Semester Exams',
    'CUET / CAT / Other Entrance Exams',
    'JEE / NEET',
    'Career & Job Skills',
    'Personal Learning',
    'Other'
  ];

  const discoveryOptions = [
    'Google Search',
    'Instagram',
    'YouTube',
    'Friend or Classmate',
    'Other'
  ];

  // Helper to initialize form states from existing user prop safely
  const isCustomUserType = user?.userType ? (!userTypeOptions.includes(user.userType) || user.userType === 'Other') : false;
  const initialUserType = isCustomUserType ? 'Other' : (user?.userType || '');
  const initialCustomUserType = isCustomUserType ? (user?.userType === 'Other' ? '' : user?.userType || '') : '';

  const isCustomStudyField = user?.studyField ? (!studyFieldOptions.includes(user.studyField) || user.studyField === 'Other') : false;
  const initialStudyField = isCustomStudyField ? 'Other' : (user?.studyField || '');
  const initialCustomStudyField = isCustomStudyField ? (user?.studyField === 'Other' ? '' : user?.studyField || '') : '';

  const isCustomLang = user?.preferredLanguage === 'Other' || user?.preferredLanguage === 'Custom' || (user?.preferredLanguage && !languageOptions.includes(user.preferredLanguage));
  const initialPrefLang = isCustomLang ? 'Other' : (user?.preferredLanguage || 'English');
  const initialCustomLang = user?.customLanguage || (isCustomLang && user?.preferredLanguage !== 'Other' && user?.preferredLanguage !== 'Custom' ? user?.preferredLanguage : '');

  const initialPrepGoalsRaw = Array.isArray(user?.preparationGoals) ? user.preparationGoals : (user?.preparationGoals ? [user.preparationGoals] : []);
  const stdPrepGoals = initialPrepGoalsRaw.filter(g => prepGoalOptions.includes(g) && g !== 'Other');
  const customPrepGoals = initialPrepGoalsRaw.filter(g => !prepGoalOptions.includes(g));
  const initialPrepGoals = customPrepGoals.length > 0 || initialPrepGoalsRaw.includes('Other') 
    ? [...stdPrepGoals, 'Other'] 
    : stdPrepGoals;
  const initialCustomPrepGoal = customPrepGoals.join(', ');

  const isCustomDiscovery = user?.discoverySource ? (!discoveryOptions.includes(user.discoverySource) || user.discoverySource === 'Other') : false;
  const initialDiscovery = isCustomDiscovery ? 'Other' : (user?.discoverySource || '');
  const initialCustomDiscovery = isCustomDiscovery ? (user?.discoverySource === 'Other' ? '' : user?.discoverySource || '') : '';

  // Form states
  const [name, setName] = useState<string>(user?.name && user.name !== 'Guest Scholar' && !user.name.includes('@') ? user.name : '');
  const [userType, setUserType] = useState<string>(initialUserType);
  const [studyField, setStudyField] = useState<string>(initialStudyField);
  const [preferredLanguage, setPreferredLanguage] = useState<string>(initialPrefLang);
  const [customLanguage, setCustomLanguage] = useState<string>(initialCustomLang);
  const [preparationGoals, setPreparationGoals] = useState<string[]>(initialPrepGoals);
  const [discoverySource, setDiscoverySource] = useState<string>(initialDiscovery);
  
  // Custom text for "Other" in Step 2, 3, 5, 6
  const [customUserType, setCustomUserType] = useState<string>(initialCustomUserType);
  const [customStudyField, setCustomStudyField] = useState<string>(initialCustomStudyField);
  const [customPrepGoal, setCustomPrepGoal] = useState<string>(initialCustomPrepGoal);
  const [customDiscovery, setCustomDiscovery] = useState<string>(initialCustomDiscovery);

  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>('');

  // Multi-select toggle for Step 5
  const togglePrepGoal = (goal: string) => {
    if (preparationGoals.includes(goal)) {
      setPreparationGoals(preparationGoals.filter(g => g !== goal));
    } else {
      setPreparationGoals([...preparationGoals, goal]);
    }
  };

  // Check if current step can proceed
  const canContinue = () => {
    switch (step) {
      case 1:
        return name.trim().length > 0;
      case 2:
        return userType.length > 0 && (userType !== 'Other' || customUserType.trim().length > 0);
      case 3:
        return studyField.length > 0 && (studyField !== 'Other' || customStudyField.trim().length > 0);
      case 4:
        return preferredLanguage.length > 0 && (preferredLanguage !== 'Other' || customLanguage.trim().length > 0);
      case 5:
        return preparationGoals.length > 0 && (!preparationGoals.includes('Other') || customPrepGoal.trim().length > 0);
      case 6:
        return true; // Optional step
      default:
        return true;
    }
  };

  // Helper to compute resolved custom answers for submission
  const getResolvedValues = () => {
    const trimmedCustomUserType = customUserType.trim();
    const trimmedCustomStudyField = customStudyField.trim();
    const trimmedCustomDiscovery = customDiscovery.trim();
    const trimmedCustomPrepGoal = customPrepGoal.trim();
    const trimmedCustomLang = customLanguage.trim();

    // 1. User Type
    let resolvedUserType = userType;
    if (userType === 'Other') {
      if (trimmedCustomUserType) {
        resolvedUserType = trimmedCustomUserType;
      } else if (user?.userType && user.userType !== 'Other' && !userTypeOptions.includes(user.userType)) {
        resolvedUserType = user.userType;
      } else {
        resolvedUserType = 'Other';
      }
    }

    // 2. Study Field
    let resolvedStudyField = studyField;
    if (studyField === 'Other') {
      if (trimmedCustomStudyField) {
        resolvedStudyField = trimmedCustomStudyField;
      } else if (user?.studyField && user.studyField !== 'Other' && !studyFieldOptions.includes(user.studyField)) {
        resolvedStudyField = user.studyField;
      } else {
        resolvedStudyField = 'Other';
      }
    }

    // 3. Discovery Source
    let resolvedDiscovery = discoverySource;
    if (discoverySource === 'Other') {
      if (trimmedCustomDiscovery) {
        resolvedDiscovery = trimmedCustomDiscovery;
      } else if (user?.discoverySource && user.discoverySource !== 'Other' && !discoveryOptions.includes(user.discoverySource)) {
        resolvedDiscovery = user.discoverySource;
      } else {
        resolvedDiscovery = 'Other';
      }
    }

    // 4. Preparation Goals
    let resolvedGoals = preparationGoals.filter(g => g !== 'Other');
    if (preparationGoals.includes('Other')) {
      if (trimmedCustomPrepGoal) {
        resolvedGoals.push(trimmedCustomPrepGoal);
      } else {
        const existingCustomGoals = Array.isArray(user?.preparationGoals)
          ? user.preparationGoals.filter(g => !prepGoalOptions.includes(g))
          : [];
        if (existingCustomGoals.length > 0) {
          resolvedGoals.push(...existingCustomGoals);
        }
      }
    }

    // 5. Preferred Language
    const resolvedPrefLang = preferredLanguage;
    const resolvedCustomLang = preferredLanguage === 'Other' ? trimmedCustomLang : '';

    return {
      resolvedUserType,
      resolvedStudyField,
      resolvedDiscovery,
      resolvedGoals,
      resolvedPrefLang,
      resolvedCustomLang,
      customUserType: trimmedCustomUserType,
      customStudyField: trimmedCustomStudyField,
      customDiscovery: trimmedCustomDiscovery,
      customPrepGoal: trimmedCustomPrepGoal
    };
  };

  // Save progress safely to backend
  const saveProgress = async (finalCompleted = false) => {
    try {
      const token = localStorage.getItem('token') || '';
      const {
        resolvedUserType,
        resolvedStudyField,
        resolvedDiscovery,
        resolvedGoals,
        resolvedPrefLang,
        resolvedCustomLang,
        customUserType: customUserTypeVal,
        customStudyField: customStudyFieldVal,
        customDiscovery: customDiscoveryVal,
        customPrepGoal: customPrepGoalVal
      } = getResolvedValues();

      const payload = {
        name: name.trim() || user.name,
        userType: resolvedUserType,
        studyField: resolvedStudyField,
        preferredLanguage: resolvedPrefLang,
        customLanguage: resolvedCustomLang,
        preparationGoals: resolvedGoals,
        discoverySource: resolvedDiscovery,
        onboardingCompleted: finalCompleted,
        customUserType: customUserTypeVal,
        customStudyField: customStudyFieldVal,
        customDiscovery: customDiscoveryVal,
        customPrepGoal: customPrepGoalVal
      };

      const res = await fetch('/api/user/onboarding', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        return data.user || { ...user, ...payload };
      } else {
        const errData = await res.json().catch(() => ({}));
        if (finalCompleted) {
          throw new Error(errData.error || 'Failed to persist onboarding preferences.');
        }
      }
    } catch (err) {
      console.warn("Could not save onboarding progress to server:", err);
      if (finalCompleted) {
        throw err;
      }
    }
    const {
      resolvedUserType,
      resolvedStudyField,
      resolvedDiscovery,
      resolvedGoals,
      resolvedPrefLang,
      resolvedCustomLang
    } = getResolvedValues();
    return {
      ...user,
      name: name.trim() || user.name,
      userType: resolvedUserType,
      studyField: resolvedStudyField,
      preferredLanguage: resolvedPrefLang,
      customLanguage: resolvedCustomLang,
      preparationGoals: resolvedGoals,
      discoverySource: resolvedDiscovery,
      onboardingCompleted: finalCompleted
    };
  };

  // Next Step or Finish
  const handleContinue = async () => {
    if (!canContinue()) return;
    setError('');

    // Save intermediate progress in background
    saveProgress(false);

    if (step < 6) {
      setStep(step + 1);
    } else if (step === 6) {
      // Step 6 completed -> Finish onboarding
      setSaving(true);
      try {
        const updatedUser = await saveProgress(true);
        setSaving(false);
        setStep(7); // Show success celebration screen
      } catch (err: any) {
        setSaving(false);
        setError(err.message || 'Failed to complete onboarding');
      }
    }
  };

  const handleBack = () => {
    if (step > 1 && step <= 6) {
      setError('');
      setStep(step - 1);
    }
  };

  const handleSkipStep6 = async () => {
    setSaving(true);
    try {
      const updatedUser = await saveProgress(true);
      setSaving(false);
      setStep(7);
    } catch (err: any) {
      setSaving(false);
      setStep(7);
    }
  };

  const handleStartLearning = async () => {
    try {
      await saveProgress(true);
    } catch (err) {
      console.warn('Failed to persist final onboarding status:', err);
    }
    const {
      resolvedUserType,
      resolvedStudyField,
      resolvedDiscovery,
      resolvedGoals,
      resolvedPrefLang,
      resolvedCustomLang
    } = getResolvedValues();

    const finalUser: User = {
      ...user,
      name: name.trim() || user.name || 'Student',
      userType: resolvedUserType,
      studyField: resolvedStudyField,
      preferredLanguage: resolvedPrefLang,
      customLanguage: resolvedCustomLang,
      preparationGoals: resolvedGoals,
      discoverySource: resolvedDiscovery,
      onboardingCompleted: true
    };
    onComplete(finalUser);
  };

  // ==========================================
  // STEP 7: CELEBRATION / SUCCESS SCREEN
  // ==========================================
  if (step === 7) {
    return (
      <div className="min-h-screen bg-[#FCF8F5] text-[#171613] flex flex-col justify-center items-center px-4 py-8 animate-fade-in text-center selection:bg-[#E9DFFF]">
        <div className="w-full max-w-md mx-auto space-y-6">
          {/* Checkmark Badge */}
          <div className="relative mx-auto w-20 h-20 flex items-center justify-center">
            <div className="w-20 h-20 rounded-2xl bg-[#7C4DEF] flex items-center justify-center shadow-[0_4px_16px_rgba(124,77,239,0.3)]">
              <Check className="w-10 h-10 text-white stroke-[2.5]" />
            </div>
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#171613] font-sans">
              You're all set, {name || 'Scholar'}!
            </h2>
            <p className="text-sm text-[#625F58] max-w-xs mx-auto leading-relaxed">
              Your personalized EliteLearnX workspace has been configured and is ready to accelerate your studies.
            </p>
          </div>

          {/* Quick Summary Card */}
          <div className="bg-[#FFFFFF] border border-[#E5DACE] rounded-2xl p-4 text-left space-y-2.5 text-xs shadow-sm">
            <div className="flex items-center justify-between pb-2 border-b border-[#E5DACE]">
              <span className="text-[#625F58] font-mono text-[11px] uppercase">Preferred Language</span>
              <span className="text-[#7C4DEF] font-bold">
                {preferredLanguage === 'Other' ? (customLanguage || 'Custom') : preferredLanguage}
              </span>
            </div>
            {userType && (
              <div className="flex items-center justify-between pb-2 border-b border-[#E5DACE]">
                <span className="text-[#625F58] font-mono text-[11px] uppercase">Education Stage</span>
                <span className="text-[#171613] font-medium">
                  {userType === 'Other' && customUserType ? customUserType : userType}
                </span>
              </div>
            )}
            {studyField && (
              <div className="flex items-center justify-between pb-2 border-b border-[#E5DACE]">
                <span className="text-[#625F58] font-mono text-[11px] uppercase">Study Focus</span>
                <span className="text-[#171613] font-medium truncate max-w-[180px]">
                  {studyField === 'Other' && customStudyField ? customStudyField : studyField}
                </span>
              </div>
            )}
            {preparationGoals.length > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-[#625F58] font-mono text-[11px] uppercase">Goal Focus</span>
                <span className="text-[#171613] font-medium truncate max-w-[180px]">
                  {preparationGoals.slice(0, 2).join(', ')}{preparationGoals.length > 2 ? ` +${preparationGoals.length - 2}` : ''}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleStartLearning}
            className="w-full py-3.5 px-6 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-semibold text-sm shadow-[0_2px_8px_rgba(124,77,239,0.25)] transition-all cursor-pointer active:scale-[0.99] flex items-center justify-center gap-2"
          >
            <span>Start Learning</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // STEPS 1 TO 6: MAIN QUESTIONS
  // ==========================================
  return (
    <div className="min-h-screen bg-[#FCF8F5] text-[#171613] flex flex-col justify-between px-4 sm:px-6 py-6 sm:py-10 animate-fade-in selection:bg-[#E9DFFF]">
      
      {/* ------------------------------------------ */}
      {/* TOP NAVIGATION & COMPACT PROGRESS BAR */}
      {/* ------------------------------------------ */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-between gap-4">
        {step > 1 ? (
          <button
            type="button"
            onClick={handleBack}
            className="p-2 sm:p-2.5 rounded-xl bg-[#FFFFFF] hover:bg-[#F0EFEC] border border-[#E5DACE] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer min-h-[44px] min-w-[44px] flex items-center justify-center shrink-0 shadow-sm"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : (
          <div className="w-10 h-10 shrink-0" /> // Spacer for alignment
        )}

        {/* Compact Progress Indicator */}
        <div className="flex-1 max-w-xs sm:max-w-sm flex flex-col items-center gap-1.5">
          <div className="w-full h-1.5 sm:h-2 bg-[#F0EFEC] border border-[#E5DACE] rounded-full overflow-hidden">
            <div 
              className="h-full bg-[#7C4DEF] rounded-full transition-all duration-300 ease-out"
              style={{ width: `${(step / 6) * 100}%` }}
            />
          </div>
          <span className="text-[11px] font-mono text-[#8A867D] font-medium">
            Step {step} of 6
          </span>
        </div>

        {/* Optional Skip button for Step 6 */}
        {step === 6 ? (
          <button
            type="button"
            onClick={handleSkipStep6}
            className="text-xs text-[#625F58] hover:text-[#171613] underline cursor-pointer shrink-0 min-h-[44px] px-2 flex items-center"
          >
            Skip
          </button>
        ) : (
          <div className="w-10 h-10 shrink-0" /> // Spacer for alignment
        )}
      </div>

      {/* ------------------------------------------ */}
      {/* MAIN CENTERED CONTENT CONTAINER */}
      {/* ------------------------------------------ */}
      <div className="w-full max-w-xl mx-auto my-auto py-6 sm:py-8 flex flex-col items-center text-center space-y-6">
        
        {/* Step Illustration */}
        <div className="relative mb-2">
          {/* Step 1: User / Identity */}
          {step === 1 && (
            <div className="flex items-center justify-center mx-auto mb-1">
              <EliteOnboardingWelcomeIllustration className="w-20 h-20" />
            </div>
          )}

          {/* Step 2: Student / Education Level */}
          {step === 2 && (
            <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm flex items-center justify-center mx-auto text-[#7C4DEF]">
              <GraduationCap className="w-10 h-10 stroke-[1.8]" />
            </div>
          )}

          {/* Step 3: Study Field / Focus */}
          {step === 3 && (
            <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm flex items-center justify-center mx-auto text-[#7C4DEF]">
              <BookOpen className="w-10 h-10 stroke-[1.8]" />
            </div>
          )}

          {/* Step 4: Language Preference */}
          {step === 4 && (
            <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm flex items-center justify-center mx-auto text-[#7C4DEF]">
              <Globe className="w-10 h-10 stroke-[1.8]" />
            </div>
          )}

          {/* Step 5: Prepping for Standardized Exams */}
          {step === 5 && (
            <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm flex items-center justify-center mx-auto text-[#7C4DEF]">
              <ClipboardCheck className="w-10 h-10 stroke-[1.8]" />
            </div>
          )}

          {/* Step 6: Megaphone / Discovery */}
          {step === 6 && (
            <div className="w-20 h-20 rounded-2xl bg-[#FFFFFF] border border-[#E5DACE] shadow-sm flex items-center justify-center mx-auto text-[#7C4DEF]">
              <Megaphone className="w-10 h-10 stroke-[1.8]" />
            </div>
          )}
        </div>

        {/* Headings */}
        <div className="space-y-2 max-w-lg">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-tight text-[#171613] font-sans leading-tight">
            {step === 1 && 'What should we call you?'}
            {step === 2 && 'What describes you best?'}
            {step === 3 && 'What do you study most?'}
            {step === 4 && 'Which language do you prefer?'}
            {step === 5 && 'What are you preparing for?'}
            {step === 6 && 'How did you find out about us?'}
          </h1>
          <p className="text-sm sm:text-base text-[#625F58] leading-relaxed">
            {step === 1 && "Let's make your learning experience feel more personal."}
            {step === 2 && 'Help us personalize your study recommendations.'}
            {step === 3 && 'Choose your primary field of focus.'}
            {step === 4 && "Choose the language you'd like explanations in."}
            {step === 5 && 'Select all that apply.'}
            {step === 6 && "No wrong answer — we just love knowing what's working."}
          </p>
        </div>

        {/* ------------------------------------------ */}
        {/* STEP CONTROLS & SELECTION CARDS */}
        {/* ------------------------------------------ */}
        <div className="w-full pt-2">
          
          {/* STEP 1: NAME INPUT */}
          {step === 1 && (
            <div className="w-full max-w-md mx-auto space-y-3">
              <div className="relative">
                <input
                  type="text"
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && name.trim()) {
                      handleContinue();
                    }
                  }}
                  placeholder="Enter your name"
                  className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-5 py-3.5 text-center text-base sm:text-lg text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF] transition-all font-medium shadow-sm"
                />
              </div>
              <p className="text-[11px] text-[#8A867D]">
                This name will appear on your profile and study notes.
              </p>
            </div>
          )}

          {/* STEP 2: USER TYPE */}
          {step === 2 && (
            <div className="space-y-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl mx-auto">
                {userTypeOptions.map((opt) => {
                  const isSelected = userType === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setUserType(opt)}
                      className={`min-h-[46px] py-3 px-5 rounded-xl border transition-all text-xs sm:text-sm font-semibold flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] shadow-sm'
                          : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC]'
                      }`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {userType === 'Other' && (
                <div className="w-full max-w-md mx-auto pt-2 animate-fade-in">
                  <input
                    type="text"
                    autoFocus
                    value={customUserType}
                    onChange={(e) => setCustomUserType(e.target.value)}
                    placeholder="Specify your role (e.g. Self-Taught Developer)"
                    className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF]"
                  />
                </div>
              )}
            </div>
          )}

          {/* STEP 3: STUDY FIELD */}
          {step === 3 && (
            <div className="space-y-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl mx-auto">
                {studyFieldOptions.map((opt) => {
                  const isSelected = studyField === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setStudyField(opt)}
                      className={`min-h-[46px] py-3 px-5 rounded-xl border transition-all text-xs sm:text-sm font-semibold flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] shadow-sm'
                          : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC]'
                      }`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {studyField === 'Other' && (
                <div className="w-full max-w-md mx-auto pt-2 animate-fade-in">
                  <input
                    type="text"
                    autoFocus
                    value={customStudyField}
                    onChange={(e) => setCustomStudyField(e.target.value)}
                    placeholder="Specify your study field (e.g. Law, Medicine, Design)"
                    className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF]"
                  />
                </div>
              )}
            </div>
          )}

          {/* STEP 4: PREFERRED LANGUAGE */}
          {step === 4 && (
            <div className="space-y-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl mx-auto">
                {languageOptions.map((opt) => {
                  const isSelected = preferredLanguage === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        setPreferredLanguage(opt);
                        if (opt !== 'Other') {
                          setCustomLanguage('');
                        }
                      }}
                      className={`min-h-[46px] py-3 px-5 rounded-xl border transition-all text-xs sm:text-sm font-semibold flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] shadow-sm'
                          : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC]'
                      }`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {preferredLanguage === 'Other' && (
                <div className="w-full max-w-md mx-auto pt-2 animate-fade-in space-y-2">
                  <input
                    type="text"
                    autoFocus
                    value={customLanguage}
                    onChange={(e) => setCustomLanguage(e.target.value)}
                    placeholder="Enter your preferred language (e.g. Spanish, French, Tamil)"
                    className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF]"
                  />
                  {(!customLanguage || customLanguage.trim().length === 0) && (
                    <p className="text-[11px] text-[#B42318] font-medium text-left px-1">
                      Please enter a language name when Other is selected.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5 justify-center pt-1">
                    {['Spanish', 'French', 'German', 'Bengali', 'Tamil', 'Telugu', 'Marathi', 'Arabic', 'Japanese'].map((quickLang) => (
                      <button
                        key={quickLang}
                        type="button"
                        onClick={() => setCustomLanguage(quickLang)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] transition-all cursor-pointer ${
                          customLanguage.toLowerCase() === quickLang.toLowerCase()
                            ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF]'
                            : 'bg-[#FFFFFF] hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] border-[#E5DACE]'
                        }`}
                      >
                        {quickLang}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 5: PREPARATION GOALS (MULTI-SELECT) */}
          {step === 5 && (
            <div className="space-y-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl mx-auto">
                {prepGoalOptions.map((opt) => {
                  const isSelected = preparationGoals.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => togglePrepGoal(opt)}
                      className={`min-h-[46px] py-3 px-5 rounded-xl border transition-all text-xs sm:text-sm font-semibold flex items-center justify-between cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] shadow-sm'
                          : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC]'
                      }`}
                    >
                      <span className="truncate">{opt}</span>
                      <div className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ml-2 transition-all ${
                        isSelected 
                          ? 'border-[#7C4DEF] bg-[#7C4DEF] text-white' 
                          : 'border-[#E5DACE] bg-[#F0EFEC]'
                      }`}>
                        {isSelected && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </div>
                    </button>
                  );
                })}
              </div>

              {preparationGoals.includes('Other') && (
                <div className="w-full max-w-md mx-auto pt-2 animate-fade-in">
                  <input
                    type="text"
                    autoFocus
                    value={customPrepGoal}
                    onChange={(e) => setCustomPrepGoal(e.target.value)}
                    placeholder="Specify target exam or goal (e.g. UPSC, CFA, TOEFL)"
                    className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF]"
                  />
                </div>
              )}
            </div>
          )}

          {/* STEP 6: DISCOVERY SOURCE */}
          {step === 6 && (
            <div className="space-y-3 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-xl mx-auto">
                {discoveryOptions.map((opt) => {
                  const isSelected = discoverySource === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setDiscoverySource(opt)}
                      className={`min-h-[46px] py-3 px-5 rounded-xl border transition-all text-xs sm:text-sm font-semibold flex items-center justify-center cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9DFFF] border-[#7C4DEF] text-[#7C4DEF] shadow-sm'
                          : 'bg-[#FFFFFF] border-[#E5DACE] text-[#625F58] hover:text-[#171613] hover:border-[#7C4DEF]/40 hover:bg-[#F0EFEC]'
                      }`}
                    >
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              {discoverySource === 'Other' && (
                <div className="w-full max-w-md mx-auto pt-2 animate-fade-in">
                  <input
                    type="text"
                    autoFocus
                    value={customDiscovery}
                    onChange={(e) => setCustomDiscovery(e.target.value)}
                    placeholder="How did you hear about us? (e.g. Reddit, Podcast, Teacher)"
                    className="w-full bg-[#FFFCF7] border border-[#E5DACE] rounded-xl px-4 py-3 text-xs sm:text-sm text-[#171613] placeholder:text-[#766C78] focus:outline-none focus:border-[#7C4DEF]"
                  />
                </div>
              )}
            </div>
          )}

        </div>

        {error && (
          <p className="text-xs text-[#B42318] mt-2">{error}</p>
        )}

      </div>

      {/* ------------------------------------------ */}
      {/* BOTTOM ACTION BAR (CONTINUE BUTTON) */}
      {/* ------------------------------------------ */}
      <div className="w-full max-w-md mx-auto pt-4 pb-2">
        <button
          type="button"
          onClick={handleContinue}
          disabled={!canContinue() || saving}
          className="w-full py-3.5 sm:py-4 px-6 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-semibold text-xs sm:text-sm shadow-[0_2px_8px_rgba(124,77,239,0.25)] transition-all cursor-pointer active:scale-[0.99] disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
        >
          {saving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Saving Preferences...</span>
            </>
          ) : (
            <>
              <span>{step === 6 ? 'Complete Setup' : 'Continue'}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

    </div>
  );
}
