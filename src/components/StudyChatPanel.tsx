import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, Send, Sparkles, X, Loader2, HelpCircle, CornerDownLeft, AlertCircle } from 'lucide-react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { renderChildrenWithMath } from '../utils/mathRenderer';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface StudyChatPanelProps {
  contextText: string;
  materialTitle: string;
  materialType: 'notes' | 'mindmap' | 'flashcards';
}

export default function StudyChatPanel({
  contextText,
  materialTitle,
  materialType
}: StudyChatPanelProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isDesktopCollapsed, setIsDesktopCollapsed] = useState(false);
  const [isTriggerExpanded, setIsTriggerExpanded] = useState(true);

  // Automatically collapse the mobile floating button after 4 seconds
  useEffect(() => {
    const timer = setTimeout(() => {
      setIsTriggerExpanded(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, []);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  // Reset chat if the material changes
  useEffect(() => {
    setMessages([]);
    setError(null);
  }, [materialTitle, materialType]);

  const getSuggestedSuggestions = () => {
    if (materialType === 'notes') {
      return [
        { label: 'Explain Simpler', prompt: 'Please explain the core topic of these notes in very simple terms (Explain Like I\'m 10).' },
        { label: 'Exam Tips', prompt: 'What are the most critical points from these notes that I should memorize for an exam?' },
        { label: 'Ask Viva', prompt: 'Ask me 3 challenging viva/interview questions based on these notes to test my understanding.' },
        { label: 'Important Questions', prompt: 'Generate 5 high-yield sample exam questions directly from these notes.' }
      ];
    } else if (materialType === 'flashcards') {
      return [
        { label: 'Memory Tricks', prompt: 'Can you give me clever mnemonics or memory tricks to remember these flashcards?' },
        { label: 'Generate Examples', prompt: 'Generate 3 additional real-world practice examples for the concepts shown in these cards.' },
        { label: 'Why is it correct?', prompt: 'Choose an important flashcard concept from this set and explain why its answer is scientifically correct.' },
        { label: 'Compare Concepts', prompt: 'Compare and contrast the main contrasting concepts mentioned in this flashcard deck.' }
      ];
    } else { // mindmap
      return [
        { label: 'Explain Branch', prompt: 'Pick a primary node/branch from this mind map and explain its concepts in detail.' },
        { label: 'Expand Concepts', prompt: 'Suggest 3 sub-topics that could expand this mind map further.' },
        { label: 'Show Relationships', prompt: 'Explain the logical relationships and flow between the different branches of this concept tree.' },
        { label: 'Practical Examples', prompt: 'Give practical, daily-life examples for the main branches depicted in this mind map.' }
      ];
    }
  };

  const handleSendMessage = async (textToSend: string) => {
    if (!textToSend.trim() || loading) return;

    const newUserMessage: Message = { role: 'user', content: textToSend };
    const updatedMessages = [...messages, newUserMessage];
    setMessages(updatedMessages);
    setInputValue('');
    setLoading(true);
    setError(null);

    const requestId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 15);
    const endpoint = '/api/context-chat';
    const payload = {
      messages: updatedMessages,
      contextText,
      materialTitle,
      materialType
    };
    const hasAuthToken = !!localStorage.getItem('token');

    console.log(`[StudyChatPanel] [CONTEXT_CHAT_FETCH_URL] Calling endpoint: ${endpoint}, ID: ${requestId}`);
    console.log(`[StudyChatPanel] [CONTEXT_CHAT_REQUEST_PAYLOAD] Payload for ID ${requestId}:`, payload);
    console.log(`[StudyChatPanel] [CONTEXT_CHAT_AUTH_PRESENT] Auth token present for ID ${requestId}: ${hasAuthToken}`);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(payload)
      });

      const status = response.status;
      const contentType = response.headers.get("content-type") || "";
      console.log(`[StudyChatPanel] [CONTEXT_CHAT_RESPONSE_STATUS] Status: ${status} for ID: ${requestId}`);
      console.log(`[StudyChatPanel] [CONTEXT_CHAT_RESPONSE_CONTENT_TYPE] Content-Type: ${contentType} for ID: ${requestId}`);

      const rawText = await response.text();
      console.log(`[StudyChatPanel] Raw response body (first 500 chars) for ID: ${requestId}: ${rawText.slice(0, 500)}`);

      if (!contentType.includes("application/json")) {
        console.log(`[StudyChatPanel] [CONTEXT_CHAT_NON_JSON_RESPONSE] Non-JSON response received for ID: ${requestId}`);
        throw new Error("We received an unexpected response from the server. Please try again later.");
      }

      let data;
      try {
        data = JSON.parse(rawText);
      } catch (jsonErr) {
        console.log(`[StudyChatPanel] [CONTEXT_CHAT_JSON_PARSE_FAILED] Failed to parse JSON response for ID: ${requestId}`);
        throw new Error("Failed to read server response. Please try again.");
      }

      if (!response.ok) {
        console.log(`[StudyChatPanel] [CONTEXT_CHAT_ERROR_JSON_RETURNED] Error JSON returned for ID: ${requestId}:`, data);
        throw new Error(data.error || 'Server is busy or unconfigured.');
      }

      if (data.success) {
        let contentStr = "";
        if (typeof data.message === 'string') {
          contentStr = data.message;
        } else if (data.message && typeof data.message === 'object' && data.message.content) {
          contentStr = data.message.content;
        } else if (data.message && typeof data.message === 'object' && data.message.text) {
          contentStr = data.message.text;
        } else {
          contentStr = data.answer || data.response || data.text || "";
        }
        
        const assistantMsg: Message = { role: 'assistant', content: contentStr };
        setMessages([...updatedMessages, assistantMsg]);
      } else {
        throw new Error(data.error || 'Failed to fetch response');
      }
    } catch (err: any) {
      console.error('Chat context error:', err);
      setError(err.message || 'Connection offline or AI model timed out.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    handleSendMessage(inputValue);
  };

  const suggestions = getSuggestedSuggestions();

  return (
    <>
      {/* 1. Mobile Floating Button */}
      <div 
        className="lg:hidden fixed bottom-28 right-4 z-50 flex items-center"
        id="mobile-chat-trigger-container"
      >
        <button
          onClick={() => {
            setIsMobileOpen(true);
            setIsTriggerExpanded(false);
          }}
          style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
          className={`h-11 hover:opacity-90 shadow-lg backdrop-blur-md flex items-center justify-center cursor-pointer border border-white/20 active:scale-95 transition-all duration-500 ease-in-out overflow-hidden ${
            isTriggerExpanded 
              ? 'rounded-full px-4 w-auto max-w-[200px]' 
              : 'rounded-full w-11 p-0'
          }`}
          id="mobile-chat-trigger"
          title="Chat with Content"
        >
          <div className="flex items-center justify-center shrink-0">
            <MessageSquare className="h-4.5 w-4.5 animate-pulse" />
          </div>
          <div className={`transition-all duration-500 ease-in-out overflow-hidden text-left ${
            isTriggerExpanded ? 'max-w-[150px] ml-2 opacity-100' : 'max-w-0 opacity-0'
          }`}>
            <span className="text-[10px] font-extrabold tracking-wide whitespace-nowrap uppercase font-mono">
              Chat
            </span>
          </div>
        </button>
      </div>

      {/* 2. Mobile Bottom Sheet Drawer */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/65 backdrop-blur-md z-50 flex flex-col justify-end">
          <div className="absolute inset-0" onClick={() => setIsMobileOpen(false)} />
          <div className="relative bg-[#111420]/90 backdrop-blur-2xl border-t border-white/10 rounded-t-3xl max-h-[85vh] h-[75vh] flex flex-col w-full shadow-[0_-20px_50px_rgba(0,0,0,0.7)] overflow-hidden text-left font-sans">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-900 bg-zinc-950/40">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded-lg bg-white/5 border border-white/10">
                  <Sparkles style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-xs font-extrabold text-white">💬 Chat with this Content</h3>
                  <p className="text-[10px] text-zinc-500 font-medium truncate max-w-[220px]">Context: {materialTitle}</p>
                </div>
              </div>
              <button
                onClick={() => setIsMobileOpen(false)}
                className="p-1.5 rounded-full hover:bg-white/5 text-zinc-400 hover:text-white transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Main Chat Core */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 space-y-4">
                  <div className="h-10 w-10 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                    <MessageSquare style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold text-zinc-200">Context-Aware Study Assistant</p>
                    <p className="text-[10px] text-zinc-500 max-w-[240px] leading-relaxed">
                      Ask me anything! I already know your current {materialType === 'notes' ? 'notes' : materialType === 'mindmap' ? 'mind map' : 'flashcards'} and will answer strictly based on them.
                    </p>
                  </div>

                  {/* Suggestion list */}
                  <div className="grid grid-cols-2 gap-2 w-full pt-4">
                    {suggestions.map((s, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleSendMessage(s.prompt)}
                        className="p-2 text-left bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-xl transition-all text-[10px] text-zinc-300 font-semibold cursor-pointer active:scale-98"
                      >
                        {s.label} →
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  {messages.map((m, idx) => (
                    <div
                      key={idx}
                      className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        style={m.role === 'user' ? { backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' } : {}}
                        className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                          m.role === 'user'
                            ? 'font-medium rounded-tr-none'
                            : 'bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-tl-none'
                        }`}
                      >
                        {m.role === 'user' ? (
                          <span className="whitespace-pre-wrap">{m.content}</span>
                        ) : (
                          <div className="markdown-body prose prose-invert max-w-none text-[#F4F0E8]">
                            <Markdown
                              remarkPlugins={[remarkGfm]}
                              components={{
                                p: ({ node, children, ...props }) => <p className="mb-2 leading-relaxed" {...props}>{renderChildrenWithMath(children)}</p>,
                                li: ({ node, children, ...props }) => <li {...props}>{renderChildrenWithMath(children)}</li>,
                                table: ({ node, ...props }) => (
                                  <div className="my-2 overflow-x-auto rounded-lg border border-[#E5DACE]">
                                    <table className="w-full text-left text-xs divide-y divide-[#E5DACE]" {...props} />
                                  </div>
                                ),
                                th: ({ node, ...props }) => (
                                  <th className="px-3 py-2 bg-[#F0E8DD] text-[#7C4DEF] font-semibold text-[11px] uppercase" {...props}>{renderChildrenWithMath(props.children)}</th>
                                ),
                                td: ({ node, ...props }) => (
                                  <td className="px-3 py-2 border-t border-[#E5DACE] text-[#766C78] text-xs" {...props}>{renderChildrenWithMath(props.children)}</td>
                                )
                              }}
                            >
                              {m.content}
                            </Markdown>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="flex justify-start">
                      <div className="bg-zinc-900 border border-zinc-850 rounded-2xl rounded-tl-none px-3.5 py-3 text-xs text-zinc-400 flex items-center gap-2">
                        <Loader2 style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-3.5 w-3.5 animate-spin" />
                        <span className="font-medium">Formulating explanation...</span>
                      </div>
                    </div>
                  )}

                  {error && (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center gap-2 text-[11px] text-rose-400">
                      <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                      <span>{error}</span>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Suggested Buttons Overlay */}
            {messages.length > 0 && (
              <div className="px-4 py-2 border-t border-zinc-900 bg-zinc-950/20 overflow-x-auto whitespace-nowrap scrollbar-none flex items-center gap-2 shrink-0">
                {suggestions.map((s, idx) => (
                  <button
                    key={idx}
                    disabled={loading}
                    onClick={() => handleSendMessage(s.prompt)}
                    className="inline-block px-3 py-1.5 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-bold rounded-lg text-[10px] transition-all cursor-pointer active:scale-95 shrink-0"
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {/* Input Form */}
            <form onSubmit={handleSubmitForm} className="p-4 border-t border-zinc-900 bg-zinc-950 flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Ask your material a question..."
                className="flex-1 bg-zinc-900 border border-zinc-800 text-white rounded-xl px-3.5 py-2.5 text-xs placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
                disabled={loading}
              />
              <button
                type="submit"
                disabled={loading || !inputValue.trim()}
                style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
                className="hover:opacity-90 disabled:opacity-45 p-2.5 rounded-xl shadow-md active:scale-95 transition-all cursor-pointer flex items-center justify-center shrink-0"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 3. Desktop Persistent Side Panel Layout */}
      {!isDesktopCollapsed ? (
        <div className="hidden lg:flex w-96 flex-col border border-white/10 rounded-3xl bg-[#111420]/80 backdrop-blur-2xl h-[calc(100vh-140px)] min-h-[500px] shrink-0 shadow-[0_20px_50px_rgba(0,0,0,0.6)] relative overflow-hidden font-sans text-left">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3.5 border-b border-zinc-900 bg-zinc-950/30 shrink-0">
            <div className="flex items-center gap-2 truncate">
              <div className="p-1 rounded-lg bg-white/5 border border-white/10">
                <Sparkles style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-3.5 w-3.5 animate-pulse" />
              </div>
              <div className="truncate">
                <h3 className="text-xs font-extrabold text-white">💬 Chat with Content</h3>
                <p className="text-[9px] text-zinc-500 font-medium truncate max-w-[180px]">Active: {materialTitle}</p>
              </div>
            </div>
            <button
              onClick={() => setIsDesktopCollapsed(true)}
              className="p-1 rounded-md hover:bg-white/5 text-zinc-500 hover:text-white transition-colors cursor-pointer text-[10px] font-semibold"
              title="Collapse chat"
            >
              Minimize
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center p-4 space-y-4">
                <div className="h-9 w-9 rounded-full bg-white/5 border border-white/10 flex items-center justify-center">
                  <MessageSquare style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-4.5 w-4.5" />
                </div>
                <div className="space-y-1.5">
                  <p className="text-xs font-extrabold text-zinc-200">Study Guide Companion</p>
                  <p className="text-[10px] text-zinc-500 max-w-[210px] leading-relaxed">
                    Ask questions, compare topics, request memory tips or exam questions. I will reply using only this study document.
                  </p>
                </div>

                {/* Suggestions */}
                <div className="grid grid-cols-1 gap-1.5 w-full pt-2">
                  {suggestions.map((s, idx) => (
                    <button
                      key={idx}
                      onClick={() => handleSendMessage(s.prompt)}
                      className="p-2 text-left bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 rounded-xl transition-all text-[10px] text-zinc-300 font-semibold cursor-pointer active:scale-98"
                    >
                      {s.label} →
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {messages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      style={m.role === 'user' ? { backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' } : {}}
                      className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'font-medium rounded-tr-none'
                          : 'bg-zinc-900 border border-zinc-850 text-zinc-200 rounded-tl-none'
                      }`}
                    >
                      {m.role === 'user' ? (
                        <span className="whitespace-pre-wrap">{m.content}</span>
                      ) : (
                        <div className="markdown-body prose prose-invert max-w-none text-zinc-200">
                          <Markdown
                            components={{
                              p: ({ node, children, ...props }) => <p className="mb-2 leading-relaxed" {...props}>{renderChildrenWithMath(children)}</p>,
                              li: ({ node, children, ...props }) => <li {...props}>{renderChildrenWithMath(children)}</li>
                            }}
                          >
                            {m.content}
                          </Markdown>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {loading && (
                  <div className="flex justify-start">
                    <div className="bg-zinc-900 border border-zinc-850 rounded-2xl rounded-tl-none px-3.5 py-2.5 text-xs text-zinc-400 flex items-center gap-2">
                      <Loader2 style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-3 w-3 animate-spin" />
                      <span className="font-semibold text-[10px]">Formulating explanation...</span>
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl flex items-center gap-2 text-[10px] text-rose-400">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    <span>{error}</span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {/* Suggested Quick Action Buttons */}
          {messages.length > 0 && (
            <div className="px-3 py-1.5 border-t border-zinc-900 bg-zinc-950/10 overflow-x-auto whitespace-nowrap scrollbar-none flex items-center gap-1.5 shrink-0">
              {suggestions.map((s, idx) => (
                <button
                  key={idx}
                  disabled={loading}
                  onClick={() => handleSendMessage(s.prompt)}
                  className="inline-block px-2 py-1 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 hover:border-zinc-700 text-zinc-300 font-bold rounded-lg text-[9px] transition-all cursor-pointer active:scale-95 shrink-0"
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleSubmitForm} className="p-3 border-t border-zinc-900 bg-zinc-950 shrink-0 flex gap-1.5 items-center">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder="Ask context-aware question..."
              className="flex-1 bg-zinc-900 border border-zinc-800 text-white rounded-xl px-3 py-2 text-xs placeholder:text-zinc-500 focus:outline-none focus:border-white/40"
              disabled={loading}
            />
            <button
              type="submit"
              disabled={loading || !inputValue.trim()}
              style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
              className="hover:opacity-90 disabled:opacity-45 p-2 rounded-xl shadow active:scale-95 transition-all cursor-pointer flex items-center justify-center shrink-0"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>
        </div>
      ) : (
        /* Minimized placeholder for desktop */
        <button
          onClick={() => setIsDesktopCollapsed(false)}
          className="hidden lg:flex flex-col items-center justify-center w-12 border border-zinc-800/65 rounded-3xl bg-[#0c0c0e] h-[calc(100vh-140px)] shrink-0 shadow hover:border-white/30 transition-all cursor-pointer group"
          title="Expand Chat Panel"
        >
          <MessageSquare style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-5 w-5 group-hover:scale-110 transition-transform mb-4" />
          <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-wider font-mono [writing-mode:vertical-lr] tracking-widest group-hover:text-white">
            Study Chat Panel
          </span>
        </button>
      )}
    </>
  );
}
