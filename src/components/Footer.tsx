import React from 'react';
import { BookOpen } from 'lucide-react';

interface FooterProps {
  onNavigate: (page: string) => void;
}

export default function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="border-t border-white/10 bg-[#0f0f0f] pb-12 pt-16 relative" id="main-footer">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        
        <div className="grid gap-8 md:grid-cols-4">
          
          {/* Brand col */}
          <div className="md:col-span-2 space-y-4 text-left">
            <div className="cursor-pointer flex items-center gap-2.5" onClick={() => onNavigate('home')}>
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-600 text-white font-semibold">
                <BookOpen className="h-4 w-4" />
              </div>
              <span className="font-sans text-lg font-semibold tracking-tight text-white">Elite<span className="text-purple-500">LearnX</span></span>
            </div>
            <p className="text-xs text-zinc-500 leading-relaxed max-w-sm">
              EliteLearnX helps students turn lectures into AI notes, quizzes, flashcards, mind maps, and shareable study pages.
            </p>
          </div>

          {/* Quick links */}
          <div className="text-left space-y-3">
            <h4 className="text-xs uppercase font-mono tracking-widest text-zinc-600 font-bold">Solutions</h4>
            <ul className="text-xs text-zinc-400 space-y-2">
              <li><button onClick={() => onNavigate('home')} className="hover:text-white cursor-pointer">Homepage Features</button></li>
              <li><button onClick={() => onNavigate('pricing')} className="gradient-hover hover:text-white cursor-pointer">Premium plans</button></li>
              <li><button onClick={() => onNavigate('about')} className="hover:text-white cursor-pointer">About our Vision</button></li>
            </ul>
          </div>

          {/* Legal and Support */}
          <div className="text-left space-y-3">
            <h4 className="text-xs uppercase font-mono tracking-widest text-zinc-600 font-bold">Legal Corporate</h4>
            <ul className="text-xs text-zinc-400 space-y-2">
              <li><button onClick={() => onNavigate('terms')} className="hover:text-white cursor-pointer">Terms & Conditions</button></li>
              <li><button onClick={() => onNavigate('privacy')} className="hover:text-white cursor-pointer">Privacy Protection</button></li>
              <li><button onClick={() => onNavigate('refund')} className="hover:text-white cursor-pointer">Refund Policies</button></li>
              <li><button onClick={() => onNavigate('contact')} className="hover:text-white cursor-pointer">Contact Support</button></li>
            </ul>
          </div>

        </div>

        {/* Corporate bottom */}
        <div className="mt-12 border-t border-white/10 pt-6 flex flex-col sm:flex-row justify-between items-center gap-4 text-[11px] text-zinc-500 font-mono">
          <span>© 2026 EliteLearnX AI Notes. All rights strictly reserved.</span>
          <span>Smarter studying yields higher final metrics.</span>
        </div>

      </div>
    </footer>
  );
}
