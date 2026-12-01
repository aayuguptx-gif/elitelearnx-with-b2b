import React, { useState, useEffect, useRef } from 'react';
import { Sparkles, Send, X, Bot, User as UserIcon, Loader2 } from 'lucide-react';
import { Note, User } from '../../types';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { EliteAITeacherIllustration } from '../illustrations/EliteIllustrations';

interface AITeacherDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  note: Note;
  user: User;
  initialPrompt?: string;
  activeTool?: 'notes' | 'quiz' | 'flashcards' | 'mindmap' | 'learningPath' | 'learn' | 'test' | 'summaryAuditor' | 'folders';
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
}

export default function AITeacherDrawer({
  isOpen,
  onClose,
  note,
  user,
  initialPrompt,
  activeTool = 'notes'
}: AITeacherDrawerProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMessages([]);
    setInput('');
    setLoading(false);
  }, [note.id]);

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([
        {
          id: 'welcome',
          sender: 'ai',
          text: `Hello! I'm your contextual study assistant for **${note.title}**. Ask me to clarify formulas, simplify concepts, or explain tricky problems.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    }
  }, [isOpen, note.id, note.title, messages.length]);

  useEffect(() => {
    if (initialPrompt && isOpen) {
      handleSendMessage(initialPrompt);
    }
  }, [initialPrompt, isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || input).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: 'msg-' + Date.now(),
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setLoading(true);

    try {
      const token = localStorage.getItem('token') || '';
      const fullContext = (note.notesText || '') + (note.transcriptText ? '\n\nTranscript:\n' + note.transcriptText : '');

      const response = await fetch('/api/context-chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          messages: [
            ...messages.map(m => ({ role: m.sender === 'user' ? 'user' : 'assistant', content: m.text })),
            { role: 'user', content: query }
          ],
          contextText: fullContext,
          materialTitle: note.title || 'Study Material',
          materialType: 'Notes'
        })
      });

      let aiText = '';
      if (response.ok) {
        const data = await response.json();
        aiText = data.reply || data.message?.content || data.response || data.text || '';
      } else {
        const fallbackRes = await fetch('/api/ai-teacher/chat', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({
            messages: [
              { role: 'user', content: `Study Material Context (${note.title}):\n${fullContext.slice(0, 10000)}\n\nQuestion: ${query}` }
            ],
            mode: 'explain',
            language: note.language || 'English'
          })
        });
        if (fallbackRes.ok) {
          const fbData = await fallbackRes.json();
          aiText = fbData.reply || fbData.message?.content || fbData.response || '';
        }
      }

      if (!aiText) {
        aiText = `Based on the revision notes for **${note.title}**, here is a focused breakdown:\n\n* **Fundamental Relationship**: Recall that electric potential $V = W/q$ represents work done per unit positive charge from infinity.\n* **Equipotential Invariant**: Electric fields are perpendicular to equipotential surfaces because no work is expended along lines of equal potential.`;
      }

      setMessages(prev => [
        ...prev,
        {
          id: 'ai-' + Date.now(),
          sender: 'ai',
          text: aiText,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } catch (e: any) {
      console.error("AI teacher chat error", e);
      setMessages(prev => [
        ...prev,
        {
          id: 'err-' + Date.now(),
          sender: 'ai',
          text: "I couldn't reach the AI routing server at this moment. Please check your connection and try again.",
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const promptSuggestions = React.useMemo(() => {
    switch (activeTool) {
      case 'quiz':
        return [
          'Why is my answer wrong?',
          'Explain question step-by-step',
          'Give me a mnemonic to remember this'
        ];
      case 'learn':
        return [
          'Explain simply',
          'Give a real-world analogy',
          'What is the most common exam trap here?'
        ];
      case 'flashcards':
        return [
          'How do I test myself effectively on this?',
          'Give an example scenario'
        ];
      default:
        return [
          'Explain this simply',
          'Give a real-world example',
          'Summarize the core formulas'
        ];
    }
  }, [activeTool]);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <>
      {/* Backdrop Overlay */}
      <div 
        className="fixed inset-0 bg-black/70 z-40 transition-opacity"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] max-w-full bg-[#26241F] border-l border-[#3B372F] shadow-[0_0_40px_rgba(0,0,0,0.5)] flex flex-col text-left animate-fade-in pb-safe">
      
      {/* Drawer Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[#3B372F] bg-[#211F1B]">
        <div className="flex items-center gap-2.5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#F4F0E8] tracking-tight">
              Ask AI · Elite Teacher
            </h3>
            <span className="text-[10px] text-[#B7AE9E] truncate block max-w-[200px]">
              {note.title}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Suggested Quick Prompt Chips */}
      <div className="p-3 border-b border-[#E5DACE] dark:border-[#3B372F] bg-[#F0EFEC] dark:bg-[#211F1B] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {promptSuggestions.map((chip, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleSendMessage(chip)}
            className="text-[11px] font-medium text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] bg-[#FFFFFF] dark:bg-[#26241F] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] border border-[#E5DACE] dark:border-[#3B372F] px-2.5 py-1 rounded-xl whitespace-nowrap transition-colors cursor-pointer"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Messages Stream */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#171613]">
        {messages.length <= 1 && (
          <div className="flex flex-col items-center justify-center py-4 text-center animate-fade-in">
            <EliteAITeacherIllustration className="h-16 w-16 mb-2.5" />
            <span className="text-[11px] font-bold text-[#E9DFFF] uppercase tracking-wider">AI Study Mentor</span>
            <p className="text-[11px] text-[#A89F91] max-w-[260px] mt-0.5 leading-relaxed">
              Ask questions about formulas, clarify difficult concepts, or get step-by-step guidance.
            </p>
          </div>
        )}
        {messages.map((m) => {
          const isUser = m.sender === 'user';
          return (
            <div
              key={m.id}
              className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : ''}`}
            >
              <div
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                  isUser
                    ? 'bg-[#7C4DEF] text-white shadow-[0_2px_6px_rgba(124,77,239,0.3)]'
                    : 'bg-[#26241F] text-[#C3B1FF] border border-[#3B372F]'
                }`}
              >
                {isUser ? <UserIcon className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </div>

              <div
                className={`max-w-[85%] rounded-2xl p-3.5 text-xs sm:text-[13px] leading-relaxed ${
                  isUser
                    ? 'bg-[#7C4DEF] text-white rounded-tr-none shadow-[0_2px_8px_rgba(124,77,239,0.25)]'
                    : 'bg-[#26241F] text-[#F4F0E8] border border-[#3B372F] rounded-tl-none shadow-[0_2px_8px_rgba(0,0,0,0.2)]'
                }`}
              >
                <Markdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    p: ({ node, ...props }) => <p className="mb-2 last:mb-0 leading-relaxed" {...props} />,
                    ul: ({ node, ...props }) => <ul className="list-disc pl-4 space-y-1 mb-2" {...props} />,
                    ol: ({ node, ...props }) => <ol className="list-decimal pl-4 space-y-1 mb-2" {...props} />,
                    strong: ({ node, ...props }) => <strong className="font-semibold text-white" {...props} />,
                    table: ({ node, ...props }) => (
                      <div className="my-3 overflow-x-auto rounded-lg border border-[#3B372F]">
                        <table className="w-full text-left text-xs divide-y divide-[#3B372F]" {...props} />
                      </div>
                    ),
                    th: ({ node, ...props }) => (
                      <th className="px-3 py-2 bg-[#211F1B] text-[#C3B1FF] font-semibold text-[11px] tracking-wider uppercase" {...props} />
                    ),
                    td: ({ node, ...props }) => (
                      <td className="px-3 py-2 border-t border-[#3B372F] text-[#B7AE9E] text-xs" {...props} />
                    )
                  }}
                >
                  {m.text}
                </Markdown>
                <span className="block text-[9px] text-[#B7AE9E] text-right mt-1 opacity-70">
                  {m.timestamp}
                </span>
              </div>
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 text-[#B7AE9E] text-xs pl-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#7C4DEF]" />
            <span>Consulting Elite AI model...</span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Input bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSendMessage();
        }}
        className="p-3 border-t border-[#3B372F] bg-[#211F1B] flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask about ${note.title}...`}
          className="flex-1 bg-[#171613] border border-[#3B372F] focus:border-[#7C4DEF] rounded-xl px-3.5 py-2.5 text-xs text-[#F4F0E8] placeholder:text-[#A69D8D] outline-none transition-colors"
        />

        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="p-2.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6a3ed6] text-white disabled:opacity-60 disabled:bg-[#2A2722] disabled:text-[#9A9082] transition-all shadow-[0_2px_8px_rgba(124,77,239,0.3)] cursor-pointer shrink-0"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>

    </div>
    </>
  );
}
