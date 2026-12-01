import React, { useState, useEffect } from 'react';
import { ArrowLeft, Coins, Check, Zap, Shield, Sparkles, CreditCard, ArrowRight } from 'lucide-react';
import { User, Plan } from '../types';
import { EliteCreditsIllustration } from './illustrations/EliteIllustrations';

interface CreditsPageProps {
  user: User;
  plans: Plan[];
  onBack: () => void;
  onSelectPlan?: (planId: string) => void;
}

export default function CreditsPage({ user, plans, onBack, onSelectPlan }: CreditsPageProps) {
  const isGuest = false;
  const creditsRemaining = user.creditsRemaining !== undefined ? user.creditsRemaining : (isGuest ? 2 : 10);
  const creditsUsed = user.creditsUsed || 0;
  const totalGranted = user.totalGranted || (creditsRemaining + creditsUsed);

  return (
    <div className="min-h-[calc(100vh-3.5rem)] bg-[#171613] text-[#F4F0E8] py-8 px-4 sm:px-6 lg:px-8 animate-fade-in text-left">
      <div className="max-w-4xl mx-auto space-y-8">
        
        {/* Header */}
        <div className="flex items-center gap-3 pb-4 border-b border-[#3B372F]">
          <button
            onClick={onBack}
            className="p-2 rounded-xl text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F] border border-transparent hover:border-[#E5DACE] dark:hover:border-[#3B372F] transition-all cursor-pointer"
            title="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#F4F0E8] font-sans">
              Credits & Study Allotment
            </h1>
            <p className="text-xs text-[#B7AE9E] mt-0.5">
              Monitor your AI note generation balance and upgrade options
            </p>
          </div>
        </div>

        {/* Balance Overview Card */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-5 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25)] flex items-center justify-between">
            <div className="space-y-1">
              <span className="text-[11px] font-mono text-[#B7AE9E] uppercase tracking-wider">Available Credits</span>
              <div className="text-3xl font-extrabold text-[#C3B1FF] font-mono flex items-center gap-2">
                <Coins className="h-6 w-6 text-[#A69D8D]" />
                <span>{creditsRemaining}</span>
              </div>
              <p className="text-[11px] text-[#A69D8D]">Ready for instant generation</p>
            </div>
            <EliteCreditsIllustration className="h-14 w-14 shrink-0 hidden sm:block opacity-90" />
          </div>

          <div className="p-5 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25)] space-y-1">
            <span className="text-[11px] font-mono text-[#B7AE9E] uppercase tracking-wider">Credits Consumed</span>
            <div className="text-3xl font-extrabold text-[#F4F0E8] font-mono">
              {creditsUsed}
            </div>
            <p className="text-[11px] text-[#A69D8D]">Total historical creations</p>
          </div>

          <div className="p-5 rounded-2xl bg-[#26241F] border border-[#3B372F] shadow-[0_4px_16px_rgba(0,0,0,0.25)] space-y-1">
            <span className="text-[11px] font-mono text-[#B7AE9E] uppercase tracking-wider">Current Tier</span>
            <div className="text-xl font-bold text-[#F4F0E8] flex items-center gap-2">
              <Shield className="h-5 w-5 text-[#C3B1FF]" />
              <span>{user.plan || 'Free'}</span>
            </div>
            <p className="text-[11px] text-[#A69D8D]">Standard generation pipeline</p>
          </div>
        </div>

        {/* Upgrade Plans Grid */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#F4F0E8]">Upgrade Study Allotment</h2>
            <span className="text-xs text-[#B7AE9E] font-light">Flexible plans for students</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {plans && plans.length > 0 ? (
              plans.map((plan) => {
                const isCurrent = user.plan?.toLowerCase() === plan.name?.toLowerCase();
                return (
                  <div
                    key={plan.id}
                    className={`p-6 rounded-2xl border flex flex-col justify-between transition-all ${
                      plan.popular 
                        ? 'bg-[#26241F] border-2 border-[#7C4DEF] shadow-[0_6px_24px_rgba(124,77,239,0.25)]' 
                        : 'bg-[#26241F] border-[#3B372F] hover:border-[#7C4DEF]/50 shadow-[0_4px_16px_rgba(0,0,0,0.25)]'
                    }`}
                  >
                    <div className="space-y-4">
                      {plan.popular && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#7C4DEF] text-white tracking-wider uppercase inline-block shadow-[0_2px_6px_rgba(124,77,239,0.3)]">
                          Most Popular
                        </span>
                      )}
                      <div>
                        <h3 className="text-base font-bold text-[#F4F0E8]">{plan.name}</h3>
                        <div className="mt-2 flex items-baseline gap-1">
                          <span className="text-2xl font-extrabold text-[#F4F0E8] font-mono">${plan.price}</span>
                          <span className="text-xs text-[#B7AE9E]">/{plan.interval}</span>
                        </div>
                      </div>

                      <ul className="space-y-2 text-xs text-[#B7AE9E] pt-2 border-t border-[#3B372F]">
                        {plan.features?.map((feat, idx) => (
                          <li key={idx} className="flex items-center gap-2">
                            <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-6">
                      <button
                        onClick={() => onSelectPlan && onSelectPlan(plan.id)}
                        disabled={isCurrent}
                        className={`w-full py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                          isCurrent
                            ? 'bg-[#211F1B] border border-[#3B372F] text-[#A69D8D] cursor-not-allowed'
                            : plan.popular
                            ? 'bg-[#7C4DEF] hover:bg-[#6a3ed6] text-white shadow-[0_2px_8px_rgba(124,77,239,0.3)]'
                            : 'bg-[#F0EFEC] dark:bg-[#211F1B] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] text-[#171613] dark:text-[#F4F0E8] border border-[#E5DACE] dark:border-[#3B372F]'
                        }`}
                      >
                        {isCurrent ? 'Current Plan' : 'Select Plan'}
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-3 p-6 rounded-2xl bg-[#26241F] border border-[#3B372F] text-center text-xs text-[#B7AE9E]">
                Plans are synchronized directly from server settings.
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
