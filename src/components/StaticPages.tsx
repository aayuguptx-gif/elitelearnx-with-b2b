import React, { useState } from 'react';
import { Mail, Shield, Book, Heart, HelpCircle, ArrowRight, Loader2, DollarSign } from 'lucide-react';
import { CmsContent } from '../types';

interface StaticPagesProps {
  page: 'about' | 'contact' | 'terms' | 'privacy' | 'refund';
  cms: CmsContent;
  onNavigate: (page: string) => void;
}

export default function StaticPages({ page, cms, onNavigate }: StaticPagesProps) {
  // Support ticket state
  const [ticket, setTicket] = useState({ name: '', email: '', subject: '', message: '' });
  const [ticketStatus, setTicketStatus] = useState('');
  const [sending, setSending] = useState(false);

  const handleSupportTicketSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTicketStatus('');
    setSending(true);

    try {
      const response = await fetch('/api/support/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ticket)
      });
      const data = await response.json();
      if (response.ok) {
        setTicketStatus('✓ Ticket raised. Our high-scoring study team will email you shortly.');
        setTicket({ name: '', email: '', subject: '', message: '' });
      } else {
        setTicketStatus(data.error || 'Failed to submit help message.');
      }
    } catch (err) {
      setTicketStatus('Failed to connect with Support server.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24 text-left text-zinc-300 font-sans" id={`static-page-${page}`}>
      
      {page === 'about' && (
        <div className="space-y-8 animate-fade-in">
          <div>
            <span className="text-xs uppercase font-mono tracking-widest text-purple-400">Our Vision</span>
            <h1 className="text-4xl font-extrabold text-white mt-2">Smarter Studying Workspace</h1>
            <p className="text-sm text-zinc-400 mt-2">EliteLearnX helps students study smarter by converting lectures into complete learning assets.</p>
          </div>

          <div className="prose prose-invert max-w-none text-zinc-300 space-y-6 leading-relaxed">
            <p>
              {cms.aboutText || "At EliteLearnX, we believe that reviewing hours of online videos is a highly inefficient way of learning. Important concepts, formulas, and diagrams are easily missed, and transcribing notes manually drains cognitive focus. We set out to build a complete workspace that handles it all."}
            </p>
            
            <p>
              Our complete AI Study Toolkit instantly processes YouTube learning videos into a coordinated suite of study guides. We utilize advanced models to turn spoken lectures into actionable visual and textual review material in seconds.
            </p>

            <blockquote className="border-l-4 border-purple-500 pl-4 py-1.5 italic text-zinc-400 bg-zinc-900/20 rounded">
               "Our mission is to translate complex video lectures into premium visual study packages so that you can spend less time transcribing and more time masterizing final exams."
            </blockquote>

            <h3 className="text-lg font-bold text-white pt-4">Your Complete AI Study Toolkit</h3>
            <div className="grid gap-6 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">📚 Notes for Understanding</h4>
                <p className="text-xs text-zinc-400 mt-1">Exhaustive definitions, bullet points, and concept tables constructed directly from your lecture video timeline.</p>
              </div>
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">✏️ Quizzes for Testing</h4>
                <p className="text-xs text-zinc-400 mt-1">Practice with AI-generated multiple-choice questions based on your study materials and get immediate feedback.</p>
              </div>
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">🗂️ Flashcards for Revision</h4>
                <p className="text-xs text-zinc-400 mt-1">Boost active recall and test-readiness with high-yield flashcard decks generated dynamically from your notes.</p>
              </div>
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">🧠 Mind Maps for Concept Clarity</h4>
                <p className="text-xs text-zinc-400 mt-1">Visualize chapters, connecting pathways, and overarching educational hierarchies at a glance.</p>
              </div>
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">🔗 Share Links for Collaboration</h4>
                <p className="text-xs text-zinc-400 mt-1">Generate a clean, high-speed public web page to share your notes and guides with friends or study groups.</p>
              </div>
              <div className="rounded-xl border border-zinc-900 p-5 bg-zinc-900/10">
                <h4 className="font-bold text-purple-400 text-sm">📝 AI Handwritten Notes</h4>
                <p className="text-xs text-zinc-400 mt-1">Convert digital study guides into gorgeous gel-pen styles on yellow lined paper for distraction-free revision or printable notes.</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {page === 'contact' && (
        <div className="grid gap-12 lg:grid-cols-12 animate-fade-in">
          
          <div className="lg:col-span-4 space-y-6">
            <div>
              <span className="text-xs uppercase font-mono tracking-widest text-purple-400">Support channels</span>
              <h1 className="text-4xl font-extrabold text-white mt-1">Reach Our Team</h1>
              <p className="text-xs text-zinc-500 mt-2 leading-relaxed">
                Have custom inquiries regarding classroom licenses, or corporate API integrations? Fill our helpticket.
              </p>
            </div>

            <div className="space-y-4 pt-6 text-xs fono-mono text-zinc-400">
              <div className="flex items-center gap-2.5">
                <Mail className="h-4.5 w-4.5 text-purple-400" />
                <span>Email: {cms.contactEmail || "support@elitelearnx-notes.ai"}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Shield className="h-4.5 w-4.5 text-purple-400" />
                <span>Response SLA: &lt; 12 Working Hours</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-zinc-900 bg-zinc-900/10 p-6 sm:p-8">
            <h3 className="text-lg font-bold text-white mb-4">Submit Help Ticket</h3>
            
            <form onSubmit={handleSupportTicketSubmit} className="space-y-4 text-xs">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Your Name</label>
                  <input 
                    type="text" 
                    value={ticket.name}
                    onChange={(e) => setTicket({ ...ticket, name: e.target.value })}
                    className="w-full rounded-lg border border-zinc-805 bg-zinc-950 px-3.5 py-2.5 text-zinc-200 focus:border-purple-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Email Address</label>
                  <input 
                    type="email" 
                    value={ticket.email}
                    onChange={(e) => setTicket({ ...ticket, email: e.target.value })}
                    className="w-full rounded-lg border border-zinc-805 bg-zinc-950 px-3.5 py-2.5 text-zinc-200 focus:border-purple-500 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Subject Topic</label>
                <input 
                  type="text" 
                  value={ticket.subject}
                  onChange={(e) => setTicket({ ...ticket, subject: e.target.value })}
                  className="w-full rounded-lg border border-zinc-805 bg-zinc-950 px-3.5 py-2.5 text-zinc-200 focus:border-purple-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="text-[10px] font-mono text-zinc-500 uppercase block mb-1">Ticket Message Body</label>
                <textarea 
                  rows={4}
                  value={ticket.message}
                  onChange={(e) => setTicket({ ...ticket, message: e.target.value })}
                  className="w-full rounded-lg border border-zinc-805 bg-zinc-950 p-3 text-zinc-200 focus:border-purple-500 focus:outline-none"
                  required
                />
              </div>

              {ticketStatus && (
                <p className={`text-xs font-semibold ${ticketStatus.startsWith('✓') ? 'text-green-400' : 'text-rose-400'}`}>
                  {ticketStatus}
                </p>
              )}

              <button 
                type="submit" 
                disabled={sending}
                className="rounded-lg bg-purple-600 hover:bg-purple-500 px-6 py-2.5 text-xs font-bold text-white flex items-center gap-2 cursor-pointer disabled:bg-zinc-800"
                id="btn-support-submit"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Raise Secure Ticket'}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>

        </div>
      )}

      {page === 'terms' && (
        <div className="space-y-6 animate-fade-in text-xs sm:text-sm">
          <h1 className="text-4xl font-extrabold text-white">Terms & Conditions of Service</h1>
          <p className="text-zinc-500 font-mono text-xs">Last Updated: June 2026</p>
          
          <div className="prose prose-invert max-w-none text-zinc-300 space-y-4 leading-relaxed">
            <p>
              {cms.termsText || "Welcome to EliteLearnX AI Notes. By accessing our platform tools, APIs, transcribers and subscription codes, you agree to respect and implement our service frameworks fully. We reserve rights to monitor usage limits relative to your plan capacities."}
            </p>
            <h3 className="text-base font-bold text-white mt-6">1. Usage Rights & Licenses</h3>
            <p>
              Every study note, notebook replication, scanned PDF, MCQ bank, or custom diagram synthesized inside our server is granted under a personal educational use license. Direct secondary commercial resale of content generated via our platforms remains strictly prohibited unless pre-authorized.
            </p>
            <h3 className="text-base font-bold text-white">2. Abuse Prevention Policies</h3>
            <p>
              You are forbid from executing visual bots, automation crawlers, or high-volume scripts targeting our YouTube extractors or Gemini processors. Overloading the backend triggers automatic IP-range blocks.
            </p>
          </div>
        </div>
      )}

      {page === 'privacy' && (
        <div className="space-y-6 animate-fade-in">
          <h1 className="text-4xl font-extrabold text-white">Privacy Protection Frameworks</h1>
          <p className="text-zinc-500 font-mono text-xs">Last Updated: June 2026</p>

          <div className="prose prose-invert max-w-none text-zinc-300 space-y-4 leading-relaxed">
            <p>
              {cms.privacyText || "Your study session details, saved note outputs, and target education urls remain fully private to your user account. We employ high-grade bank-level hashing protocols to store login tokens."}
            </p>
            <h3 className="text-base font-bold text-white mt-6">1. Transcripts Datasets Handling</h3>
            <p>
              YouTube transcripts and materials processed via EliteLearnX are strictly processed in transient servers. No training cycles or fine-tuning datasets are ever fed into third-party AI models without explicit opt-ins.
            </p>
            <h3 className="text-base font-bold text-white">2. Cookies and Trackers</h3>
            <p>
              We only deploy operational session identifiers (necessary to manage token authorizations). We do not coordinate with external profiling tracking engines. Your study logs are secure!
            </p>
          </div>
        </div>
      )}

      {page === 'refund' && (
        <div className="space-y-6 animate-fade-in">
          <h1 className="text-4xl font-extrabold text-white flex items-center gap-2">
            <DollarSign className="h-8 w-8 text-purple-400" />
            14-Day Refund & Satisfaction Policies
          </h1>
          <p className="text-zinc-500 font-mono text-xs">Last Updated: June 2026</p>

          <div className="prose prose-invert max-w-none text-zinc-300 space-y-4 leading-relaxed">
            <p>
              {cms.refundText || "We stand behind our ultra-realistic handwritten replica quality. If you find the study notes synthesized do not match your finals standards, simply message us within 14 days of upgrade for a 100% money back return."}
            </p>
            <h3 className="text-base font-bold text-white mt-6">Disputes and Claims Routing</h3>
            <p>
              To process your satisfaction cancellation request, raise a direct ticket via our <button onClick={() => onNavigate('contact')} className="text-purple-400 hover:underline">Support Desk</button> or email our support nodes. Payouts are directly dispatched back to your originating card or UPI within 3 business days.
            </p>
          </div>
        </div>
      )}

    </div>
  );
}
