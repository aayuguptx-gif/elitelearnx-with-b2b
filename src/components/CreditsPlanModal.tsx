import React, { useState, useEffect } from 'react';
import { User, Plan } from '../types';
import { 
  X, 
  CreditCard, 
  Crown, 
  Zap, 
  Check, 
  AlertCircle, 
  Loader2, 
  CheckCircle2, 
  Tag, 
  Coins, 
  History, 
  ArrowUpRight,
  Shield,
  Sparkles,
  Search
} from 'lucide-react';

interface LedgerRecord {
  id: string;
  user_id: string;
  amount: number;
  type: string;
  description: string;
  created_at: string;
  feature_type: string | null;
  source_type: string | null;
  resource_id: string | null;
  resource_title: string | null;
  generation_mode: string | null;
  video_duration_minutes: number | null;
}

interface CreditsPlanModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onUpdateUser: (updatedUser: User) => void;
  initialTab?: 'plans' | 'history';
}

export default function CreditsPlanModal({
  isOpen,
  onClose,
  user,
  onUpdateUser,
  initialTab = 'plans'
}: CreditsPlanModalProps) {
  const [activeTab, setActiveTab] = useState<'plans' | 'history'>(initialTab);

  // Subscription & Upgrade states
  const [plans, setPlans] = useState<Plan[]>([]);
  const [plansLoading, setPlansLoading] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('monthly');
  const [couponCode, setCouponCode] = useState('');
  const [couponLoading, setCouponLoading] = useState(false);
  const [appliedCoupon, setAppliedCoupon] = useState<{ discount: number; finalPrice: number; couponCode: string } | null>(null);
  const [couponError, setCouponError] = useState('');
  const [phonepeActive, setPhonepeActive] = useState(false);
  const [paymentGateway, setPaymentGateway] = useState<'instant' | 'phonepe'>('instant');
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [checkoutSuccessMsg, setCheckoutSuccessMsg] = useState('');

  // Credit Ledger & History states
  const [history, setHistory] = useState<LedgerRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'all' | 'notes' | 'quiz' | 'maps' | 'flashcards'>('all');

  // Synchronize initialTab when modal opens
  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Log debug information
  useEffect(() => {
    if (isOpen) {
      console.log(`[CREDITS PLAN MODAL RENDER]\nactiveTab=${activeTab}`);
      console.log(`[ACCOUNT MODAL RENDER]\nupgradeOpen=true`);
      console.log(`[UPGRADE CLICK]\nuserId=${user?.id || 'guest'}\ncurrentPlan=${user?.plan || 'Free'}`);
    }
  }, [isOpen, activeTab, user?.id, user?.plan]);

  // Load plans & PhonePe gateway config
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const loadBillingData = async () => {
      setPlansLoading(true);
      try {
        const [plansRes, configRes] = await Promise.all([
          fetch('/api/plans'),
          fetch('/api/payment/phonepe/config').catch(() => null)
        ]);

        if (plansRes.ok) {
          const data = await plansRes.json();
          if (isMounted && data.plans && Array.isArray(data.plans)) {
            const available = data.plans.filter((p: Plan) => p.id !== 'free');
            setPlans(available.length > 0 ? available : data.plans);
          }
        }

        if (configRes && configRes.ok) {
          const cfg = await configRes.json();
          if (isMounted && cfg.active) {
            setPhonepeActive(true);
            setPaymentGateway('phonepe');
          }
        }
      } catch (err) {
        console.error("Failed to load subscription plans:", err);
      } finally {
        if (isMounted) setPlansLoading(false);
      }
    };

    loadBillingData();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  // Fetch credit ledger history when history tab is active
  useEffect(() => {
    if (!isOpen || activeTab !== 'history') return;

    let isMounted = true;
    const fetchHistory = async () => {
      setHistoryLoading(true);
      try {
        const token = localStorage.getItem('token') || '';
        const response = await fetch('/api/credit-ledger', {
          headers: {
            'Authorization': `Bearer ${token}`
          }
        });
        if (response.ok) {
          const data = await response.json();
          if (isMounted) {
            setHistory(data.history || []);
          }
        }
      } catch (err) {
        console.warn("Could not fetch credit ledger:", err);
      } finally {
        if (isMounted) setHistoryLoading(false);
      }
    };

    fetchHistory();
    return () => {
      isMounted = false;
    };
  }, [isOpen, activeTab]);

  if (!isOpen) {
    return null;
  }

  // Fallback plans if none returned by backend
  const displayPlans = plans.length > 0 ? plans : [
    {
      id: 'monthly',
      name: 'Pro Monthly',
      price: 19,
      interval: 'month',
      popular: true,
      features: ['50 AI Study Notes / month', 'Unlimited Quizzes & Flashcards', 'Interactive Concept Mind Maps', 'Priority AI generation speed']
    },
    {
      id: 'yearly',
      name: 'Pro Scholar Annual',
      price: 149,
      interval: 'year',
      popular: false,
      features: ['600 AI Study Notes / year', 'Full Diagnostics & Analytics Suite', 'Unlimited Mind Maps & Exports', 'Save over 35% annually']
    },
    {
      id: 'lifetime',
      name: 'Lifetime Scholar',
      price: 299,
      interval: 'once',
      popular: false,
      features: ['Unlimited Note Generation', 'Permanent VIP Status', 'All Future Study Features', 'One-time investment']
    }
  ];

  const selectedPlan = displayPlans.find(p => p.id === selectedPlanId) || displayPlans[0];
  const originalPrice = selectedPlan ? selectedPlan.price : 19;
  const currentPrice = appliedCoupon ? appliedCoupon.finalPrice : originalPrice;

  const handleSelectPlan = (planId: string) => {
    setSelectedPlanId(planId);
    setAppliedCoupon(null);
    setCouponError('');
    setCheckoutError('');
    setCheckoutSuccessMsg('');

    const targetPlan = displayPlans.find(p => p.id === planId);
    const amount = targetPlan ? targetPlan.price : 0;
    console.log(`[UPGRADE PLAN SELECTED]\nplanId=${planId}\namount=${amount}`);
  };

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponLoading(true);
    setCouponError('');

    try {
      const res = await fetch('/api/coupons/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponCode.trim(),
          planPrice: originalPrice
        })
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setAppliedCoupon({
          discount: data.discount,
          finalPrice: data.finalPrice,
          couponCode: data.couponCode
        });
        setCouponError('');
      } else {
        setCouponError(data.error || 'Invalid coupon code.');
      }
    } catch (err: any) {
      setCouponError('Failed to verify coupon code.');
    } finally {
      setCouponLoading(false);
    }
  };

  const handleUpgradeCheckout = async () => {
    if (!selectedPlan) return;

    setCheckoutLoading(true);
    setCheckoutError('');
    setCheckoutSuccessMsg('');

    const token = localStorage.getItem('token') || '';
    const orderId = 'ord_' + Math.random().toString(36).substring(2, 10);

    console.log(`[UPGRADE CHECKOUT START]\norderId=${orderId}`);

    try {
      // 1. PhonePe Gateway Redirection
      if (phonepeActive && paymentGateway === 'phonepe') {
        const res = await fetch('/api/payment/phonepe/initiate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            planId: selectedPlan.id,
            couponCode: appliedCoupon ? appliedCoupon.couponCode : ''
          })
        });

        const data = await res.json();
        if (data.simulationUrl || data.redirectUrl) {
          console.log(`[UPGRADE PAYMENT RESULT]\nstatus=pending_redirect`);
          console.log(`[UPGRADE PAYMENT VERIFY]\norderId=${orderId}\nverified=pending`);
          window.location.href = data.simulationUrl || data.redirectUrl;
          return;
        } else {
          setCheckoutError(data.error || 'Failed to initiate PhonePe payment.');
          console.log(`[UPGRADE PAYMENT RESULT]\nstatus=failed`);
          return;
        }
      }

      // 2. Direct / Simulated Fast Checkout
      const res = await fetch('/api/payment/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          planId: selectedPlan.id,
          couponCode: appliedCoupon ? appliedCoupon.couponCode : ''
        })
      });

      const data = await res.json();

      console.log(`[UPGRADE PAYMENT RESULT]\nstatus=${res.ok ? 'success' : 'failed'}`);
      console.log(`[UPGRADE PAYMENT VERIFY]\norderId=${orderId}\nverified=${Boolean(data.success)}`);

      if (res.ok && data.success) {
        if (data.updatedUser) {
          onUpdateUser(data.updatedUser);
        }

        window.dispatchEvent(new CustomEvent('sync-credits'));
        console.log(`[UPGRADE PLAN UPDATED]\nplanId=${selectedPlan.id}`);

        setCheckoutSuccessMsg(
          data.message || `Congratulations! Your account has been upgraded to ${selectedPlan.name}.`
        );
      } else {
        setCheckoutError(data.error || 'Upgrade failed. Please try again.');
      }
    } catch (err: any) {
      console.error("Upgrade checkout error:", err);
      setCheckoutError(err.message || 'Network error initiating upgrade.');
      console.log(`[UPGRADE PAYMENT RESULT]\nstatus=error`);
    } finally {
      setCheckoutLoading(false);
    }
  };

  // Filtered ledger history
  const filteredHistory = history.filter(item => {
    const titleMatch = (item.resource_title || '').toLowerCase().includes(historySearch.toLowerCase());
    const descMatch = (item.description || '').toLowerCase().includes(historySearch.toLowerCase());
    const featMatch = (item.feature_type || '').toLowerCase().includes(historySearch.toLowerCase());
    if (!titleMatch && !descMatch && !featMatch) return false;

    const fType = (item.feature_type || '').toLowerCase();
    if (historyFilter === 'notes') return fType.includes('note');
    if (historyFilter === 'quiz') return fType.includes('quiz');
    if (historyFilter === 'maps') return fType.includes('map');
    if (historyFilter === 'flashcards') return fType.includes('flashcard');
    return true;
  });

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-6 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        className="relative w-full max-w-4xl bg-[#FAF8F5] dark:bg-[#181818] border border-[#E5DACE] dark:border-[#333333] rounded-[28px] shadow-[0_24px_64px_rgba(0,0,0,0.25)] overflow-hidden flex flex-col max-h-[92vh] text-left"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header - Standalone Title "Credits & Plan" */}
        <div className="flex items-center justify-between px-6 sm:px-8 py-5 border-b border-[#E5DACE] dark:border-[#333333] bg-[#F0EFEC] dark:bg-[#1E1C18] shrink-0">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full bg-[#E9DFFF] text-[#7C4DEF] flex items-center justify-center shrink-0 shadow-xs">
              <CreditCard className="w-7 h-7 text-[#7C4DEF] stroke-[2.2]" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-black text-[#171613] dark:text-[#FFFFFF] tracking-tight leading-tight">
                Credits & Plan
              </h2>
              <p className="text-xs text-[#625F58] dark:text-[#A8A29E] mt-0.5 font-medium">
                Manage subscription, view credit balance, and unlock AI capabilities
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-[#F0EFEC] hover:bg-[#E0D8CE] dark:bg-[#2A2A2A] dark:hover:bg-[#333333] text-[#625F58] dark:text-[#FFFFFF] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5 stroke-[2.2]" />
          </button>
        </div>

        {/* Main Body with Sidebar Navigation */}
        <div className="flex flex-col md:flex-row flex-1 overflow-hidden min-h-0 bg-[#FFFFFF] dark:bg-[#181818]">
          {/* Left Sidebar Navigation */}
          <div className="w-full md:w-52 shrink-0 bg-[#F0EFEC] dark:bg-[#1B1916] border-b md:border-b-0 md:border-r border-[#E5DACE] dark:border-[#333333] py-4 md:py-6 px-3 md:px-0 flex md:flex-col gap-1 overflow-x-auto md:overflow-visible no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('plans')}
              className={`relative w-full text-left px-5 md:px-6 py-2.5 rounded-lg md:rounded-none text-xs transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap ${
                activeTab === 'plans'
                  ? 'text-[#7C4DEF] font-bold'
                  : 'text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-[#FFFFFF] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#282622]'
              }`}
            >
              {activeTab === 'plans' && (
                <span className="hidden md:block absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-6 bg-[#7C4DEF] rounded-r-md" />
              )}
              <Crown className="w-4 h-4 stroke-[2.2]" />
              <span>Subscription & Plans</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`relative w-full text-left px-5 md:px-6 py-2.5 rounded-lg md:rounded-none text-xs transition-colors flex items-center gap-3 cursor-pointer whitespace-nowrap ${
                activeTab === 'history'
                  ? 'text-[#7C4DEF] font-bold'
                  : 'text-[#625F58] dark:text-[#A8A29E] hover:text-[#171613] dark:hover:text-[#FFFFFF] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#282622]'
              }`}
            >
              {activeTab === 'history' && (
                <span className="hidden md:block absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-6 bg-[#7C4DEF] rounded-r-md" />
              )}
              <History className="w-4 h-4 stroke-[2]" />
              <span>Credit Usage & History</span>
            </button>
          </div>

          {/* Right Main Content Area */}
          <div className="flex-1 overflow-y-auto p-6 sm:p-8 bg-[#FFFFFF] dark:bg-[#181818]">
            {/* TAB 1: SUBSCRIPTION & UPGRADE PLANS */}
            {activeTab === 'plans' && (
              <div className="space-y-6">
                {/* Active Status Banner */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] uppercase font-mono tracking-wider">
                        Active Subscription
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#7C4DEF]/15 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30 uppercase">
                        {user.role === 'admin' ? 'Admin Access' : (user.plan || 'Free Tier')}
                      </span>
                    </div>
                    <h3 className="text-xl font-black text-[#171613] dark:text-[#F4F0E8]">
                      {user.plan || 'Free Student Tier'}
                    </h3>
                    <p className="text-xs text-[#625F58] dark:text-[#B7AE9E]">
                      {user.plan && user.plan !== 'Free' 
                        ? 'Premium active status with priority generation pipeline' 
                        : 'Free trial tier. Upgrade to unlock bulk note creation & priority AI.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] text-center shadow-xs">
                      <span className="text-[9px] text-[#625F58] dark:text-[#A69D8D] font-mono uppercase block">
                        Available Credits
                      </span>
                      <span className="text-lg font-black text-[#171613] dark:text-[#F4F0E8] font-mono">
                        {user.creditsRemaining ?? 2}
                      </span>
                    </div>
                    <div className="px-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] text-center shadow-xs">
                      <span className="text-[9px] text-[#625F58] dark:text-[#A69D8D] font-mono uppercase block">
                        Study XP
                      </span>
                      <span className="text-lg font-black text-[#7C4DEF] font-mono">
                        {user.xp || user.totalXp || 0}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Checkout Alert Messages */}
                {checkoutSuccessMsg && (
                  <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-500/40 text-emerald-800 dark:text-emerald-300 text-xs flex items-start gap-3 shadow-xs">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-sm font-bold text-emerald-950 dark:text-white mb-0.5">Upgrade Successful!</strong>
                      <span>{checkoutSuccessMsg}</span>
                    </div>
                  </div>
                )}

                {checkoutError && (
                  <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-500/40 text-rose-800 dark:text-rose-300 text-xs flex items-start gap-3 shadow-xs">
                    <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block text-sm font-bold text-rose-950 dark:text-white mb-0.5">Checkout Error</strong>
                      <span>{checkoutError}</span>
                    </div>
                  </div>
                )}

                {/* Plans Selector Grid */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-bold text-[#171613] dark:text-[#F4F0E8] flex items-center gap-2">
                      <Crown className="w-4 h-4 text-amber-500" />
                      <span>Choose an Upgrade Plan</span>
                    </h4>
                    <span className="text-[11px] text-[#625F58] dark:text-[#B7AE9E]">
                      Unlock full capabilities & bulk notes
                    </span>
                  </div>

                  {plansLoading ? (
                    <div className="p-8 text-center text-[#625F58] dark:text-[#B7AE9E] text-xs flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#7C4DEF]" />
                      <span>Loading available plans...</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {displayPlans.map((p) => {
                        const isSelected = selectedPlanId === p.id;
                        const isCurrent = user.plan?.toLowerCase() === p.id.toLowerCase() || 
                          user.plan?.toLowerCase() === p.name.toLowerCase();

                        return (
                          <div
                            key={p.id}
                            onClick={() => handleSelectPlan(p.id)}
                            className={`relative p-4 rounded-2xl border transition-all text-left flex flex-col justify-between cursor-pointer ${
                              isSelected
                                ? 'bg-[#F0EFEC] dark:bg-[#302D26] border-2 border-[#7C4DEF] shadow-xs ring-1 ring-[#7C4DEF]/40'
                                : 'bg-[#FFFFFF] dark:bg-[#211F1B] border-[#E5DACE] dark:border-[#3B372F] hover:border-[#7C4DEF]/50 dark:hover:border-[#524C41] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F] shadow-xs'
                            }`}
                          >
                            {/* Popular or Current Badge */}
                            {p.popular && !isCurrent && (
                              <span className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-[#7C4DEF] text-white shadow-xs">
                                Popular
                              </span>
                            )}
                            {isCurrent && (
                              <span className="absolute -top-2.5 right-3 px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-emerald-600 text-white shadow-xs">
                                Current
                              </span>
                            )}

                            <div className="space-y-2">
                              <div>
                                <h5 className="text-sm font-bold text-[#171613] dark:text-[#F4F0E8] truncate">{p.name}</h5>
                                <div className="mt-1 flex items-baseline gap-1">
                                  <span className="text-2xl font-black text-[#171613] dark:text-[#F4F0E8] font-mono">${p.price}</span>
                                  <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] font-mono">
                                    {p.interval ? `/${p.interval}` : (p.id === 'yearly' ? '/yr' : p.id === 'lifetime' ? ' once' : '/mo')}
                                  </span>
                                </div>
                              </div>

                              {/* Features list */}
                              <ul className="space-y-1.5 pt-2 border-t border-[#E5DACE] dark:border-[#3B372F] text-[11px] text-[#625F58] dark:text-[#B7AE9E]">
                                {(p.features || []).slice(0, 4).map((f, idx) => (
                                  <li key={idx} className="flex items-start gap-1.5">
                                    <Check className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400 shrink-0 mt-0.5" />
                                    <span className="leading-tight text-[#625F58] dark:text-[#B7AE9E]">{f}</span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="pt-3">
                              <div className={`w-full py-1.5 rounded-xl text-center text-xs font-bold transition-all ${
                                isSelected
                                  ? 'bg-[#7C4DEF] text-white shadow-xs'
                                  : 'bg-[#F0EFEC] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] text-[#625F58] dark:text-[#B7AE9E] group-hover:text-[#171613] dark:group-hover:text-[#F4F0E8]'
                              }`}>
                                {isSelected ? 'Selected' : 'Select Plan'}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Coupon Code Section */}
                <div className="p-3.5 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#625F58] dark:text-[#B7AE9E] font-medium flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-[#7C4DEF]" />
                      <span>Have a Promo Coupon?</span>
                    </span>
                    {appliedCoupon && (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                        Coupon Applied: -${appliedCoupon.discount}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="Enter Coupon (e.g. SAVE20)"
                      disabled={couponLoading || !!appliedCoupon}
                      className="flex-1 bg-[#FFFFFF] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] rounded-xl px-3.5 py-2 text-xs text-[#171613] dark:text-[#F4F0E8] uppercase placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF] font-mono"
                    />
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedCoupon(null);
                          setCouponCode('');
                        }}
                        className="px-3.5 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-500/30 text-xs font-semibold hover:bg-rose-100 transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        disabled={couponLoading || !couponCode.trim()}
                        className="px-4 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#26241F] hover:bg-[#F0EFEC] dark:hover:bg-[#302D26] border border-[#E5DACE] dark:border-[#3B372F] text-[#171613] dark:text-[#F4F0E8] text-xs font-bold transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-xs"
                      >
                        {couponLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Apply</span>
                      </button>
                    )}
                  </div>

                  {couponError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1">{couponError}</p>
                  )}
                </div>

                {/* Payment Gateway Selector (If PhonePe active) */}
                {phonepeActive && (
                  <div className="space-y-2">
                    <label className="text-[11px] font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block">
                      Payment Gateway
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                      <label 
                        className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition-all ${
                          paymentGateway === 'phonepe'
                            ? 'bg-[#F0EFEC] dark:bg-[#302D26] border-[#7C4DEF]'
                            : 'bg-[#FFFFFF] dark:bg-[#211F1B] border-[#E5DACE] dark:border-[#3B372F] opacity-70'
                        }`}
                      >
                        <input
                          type="radio"
                          name="creditsPlanModalGateway"
                          checked={paymentGateway === 'phonepe'}
                          onChange={() => setPaymentGateway('phonepe')}
                          className="accent-[#7C4DEF]"
                        />
                        <div>
                          <span className="text-xs font-bold text-[#171613] dark:text-[#F4F0E8] block">PhonePe Gateway</span>
                          <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] block">UPI, GPay, Cards & Netbanking</span>
                        </div>
                      </label>

                      <label 
                        className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition-all ${
                          paymentGateway === 'instant'
                            ? 'bg-[#F0EFEC] dark:bg-[#302D26] border-[#7C4DEF]'
                            : 'bg-[#FFFFFF] dark:bg-[#211F1B] border-[#E5DACE] dark:border-[#3B372F] opacity-70'
                        }`}
                      >
                        <input
                          type="radio"
                          name="creditsPlanModalGateway"
                          checked={paymentGateway === 'instant'}
                          onChange={() => setPaymentGateway('instant')}
                          className="accent-[#7C4DEF]"
                        />
                        <div>
                          <span className="text-xs font-bold text-[#171613] dark:text-[#F4F0E8] block">Instant Checkout</span>
                          <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] block">Direct activation without external redirect</span>
                        </div>
                      </label>
                    </div>
                  </div>
                )}

                {/* Final Checkout Trigger Button */}
                <div className="pt-2 border-t border-[#E5DACE] dark:border-[#3B372F] space-y-3">
                  <button
                    type="button"
                    onClick={handleUpgradeCheckout}
                    disabled={checkoutLoading || !selectedPlan}
                    id="btn-confirm-upgrade-checkout"
                    className="w-full py-3.5 px-6 rounded-2xl bg-[#7C4DEF] hover:bg-[#6b3fe0] text-white font-extrabold text-sm transition-all shadow-md border border-[#C3B1FF]/30 flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99] disabled:opacity-50"
                  >
                    {checkoutLoading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Verifying & Upgrading Plan...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-4 h-4 fill-current text-amber-300" />
                        <span>
                          Upgrade to {selectedPlan?.name || 'Selected Plan'} (${currentPrice})
                        </span>
                      </>
                    )}
                  </button>

                  <p className="text-[11px] text-[#625F58] dark:text-[#A69D8D] text-center">
                    Instant activation. AI credits load immediately upon confirmation.
                  </p>
                </div>

                <div className="text-[11px] text-[#8A867D] text-center">
                  Member since {new Date(user.createdAt || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                </div>
              </div>
            )}

            {/* TAB 2: CREDIT USAGE & HISTORY LEDGER */}
            {activeTab === 'history' && (
              <div className="space-y-6 text-left">
                {/* Credit Overview Counters */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] shadow-xs space-y-1">
                    <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] uppercase font-mono tracking-wider block">
                      Remaining Credits
                    </span>
                    <div className="text-2xl font-black text-[#7C4DEF] font-mono flex items-center gap-2">
                      <Coins className="w-5 h-5 text-[#7C4DEF]" />
                      <span>{user.creditsRemaining ?? 2}</span>
                    </div>
                    <p className="text-[10px] text-[#8A867D]">Available for note creation</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] shadow-xs space-y-1">
                    <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] uppercase font-mono tracking-wider block">
                      Credits Consumed
                    </span>
                    <div className="text-2xl font-black text-[#171613] dark:text-[#F4F0E8] font-mono">
                      {user.creditsUsed || 0}
                    </div>
                    <p className="text-[10px] text-[#8A867D]">Lifetime AI generations</p>
                  </div>

                  <div className="p-4 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] shadow-xs space-y-1">
                    <span className="text-[10px] text-[#625F58] dark:text-[#A69D8D] uppercase font-mono tracking-wider block">
                      Current Tier
                    </span>
                    <div className="text-xl font-bold text-[#171613] dark:text-[#F4F0E8] flex items-center gap-1.5">
                      <Shield className="w-5 h-5 text-[#7C4DEF]" />
                      <span>{user.plan || 'Free'}</span>
                    </div>
                    <p className="text-[10px] text-[#8A867D]">Active subscription level</p>
                  </div>
                </div>

                {/* Filter and Search Bar */}
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[#8A867D] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      placeholder="Search generation transactions..."
                      className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] text-xs text-[#171613] dark:text-[#F4F0E8] placeholder:text-[#8A867D] dark:placeholder:text-[#A69D8D] focus:outline-none focus:border-[#7C4DEF]"
                    />
                  </div>

                  <div className="flex gap-1 overflow-x-auto no-scrollbar">
                    {(['all', 'notes', 'quiz', 'maps', 'flashcards'] as const).map((filterKey) => (
                      <button
                        key={filterKey}
                        type="button"
                        onClick={() => setHistoryFilter(filterKey)}
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                          historyFilter === filterKey
                            ? 'bg-[#7C4DEF] text-white shadow-xs'
                            : 'bg-[#F0EFEC] dark:bg-[#211F1B] text-[#625F58] dark:text-[#A69D8D] hover:text-[#171613] dark:hover:text-white'
                        }`}
                      >
                        {filterKey}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Ledger Records Table / List */}
                {historyLoading ? (
                  <div className="p-8 text-center text-[#625F58] dark:text-[#B7AE9E] text-xs flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#7C4DEF]" />
                    <span>Loading credit transactions...</span>
                  </div>
                ) : filteredHistory.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] text-center space-y-2">
                    <Coins className="w-8 h-8 text-[#8A867D] mx-auto opacity-70" />
                    <h5 className="text-xs font-bold text-[#171613] dark:text-[#F4F0E8]">No credit transactions found</h5>
                    <p className="text-[11px] text-[#625F58] dark:text-[#B7AE9E]">
                      {historySearch ? 'No activities matched your search criteria.' : 'Create notes, quizzes, or mind maps to see deduction entries here.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                    {filteredHistory.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-3.5 rounded-xl bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] flex items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-0.5 min-w-0">
                          <p className="font-semibold text-[#171613] dark:text-[#F4F0E8] truncate">
                            {rec.resource_title || rec.description || 'AI Generation'}
                          </p>
                          <div className="flex items-center gap-2 text-[10px] text-[#625F58] dark:text-[#A69D8D]">
                            <span className="uppercase font-mono font-medium">{rec.feature_type || 'Study Engine'}</span>
                            <span>•</span>
                            <span>{new Date(rec.created_at).toLocaleDateString()}</span>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <span className={`font-mono font-bold text-xs ${
                            rec.amount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-[#7C4DEF]'
                          }`}>
                            {rec.amount > 0 ? `+${rec.amount}` : rec.amount} credits
                          </span>
                          <span className="block text-[10px] text-[#8A867D] uppercase font-mono">
                            {rec.type || 'usage'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
