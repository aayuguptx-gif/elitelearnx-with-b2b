import React, { useState, useEffect, useRef } from 'react';
import { 
  BookOpen, Mic, MicOff, CheckCircle, CheckCircle2, FileText, ArrowLeft, ArrowUpRight, 
  RotateCcw, Sparkles, TrendingUp, AlertTriangle, HelpCircle, 
  ChevronRight, Award, Flame, Calendar, BookOpenCheck, Printer, History, ClipboardCheck, Play, ArrowRight, ThumbsUp, Brain, Zap,
  Trophy, AlertCircle, XCircle, Key, Target,
  GraduationCap, Activity, CheckCheck, BarChart2, CalendarDays, Search, Lightbulb, Compass, ShieldAlert, BadgeCheck
} from 'lucide-react';
import { Note, SummaryAudit } from '../types';
import { MathText } from '../utils/mathRenderer';

interface SummaryAuditorViewProps {
  note: Note;
  onBack: () => void;
  onSelectPractice: (practice: string) => void;
}

export default function SummaryAuditorView({ note, onBack, onSelectPractice }: SummaryAuditorViewProps) {
  const [summaryText, setSummaryText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [inputMethod, setInputMethod] = useState<'text' | 'voice'>('text');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  
  // Audits and History
  const [audits, setAudits] = useState<SummaryAudit[]>([]);
  const [selectedAudit, setSelectedAudit] = useState<SummaryAudit | null>(null);
  const [activeTab, setActiveTab] = useState<'mastered' | 'missing' | 'misconceptions' | 'remediation'>('mastered');
  
  // Audio Speech Recognition Ref
  const recognitionRef = useRef<any>(null);
  const voiceBaseSummaryRef = useRef<string>('');
  const voiceFinalSummaryRef = useRef<string>('');

  useEffect(() => {
    setSelectedAudit(null);
    setAudits([]);
    setSummaryText('');
    setErrorMessage('');
    console.log(`[SUMMARY AUDIT START]\nnoteId=${note.id}\nnoteTitle=${note.title}`);
    fetchAudits();
  }, [note.id]);

  const fetchAudits = async () => {
    try {
      const response = await fetch(`/api/summary-audits/list?noteId=${note.id}`, {
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });
      if (response.ok) {
        const data = await response.json();
        setAudits(data.audits || []);
        if (data.audits && data.audits.length > 0) {
          setSelectedAudit(data.audits[0]);
        }
      }
    } catch (err) {
      console.error("Failed to load summary audits", err);
    }
  };

  const handleStartAnalysis = async () => {
    if (!summaryText.trim()) {
      setErrorMessage("Please write some summary notes or record your voice before submitting.");
      return;
    }

    setIsAnalyzing(true);
    setErrorMessage('');
    const idempotencyKey = "audit-key-" + Math.random().toString(36).substring(2) + "-" + Date.now();
    console.log(`[SUMMARY AUDIT ANALYZE]\nnoteId=${note.id}\nsource=note`);
    try {
      const response = await fetch('/api/summary-audits/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          noteId: note.id,
          noteTitle: note.title,
          noteText: note.notesText,
          summaryText,
          inputMethod,
          idempotencyKey
        })
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success && data.audit) {
          // Prepend new audit to the history
          setAudits(prev => [data.audit, ...prev]);
          setSelectedAudit(data.audit);
          setSummaryText('');
          // Refresh user credits in header & notify Weak Points views to refresh
          window.dispatchEvent(new CustomEvent('sync-credits'));
          window.dispatchEvent(new CustomEvent('weak_topics_updated'));
        } else {
          setErrorMessage(data.error || "Failed to analyze summary.");
        }
      } else {
        const errData = await response.json();
        setErrorMessage(errData.error || "Failed to run AI Learning Audit.");
      }
    } catch (err) {
      setErrorMessage("Connection challenge with AI servers. Please check your network.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Browser voice recording logic using Speech Recognition API
  const handleToggleVoice = () => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      alert("Speech Recognition is not supported in this browser. Please try on Google Chrome or Microsoft Edge.");
      return;
    }

    if (isRecording) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
      setIsRecording(false);
      const committed = [voiceBaseSummaryRef.current, voiceFinalSummaryRef.current].filter(Boolean).join(' ').trim();
      voiceBaseSummaryRef.current = committed;
      voiceFinalSummaryRef.current = '';
      setSummaryText(committed);
    } else {
      setInputMethod('voice');
      setIsRecording(true);
      setErrorMessage('');
      
      voiceBaseSummaryRef.current = summaryText.trim();
      voiceFinalSummaryRef.current = '';

      const recognition = new SpeechRecognition();
      recognitionRef.current = recognition;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = note.language === 'Hindi' ? 'hi-IN' : note.language === 'Hinglish' ? 'hi-IN' : 'en-US';

      recognition.onresult = (event: any) => {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = 0; i < event.results.length; ++i) {
          const item = event.results[i];
          if (item.isFinal) {
            finalTranscript += item[0].transcript + ' ';
          } else {
            interimTranscript += item[0].transcript;
          }
        }
        voiceFinalSummaryRef.current = finalTranscript.trim();
        const parts: string[] = [];
        if (voiceBaseSummaryRef.current) parts.push(voiceBaseSummaryRef.current);
        if (voiceFinalSummaryRef.current) parts.push(voiceFinalSummaryRef.current);
        if (interimTranscript.trim()) parts.push(interimTranscript.trim());
        setSummaryText(parts.join(' ').replace(/\s+/g, ' ').trim());
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error", event.error);
        if (event.error !== 'no-speech') {
          setIsRecording(false);
        }
      };

      recognition.onend = () => {
        setIsRecording(false);
        const committed = [voiceBaseSummaryRef.current, voiceFinalSummaryRef.current].filter(Boolean).join(' ').trim();
        voiceBaseSummaryRef.current = committed;
        voiceFinalSummaryRef.current = '';
        setSummaryText(committed);
      };

      try {
        recognition.start();
      } catch (err) {
        console.error("Failed to start speech recognition", err);
        setIsRecording(false);
      }
    }
  };

  const handlePrintAuditReport = () => {
    if (!selectedAudit) return;
    
    // Create print iframe or print window containing the audit report nicely formatted
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert("Please allow popups to download/print the premium PDF report.");
      return;
    }

    const swotColors = {
      strengths: 'border-left: 8px solid #10b981; background: #f0fdf4;',
      weaknesses: 'border-left: 8px solid #f59e0b; background: #fffbeb;',
      opportunities: 'border-left: 8px solid #3b82f6; background: #eff6ff;',
      threats: 'border-left: 8px solid #ef4444; background: #fef2f2;'
    };

    const masteredRows = selectedAudit.masteredConcepts.map(c => `
      <div style="margin-bottom: 12px; padding: 12px; border: 1px solid #e4e4e7; border-radius: 8px;">
        <div style="display: flex; justify-content: space-between; font-weight: bold; color: #1f2937;">
          <span>${c.concept}</span>
          <span style="color: #10b981; font-size: 11px; background: #ecfdf5; padding: 2px 6px; border-radius: 4px;">Confidence: ${c.confidence}%</span>
        </div>
        <p style="margin: 6px 0 0 0; font-size: 13px; color: #4b5563;">${c.explanation}</p>
      </div>
    `).join('');

    const missingRows = selectedAudit.missingConcepts.map(c => `
      <div style="margin-bottom: 12px; padding: 12px; border: 1px solid #e4e4e7; border-radius: 8px; border-left: 4px solid #f59e0b;">
        <div style="display: flex; justify-content: space-between; font-weight: bold; color: #1f2937;">
          <span>${c.topic}</span>
          <span style="font-size: 11px; background: #fef3c7; color: #d97706; padding: 2px 6px; border-radius: 4px;">Importance: ${c.importance}</span>
        </div>
        <p style="margin: 6px 0 0 0; font-size: 13px; color: #4b5563;">${c.description || 'Missing topic from study guides.'}</p>
      </div>
    `).join('');

    const misconceptionRows = selectedAudit.misconceptions.map(c => `
      <div style="margin-bottom: 12px; padding: 12px; border: 1px solid #fca5a5; border-radius: 8px; background: #fef2f2;">
        <div style="font-weight: bold; color: #b91c1c; margin-bottom: 4px;">[Misconception] ${c.incorrectExplanation}</div>
        <div style="font-size: 13px; color: #374151; margin-bottom: 4px;"><strong>Why incorrect:</strong> ${c.whyIncorrect}</div>
        <div style="font-size: 13px; color: #15803d; font-weight: 500;"><strong>Correct Fact:</strong> ${c.correctExplanation}</div>
      </div>
    `).join('');

    const remediationRows = selectedAudit.remediationExplanations.map(c => `
      <div style="margin-bottom: 12px; padding: 12px; border: 1px solid #ddd; border-radius: 8px; background: #fbfbfb;">
        <div style="font-weight: bold; color: #6d28d9; margin-bottom: 4px;">[Remediation] ${c.topic}</div>
        <p style="margin: 0; font-size: 13px; color: #4b5563; line-height: 1.5;">${c.explanation}</p>
      </div>
    `).join('');

    const revisionPlanItems = `
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px;">
        <div style="padding: 10px; background: #f3f4f6; border-radius: 8px;">
          <strong style="color: #4b5563; font-size: 12px;">TODAY (Immediate Review)</strong>
          <ul style="margin: 5px 0 0 0; padding-left: 20px; font-size: 13px;">
            ${(selectedAudit.revisionPlan?.today || []).map(t => `<li>${t}</li>`).join('') || '<li>No immediate items</li>'}
          </ul>
        </div>
        <div style="padding: 10px; background: #f3f4f6; border-radius: 8px;">
          <strong style="color: #4b5563; font-size: 12px;">TOMORROW (Recall Check)</strong>
          <ul style="margin: 5px 0 0 0; padding-left: 20px; font-size: 13px;">
            ${(selectedAudit.revisionPlan?.tomorrow || []).map(t => `<li>${t}</li>`).join('') || '<li>No items</li>'}
          </ul>
        </div>
        <div style="padding: 10px; background: #f3f4f6; border-radius: 8px;">
          <strong style="color: #4b5563; font-size: 12px;">AFTER 3 DAYS (Spaced Repetition)</strong>
          <ul style="margin: 5px 0 0 0; padding-left: 20px; font-size: 13px;">
            ${(selectedAudit.revisionPlan?.after3Days || []).map(t => `<li>${t}</li>`).join('') || '<li>No items</li>'}
          </ul>
        </div>
        <div style="padding: 10px; background: #f3f4f6; border-radius: 8px;">
          <strong style="color: #4b5563; font-size: 12px;">AFTER 7 DAYS (Long-term Retention)</strong>
          <ul style="margin: 5px 0 0 0; padding-left: 20px; font-size: 13px;">
            ${(selectedAudit.revisionPlan?.after7Days || []).map(t => `<li>${t}</li>`).join('') || '<li>No items</li>'}
          </ul>
        </div>
      </div>
    `;

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>EliteLearnX AI Summary Audit Report - ${note.title}</title>
        <style>
          body {
            font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
            color: #333;
            margin: 0;
            padding: 40px;
            background: #fff;
          }
          .header-container {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 3px solid #6d28d9;
            padding-bottom: 20px;
            margin-bottom: 30px;
          }
          .logo {
            font-size: 24px;
            font-weight: 800;
            color: #6d28d9;
          }
          .title-area h1 {
            margin: 0;
            font-size: 20px;
            color: #111827;
          }
          .title-area p {
            margin: 5px 0 0 0;
            font-size: 12px;
            color: #6b7280;
          }
          .score-grid {
            display: grid;
            grid-template-columns: repeat(6, 1fr);
            gap: 15px;
            margin-bottom: 30px;
          }
          .score-card {
            border: 1px solid #e4e4e7;
            border-radius: 12px;
            padding: 15px;
            text-align: center;
            background: #fbfbfb;
          }
          .score-card.primary {
            background: #f5f3ff;
            border-color: #ddd6fe;
          }
          .score-val {
            font-size: 28px;
            font-weight: 800;
            margin-top: 5px;
          }
          .score-label {
            font-size: 10px;
            text-transform: uppercase;
            font-weight: bold;
            color: #6b7280;
            letter-spacing: 0.5px;
          }
          .swot-grid {
            display: grid;
            grid-template-columns: repeat(2, 1fr);
            gap: 20px;
            margin-bottom: 35px;
          }
          .swot-box {
            border: 1px solid #e4e4e7;
            border-radius: 12px;
            padding: 15px;
          }
          .swot-title {
            font-size: 13px;
            font-weight: 800;
            margin-bottom: 10px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .swot-box ul {
            margin: 0;
            padding-left: 20px;
            font-size: 13px;
            line-height: 1.6;
            color: #374151;
          }
          .section-title {
            font-size: 15px;
            font-weight: 800;
            color: #111827;
            border-bottom: 1px solid #e4e4e7;
            padding-bottom: 8px;
            margin-top: 30px;
            margin-bottom: 15px;
            text-transform: uppercase;
          }
          @media print {
            body { padding: 0; }
            .no-print { display: none; }
          }
        </style>
      </head>
      <body>
        <div style="max-width: 900px; margin: 0 auto;">
          <div class="header-container">
            <div class="title-area">
              <span class="logo">EliteLearnX</span>
              <h1>AI Active Summary Audit Report</h1>
              <p>Evaluating Student Understanding • Original Note: <strong>${note.title}</strong></p>
            </div>
            <div style="text-align: right;" class="no-print">
              <button onclick="window.print()" style="background: #6d28d9; color: #fff; padding: 10px 20px; font-weight: bold; border-radius: 8px; border: none; cursor: pointer; box-shadow: 0 4px 6px rgba(109, 40, 217, 0.2);">Save / Print PDF Report</button>
            </div>
          </div>

          <div class="score-grid">
            <div class="score-card primary">
              <div class="score-label" style="color: #6d28d9;">Overall Score</div>
              <div class="score-val" style="color: #6d28d9;">${selectedAudit.overallScore}%</div>
            </div>
            <div class="score-card">
              <div class="score-label">Accuracy</div>
              <div class="score-val">${selectedAudit.conceptAccuracy}%</div>
            </div>
            <div class="score-card">
              <div class="score-label">Coverage</div>
              <div class="score-val">${selectedAudit.coverage}%</div>
            </div>
            <div class="score-card">
              <div class="score-label">Recall</div>
              <div class="score-val">${selectedAudit.memoryRecall}%</div>
            </div>
            <div class="score-card">
              <div class="score-label">Explanation</div>
              <div class="score-val">${selectedAudit.explanationQuality}%</div>
            </div>
            <div class="score-card">
              <div class="score-label">Terminology</div>
              <div class="score-val">${selectedAudit.terminologyUsage}%</div>
            </div>
          </div>

          <div style="margin-bottom: 25px; font-size: 13px; color: #4b5563; padding: 12px; background: #f9fafb; border-radius: 8px; border-left: 4px solid #6d28d9;">
            <strong>Exam Readiness:</strong> <span style="font-weight: bold; color: #111827;">${selectedAudit.examReadiness}</span> &nbsp;&nbsp;|&nbsp;&nbsp; 
            <strong>Memory Retention:</strong> <span style="font-weight: bold; color: #111827;">${selectedAudit.memoryRetention}</span>
          </div>

          <div class="section-title">SWOT Learning Analysis</div>
          <div class="swot-grid">
            <div class="swot-box" style="${swotColors.strengths}">
              <div class="swot-title" style="color: #10b981;">Strengths (S)</div>
              <ul>
                ${selectedAudit.strengths.map(s => `<li>${s}</li>`).join('') || '<li>No clear strengths identified</li>'}
              </ul>
            </div>
            <div class="swot-box" style="${swotColors.weaknesses}">
              <div class="swot-title" style="color: #d97706;">Weaknesses (W)</div>
              <ul>
                ${selectedAudit.weaknesses.map(s => `<li>${s}</li>`).join('') || '<li>No clear weaknesses identified</li>'}
              </ul>
            </div>
            <div class="swot-box" style="${swotColors.opportunities}">
              <div class="swot-title" style="color: #2563eb;">Opportunities (O)</div>
              <ul>
                ${selectedAudit.opportunities.map(s => `<li>${s}</li>`).join('') || '<li>No clear opportunities identified</li>'}
              </ul>
            </div>
            <div class="swot-box" style="${swotColors.threats}">
              <div class="swot-title" style="color: #dc2626;">Threats (T)</div>
              <ul>
                ${selectedAudit.threats.map(s => `<li>${s}</li>`).join('') || '<li>No clear threats identified</li>'}
              </ul>
            </div>
          </div>

          <div class="section-title">Concept Mastery & Analysis</div>
          <div style="margin-bottom: 30px;">
            <h3>Mastered Concepts</h3>
            ${masteredRows || '<p style="font-size: 13px; color: #6b7280;">No concepts marked as fully mastered.</p>'}
          </div>

          ${missingRows ? `
          <div style="margin-bottom: 30px;">
            <h3>Missing Concepts & Gaps</h3>
            ${missingRows}
          </div>` : ''}

          ${misconceptionRows ? `
          <div style="margin-bottom: 30px;">
            <h3>Misconceptions Corrected</h3>
            ${misconceptionRows}
          </div>` : ''}

          <div class="section-title">Immediate Spaced Revision Plan</div>
          <div style="margin-bottom: 30px;">
            ${revisionPlanItems}
          </div>

          ${remediationRows ? `
          <div class="section-title">Instant Remediation Tutor</div>
          <div style="margin-bottom: 35px;">
            ${remediationRows}
          </div>` : ''}

          <div style="margin-top: 50px; border-top: 1px solid #e4e4e7; padding-top: 15px; text-align: center; font-size: 11px; color: #9ca3af;">
            EliteLearnX Study Auditor Module. Persistent Code: ${selectedAudit.id} • Printed on ${new Date().toLocaleDateString()}
          </div>
        </div>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="space-y-6 text-left max-w-5xl mx-auto" id="summary-auditor-root">
      
      {/* Header section */}
      <div className="flex items-center justify-end border-b border-[#E2DDD3] dark:border-[#333333] pb-4">
        <div style={{ color: '#000000' }} className="flex items-center gap-1.5 bg-[#FAF8F5] dark:bg-[#222222] text-[#000000] px-3.5 py-1.5 rounded-full text-xs border border-[#E2DDD3] dark:border-[#333333] font-bold shadow-sm">
          <Sparkles style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-3.5 w-3.5" />
          Active Learning Auditor Mode
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Side: Audit Entry Panel & History */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 sm:p-6 space-y-4 shadow-sm">
            <div>
              <h3 className="text-base font-extrabold text-[#1C1917] dark:text-white flex items-center gap-2">
                <BookOpenCheck style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-5 w-5" />
                Voice & Free-Form Summary Audit
              </h3>
              <p className="text-xs text-[#6B635B] dark:text-[#A8A29E] mt-1">
                Explain what you learned from this note. AI will analyze your mastery and discover conceptual gaps.
              </p>
            </div>

            <div className="flex items-center gap-2 border-b border-[#E2DDD3] dark:border-[#333333] pb-3">
              <button
                onClick={() => setInputMethod('text')}
                className={`px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer min-h-[44px] inline-flex items-center justify-center ${
                  inputMethod === 'text' 
                    ? 'bg-[#F0EFEC] text-[#171613] border border-[#7C4DEF]/30 shadow-xs dark:bg-[#222222] dark:text-white dark:border-[#7C4DEF]/50' 
                    : 'text-[#6B635B] hover:bg-[#F0EFEC] hover:text-[#171613] active:bg-[#F0EFEC] dark:text-[#A8A29E] dark:hover:bg-[#2A2A2A] dark:hover:text-white dark:active:bg-[#2A2A2A]'
                }`}
              >
                 Write Summary
              </button>
              <button
                onClick={() => setInputMethod('voice')}
                className={`px-3.5 py-2.5 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1 min-h-[44px] ${
                  inputMethod === 'voice' 
                    ? 'bg-[#F0EFEC] text-[#171613] border border-[#7C4DEF]/30 shadow-xs dark:bg-[#222222] dark:text-white dark:border-[#7C4DEF]/50' 
                    : 'text-[#6B635B] hover:bg-[#F0EFEC] hover:text-[#171613] active:bg-[#F0EFEC] dark:text-[#A8A29E] dark:hover:bg-[#2A2A2A] dark:hover:text-white dark:active:bg-[#2A2A2A]'
                }`}
              >
                 Speak aloud
              </button>
            </div>

            {inputMethod === 'voice' && (
              <div 
                className="flex items-center justify-between p-3 rounded-2xl bg-[#F0EFEC] dark:bg-[#222222] border border-[#E5DACE] dark:border-[#333333] text-left"
              >
                <div className="space-y-0.5">
                  <span className="text-xs font-bold text-[#171613] dark:text-white">Explain via Mic</span>
                  <p className="text-[10px] text-[#625F58] dark:text-[#A8A29E]">Browser Speech-to-Text active recall</p>
                </div>
                <button
                  onClick={handleToggleVoice}
                  style={!isRecording ? { backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' } : {}}
                  className={`rounded-full p-3 min-w-[44px] min-h-[44px] flex items-center justify-center transition-all cursor-pointer ${isRecording ? 'bg-red-500 hover:bg-red-600 animate-pulse text-white' : 'hover:opacity-90 shadow'}`}
                >
                  {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-[10px] font-mono font-bold text-[#6B635B] dark:text-[#A8A29E] uppercase">Your Summary Explanations</label>
              <textarea
                value={summaryText}
                onChange={(e) => setSummaryText(e.target.value)}
                placeholder={inputMethod === 'voice' ? "Speak to start transcribing or type your notes here..." : "Explain the core concepts, mechanisms, and key lessons from this study material in your own words..."}
                className="w-full min-h-[180px] text-sm bg-white dark:bg-[#222222] border border-[#DCD6CA] dark:border-[#333333] rounded-2xl p-4 text-[#1C1917] dark:text-white focus:outline-none focus:border-[#7C4DEF] placeholder-[#A69D8D] dark:placeholder-[#78716C] leading-relaxed resize-none shadow-inner"
              />
            </div>

            {errorMessage && (
              <div 
                style={{ backgroundColor: '#292929' }}
                className="flex gap-2 items-start border border-[#3B372F] rounded-2xl p-3 text-xs text-red-400"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-red-400" />
                <span>{errorMessage}</span>
              </div>
            )}

            <button
              onClick={handleStartAnalysis}
              disabled={isAnalyzing || !summaryText.trim()}
              style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
              className="w-full rounded-2xl hover:opacity-90 disabled:opacity-45 disabled:text-[#A69D8D] py-3.5 font-bold text-sm min-h-[44px] transition-all cursor-pointer flex items-center justify-center gap-1.5 shadow-md active:scale-[0.98]"
            >
              {isAnalyzing ? (
                <>
                  <RotateCcw className="h-4 w-4 animate-spin" />
                  AI Learning Auditor comparing material...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Analyze My Understanding
                </>
              )}
            </button>
          </div>

          {/* Audit History List */}
          {audits.length > 0 && (
            <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 space-y-3 shadow-sm">
              <h4 className="text-xs font-mono font-bold text-[#6B635B] dark:text-[#A8A29E] uppercase tracking-wider flex items-center gap-1.5">
                <History className="h-4 w-4 text-[#7C4DEF]" />
                Audit Progress History
              </h4>
              <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1">
                {audits.map((audit) => {
                  const isSelected = selectedAudit?.id === audit.id;
                  return (
                    <div
                      key={audit.id}
                      onClick={() => setSelectedAudit(audit)}
                      style={isSelected ? { borderColor: 'var(--brand-primary, #6366f1)', backgroundColor: 'rgba(99, 102, 241, 0.08)' } : {}}
                      className={`p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between ${
                        isSelected 
                          ? 'text-[#1C1917] dark:text-white shadow-sm' 
                          : 'bg-white dark:bg-[#222222] border-[#E2DDD3] dark:border-[#333333] text-[#6B635B] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2A2A2A]'
                      }`}
                    >
                      <div className="space-y-0.5 text-left">
                        <span className="text-xs font-bold text-[#1C1917] dark:text-white">
                          {new Date(audit.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-mono font-semibold bg-[#EFECE6] dark:bg-[#1A1A1A] text-[#6B635B] dark:text-[#A8A29E] px-1.5 py-0.5 rounded uppercase">
                            {audit.inputMethod}
                          </span>
                          <span className="text-[10px] text-[#A69D8D] dark:text-[#78716C]">Readiness: {audit.examReadiness}</span>
                        </div>
                      </div>
                      <div style={{ color: 'var(--brand-primary, #6366f1)' }} className="flex items-center gap-1 font-mono text-base font-extrabold">
                        {audit.overallScore}%
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

        </div>

        {/* Right Side: Detailed Audit Results */}
        <div className="lg:col-span-7">
          {selectedAudit ? (
            <div className="space-y-6">
              
              {/* Score Dashboard Card */}
              <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 sm:p-6 space-y-6 shadow-sm">
                
                {selectedAudit.aiUnavailable && (
                  <div className="flex items-center gap-3 bg-amber-50 dark:bg-[#222222] border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 text-amber-800 dark:text-amber-300 text-xs leading-relaxed text-left">
                    <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div>
                      <strong className="font-extrabold text-amber-900 dark:text-amber-200 block mb-0.5">AI Semantic Verification Unavailable</strong>
                      AI semantic verification was unavailable. This result uses keyword and coverage heuristics and cannot reliably verify factual accuracy.
                    </div>
                  </div>
                )}

                {selectedAudit.saveFailed && (
                  <div className="flex items-center gap-3 bg-red-50 dark:bg-[#222222] border border-red-200 dark:border-red-800/60 rounded-2xl p-4 text-red-800 dark:text-red-300 text-xs leading-relaxed text-left">
                    <AlertTriangle className="h-5 w-5 text-red-600 dark:text-red-400 shrink-0" />
                    <div>
                      <strong className="font-extrabold text-red-900 dark:text-red-200 block mb-0.5">Save Warning</strong>
                      Your analysis was generated successfully but could not be saved.
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-[#E2DDD3] dark:border-[#333333] pb-4">
                  <div className="text-left">
                    <span style={{ color: 'var(--brand-primary, #6366f1)' }} className="text-[10px] font-mono font-bold uppercase tracking-widest block">Audit Report Output</span>
                    <h3 className="text-lg font-extrabold text-[#1C1917] dark:text-white">Active Recall Assessment</h3>
                  </div>
                  <button
                    onClick={handlePrintAuditReport}
                    className="flex items-center gap-1.5 rounded-xl border border-[#DCD6CA] dark:border-[#333333] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#2A2A2A] px-3.5 py-2.5 text-xs text-[#1C1917] dark:text-white font-bold cursor-pointer bg-white dark:bg-[#222222] active:scale-95 transition-all min-h-[44px] shadow-sm"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#7C4DEF]" />
                    Download Premium Report PDF
                  </button>
                </div>

                {/* Score Circles Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-4 text-center">
                  
                  {/* Overall circular score progress */}
                  <div className="col-span-2 sm:col-span-3 md:col-span-2 flex flex-col items-center justify-center bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-4 shadow-sm">
                    <div className="relative w-20 h-20 flex items-center justify-center">
                      {/* SVG circular track */}
                      <svg className="absolute w-full h-full transform -rotate-90">
                        <circle cx="40" cy="40" r="34" className="stroke-[#EFECE6] dark:stroke-[#333333] fill-none" strokeWidth="6" />
                        <circle 
                          cx="40" cy="40" r="34" 
                          stroke="var(--brand-primary, #6366f1)"
                          className="fill-none transition-all duration-1000" 
                          strokeWidth="6" 
                          strokeDasharray={213}
                          strokeDashoffset={213 - (213 * selectedAudit.overallScore) / 100}
                        />
                      </svg>
                      <span className="text-xl font-black text-[#1C1917] dark:text-white">{selectedAudit.overallScore}%</span>
                    </div>
                    <span className="text-xs font-bold text-[#6B635B] dark:text-[#A8A29E] mt-2">Overall Score</span>
                  </div>

                  {/* Subscore cards */}
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 flex flex-col justify-center items-center shadow-sm">
                    <span className="text-lg font-black text-[#1C1917] dark:text-white">{selectedAudit.conceptAccuracy}%</span>
                    <span className="text-[10px] font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase mt-1">Accuracy</span>
                  </div>
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 flex flex-col justify-center items-center shadow-sm">
                    <span className="text-lg font-black text-[#1C1917] dark:text-white">{selectedAudit.coverage}%</span>
                    <span className="text-[10px] font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase mt-1">Coverage</span>
                  </div>
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 flex flex-col justify-center items-center shadow-sm">
                    <span className="text-lg font-black text-[#1C1917] dark:text-white">{selectedAudit.memoryRecall}%</span>
                    <span className="text-[10px] font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase mt-1">Recall</span>
                  </div>
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 flex flex-col justify-center items-center shadow-sm">
                    <span className="text-lg font-black text-[#1C1917] dark:text-white">{selectedAudit.explanationQuality}%</span>
                    <span className="text-[10px] font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase mt-1">Explanation</span>
                  </div>

                </div>

                {/* Spaced metrics details */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#F4F0E8] dark:bg-[#222222] p-3 rounded-2xl border border-[#E2DDD3] dark:border-[#333333] text-xs text-[#6B635B] dark:text-[#A8A29E]">
                  <div className="flex items-center gap-1.5 justify-center sm:justify-start">
                    <GraduationCap className="h-4 w-4 text-[#7C4DEF] shrink-0" />
                    <span>Exam Readiness: <strong className="text-[#1C1917] dark:text-white">{selectedAudit.examReadiness}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 justify-center sm:justify-start border-t sm:border-t-0 sm:border-x border-[#E2DDD3] dark:border-[#333333] py-1.5 sm:py-0 sm:px-3">
                    <Brain className="h-4 w-4 text-[#7C4DEF] shrink-0" />
                    <span>Retention Strength: <strong className="text-[#1C1917] dark:text-white">{selectedAudit.memoryRetention}</strong></span>
                  </div>
                  <div className="flex items-center gap-1.5 justify-center sm:justify-start">
                    <CheckCheck className="h-4 w-4 text-[#7C4DEF] shrink-0" />
                    <span>Terminology: <strong className="text-[#1C1917] dark:text-white">{selectedAudit.terminologyUsage}%</strong></span>
                  </div>
                </div>

              </div>

              {/* Student Summary Input & Topic Comparison Card */}
              <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 space-y-4 text-left shadow-sm">
                <div className="flex justify-between items-center">
                  <h4 style={{ color: 'var(--brand-primary, #6366f1)' }} className="text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <BarChart2 className="h-4 w-4" />
                    Student Summary & Transcript Comparison Breakdown
                  </h4>
                  <span className="text-[10px] font-mono bg-white dark:bg-[#222222] text-[#2C2825] dark:text-[#E2DDD3] px-2.5 py-0.5 rounded-full border border-[#E2DDD3] dark:border-[#333333] shadow-sm">
                    {selectedAudit.inputMethod === 'voice' ? 'Voice Recorded' : 'Text Written'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 text-center shadow-sm">
                    <span className="text-base font-black text-[#1C1917] dark:text-white">{selectedAudit.summaryText.trim().split(/\s+/).filter(Boolean).length}</span>
                    <span className="text-[9px] font-mono text-[#6B635B] dark:text-[#A8A29E] block uppercase mt-0.5">Words Written</span>
                  </div>
                  <div className="bg-white dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl p-3 text-center shadow-sm">
                    <span className="text-base font-black text-[#1C1917] dark:text-white">{selectedAudit.summaryText.length}</span>
                    <span className="text-[9px] font-mono text-[#6B635B] dark:text-[#A8A29E] block uppercase mt-0.5">Characters</span>
                  </div>
                  <div className="bg-emerald-50 dark:bg-[#222222] border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-3 text-center">
                    <span className="text-base font-black text-emerald-700 dark:text-emerald-400">{selectedAudit.masteredConcepts.length}</span>
                    <span className="text-[9px] font-mono text-emerald-800 dark:text-emerald-300 block uppercase mt-0.5">Topics Correct</span>
                  </div>
                  <div className="bg-amber-50 dark:bg-[#222222] border border-amber-200 dark:border-amber-800/60 rounded-2xl p-3 text-center">
                    <span className="text-base font-black text-amber-700 dark:text-amber-400">{selectedAudit.missingConcepts.length}</span>
                    <span className="text-[9px] font-mono text-amber-800 dark:text-amber-300 block uppercase mt-0.5">Topics Missed</span>
                  </div>
                  <div className="bg-red-50 dark:bg-[#222222] border border-red-200 dark:border-red-800/60 rounded-2xl p-3 text-center col-span-2 sm:col-span-1">
                    <span className="text-base font-black text-red-700 dark:text-red-400">{selectedAudit.misconceptions.length}</span>
                    <span className="text-[9px] font-mono text-red-800 dark:text-red-300 block uppercase mt-0.5">Errors / Misconceptions</span>
                  </div>
                </div>

                {/* Progress bars comparing Accuracy vs Coverage */}
                <div className="space-y-2 pt-1">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-[#2C2825] dark:text-[#E2DDD3]">
                      <span>Transcript & Note Concept Coverage</span>
                      <span style={{ color: 'var(--brand-primary, #6366f1)' }} className="font-mono font-bold">{selectedAudit.coverage}% covered</span>
                    </div>
                    <div className="w-full bg-[#EFECE6] dark:bg-[#1A1A1A] h-2 rounded-full overflow-hidden border border-[#E2DDD3] dark:border-[#333333]">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${selectedAudit.coverage}%`, backgroundColor: 'var(--brand-primary, #6366f1)' }}></div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-medium text-[#2C2825] dark:text-[#E2DDD3]">
                      <span>Concept Explanation Accuracy</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">{selectedAudit.conceptAccuracy}% accurate</span>
                    </div>
                    <div className="w-full bg-[#EFECE6] dark:bg-[#1A1A1A] h-2 rounded-full overflow-hidden border border-[#E2DDD3] dark:border-[#333333]">
                      <div className="bg-emerald-500 h-full rounded-full transition-all duration-700" style={{ width: `${selectedAudit.conceptAccuracy}%` }}></div>
                    </div>
                  </div>
                </div>
              </div>

              {/* SWOT Analysis quadrant grid */}
              <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 space-y-4 shadow-sm">
                <h4 className="text-xs font-mono font-bold text-[#6B635B] dark:text-[#A8A29E] uppercase tracking-wider flex items-center gap-1.5">
                  <TrendingUp className="h-4 w-4 text-[#7C4DEF]" />
                  SWOT Understanding Diagnosis
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Strengths */}
                  <div className="bg-emerald-50/80 dark:bg-[#222222] border border-emerald-200 dark:border-emerald-800/60 rounded-2xl p-4 text-left">
                    <span className="text-[10px] font-black text-emerald-800 dark:text-emerald-400 uppercase tracking-widest font-mono">Strengths (S)</span>
                    <ul className="mt-2 space-y-1 text-xs text-[#2C2825] dark:text-[#E2DDD3] pl-4 list-disc">
                      {selectedAudit.strengths.map((str, idx) => <li key={idx}>{str}</li>)}
                    </ul>
                  </div>

                  {/* Weaknesses */}
                  <div className="bg-amber-50/80 dark:bg-[#222222] border border-amber-200 dark:border-amber-800/60 rounded-2xl p-4 text-left">
                    <span className="text-[10px] font-black text-amber-800 dark:text-amber-400 uppercase tracking-widest font-mono">Weaknesses (W)</span>
                    <ul className="mt-2 space-y-1 text-xs text-[#2C2825] dark:text-[#E2DDD3] pl-4 list-disc">
                      {selectedAudit.weaknesses.map((str, idx) => <li key={idx}>{str}</li>)}
                    </ul>
                  </div>

                  {/* Opportunities */}
                  <div className="bg-blue-50/80 dark:bg-[#222222] border border-blue-200 dark:border-blue-800/60 rounded-2xl p-4 text-left">
                    <span className="text-[10px] font-black text-blue-800 dark:text-blue-400 uppercase tracking-widest font-mono">Opportunities (O)</span>
                    <ul className="mt-2 space-y-1 text-xs text-[#2C2825] dark:text-[#E2DDD3] pl-4 list-disc">
                      {selectedAudit.opportunities.map((str, idx) => <li key={idx}>{str}</li>)}
                    </ul>
                  </div>

                  {/* Threats */}
                  <div className="bg-red-50/80 dark:bg-[#222222] border border-red-200 dark:border-red-800/60 rounded-2xl p-4 text-left">
                    <span className="text-[10px] font-black text-red-800 dark:text-red-400 uppercase tracking-widest font-mono">Threats (T)</span>
                    <ul className="mt-2 space-y-1 text-xs text-[#2C2825] dark:text-[#E2DDD3] pl-4 list-disc">
                      {selectedAudit.threats.map((str, idx) => <li key={idx}>{str}</li>)}
                    </ul>
                  </div>

                </div>
              </div>

              {/* Spaced repetition schedule panel */}
              <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 space-y-3 text-left shadow-sm">
                <h4 className="text-xs font-mono font-bold text-[#6B635B] dark:text-[#A8A29E] uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarDays style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-4 w-4" />
                  Optimal Spaced Revision Plan
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  
                  <div className="bg-white dark:bg-[#222222] p-3 rounded-2xl border border-[#E2DDD3] dark:border-[#333333] shadow-sm">
                    <span className="text-[9px] font-black font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase">Today</span>
                    <div className="text-[11px] text-[#1C1917] dark:text-white font-semibold mt-1">
                      {(selectedAudit.revisionPlan?.today || []).join(', ') || 'Review notes'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#222222] p-3 rounded-2xl border border-[#E2DDD3] dark:border-[#333333] shadow-sm">
                    <span className="text-[9px] font-black font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase">Tomorrow</span>
                    <div className="text-[11px] text-[#1C1917] dark:text-white font-semibold mt-1">
                      {(selectedAudit.revisionPlan?.tomorrow || []).join(', ') || 'Do recall test'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#222222] p-3 rounded-2xl border border-[#E2DDD3] dark:border-[#333333] shadow-sm">
                    <span className="text-[9px] font-black font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase">After 3 Days</span>
                    <div className="text-[11px] text-[#1C1917] dark:text-white font-semibold mt-1">
                      {(selectedAudit.revisionPlan?.after3Days || []).join(', ') || 'Flashcards check'}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-[#222222] p-3 rounded-2xl border border-[#E2DDD3] dark:border-[#333333] shadow-sm">
                    <span className="text-[9px] font-black font-mono text-[#6B635B] dark:text-[#A8A29E] uppercase">After 7 Days</span>
                    <div className="text-[11px] text-[#1C1917] dark:text-white font-semibold mt-1">
                      {(selectedAudit.revisionPlan?.after7Days || []).join(', ') || 'Re-summarize'}
                    </div>
                  </div>

                </div>
              </div>

              {/* Tabbed Concept Details Section */}
              <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] overflow-hidden shadow-sm">
                <div className="flex border-b border-[#E2DDD3] dark:border-[#333333] bg-[#F4F0E8] dark:bg-[#222222] overflow-x-auto no-scrollbar">
                  <button
                    onClick={() => setActiveTab('mastered')}
                    style={activeTab === 'mastered' ? { borderBottomColor: 'var(--brand-primary, #6366f1)' } : {}}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      activeTab === 'mastered' 
                        ? 'bg-white dark:bg-[#222222] font-extrabold text-[#1C1917] dark:text-white' 
                        : 'border-transparent text-[#6B635B] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] hover:text-[#1C1917] dark:hover:bg-[#2A2A2A] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" /><span>Mastered ({selectedAudit.masteredConcepts.length})</span></span>
                  </button>
                  <button
                    onClick={() => setActiveTab('missing')}
                    style={activeTab === 'missing' ? { borderBottomColor: 'var(--brand-primary, #6366f1)' } : {}}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      activeTab === 'missing' 
                        ? 'bg-white dark:bg-[#222222] font-extrabold text-[#1C1917] dark:text-white' 
                        : 'border-transparent text-[#6B635B] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] hover:text-[#1C1917] dark:hover:bg-[#2A2A2A] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5"><Search className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /><span>Missing ({selectedAudit.missingConcepts.length})</span></span>
                  </button>
                  <button
                    onClick={() => setActiveTab('misconceptions')}
                    style={activeTab === 'misconceptions' ? { borderBottomColor: 'var(--brand-primary, #6366f1)' } : {}}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      activeTab === 'misconceptions' 
                        ? 'bg-white dark:bg-[#222222] font-extrabold text-[#1C1917] dark:text-white' 
                        : 'border-transparent text-[#6B635B] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] hover:text-[#1C1917] dark:hover:bg-[#2A2A2A] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5"><AlertCircle className="h-3.5 w-3.5 text-rose-500" /><span>Misconceptions ({selectedAudit.misconceptions.length})</span></span>
                  </button>
                  <button
                    onClick={() => setActiveTab('remediation')}
                    style={activeTab === 'remediation' ? { borderBottomColor: 'var(--brand-primary, #6366f1)' } : {}}
                    className={`flex-1 min-h-[44px] inline-flex items-center justify-center py-3 px-4 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                      activeTab === 'remediation' 
                        ? 'bg-white dark:bg-[#222222] font-extrabold text-[#1C1917] dark:text-white' 
                        : 'border-transparent text-[#6B635B] dark:text-[#A8A29E] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] hover:text-[#1C1917] dark:hover:bg-[#2A2A2A] dark:hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-1.5"><Lightbulb className="h-3.5 w-3.5 text-indigo-500" /><span>Remediation ({selectedAudit.remediationExplanations.length})</span></span>
                  </button>
                </div>

                <div className="p-5 max-h-[350px] overflow-y-auto space-y-3 bg-white dark:bg-[#222222]">
                  
                  {activeTab === 'mastered' && (
                    <div className="space-y-2 text-left">
                      {selectedAudit.masteredConcepts.length > 0 ? (
                        selectedAudit.masteredConcepts.map((item, idx) => (
                          <div key={idx} className="p-3 bg-emerald-50 dark:bg-[#222222] border border-emerald-200 dark:border-emerald-800/60 rounded-2xl space-y-1">
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-extrabold text-emerald-900 dark:text-emerald-400 flex items-center gap-1">
                                <CheckCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                                <MathText text={item.concept} />
                              </span>
                              <span className="font-mono text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded">
                                {item.confidence}% confidence
                              </span>
                            </div>
                            <div className="text-xs text-[#4A443D] dark:text-[#DCD6CA] leading-relaxed"><MathText text={item.explanation} /></div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-xs text-[#6B635B] dark:text-[#A8A29E] font-mono">No mastered concepts analyzed yet. Improve accuracy to unlock!</div>
                      )}
                    </div>
                  )}

                  {activeTab === 'missing' && (
                    <div className="space-y-2 text-left">
                      {selectedAudit.missingConcepts.length > 0 ? (
                        selectedAudit.missingConcepts.map((item, idx) => (
                          <div key={idx} className="p-3 bg-amber-50 dark:bg-[#222222] border border-amber-200 dark:border-amber-800/60 rounded-2xl space-y-1">
                            <div className="flex justify-between items-center">
                              <span className="text-xs font-extrabold text-amber-900 dark:text-amber-400 flex items-center gap-1">
                                <Search className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                                <MathText text={item.topic} />
                              </span>
                              <span className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                item.importance === 'High' ? 'bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300' : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                              }`}>
                                Importance: {item.importance}
                              </span>
                            </div>
                            <div className="text-xs text-[#4A443D] dark:text-[#DCD6CA] leading-relaxed"><MathText text={item.description || 'This concept was omitted from your summary. Review original notes to cover.'} /></div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-xs text-[#6B635B] dark:text-[#A8A29E] font-mono">
                          <ThumbsUp className="h-6 w-6 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                          Perfect! You covered all key concepts. No missing items found!
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'misconceptions' && (
                    <div className="space-y-2 text-left">
                      {selectedAudit.misconceptions.length > 0 ? (
                        selectedAudit.misconceptions.map((item, idx) => (
                          <div key={idx} className="p-3 bg-red-50 dark:bg-[#222222] border border-red-200 dark:border-red-800/60 rounded-2xl space-y-2">
                            <div className="text-xs font-extrabold text-red-800 dark:text-red-400 flex items-center gap-1.5">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>Misconception: <MathText text={item.incorrectExplanation} /></span>
                            </div>
                            <div className="text-xs text-[#4A443D] dark:text-[#DCD6CA]">
                              <strong className="text-[#1C1917] dark:text-white">Why Incorrect:</strong> <MathText text={item.whyIncorrect} />
                            </div>
                            <div className="text-xs text-emerald-900 dark:text-emerald-300 bg-emerald-50 dark:bg-[#1A1A1A] border border-emerald-200 dark:border-emerald-800/60 p-2 rounded-xl">
                              <strong className="text-emerald-800 dark:text-emerald-400">Correct Explanation:</strong> <MathText text={item.correctExplanation} />
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-xs text-[#6B635B] dark:text-[#A8A29E] font-mono">
                          <ThumbsUp className="h-6 w-6 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
                          Excellent! No conceptual misconceptions detected.
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === 'remediation' && (
                    <div className="space-y-2 text-left">
                      {selectedAudit.remediationExplanations.length > 0 ? (
                        selectedAudit.remediationExplanations.map((item, idx) => (
                          <div key={idx} className="p-3.5 bg-[#FAF8F5] dark:bg-[#222222] border border-[#E2DDD3] dark:border-[#333333] rounded-2xl space-y-1">
                            <div style={{ color: 'var(--brand-primary, #6366f1)' }} className="text-xs font-extrabold flex items-center gap-1.5">
                              <Lightbulb className="h-3.5 w-3.5 shrink-0" />
                              <span>Remediation Topic: <MathText text={item.topic} /></span>
                            </div>
                            <div className="text-xs text-[#4A443D] dark:text-[#DCD6CA] leading-relaxed"><MathText text={item.explanation} /></div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-xs text-[#6B635B] dark:text-[#A8A29E] font-mono">No remediation topics needed. Great summary!</div>
                      )}
                    </div>
                  )}

                </div>
              </div>

              {/* Recommended Practice Hub */}
              {selectedAudit.recommendedPractice && selectedAudit.recommendedPractice.length > 0 && (
                <div className="rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-5 space-y-3 text-left shadow-sm">
                  <h4 className="text-xs font-mono font-bold text-[#6B635B] dark:text-[#A8A29E] uppercase tracking-wider flex items-center gap-1.5">
                    <Compass className="h-3.5 w-3.5 text-[#7C4DEF]" />
                    <span>Recommended Active Learning Workouts</span>
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {selectedAudit.recommendedPractice.map((practice, idx) => {
                      const lower = practice.toLowerCase();
                      const pathName = lower === 'quiz' ? 'quiz' : lower === 'mind map' ? 'mindmap' : lower === 'flashcards' ? 'flashcards' : lower === 'oral test' ? 'oraltest' : 'aiteacher';
                      return (
                        <button
                          key={idx}
                          onClick={() => onSelectPractice(pathName)}
                          style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
                          className="flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] hover:opacity-90 font-bold text-xs rounded-xl cursor-pointer active:scale-95 transition-all shadow-md"
                        >
                          Launch {practice} <ArrowRight className="h-3 w-3" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center rounded-3xl border border-[#E2DDD3] dark:border-[#333333] bg-[#FAF8F5] dark:bg-[#222222] p-12 text-center min-h-[450px] shadow-sm">
              <BookOpen className="h-10 w-10 text-[#A69D8D] dark:text-[#78716C] mb-3" />
              <h4 className="text-sm font-bold text-[#1C1917] dark:text-white">Auditor Report Pending</h4>
              <p className="text-xs text-[#6B635B] dark:text-[#A8A29E] max-w-sm mt-1">
                Fill out the summary in your own words on the left to evaluate your learning and view your strengths, weaknesses and revision map.
              </p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
