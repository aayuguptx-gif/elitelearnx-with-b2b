import React from 'react';
import {
  Building2,
  GraduationCap,
  Wallet,
  Palette,
  Settings,
  Sparkles,
  AlertCircle,
  Lock,
  RefreshCw,
  Trash2,
  ShieldCheck,
  History as HistoryIcon,
  ExternalLink,
  Loader2,
  Search,
  KeyRound,
  CreditCard,
  BookOpen,
  QrCode
} from 'lucide-react';
import { hexToRgba } from '../../../utils/brandTheme';
import { SETTINGS_GOAL_OPTIONS, SETTINGS_AI_TOOL_OPTIONS, type InstitutePortalContext } from '../portalTypes';


export default function InstituteBillingSettingsTabs({ ctx }: { ctx: InstitutePortalContext }) {
  const {
    metrics,
    currentStudentRate,
    loading,
    selectedInstituteId,
    dashboardData,
    activeTab,
    setEntryMode,
    setOnboardingInstitute,
    topupAmountInr,
    setTopupAmountInr,
    brandName,
    setBrandName,
    brandLogoUrl,
    setBrandLogoUrl,
    brandPrimary,
    setBrandPrimary,
    brandSecondary,
    setBrandSecondary,
    brandWhatsapp,
    setBrandWhatsapp,
    brandTagline,
    setBrandTagline,
    allowStudentB2c,
    setAllowStudentB2c,
    walletTopupLoading,
    settingsOwnerName,
    setSettingsOwnerName,
    settingsEmail,
    setSettingsEmail,
    settingsPhone,
    setSettingsPhone,
    settingsInstName,
    setSettingsInstName,
    settingsInstitutionType,
    setSettingsInstitutionType,
    settingsDesignation,
    setSettingsDesignation,
    settingsStudentCount,
    setSettingsStudentCount,
    settingsTeacherCount,
    setSettingsTeacherCount,
    settingsGoals,
    setSettingsGoals,
    settingsAiTools,
    setSettingsAiTools,
    settingsDiscovery,
    setSettingsDiscovery,
    settingsStudentPass,
    setSettingsStudentPass,
    settingsTeacherPass,
    setSettingsTeacherPass,
    settingsEnableClassroom,
    settingsEnableAttendance,
    moduleToggleSaving,
    handleTogglePortalModule,
    settingsCurrentPass,
    setSettingsCurrentPass,
    settingsNewPass,
    setSettingsNewPass,
    settingsConfirmPass,
    setSettingsConfirmPass,
    settingsSaving,
    loadInstituteDashboard,
    activeInstitute,
    themePrimary,
    contrastText,
    brand3DBtn,
    brand3DBtnSm,
    brandBadge,
    effectiveRole,
    handleDeleteCurrentInstitute,
    handleWalletTopup,
    handleSaveBranding,
    handleSaveSettings
  } = ctx;

  const [pwdFieldsEditable, setPwdFieldsEditable] = React.useState(false);

  return (
    <>
        {activeTab === 'wallet' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-[#171613] dark:text-white flex items-center gap-2">
                  <Wallet className="w-5 h-5" style={{ color: themePrimary }} />
                  <span>Institute Wallet & Billing Management</span>
                </h2>
                <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                  Load balance via secure payment gateway to enroll students at ₹{currentStudentRate}/student/month.
                </p>
              </div>
              <div className="px-4 py-2.5 rounded-2xl bg-white dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#333] flex items-center gap-3">
                <span className="text-xs text-[#625F58] dark:text-[#A19D95]">Current Balance:</span>
                <span className="text-lg font-black" style={{ color: themePrimary }}>
                  ₹{Number(metrics.walletBalanceInr || 0).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleWalletTopup}
                className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-6 text-xs shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]"
              >
                <div>
                  <h3 className="text-sm font-extrabold text-[#171613] dark:text-white flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl flex items-center justify-center shadow-xs" style={brandBadge(0.12)}>
                      <CreditCard className="w-4 h-4" style={{ color: themePrimary }} />
                    </div>
                    <span>Top Up Institute Wallet</span>
                  </h3>
                  <p className="text-[#625F58] dark:text-[#A19D95] text-[11px] mt-1 font-medium">
                    Select a preset amount or type your custom top-up amount to open the payment gateway.
                  </p>
                </div>

                {/* Quick Presets */}
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-white mb-2">
                    Quick Preset Amounts
                  </label>
                  <div className="flex flex-wrap gap-2.5">
                    {[1000, 2000, 5000, 10000, 25000].map(amt => (
                      <button
                        key={amt}
                        type="button"
                        onClick={() => setTopupAmountInr(amt)}
                        style={topupAmountInr === amt ? brand3DBtnSm : {}}
                        className={`px-3.5 py-2 rounded-2xl border font-mono font-bold text-xs transition-all cursor-pointer ${
                          topupAmountInr === amt
                            ? 'text-white'
                            : 'border-[#DFD6C9] dark:border-[#333] bg-[#FAF8F5] dark:bg-[#252525] text-[#171613] dark:text-white hover:border-[#8A867D]'
                        }`}
                      >
                        +₹{amt.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Amount Input */}
                <div>
                  <label className="block font-bold uppercase tracking-wider text-[10px] text-[#171613] dark:text-white mb-2">
                    Custom Top-Up Amount (₹ INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-sm text-[#8A867D]">
                      ₹
                    </span>
                    <input
                      type="number"
                      min={100}
                      step={100}
                      value={topupAmountInr}
                      onChange={e => setTopupAmountInr(Math.max(0, Number(e.target.value)))}
                      className="w-full rounded-2xl border border-[#DFD6C9] dark:border-[#333] bg-[#FAF8F5] dark:bg-[#252525] pl-9 pr-4 py-3 font-black text-sm outline-none focus:bg-white focus:border-[#7C4DEF] shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
                    />
                  </div>
                </div>

                {/* Real Payment Gateway Action Button (3D DYNAMIC BRANDING) */}
                <button
                  type="submit"
                  disabled={walletTopupLoading}
                  style={brand3DBtn}
                  className="w-full py-4 rounded-2xl text-white font-black text-xs uppercase tracking-wider cursor-pointer active:translate-y-0.5 transition-all flex items-center justify-center gap-2.5 disabled:opacity-50"
                >
                  {walletTopupLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                      <span>Connecting to PhonePe Secure Gateway...</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-4 h-4" />
                      <span>Pay ₹{Number(topupAmountInr).toLocaleString('en-IN')} via PhonePe Secure Gateway</span>
                      <ExternalLink className="w-3.5 h-3.5 ml-1 opacity-90" />
                    </>
                  )}
                </button>

                {/* Security and supported rails badges */}
                <div className="pt-3 border-t border-[#F0EAE1] dark:border-[#333] flex flex-col sm:flex-row items-center justify-between gap-1 text-[10px] text-[#8A867D]">
                  <span className="flex items-center gap-1 font-semibold text-emerald-800 dark:text-emerald-400">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Official PhonePe Merchant Gateway • 256-Bit SSL
                  </span>
                  <span className="font-medium">UPI • QR • GPay • PhonePe • Cards • NetBanking</span>
                </div>
              </form>

              <div className="p-6 sm:p-7 rounded-3xl bg-white/95 dark:bg-[#1E1E1E] border border-[#DFD6C9] dark:border-[#2E2E2E] space-y-5 text-xs shadow-[0_16px_40px_-15px_rgba(0,0,0,0.06),0_2px_8px_rgba(0,0,0,0.02)]">
                <div>
                  <h3 className="text-sm font-extrabold text-[#171613] dark:text-white">
                    Transparent Enrollment Cost Reference
                  </h3>
                  <p className="text-[#625F58] dark:text-[#A19D95] text-[11px] mt-1 font-medium">
                    Plan cost is dynamically deducted as students are enrolled:
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 font-mono text-[11px]">
                  <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#333] shadow-xs">
                    <div className="text-[#8A867D] text-[10px] font-sans font-bold uppercase">20 Students</div>
                    <div className="font-black text-[#171613] dark:text-white text-sm mt-0.5">₹4,000 / mo</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#333] shadow-xs">
                    <div className="text-[#8A867D] text-[10px] font-sans font-bold uppercase">100 Students</div>
                    <div className="font-black text-[#171613] dark:text-white text-sm mt-0.5">₹20,000 / mo</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#333] shadow-xs">
                    <div className="text-[#8A867D] text-[10px] font-sans font-bold uppercase">500 Students</div>
                    <div className="font-black text-[#171613] dark:text-white text-sm mt-0.5">₹1,00,000 / mo</div>
                  </div>
                  <div className="p-4 rounded-2xl bg-[#FAF8F5] dark:bg-[#252525] border border-[#DFD6C9] dark:border-[#333] shadow-xs">
                    <div className="text-[#8A867D] text-[10px] font-sans font-bold uppercase">1,000 Students</div>
                    <div className="font-black text-[#171613] dark:text-white text-sm mt-0.5">₹2,00,000 / mo</div>
                  </div>
                </div>
                <div className="p-3.5 rounded-2xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 text-[11px] text-blue-900 dark:text-blue-300 shadow-xs">
                  💡 <strong>Unused balance carries forward:</strong> Wallet funds never expire and can be utilized across all batches and academic sessions.
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4 shadow-xs">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-[#171613] dark:text-white flex items-center gap-2">
                    <HistoryIcon className="w-4 h-4" style={{ color: themePrimary }} />
                    <span>Auditable Wallet Transaction Ledger</span>
                  </h3>
                  <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                    Real-time immutable financial log of deposits, enrollments, and payment transactions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => selectedInstituteId && loadInstituteDashboard(selectedInstituteId)}
                  className="p-2 rounded-xl border border-[#E5DACE] dark:border-[#333] hover:bg-[#FAF7F2] dark:hover:bg-[#252525] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Refresh</span>
                </button>
              </div>

              <div className="space-y-2 max-h-96 overflow-y-auto text-xs">
                {(dashboardData.walletTransactions || []).length === 0 ? (
                  <div className="p-8 text-center text-[#8A867D] bg-[#FCF8F5] dark:bg-[#252525] rounded-xl border border-[#E5DACE] dark:border-[#333]">
                    No wallet transactions recorded yet. Click "Top Up Institute Wallet" to load initial funds.
                  </div>
                ) : (
                  (dashboardData.walletTransactions || []).map((tx: any) => (
                    <div
                      key={tx.id}
                      className="p-3.5 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#333] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#171613] dark:text-white">{tx.description}</p>
                        <p className="text-[10px] text-[#8A867D] font-mono mt-0.5">
                          {new Date(tx.createdAt).toLocaleString()} • Ref: {tx.idempotencyKey || tx.id}
                        </p>
                      </div>
                      <div className="text-right font-mono shrink-0">
                        <span
                          className={`font-bold text-sm ${
                            tx.amountInr >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          {tx.amountInr >= 0 ? `+₹${tx.amountInr.toLocaleString('en-IN')}` : `-₹${Math.abs(tx.amountInr).toLocaleString('en-IN')}`}
                        </span>
                        <p className="text-[10px] text-[#8A867D]">Bal: ₹{Number(tx.balanceAfterInr || 0).toLocaleString('en-IN')}</p>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 11: SCOPED INSTITUTE BRANDING */}
        {activeTab === 'branding' && (
          <form
            onSubmit={handleSaveBranding}
            className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-5 text-xs max-w-3xl"
          >
            <div>
              <h2 className="text-lg font-bold text-[#171613] dark:text-white flex items-center gap-2">
                <Palette className="w-5 h-5" style={{ color: themePrimary }} />
                <span>Scoped Institute Branding (Isolated to Your Institute Portal)</span>
              </h2>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                Customize your institute portal's logo, colors, and white-label accents seen by your teachers and students.
              </p>
            </div>

            {/* Re-run Onboarding Shortcut */}
            <div
              style={{
                backgroundColor: hexToRgba(themePrimary, 0.08),
                borderColor: hexToRgba(themePrimary, 0.25)
              }}
              className="flex items-center justify-between p-3.5 rounded-xl border"
            >
              <div className="flex items-center gap-2.5">
                <Sparkles className="w-4 h-4" style={{ color: themePrimary }} />
                <span className="text-xs font-semibold text-[#171613] dark:text-white">
                  Need to update your institutional scale or AI tool preferences?
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOnboardingInstitute(dashboardData?.institute);
                  setEntryMode('institute_onboarding');
                }}
                style={{
                  backgroundColor: themePrimary,
                  color: contrastText
                }}
                className="px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-all shadow-xs shrink-0"
              >
                Re-run Onboarding Setup
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  Institute Display Name
                </label>
                <input
                  type="text"
                  value={brandName}
                  onChange={e => setBrandName(e.target.value)}
                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  Institute Motto / Tagline
                </label>
                <input
                  type="text"
                  value={brandTagline}
                  onChange={e => setBrandTagline(e.target.value)}
                  placeholder="Excellence in JEE, NEET & Board Preparation"
                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  Logo URL (HTTPS or Validated Data URI)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={brandLogoUrl}
                    onChange={e => setBrandLogoUrl(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  />
                  {brandLogoUrl && (
                    <div className="w-10 h-10 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-white flex items-center justify-center p-1 shrink-0">
                      <img src={brandLogoUrl} alt="Logo" className="w-full h-full object-contain" loading="lazy" decoding="async" />
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  WhatsApp Contact Number
                </label>
                <input
                  type="text"
                  value={brandWhatsapp}
                  onChange={e => setBrandWhatsapp(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  Brand Primary Color (Live Accent)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={brandPrimary || '#7C4DEF'}
                    onChange={e => setBrandPrimary(e.target.value)}
                    className="h-10 w-16 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] p-1 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={brandPrimary || '#7C4DEF'}
                    onChange={e => setBrandPrimary(e.target.value)}
                    className="w-28 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 font-mono uppercase text-xs"
                  />
                  <div
                    style={{ backgroundColor: brandPrimary || '#7C4DEF' }}
                    className="flex-1 h-10 rounded-xl flex items-center justify-center text-xs font-bold text-white shadow-2xs"
                  >
                    Color Swatch
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  Brand Secondary / Hover Color
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={brandSecondary || '#6337D6'}
                    onChange={e => setBrandSecondary(e.target.value)}
                    className="h-10 w-16 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] p-1 cursor-pointer shrink-0"
                  />
                  <input
                    type="text"
                    value={brandSecondary || '#6337D6'}
                    onChange={e => setBrandSecondary(e.target.value)}
                    className="w-28 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFCF7] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 font-mono uppercase text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 space-y-2 border-t border-[#E5DACE] dark:border-[#2E2E2E]">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowStudentB2c}
                  onChange={e => setAllowStudentB2c(e.target.checked)}
                />
                <span className="text-[#171613] dark:text-white">
                  Allow Students to generate personal AI Notes (Unchecked =
                  Students access teacher-assigned content only)
                </span>
              </label>
            </div>

            <button
              type="submit"
              style={{
                backgroundColor: themePrimary,
                color: contrastText
              }}
              className="px-5 py-2.5 rounded-xl font-bold cursor-pointer transition-colors shadow-xs"
            >
              Save Branding Configuration
            </button>
          </form>
        )}

        {/* TAB 12: DEDICATED INSTITUTE SETTINGS & PROFILE */}
        {activeTab === 'settings' && (
          <form
            onSubmit={handleSaveSettings}
            autoComplete="off"
            className="p-6 rounded-2xl bg-[#FFFFFF] dark:bg-[#1E1E1E] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-6 text-xs max-w-3xl"
          >
            <div>
              <h2 className="text-lg font-bold text-[#171613] dark:text-white flex items-center gap-2">
                <Settings className="w-5 h-5" style={{ color: themePrimary }} />
                <span>Institute Settings & Profile</span>
              </h2>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95]">
                Manage official registration information, institutional scale, learning goals, default member credentials, and account security.
              </p>
            </div>

            {/* SECTION 1: OFFICIAL REGISTRATION PROFILE */}
            <div className="p-4 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#E5DACE] dark:border-[#383838]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4" style={{ color: themePrimary }} />
                  <span>Institute Official Profile & Registration Info</span>
                </h3>
                <span className="px-2.5 py-0.5 rounded-md font-mono text-[10px] font-bold bg-[#E5DACE] dark:bg-[#333333] text-[#171613] dark:text-white">
                  CODE: {activeInstitute?.code}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Institute Official Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsInstName}
                    onChange={e => setSettingsInstName(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Director / Owner Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={settingsOwnerName}
                    onChange={e => setSettingsOwnerName(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Official Contact Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={settingsEmail}
                    onChange={e => setSettingsEmail(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Phone / WhatsApp Number
                  </label>
                  <input
                    type="text"
                    value={settingsPhone}
                    onChange={e => setSettingsPhone(e.target.value)}
                    placeholder="+91 9876543210"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-medium"
                  />
                </div>
              </div>

              {/* Wallet & Pricing Tier Summary Badge */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-[11px] text-[#625F58] dark:text-[#A19D95]">
                <div className="flex items-center gap-2">
                  <Wallet className="w-3.5 h-3.5" style={{ color: themePrimary }} />
                  <span>
                    Current Wallet Balance: <strong className="text-[#171613] dark:text-white">₹{Number(metrics.walletBalanceInr || 0).toLocaleString('en-IN')}</strong>
                  </span>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-[#E5DACE]/60 dark:bg-[#333333] font-medium">
                  Student Rate: ₹{currentStudentRate}/student/month
                </div>
              </div>
            </div>

            {/* SECTION 2: INSTITUTIONAL SCOPE & ONBOARDING DATA */}
            <div className="p-4 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-[#E5DACE] dark:border-[#383838]">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                  <GraduationCap className="w-4 h-4" style={{ color: themePrimary }} />
                  <span>Institutional Scale & AI Learning Preferences (Onboarding Data)</span>
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Institution Type
                  </label>
                  <select
                    value={settingsInstitutionType}
                    onChange={e => setSettingsInstitutionType(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  >
                    <option value="School">School</option>
                    <option value="College / University">College / University</option>
                    <option value="Coaching Institute">Coaching Institute</option>
                    <option value="Training Institute">Training Institute</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Your Designation
                  </label>
                  <select
                    value={settingsDesignation}
                    onChange={e => setSettingsDesignation(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  >
                    <option value="Director">Director</option>
                    <option value="Principal">Principal</option>
                    <option value="HOD">HOD</option>
                    <option value="Institute Owner">Institute Owner</option>
                    <option value="Administrator">Administrator</option>
                    <option value="Teacher">Teacher</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Currently Enrolled Students
                  </label>
                  <select
                    value={settingsStudentCount}
                    onChange={e => setSettingsStudentCount(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  >
                    <option value="Below 100">Below 100</option>
                    <option value="100–500">100–500</option>
                    <option value="500–1,000">500–1,000</option>
                    <option value="1,000–5,000">1,000–5,000</option>
                    <option value="5,000–10,000">5,000–10,000</option>
                    <option value="10,000+">10,000+</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Associated Teachers
                  </label>
                  <select
                    value={settingsTeacherCount}
                    onChange={e => setSettingsTeacherCount(e.target.value)}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                  >
                    <option value="1–10">1–10</option>
                    <option value="11–25">11–25</option>
                    <option value="26–50">26–50</option>
                    <option value="51–100">51–100</option>
                    <option value="101–250">101–250</option>
                    <option value="250+">250+</option>
                  </select>
                </div>
              </div>

              {/* Primary Learning Goals (Multiselect Badges) */}
              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                  Primary Learning Goals (Select All That Apply)
                </label>
                <div className="flex flex-wrap gap-2">
                  {SETTINGS_GOAL_OPTIONS.map(goal => {
                    const isSelected = settingsGoals.includes(goal);
                    return (
                      <button
                        key={goal}
                        type="button"
                        onClick={() => {
                          setSettingsGoals(prev =>
                            isSelected ? prev.filter(g => g !== goal) : [...prev, goal]
                          );
                        }}
                        style={
                          isSelected
                            ? {
                                backgroundColor: hexToRgba(themePrimary, 0.15),
                                color: themePrimary,
                                borderColor: themePrimary
                              }
                            : {}
                        }
                        className={`px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'font-bold shadow-2xs'
                            : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95] hover:border-[#171613]'
                        }`}
                      >
                        {isSelected ? '✓ ' : ''}{goal}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Interested AI Tools (Multiselect Badges) */}
              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1.5">
                  AI Learning Tools of Interest
                </label>
                <div className="flex flex-wrap gap-2">
                  {SETTINGS_AI_TOOL_OPTIONS.map(tool => {
                    const isSelected = settingsAiTools.includes(tool);
                    return (
                      <button
                        key={tool}
                        type="button"
                        onClick={() => {
                          setSettingsAiTools(prev =>
                            isSelected ? prev.filter(t => t !== tool) : [...prev, tool]
                          );
                        }}
                        style={
                          isSelected
                            ? {
                                backgroundColor: hexToRgba(themePrimary, 0.15),
                                color: themePrimary,
                                borderColor: themePrimary
                              }
                            : {}
                        }
                        className={`px-3 py-1.5 rounded-xl border text-[11px] font-medium transition-all cursor-pointer ${
                          isSelected
                            ? 'font-bold shadow-2xs'
                            : 'bg-white dark:bg-[#1A1A1A] border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#A19D95] hover:border-[#171613]'
                        }`}
                      >
                        {isSelected ? '✓ ' : ''}{tool}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                  How did you hear about EliteLearnX?
                </label>
                <select
                  value={settingsDiscovery}
                  onChange={e => setSettingsDiscovery(e.target.value)}
                  className="w-full sm:w-80 rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none"
                >
                  <option value="Google Search">Google Search</option>
                  <option value="Social Media">Social Media</option>
                  <option value="Instagram">Instagram</option>
                  <option value="LinkedIn">LinkedIn</option>
                  <option value="YouTube">YouTube</option>
                  <option value="Friend / Referral">Friend / Referral</option>
                  <option value="College / Institute Recommendation">College / Institute Recommendation</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            {/* SECTION 3: INSTITUTE DEFAULT PASSWORDS */}
            <div className="p-4 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4" style={{ color: themePrimary }} />
                  <span>Temporary Onboarding Passwords</span>
                </h3>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Optional preset for newly created students and faculty (leave blank to auto-generate a unique random temporary password per account — recommended). All users must set a personal strong password on first login.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Student Temporary Preset (Optional)
                  </label>
                  <input
                    type="text"
                    value={settingsStudentPass}
                    onChange={e => setSettingsStudentPass(e.target.value)}
                    placeholder="Leave blank for unique random passwords"
                    minLength={8}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-mono text-xs"
                  />
                  <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                    Min 8 chars if specified; blank auto-generates strong per-student passwords
                  </span>
                </div>

                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Teacher Temporary Preset (Optional)
                  </label>
                  <input
                    type="text"
                    value={settingsTeacherPass}
                    onChange={e => setSettingsTeacherPass(e.target.value)}
                    placeholder="Leave blank for unique random passwords"
                    minLength={8}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none font-mono text-xs"
                  />
                  <span className="text-[10px] text-[#625F58] dark:text-[#A19D95]">
                    Min 8 chars if specified; blank auto-generates strong per-teacher passwords
                  </span>
                </div>
              </div>
            </div>

            {/* SECTION 3.5: PORTAL MODULES VISIBILITY (ADMIN, TEACHER & STUDENT PORTALS) */}
            <div className="p-4 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4" style={{ color: themePrimary }} />
                  <span>Portal Modules Visibility</span>
                </h3>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Decide which modules appear across Institute Admin, Teacher, and Student portals. Turning a module OFF hides it for everyone without deleting saved data.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1B1B1B] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                      style={{ backgroundColor: hexToRgba(themePrimary, 0.12) }}
                    >
                      <QrCode className="w-4 h-4" style={{ color: themePrimary }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#171613] dark:text-white">Attendance System</div>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] leading-snug mt-0.5">
                        Live QR + Face + GPS marking, Attendance tab, and Student Attendance Calendar.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settingsEnableAttendance !== false}
                    disabled={moduleToggleSaving}
                    onClick={() => handleTogglePortalModule('enableAttendance', !(settingsEnableAttendance !== false))}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full cursor-pointer transition-colors disabled:opacity-50 ${
                      settingsEnableAttendance !== false ? 'bg-emerald-600' : 'bg-[#CFC8BC] dark:bg-[#4A4A4A]'
                    }`}
                    title={settingsEnableAttendance !== false ? 'Click to hide Attendance System' : 'Click to enable Attendance System'}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        settingsEnableAttendance !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#1B1B1B] border border-[#E5DACE] dark:border-[#343434] flex items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                      style={{ backgroundColor: hexToRgba(themePrimary, 0.12) }}
                    >
                      <BookOpen className="w-4 h-4" style={{ color: themePrimary }} />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[#171613] dark:text-white">Batch Classroom</div>
                      <p className="text-[10px] text-[#625F58] dark:text-[#A19D95] leading-snug mt-0.5">
                        Subject-wise files, classroom assignments, doubt comments, and Student Classroom card.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settingsEnableClassroom !== false}
                    disabled={moduleToggleSaving}
                    onClick={() => handleTogglePortalModule('enableClassroom', !(settingsEnableClassroom !== false))}
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full cursor-pointer transition-colors disabled:opacity-50 ${
                      settingsEnableClassroom !== false ? 'bg-emerald-600' : 'bg-[#CFC8BC] dark:bg-[#4A4A4A]'
                    }`}
                    title={settingsEnableClassroom !== false ? 'Click to hide Batch Classroom' : 'Click to enable Batch Classroom'}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                        settingsEnableClassroom !== false ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* SECTION 4: CHANGE DIRECTOR / ADMIN PASSWORD */}
            <div className="p-4 rounded-xl bg-[#FCF8F5] dark:bg-[#252525] border border-[#E5DACE] dark:border-[#2E2E2E] space-y-3">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#171613] dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" style={{ color: themePrimary }} />
                  <span>Director / Admin Account Password</span>
                </h3>
                <p className="text-[11px] text-[#625F58] dark:text-[#A19D95]">
                  Leave password fields blank if you do not wish to change your director password.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Current Password
                  </label>
                  <input
                    type="password"
                    name="director_current_pwd_manual"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-form-type="other"
                    readOnly={!pwdFieldsEditable}
                    onFocus={() => setPwdFieldsEditable(true)}
                    onPointerDown={() => setPwdFieldsEditable(true)}
                    value={settingsCurrentPass}
                    onChange={e => setSettingsCurrentPass(e.target.value)}
                    placeholder="Current password"
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    New Password
                  </label>
                  <input
                    type="password"
                    name="director_new_pwd_manual"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-form-type="other"
                    readOnly={!pwdFieldsEditable}
                    onFocus={() => setPwdFieldsEditable(true)}
                    onPointerDown={() => setPwdFieldsEditable(true)}
                    value={settingsNewPass}
                    onChange={e => setSettingsNewPass(e.target.value)}
                    placeholder="At least 6 characters"
                    minLength={6}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none text-xs"
                  />
                </div>
                <div>
                  <label className="block font-semibold uppercase text-[10px] text-[#171613] dark:text-[#F3F1EC] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    name="director_confirm_pwd_manual"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-form-type="other"
                    readOnly={!pwdFieldsEditable}
                    onFocus={() => setPwdFieldsEditable(true)}
                    onPointerDown={() => setPwdFieldsEditable(true)}
                    value={settingsConfirmPass}
                    onChange={e => setSettingsConfirmPass(e.target.value)}
                    placeholder="Re-enter new password"
                    minLength={6}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#3B372F] bg-[#FFFFFF] dark:bg-[#181818] text-[#171613] dark:text-white px-3 py-2 outline-none text-xs"
                  />
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={settingsSaving}
              style={{
                backgroundColor: themePrimary,
                color: contrastText
              }}
              className="px-6 py-2.5 rounded-xl font-bold cursor-pointer transition-colors shadow-xs flex items-center gap-2"
            >
              {settingsSaving ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Saving Settings...</span>
                </>
              ) : (
                <span>Save Institute Settings & Profile</span>
              )}
            </button>

            {/* SECTION 5: DANGER ZONE: DELETE INSTITUTE */}
            {effectiveRole === 'institute_admin' && (
              <div className="mt-8 p-5 rounded-2xl bg-[#FFF5F5] border border-rose-200 space-y-3">
                <h3 className="text-sm font-bold text-[#B42318] flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" /> Danger Zone: Delete Institute
                </h3>
                <p className="text-xs text-[#625F58]">
                  Permanently delete this institute ({settingsInstName || brandName || activeInstitute?.name}), including all student and teacher logins and all institute data. This action cannot be undone.
                </p>
                <button
                  type="button"
                  onClick={handleDeleteCurrentInstitute}
                  className="px-4 py-2 rounded-xl bg-[#B42318] hover:bg-[#912018] text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-2"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Permanently Delete Institute</span>
                </button>
              </div>
            )}
          </form>
        )}
    </>
  );
}
