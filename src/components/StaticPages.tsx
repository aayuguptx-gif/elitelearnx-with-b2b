import React, { useState } from 'react';
import {
  Mail,
  ShieldCheck,
  BookOpen,
  FileText,
  ArrowRight,
  Loader2,
  RefreshCcw,
  Lock,
  Building2,
  Sparkles,
  CheckCircle2,
  Clock,
  Layers,
  Brain,
  PenTool,
  HelpCircle,
  MapPin,
  CreditCard,
  Scale,
  AlertCircle,
} from 'lucide-react';
import { CmsContent } from '../types';

interface StaticPagesProps {
  page: 'about' | 'contact' | 'terms' | 'privacy' | 'refund';
  cms: CmsContent;
  onNavigate: (page: string) => void;
}

const PageHero: React.FC<{
  icon: React.ReactNode;
  eyebrow: string;
  title: string;
  subtitle: string;
  updatedAt?: string;
}> = ({ icon, eyebrow, title, subtitle, updatedAt }) => (
  <div className="relative overflow-hidden rounded-3xl border border-[#E5DACE] dark:border-[#2A2926] bg-gradient-to-br from-[#FFFFFF] via-[#FCF8F5] to-[#F3ECFF] dark:from-[#1B1A17] dark:via-[#171613] dark:to-[#221A38] p-7 sm:p-10 shadow-xs">
    <div className="relative z-10 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#E5DACE] dark:border-[#342E4F] bg-[#FFFFFF]/90 dark:bg-[#241E38] px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7C4DEF] dark:text-[#C4B5FD]">
          {icon}
          <span>{eyebrow}</span>
        </span>
        {updatedAt && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F0EFEC] dark:bg-[#252420] px-3 py-1 text-[11px] font-mono font-medium text-[#625F58] dark:text-[#A19D95]">
            <Clock className="h-3 w-3 text-[#7C4DEF]" />
            {updatedAt}
          </span>
        )}
      </div>
      <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#171613] dark:text-white leading-tight">
        {title}
      </h1>
      <p className="max-w-2xl text-sm sm:text-base leading-relaxed text-[#625F58] dark:text-[#B4B0A8]">
        {subtitle}
      </p>
    </div>
  </div>
);

const PolicySectionCard: React.FC<{
  number: string;
  title: string;
  children: React.ReactNode;
}> = ({ number, title, children }) => (
  <section className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 sm:p-7 shadow-xs transition-colors">
    <div className="flex items-start gap-3.5">
      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#F3ECFF] dark:bg-[#2A1E4A] text-xs font-extrabold font-mono text-[#7C4DEF] dark:text-[#C4B5FD]">
        {number}
      </span>
      <div className="space-y-2.5 text-sm leading-relaxed text-[#46433D] dark:text-[#C9C5BD]">
        <h2 className="text-base sm:text-lg font-bold text-[#171613] dark:text-white">{title}</h2>
        {children}
      </div>
    </div>
  </section>
);

