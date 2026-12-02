import React from 'react';
import {
  Building2,
  GraduationCap,
  CheckCircle2,
  AlertCircle,
  Clock,
  RefreshCw,
  Eye,
  EyeOff,
  LogOut,
  ShieldCheck,
  Check
} from 'lucide-react';
import { STRONG_PASSWORD_HINT } from '../../../utils/validation';
import ThemeToggle from '../../ThemeToggle';
import InstituteOnboardingFlow from '../InstituteOnboardingFlow';
import { type InstitutePortalContext } from '../portalTypes';


export default function InstituteAuthAndGateView({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    onNavigateHome,
    errorMsg,
    isAlreadyLoggedIn,
    memberLoginLoading,
    handleForceLogin,
    isPlatformAdmin,
    setIsPlatformAdmin,
    memberships,
    setMemberships,
    selectedInstituteId,
    setSelectedInstituteId,
    dashboardData,
    entryMode,
    setEntryMode,
    reviewInstitute,
    setReviewInstitute,
    checkingReviewStatus,
    setCheckingReviewStatus,
    onboardingInstitute,
    setOnboardingInstitute,
    regName,
    setRegName,
    regCode,
    setRegCode,
    regOwnerName,
    setRegOwnerName,
    regEmail,
    setRegEmail,
    setRegPhone,
    regWhatsapp,
    setRegWhatsapp,
    regTagline,
    setRegTagline,
    regPassword,
    setRegPassword,
    regConfirmPassword,
    setRegConfirmPassword,
    showRegPassword,
    setShowRegPassword,
    loginIdentifier,
    setLoginIdentifier,
    loginPassword,
    setLoginPassword,
    mustResetPassword,
    setMustResetPassword,
    newOnboardingPass,
    setNewOnboardingPass,
    confirmOnboardingPass,
    setConfirmOnboardingPass,
    setBrandName,
    setBrandLogoUrl,
    setBrandPrimary,
    setBrandTagline,
    apiFetch,
    loadMyContext,
    loadInstituteDashboard,
    instituteScopeStyles,
    scopedThemeCss,
    notifySuccess,
    handleRegisterInstitute,
    handleMemberLogin,
    handleInstituteLogout,
    handleCompletePasswordOnboarding
  } = ctx;

  if (mustResetPassword) {
    return (
      <div
        style={instituteScopeStyles}
        className="institute-mode-scope min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex items-center justify-center p-4"
      >
        <style dangerouslySetInnerHTML={{ __html: scopedThemeCss }} />
        <div className="max-w-md w-full bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-[#E9DFFF] text-[#7C4DEF]">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#171613] dark:text-white">Set Your Personal Password</h2>
              <p className="text-xs text-[#625F58]">
                For security, please replace your temporary institute password before continuing.
              </p>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleCompletePasswordOnboarding} className="space-y-4 text-xs">
            <p className="text-[11px] text-[#625F58]">{STRONG_PASSWORD_HINT}</p>
            <div>
              <label className="block font-semibold uppercase text-[10px] mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newOnboardingPass}
                onChange={e => setNewOnboardingPass(e.target.value)}
                placeholder="At least 8 chars, upper, digit & symbol"
                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
              />
            </div>
            <div>
              <label className="block font-semibold uppercase text-[10px] mb-1">Confirm New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={confirmOnboardingPass}
                onChange={e => setConfirmOnboardingPass(e.target.value)}
                placeholder="Re-enter strong password"
                className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold cursor-pointer"
            >
              Save Password & Enter Portal
            </button>
            <button
              type="button"
              onClick={() => {
                setMustResetPassword(false);
                handleInstituteLogout();
              }}
              className="w-full py-2 text-[11px] font-semibold text-[#625F58] hover:text-[#171613] cursor-pointer"
            >
              Sign out & switch account
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Dedicated Institute B2B Onboarding Flow
  if (entryMode === 'institute_onboarding' && (onboardingInstitute || dashboardData?.institute)) {
    const targetInst = onboardingInstitute || dashboardData.institute;
    return (
      <InstituteOnboardingFlow
        institute={targetInst}
        onComplete={async (updatedInst: any) => {
          sessionStorage.removeItem('pending_onboarding_inst_id');
          if (updatedInst?.branding?.primaryColor) {
            setBrandPrimary(updatedInst.branding.primaryColor);
          }
          if (updatedInst?.branding?.tagline) {
            setBrandTagline(updatedInst.branding.tagline);
          }
          if (updatedInst?.branding?.logoUrl) {
            setBrandLogoUrl(updatedInst.branding.logoUrl);
          }
          if (updatedInst?.name) {
            setBrandName(updatedInst.name);
          }
          setOnboardingInstitute(null);

          // Once onboarding is completed: if institute is pending approval, show Under Review screen
          if (updatedInst?.status === 'pending' || targetInst?.status === 'pending') {
            setReviewInstitute(updatedInst || targetInst);
            setSelectedInstituteId(targetInst.id);
            setEntryMode('under_review');
            notifySuccess('Onboarding completed! Your application is now under review by Platform Super Admin.');
            return;
          }

          setEntryMode('member_login');
          notifySuccess(`Institute "${updatedInst.name || targetInst.name}" configured and activated!`);
          await loadMyContext(targetInst.id);
          await loadInstituteDashboard(targetInst.id);
        }}
        onCancel={() => {
          sessionStorage.removeItem('pending_onboarding_inst_id');
          setOnboardingInstitute(null);
          setEntryMode('member_login');
          if (selectedInstituteId) {
            loadInstituteDashboard(selectedInstituteId);
          }
        }}
      />
    );
  }

  // Dedicated Institute B2B "Application Under Review" / "Application Rejected" Screen
  if (entryMode === 'under_review' || (reviewInstitute && (reviewInstitute.status === 'pending' || reviewInstitute.status === 'rejected'))) {
    const inst = reviewInstitute || dashboardData?.institute;
    const isRejected = inst?.status === 'rejected';

    return (
      <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col font-sans">
        <header className="min-h-[56px] sm:h-16 bg-[#F7F2E9] dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] px-3 sm:px-6 py-2 sm:py-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {ctx?.user?.roleType !== 'institute_admin' && (
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('elite_portal_mode');
                  } catch (_) {}
                  onNavigateHome();
                }}
                className="p-2 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252525] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
                title="Return to Student Platform"
              >
                <GraduationCap className="h-4 w-4 text-[#7C4DEF]" />
                <span className="hidden sm:inline">Student Platform</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={handleInstituteLogout}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#E5DACE] dark:border-[#333] hover:bg-[#F0EFEC] dark:hover:bg-[#252525] text-xs font-semibold flex items-center gap-1.5 text-[#625F58] dark:text-[#A19D95] cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
          <div className="max-w-xl w-full">
            <div className="bg-[#FAF7F2] dark:bg-[#1A1A1A] rounded-3xl border border-[#E5DACE] dark:border-[#2E2E2E] shadow-xl overflow-hidden">
              {/* Header Badge & Title */}
              <div className="p-6 sm:p-8 text-center border-b border-[#E5DACE]/60 dark:border-[#2E2E2E]/60 bg-gradient-to-b from-white/60 dark:from-white/5 to-transparent">
                <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl mb-4 shadow-sm bg-gradient-to-tr from-amber-500/20 to-amber-500/5 border border-amber-300 dark:border-amber-900/50 text-amber-600 dark:text-amber-400">
                  {isRejected ? (
                    <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400" />
                  ) : (
                    <Clock className="w-8 h-8 text-amber-600 dark:text-amber-400 animate-pulse" />
                  )}
                </div>

                <div className="inline-block px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider mb-2 bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  {isRejected ? 'Application Status: Not Approved' : 'Application Status: Under Review'}
                </div>

                <h1 className="text-2xl font-black text-[#171613] dark:text-white tracking-tight">
                  {isRejected ? 'Application Not Approved' : 'Your Application is Under Review'}
                </h1>
                <p className="mt-2 text-xs sm:text-sm text-[#625F58] dark:text-[#A19D95] max-w-md mx-auto leading-relaxed">
                  {isRejected
                    ? 'Our platform administrative team could not verify your institute details at this time.'
                    : 'Our Platform Super Admin team is verifying your institutional credentials. Full portal access will be unlocked as soon as your application is approved.'}
                </p>
              </div>

              <div className="p-6 sm:p-8 space-y-6">
                {/* Visual Step Tracker (For Pending) */}
                {!isRejected && (
                  <div className="p-4 rounded-2xl bg-white dark:bg-[#222] border border-[#E5DACE] dark:border-[#333] space-y-3">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#8A867D] font-bold block">
                      Verification Milestones
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="flex items-center gap-2 p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-emerald-900 dark:text-emerald-300 truncate">1. Registered</p>
                          <p className="text-[9px] text-emerald-700 dark:text-emerald-400">Completed</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900">
                        <Clock className="w-4 h-4 text-amber-600 shrink-0 animate-spin" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-amber-900 dark:text-amber-300 truncate">2. KYC Review</p>
                          <p className="text-[9px] text-amber-700 dark:text-amber-400">In Progress</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 p-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-700 opacity-60">
                        <ShieldCheck className="w-4 h-4 text-zinc-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 truncate">3. Activation</p>
                          <p className="text-[9px] text-zinc-500">Upon Approval</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Institute Details Summary */}
                {inst && (
                  <div className="rounded-2xl bg-white dark:bg-[#222] border border-[#E5DACE] dark:border-[#333] p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-[#E5DACE]/60 dark:border-[#333] pb-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#8A867D] font-bold">
                        Submitted Application Details
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#E9DFFF] text-[#7C4DEF] font-mono text-[10px] font-bold">
                        Code: {inst.code || 'PENDING'}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-[#8A867D] block">Institute Name</span>
                        <span className="font-bold text-[#171613] dark:text-white truncate block">{inst.name}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#8A867D] block">Director / Applicant</span>
                        <span className="font-bold text-[#171613] dark:text-white truncate block">{inst.ownerName || 'Director'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#8A867D] block">Official Email</span>
                        <a href={`mailto:${inst.contactEmail}`} className="font-medium text-[#7C4DEF] hover:underline truncate block" title={`Email ${inst.contactEmail}`}>{inst.contactEmail}</a>
                      </div>
                      <div>
                        <span className="text-[10px] text-[#8A867D] block">Contact Phone</span>
                        {inst.contactPhone ? (
                          <a href={`tel:${inst.contactPhone}`} className="font-medium text-[#7C4DEF] hover:underline truncate block" title={`Call ${inst.contactPhone}`}>{inst.contactPhone}</a>
                        ) : (
                          <span className="font-medium text-[#171613] dark:text-white truncate block">—</span>
                        )}
                      </div>
                    </div>

                    {isRejected && inst.rejectionReason && (
                      <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300">
                        <span className="font-bold block mb-0.5">Admin Remark:</span>
                        {inst.rejectionReason}
                      </div>
                    )}
                  </div>
                )}

                {/* Status Check & Action Buttons */}
                <div className="space-y-3 pt-2">
                  {!isRejected ? (
                    <button
                      type="button"
                      disabled={checkingReviewStatus}
                      onClick={async () => {
                        setCheckingReviewStatus(true);
                        try {
                          const data = await apiFetch('/api/institute/my-context');
                          setIsPlatformAdmin(Boolean(data.isPlatformAdmin));
                          setMemberships(data.memberships || []);
                          const matched = (data.memberships || []).find((m: any) =>
                            m.institute?.id === inst?.id
                          ) || (data.memberships || [])[0];

                          if (matched?.institute?.status === 'approved') {
                            notifySuccess('🎉 Congratulations! Your institute registration has been APPROVED!');
                            setReviewInstitute(null);
                            setSelectedInstituteId(matched.institute.id);
                            setEntryMode('member_login');
                            await loadInstituteDashboard(matched.institute.id);
                          } else if (matched?.institute?.status === 'rejected') {
                            setReviewInstitute(matched.institute);
                            notifySuccess('Application status updated: Not Approved.');
                          } else {
                            notifySuccess('Status checked: Your application is still under review by Super Admin.');
                          }
                        } catch (err: any) {
                          notifySuccess('Application is still pending Super Admin approval.');
                        } finally {
                          setCheckingReviewStatus(false);
                        }
                      }}
                      className="w-full py-3.5 px-4 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md active:scale-[0.99]"
                    >
                      <RefreshCw className={`w-4 h-4 ${checkingReviewStatus ? 'animate-spin' : ''}`} />
                      <span>{checkingReviewStatus ? 'Verifying Approval Status...' : 'Check Approval Status'}</span>
                    </button>
                  ) : (
                    <a
                      href={`mailto:support@elitelearnx.com?subject=Institute Registration Inquiry - ${encodeURIComponent(inst?.name || '')}`}
                      className="w-full py-3.5 px-4 rounded-2xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all shadow-md text-center"
                    >
                      <span>Contact Platform Support</span>
                    </a>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setReviewInstitute(null);
                        setEntryMode('member_login');
                      }}
                      className="text-xs text-[#8A867D] hover:text-[#171613] dark:hover:text-white underline cursor-pointer"
                    >
                      Login with Different Credentials
                    </button>
                    <button
                      type="button"
                      onClick={onNavigateHome}
                      className="text-xs text-[#7C4DEF] font-bold hover:underline cursor-pointer"
                    >
                      Back to Individual Portal &rarr;
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Unenrolled View: Register New Institute OR Login with Student/Teacher Login ID
  if (!selectedInstituteId || !dashboardData) {
    return (
      <div className="min-h-screen bg-[#FCF8F5] dark:bg-[#121212] text-[#171613] dark:text-[#F3F1EC] flex flex-col">
        <header className="min-h-[56px] sm:h-16 bg-[#F7F2E9] dark:bg-[#1A1A1A] border-b border-[#E5DACE] dark:border-[#2E2E2E] px-3 sm:px-6 py-2 sm:py-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            {ctx?.user?.roleType !== 'institute_admin' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('elite_portal_mode');
                    } catch (_) {}
                    onNavigateHome();
                  }}
                  className="p-1.5 sm:p-2 rounded-xl text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#F0EFEC] dark:hover:bg-[#252525] cursor-pointer flex items-center gap-1.5 text-xs font-semibold shrink-0"
                  title="Return to Individual Student Platform"
                >
                  <GraduationCap className="h-4 w-4 text-[#7C4DEF]" />
                  <span className="hidden sm:inline">Student Platform</span>
                </button>
                <span className="text-[#E5DACE] dark:text-[#333333] shrink-0">|</span>
              </>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <Building2 className="h-5 w-5 text-[#7C4DEF] shrink-0" />
              <span className="font-bold text-sm sm:text-base tracking-tight truncate">
                Elite<span className="text-[#7C4DEF]">LearnX</span> Institute Portal
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle variant="button" />
            <span className="hidden sm:inline-block text-xs px-2.5 py-1 rounded-full font-bold bg-[#E9DFFF] dark:bg-[#7C4DEF]/30 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30">
              Institute Mode
            </span>
          </div>
        </header>

        <div className="flex-1 max-w-4xl w-full mx-auto py-10 px-4 sm:px-6 space-y-6">
          <div className="bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] rounded-3xl p-6 sm:p-8 shadow-xs space-y-6">
            
            {/* Dedicated Entry Switcher: Student vs Institute */}
            {ctx?.user?.roleType !== 'institute_admin' && (
              <div className="grid grid-cols-2 p-1 bg-[#F0EFEC] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#383838] max-w-xs">
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem('elite_portal_mode');
                    } catch (_) {}
                    onNavigateHome();
                  }}
                  className="py-2 text-xs font-bold rounded-lg text-[#625F58] dark:text-[#A19D95] hover:text-[#171613] dark:hover:text-white hover:bg-[#FFFFFF]/60 dark:hover:bg-[#303030] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  title="Return to Student Platform"
                >
                  <GraduationCap className="h-3.5 w-3.5 text-[#7C4DEF]" />
                  <span>Student</span>
                </button>
                <button
                  type="button"
                  className="py-2 text-xs font-bold rounded-lg bg-[#FFFFFF] dark:bg-[#303030] text-[#171613] dark:text-white shadow-xs flex items-center justify-center gap-1.5 cursor-default select-none"
                >
                  <Building2 className="h-3.5 w-3.5 text-[#7C4DEF]" />
                  <span>Institute</span>
                </button>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5DACE] pb-5">
              <div>
                <h1 className="text-2xl font-bold tracking-tight">
                  Institute Portal
                </h1>
                <p className="text-xs text-[#625F58] mt-1">
                  Manage batches, faculty, and students
                </p>
              </div>
              <div className="flex rounded-xl bg-[#F0EFEC] p-1 border border-[#E5DACE] shrink-0">
                <button
                  type="button"
                  onClick={() => setEntryMode('member_login')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                    entryMode === 'member_login'
                      ? 'bg-[#7C4DEF] text-white shadow-xs'
                      : 'text-[#625F58] hover:text-[#171613]'
                  }`}
                >
                  Sign In (Student / Teacher)
                </button>
                <button
                  type="button"
                  onClick={() => setEntryMode('register_institute')}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                    entryMode === 'register_institute'
                      ? 'bg-[#7C4DEF] text-white shadow-xs'
                      : 'text-[#625F58] hover:text-[#171613]'
                  }`}
                >
                  Register Institute
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-[#FBE8E6] text-[#B42318] text-xs flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {entryMode === 'register_institute' ? (
              <form onSubmit={handleRegisterInstitute} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Institute / Coaching Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={e => setRegName(e.target.value)}
                    placeholder="e.g. Apex Resonance Academy"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Short Institute Code (for Student IDs)
                  </label>
                  <input
                    type="text"
                    value={regCode}
                    onChange={e => setRegCode(e.target.value.toUpperCase())}
                    placeholder="e.g. APEX01"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Director / Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={regOwnerName}
                    onChange={e => setRegOwnerName(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Official Contact Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={e => setRegEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={regWhatsapp}
                    onChange={e => {
                      setRegWhatsapp(e.target.value);
                      setRegPhone(e.target.value);
                    }}
                    placeholder="+91 9876543210"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Institute Motto / Tagline
                  </label>
                  <input
                    type="text"
                    value={regTagline}
                    onChange={e => setRegTagline(e.target.value)}
                    placeholder="Excellence in JEE, NEET & Board Preparation"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Director / Admin Password *
                  </label>
                  <div className="relative">
                    <input
                      type={showRegPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={e => setRegPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 pr-10 outline-none focus:border-[#7C4DEF]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowRegPassword(!showRegPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8A867D] hover:text-[#171613] cursor-pointer"
                      title={showRegPassword ? 'Hide password' : 'Show password'}
                    >
                      {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Confirm Password *
                  </label>
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={regConfirmPassword}
                    onChange={e => setRegConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    className="w-full py-3.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold text-sm cursor-pointer shadow-xs"
                  >
                    Create Institute Account & Open Dashboard
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleMemberLogin} className="max-w-md mx-auto space-y-4 text-xs py-4">
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">
                    Institute Login ID or Email
                  </label>
                  <input
                    type="text"
                    required
                    value={loginIdentifier}
                    onChange={e => setLoginIdentifier(e.target.value)}
                    placeholder="e.g. ELX-APEX01-STU-0001"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={e => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#383838] bg-[#FFFCF7] dark:bg-[#222222] text-[#171613] dark:text-white px-3.5 py-2.5 outline-none focus:border-[#7C4DEF]"
                  />
                </div>

                {isAlreadyLoggedIn && handleForceLogin && (
                  <button
                    type="button"
                    onClick={handleForceLogin}
                    disabled={Boolean(memberLoginLoading)}
                    className="w-full py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition disabled:opacity-60"
                  >
                    {memberLoginLoading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                    <span>{memberLoginLoading ? 'Logging out other device...' : 'Logout Other Device & Login Here'}</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={Boolean(memberLoginLoading)}
                  className="w-full py-3 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white font-bold cursor-pointer disabled:opacity-60"
                >
                  {memberLoginLoading ? 'Signing In...' : 'Sign In to Institute Portal'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }


  return null;
}