export default function StaticPages({ page, cms, onNavigate }: StaticPagesProps) {
  const brandName = cms.siteName || 'EliteLearnX';
  const supportEmail = cms.contactEmail || 'support@elitelearnx.com';
  const supportLocation = cms.contactAddress || 'India';

  // Support ticket state
  const [ticket, setTicket] = useState({ name: '', email: '', subject: '', message: '' });
  const [ticketStatus, setTicketStatus] = useState('');
  const [ticketSuccess, setTicketSuccess] = useState(false);
  const [sending, setSending] = useState(false);

  const handleSupportTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTicketStatus('');
    setTicketSuccess(false);
    setSending(true);

    try {
      const response = await fetch('/api/support/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ticket),
      });
      const data = await response.json();
      if (response.ok) {
        setTicketSuccess(true);
        setTicketStatus('Ticket submitted successfully. Our support team will respond via email within 12 working hours.');
        setTicket({ name: '', email: '', subject: '', message: '' });
      } else {
        setTicketSuccess(false);
        setTicketStatus(data.error || 'Failed to submit help message.');
      }
    } catch {
      setTicketSuccess(false);
      setTicketStatus('Unable to reach support server right now. Please email us directly.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14 text-left font-sans"
      id={`static-page-${page}`}
    >
      {page === 'privacy' && (
        <div className="space-y-6 animate-fade-in">
          <PageHero
            icon={<ShieldCheck className="h-3.5 w-3.5" />}
            eyebrow="Privacy & Data Protection"
            title="Privacy Policy"
            subtitle={`How ${brandName} collects, isolates, encrypts, and protects student study material, institute workspaces, and account credentials.`}
            updatedAt="Last Updated: December 2026"
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <Lock className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Encrypted At Rest</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Sensitive integration secrets and credentials are encrypted using AES-256-GCM and strong one-way hashing.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <Building2 className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Strict Tenant Isolation</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Each coaching institute, batch, student ledger, and attendance record is strictly scoped with role-based access control.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <Sparkles className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Private Study Assets</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Your uploaded PDFs, lecture notes, and transcripts are processed strictly to deliver your requested study material.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 text-sm leading-relaxed text-[#46433D] dark:text-[#C9C5BD] shadow-xs">
            {cms.privacyText ||
              `${brandName} respects your academic and personal privacy. This policy explains what data we collect, why we process it, and how students and educational institutes remain in complete control of their records.`}
          </div>

          <div className="space-y-4">
            <PolicySectionCard number="01" title="Information We Collect">
              <p>
                When you register or are onboarded by an institute, we collect only operational details such as your name, email address or login ID, encrypted authentication credentials, and optional parent/guardian contact information configured by your institute for attendance and exam alerts.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="02" title="Study Documents, Transcripts & Temporary Uploads">
              <p>
                Uploaded PDFs, office documents, audio files, and video URLs are processed solely to generate notes, flashcards, quizzes, and mind maps. Large files staged through private signed cloud storage are automatically deleted immediately after text extraction completes (or purged on an hourly cleanup schedule).
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="03" title="Payments & Third-Party Messaging Integrations">
              <p>
                Subscription and institute wallet transactions are processed via PCI-compliant payment gateways such as PhonePe; {brandName} does not store raw card numbers or UPI PINs. When institutes configure WhatsApp parent notifications, phone numbers and alerts are transmitted strictly for delivery of authorized institute updates.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="04" title="Cookies, Local Session Storage & Diagnostics">
              <p>
                We use essential session tokens and theme/portal preferences to keep you securely signed in. Error diagnostics capture anonymized stack traces and request IDs—sensitive headers, passwords, and API keys are automatically redacted before logging.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="05" title="Account Deletion, Data Access & Grievance Contact">
              <p>
                Students can permanently delete their account and associated data directly from Account Settings at any time. For data export, correction, or privacy inquiries, reach our privacy team at{' '}
                <a href={`mailto:${supportEmail}`} className="font-semibold text-[#7C4DEF] hover:underline">
                  {supportEmail}
                </a>{' '}
                or raise a request via our{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="font-semibold text-[#7C4DEF] hover:underline cursor-pointer"
                >
                  Contact Support
                </button>{' '}
                page.
              </p>
            </PolicySectionCard>
          </div>
        </div>
      )}

      {page === 'terms' && (
        <div className="space-y-6 animate-fade-in">
          <PageHero
            icon={<Scale className="h-3.5 w-3.5" />}
            eyebrow="Service Agreement"
            title="Terms & Conditions of Service"
            subtitle={`Clear rules governing individual student accounts, AI study generation, and B2B coaching institute workspaces on ${brandName}.`}
            updatedAt="Last Updated: December 2026"
          />

          <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 text-sm leading-relaxed text-[#46433D] dark:text-[#C9C5BD] shadow-xs">
            {cms.termsText ||
              `Welcome to ${brandName}. By accessing or using our AI study tools, B2B classroom portals, exam engines, or subscription plans, you agree to abide by these Terms & Conditions.`}
          </div>

          <div className="space-y-4">
            <PolicySectionCard number="01" title="Permitted Educational & Institutional Use">
              <p>
                Every study guide, handwritten note export, quiz set, flashcard deck, and mind map generated through {brandName} is licensed for personal educational study or authorized internal classroom instruction within a subscribed coaching institute.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="02" title="Accounts, Credentials & Tenant Isolation">
              <p>
                You are responsible for safeguarding your account password and access tokens. Institute Directors are responsible for managing authorized teachers, students, and parent notification consents within their tenant portal.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="03" title="Credits, Subscriptions & Institute Wallet Billing">
              <p>
                Feature usage consumes plan credits or prepaid institute wallet balances in accordance with displayed rates. Plan pricing, promotional coupons, and monthly active-seat thresholds may be updated with advance notice.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="04" title="Acceptable Use & Anti-Abuse Policy">
              <p>
                Automated scraping, credential brute-forcing, bypassing rate limits, uploading unlawful or copyrighted materials without rights, or redistributing generated content for commercial resale without written permission is strictly prohibited and may result in immediate account suspension.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="05" title="AI Output Accuracy & Availability">
              <p>
                AI-generated study summaries and explanations assist learning and revision; students should cross-verify critical exam formulas and syllabi against official textbooks. We strive for continuous uptime while performing routine security and infrastructure maintenance.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="06" title="Governing Law & Contact">
              <p>
                These Terms are governed by the applicable laws of India. Questions regarding licensing or compliance can be directed to{' '}
                <a href={`mailto:${supportEmail}`} className="font-semibold text-[#7C4DEF] hover:underline">
                  {supportEmail}
                </a>
                .
              </p>
            </PolicySectionCard>
          </div>
        </div>
      )}

      {page === 'refund' && (
        <div className="space-y-6 animate-fade-in">
          <PageHero
            icon={<RefreshCcw className="h-3.5 w-3.5" />}
            eyebrow="Billing & Cancellation"
            title="Refund & Cancellation Policy"
            subtitle={`Fair, transparent refund guidelines for ${brandName} individual plans, credit packs, and institute wallet recharges.`}
            updatedAt="Last Updated: December 2026"
          />

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Fair Eligibility Window</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Eligible refund requests submitted within our policy window are reviewed promptly by our billing desk.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <CreditCard className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Original Payment Mode</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Approved refunds are credited back to your originating UPI ID, bank account, or card within 3–5 business days.
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs">
              <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A2926] text-[#7C4DEF] dark:text-[#C4B5FD]">
                <Mail className="h-4 w-4" />
              </div>
              <h3 className="text-sm font-bold text-[#171613] dark:text-white">Fast Ticket Resolution</h3>
              <p className="mt-1 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                Duplicate charges or failed-credit transactions are prioritized and resolved within 12 working hours.
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 text-sm leading-relaxed text-[#46433D] dark:text-[#C9C5BD] shadow-xs">
            {cms.refundText ||
              `We stand behind the quality of ${brandName}. If an upgrade does not meet your study expectations or a payment was charged in error, we make requesting a refund simple and straightforward.`}
          </div>

          <div className="space-y-4">
            <PolicySectionCard number="01" title="Individual Plans & Credit Top-Ups">
              <p>
                If you face recurring technical errors or are unsatisfied with your upgrade, contact us within 7 to 14 days of purchase (depending on your active plan terms) with your registered email and transaction ID. Duplicate payments or debits where credits were not allocated are refunded in full.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="02" title="B2B Institute Wallet Recharges">
              <p>
                Unused prepaid institute wallet balances may be refunded or adjusted upon written request from the verified Institute Director email, subject to reconciliation of active student seat charges consumed during the billing cycle.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="03" title="Cancellation & Non-Refundable Cases">
              <p>
                Accounts terminated due to verified Terms violations, automated abuse, or excessive chargeback fraud are ineligible for refunds. Cancelling a renewal stops future charges immediately while retaining access until the end of the current paid period.
              </p>
            </PolicySectionCard>

            <PolicySectionCard number="04" title="How to Request a Refund">
              <p>
                Share your order or transaction ID via our{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('contact')}
                  className="font-semibold text-[#7C4DEF] hover:underline cursor-pointer"
                >
                  Support Ticket Desk
                </button>{' '}
                or email{' '}
                <a href={`mailto:${supportEmail}`} className="font-semibold text-[#7C4DEF] hover:underline">
                  {supportEmail}
                </a>
                . Once approved, payouts are processed to your original payment method in 3–5 business days.
              </p>
            </PolicySectionCard>
          </div>
        </div>
      )}

      {page === 'about' && (
        <div className="space-y-8 animate-fade-in">
          <PageHero
            icon={<Sparkles className="h-3.5 w-3.5" />}
            eyebrow="Our Mission & Platform"
            title={`Smarter Studying With ${brandName}`}
            subtitle="Transforming hours of video lectures, dense PDFs, and classroom recordings into clean, exam-ready learning workspaces for students and coaching institutes."
          />

          <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 sm:p-8 space-y-4 text-sm sm:text-base leading-relaxed text-[#46433D] dark:text-[#C9C5BD] shadow-xs">
            <p>
              {cms.aboutText ||
                `At ${brandName}, we believe students should spend their energy mastering concepts rather than spending hours manually transcribing videos and formatting notes. Our workspace automates the heavy lifting with structured clarity.`}
            </p>
            <blockquote className="border-l-4 border-[#7C4DEF] bg-[#FCF8F5] dark:bg-[#23202D] pl-4 pr-4 py-3 rounded-r-xl italic text-[#625F58] dark:text-[#B4B0A8]">
              "Translate complex video lectures and textbooks into clear visual study packages so learners spend less time transcribing and more time excelling."
            </blockquote>
          </div>

          <div className="space-y-4">
            <h2 className="text-lg font-extrabold text-[#171613] dark:text-white tracking-tight">
              Your Complete AI &amp; Institutional Learning Toolkit
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                {
                  icon: <BookOpen className="h-4.5 w-4.5" />,
                  title: 'Structured AI Notes',
                  desc: 'Clean definitions, formulas, and concept tables built directly from YouTube lectures, PDFs, Office docs, and audio.',
                },
                {
                  icon: <PenTool className="h-4.5 w-4.5" />,
                  title: 'AI Handwritten Replicas',
                  desc: 'Convert digital guides into crisp gel-pen handwritten pages designed for distraction-free revision and PDF export.',
                },
                {
                  icon: <HelpCircle className="h-4.5 w-4.5" />,
                  title: 'Interactive Quizzes',
                  desc: 'Practice with exam-grade MCQs, instant grading, and diagnostic weak-topic feedback.',
                },
                {
                  icon: <Layers className="h-4.5 w-4.5" />,
                  title: 'Active-Recall Flashcards',
                  desc: 'High-yield front-and-back flashcard decks generated from your notes for rapid spaced repetition.',
                },
                {
                  icon: <Brain className="h-4.5 w-4.5" />,
                  title: 'Visual Mind Maps',
                  desc: 'Explore chapter hierarchies and concept connections visually at a glance.',
                },
                {
                  icon: <Building2 className="h-4.5 w-4.5" />,
                  title: 'B2B Coaching Institute OS',
                  desc: 'Batch management, QR/face attendance, scheduled tests, parent WhatsApp alerts, and custom white-label portals.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs hover:border-[#7C4DEF]/50 transition-colors"
                >
                  <div className="mb-3 inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                    {item.icon}
                  </div>
                  <h3 className="text-sm font-bold text-[#171613] dark:text-white">{item.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#625F58] dark:text-[#A19D95]">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-xs">
            <div>
              <h3 className="text-base font-bold text-[#171613] dark:text-white">
                Onboarding an Institute or Need Custom Licenses?
              </h3>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-1">
                Talk to our team for coaching institute demos, B2B pricing, or support questions.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] px-5 py-2.5 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <span>Contact Our Team</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {page === 'contact' && (
        <div className="space-y-8 animate-fade-in">
          <PageHero
            icon={<Mail className="h-3.5 w-3.5" />}
            eyebrow="Support & Grievance Desk"
            title="Contact Our Team"
            subtitle="Questions about student accounts, billing refunds, WhatsApp parent alerts, or institute onboarding? Send us a message directly."
          />

          <div className="grid gap-6 lg:grid-cols-12 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs space-y-4">
                <div className="flex items-start gap-3">
                  <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#8A867D]">Support Email</p>
                    <a
                      href={`mailto:${supportEmail}`}
                      className="text-sm font-bold text-[#171613] dark:text-white hover:text-[#7C4DEF] break-all"
                    >
                      {supportEmail}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-3 pt-3 border-t border-[#F0EFEC] dark:border-[#2A2926]">
                  <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                    <Clock className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#8A867D]">Response SLA</p>
                    <p className="text-sm font-bold text-[#171613] dark:text-white">Under 12 Working Hours</p>
                    <p className="text-xs text-[#625F58] dark:text-[#A19D95] mt-0.5">
                      Priority handling for payment &amp; institute access tickets.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 pt-3 border-t border-[#F0EFEC] dark:border-[#2A2926]">
                  <div className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F3ECFF] dark:bg-[#2A1E4A] text-[#7C4DEF] dark:text-[#C4B5FD]">
                    <MapPin className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#8A867D]">Operations</p>
                    <p className="text-sm font-bold text-[#171613] dark:text-white">{supportLocation}</p>
                  </div>
                </div>
              </div>

              <div className="rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-5 shadow-xs space-y-2.5">
                <p className="text-xs font-bold text-[#171613] dark:text-white flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[#7C4DEF]" />
                  Quick Policy Links
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['privacy', 'terms', 'refund'] as const).map((target) => (
                    <button
                      key={target}
                      type="button"
                      onClick={() => onNavigate(target)}
                      className="rounded-lg border border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#252420] px-3 py-1.5 text-xs font-semibold text-[#625F58] dark:text-[#C9C5BD] hover:border-[#7C4DEF] hover:text-[#7C4DEF] transition-colors cursor-pointer capitalize"
                    >
                      {target === 'privacy' ? 'Privacy Policy' : target === 'terms' ? 'Terms' : 'Refund Policy'}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FFFFFF] dark:bg-[#1A1916] p-6 sm:p-8 shadow-xs">
              <h2 className="text-lg font-extrabold text-[#171613] dark:text-white mb-1">Submit Support Ticket</h2>
              <p className="text-xs text-[#625F58] dark:text-[#A19D95] mb-5">
                Fill out the form below and our team will reply to your email address.
              </p>

              <form onSubmit={handleSupportTicketSubmit} className="space-y-4 text-xs">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] block mb-1.5">
                      Your Name
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Aarav Sharma"
                      value={ticket.name}
                      onChange={(e) => setTicket({ ...ticket, name: e.target.value })}
                      className="w-full rounded-xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#121110] px-3.5 py-2.5 text-sm text-[#171613] dark:text-white placeholder-[#9C978E] focus:border-[#7C4DEF] focus:outline-none transition-colors"
                      required
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] block mb-1.5">
                      Email Address
                    </label>
                    <input
                      type="email"
                      placeholder="you@example.com"
                      value={ticket.email}
                      onChange={(e) => setTicket({ ...ticket, email: e.target.value })}
                      className="w-full rounded-xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#121110] px-3.5 py-2.5 text-sm text-[#171613] dark:text-white placeholder-[#9C978E] focus:border-[#7C4DEF] focus:outline-none transition-colors"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] block mb-1.5">
                    Subject
                  </label>
                  <input
                    type="text"
                    placeholder="Billing query, Institute demo, Account help..."
                    value={ticket.subject}
                    onChange={(e) => setTicket({ ...ticket, subject: e.target.value })}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#121110] px-3.5 py-2.5 text-sm text-[#171613] dark:text-white placeholder-[#9C978E] focus:border-[#7C4DEF] focus:outline-none transition-colors"
                    required
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-[#625F58] dark:text-[#A19D95] block mb-1.5">
                    Message
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Describe your question or include your order/transaction ID if applicable..."
                    value={ticket.message}
                    onChange={(e) => setTicket({ ...ticket, message: e.target.value })}
                    className="w-full rounded-xl border border-[#E5DACE] dark:border-[#2A2926] bg-[#FCF8F5] dark:bg-[#121110] p-3.5 text-sm text-[#171613] dark:text-white placeholder-[#9C978E] focus:border-[#7C4DEF] focus:outline-none transition-colors"
                    required
                  />
                </div>

                {ticketStatus && (
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-start gap-2 ${
                      ticketSuccess
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {ticketSuccess ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    )}
                    <span>{ticketStatus}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sending}
                  className="rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] px-6 py-3 text-xs font-bold text-white flex items-center gap-2 cursor-pointer disabled:opacity-50 shadow-xs transition-colors"
                  id="btn-support-submit"
                >
                  {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit Support Request'}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
