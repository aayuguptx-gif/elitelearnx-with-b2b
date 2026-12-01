import React, { useState, useEffect } from 'react';
import { Network, Loader2, ArrowRight, Download, ChevronRight, ChevronDown, Check, Sparkles, RefreshCw, Layers, Star } from 'lucide-react';
import { MindMap } from '../types';
import SourceSelector from './SourceSelector';
import { ExtractedSourceData } from '../utils/sourceExtractor';
import StudyChatPanel from './StudyChatPanel';
import MindMapViewer from './MindMapViewer';

export default function MyMindMapsSubView() {
  const [maps, setMaps] = useState<MindMap[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Creation States
  const [showGenerator, setShowGenerator] = useState(false);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [sourceData, setSourceData] = useState<ExtractedSourceData | null>(null);
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish' | 'Custom'>('English');
  const [customLanguageText, setCustomLanguageText] = useState('');
  const [mindMapStyle, setMindMapStyle] = useState('Expandable Tree Map');
  const [detailLevel, setDetailLevel] = useState<'comprehensive' | 'detailed' | 'overview'>('comprehensive');
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const genInFlightRef = React.useRef(false);

  // Active Map View
  const [activeMap, setActiveMap] = useState<MindMap | null>(null);

  const stylesList = [
    'Expandable Tree Map',
    'Exhaustive Detail Map'
  ];

  const fetchMaps = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/mindmap/my-maps', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      if (response.ok) {
        const data = await response.json();
        const list = data.mindMaps || [];
        setMaps(list);
        if (list.length > 0 && !activeMap) {
          // don't auto-set to keep listing clean
        }
      } else {
        const errData = await response.json();
        setError(errData.error || 'Failed to fetch AI mind maps.');
      }
    } catch (err) {
      setError('Connection parameters offline.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMaps();
  }, []);

  useEffect(() => {
    const pendingMapId = localStorage.getItem('pending_view_map_id');
    if (pendingMapId) {
      localStorage.removeItem('pending_view_map_id');
      const fetchSingleMap = async () => {
        try {
          const res = await fetch(`/api/mindmap/get/${pendingMapId}`, {
            headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
          });
          if (res.ok) {
            const data = await res.json();
            if (data.mindmap) {
              setActiveMap(data.mindmap);
            }
          }
        } catch (err) {
          console.error("Failed to load pending mindmap", err);
        }
      };
      fetchSingleMap();
    }
  }, []);

  const handleGenerateMindMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourceData) {
      setGenError('Please select a study source and provide valid inputs first.');
      return;
    }
    if (genInFlightRef.current || generating) return;
    genInFlightRef.current = true;

    setGenerating(true);
    setGenError('');
    try {
      const response = await fetch('/api/mindmap/generate-standalone', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          youtubeUrl: sourceData.youtubeUrl || (sourceData.sourceType === 'youtube' ? youtubeUrl : 'text-source'),
          language,
          customLanguageText,
          mindMapStyle,
          detailLevel,
          extractedText: sourceData.extractedText || undefined,
          videoTitle: sourceData.title
        })
      });

      if (response.ok) {
        const data = await response.json();
        const newMap = data.mindMap;
        setMaps(prev => [newMap, ...prev]);
        setActiveMap(newMap);
        setShowGenerator(false);
        setYoutubeUrl('');
        setSourceData(null);
        if (data.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
        }
      } else {
        const errData = await response.json();
        setGenError(errData.error || 'Failed to generate mind map.');
      }
    } catch (err) {
      setGenError('Failed to establish contact with the generation services.');
    } finally {
      setGenerating(false);
      genInFlightRef.current = false;
    }
  };

  // Helper to trigger PNG export by rendering to Canvas
  const downloadAsPNG = () => {
    if (!activeMap) return;
    try {
      const parsed = JSON.parse(activeMap.mindMapJson);
      
      // We will draw a schematic text hierarchy on canvas and trigger download
      const canvas = document.createElement('canvas');
      canvas.width = 1200;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Fill Background
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw Header
      ctx.font = 'bold 24px sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(activeMap.title || 'AI Interactive Mind Map', 50, 60);

      ctx.font = 'italic 14px sans-serif';
      ctx.fillStyle = '#a78bfa';
      ctx.fillText(`Style: ${activeMap.mindMapStyle} | Language: ${activeMap.language}`, 50, 90);

      ctx.font = '12px monospace';
      ctx.fillStyle = '#64748b';
      ctx.fillText('Generated by Topper Notes Mind Map Studio', 50, 115);

      // Recursive schematic outline drawing
      let currentY = 180;
      const drawNode = (node: any, depth: number) => {
        if (currentY > 850) return;
        
        // Draw connector link line
        if (depth > 0) {
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(30 + (depth - 1) * 70, currentY - 15);
          ctx.lineTo(30 + depth * 70, currentY + 10);
          ctx.stroke();
        }

        // Title box color matching
        ctx.fillStyle = depth === 0 ? '#8b5cf6' : depth === 1 ? '#06b6d4' : '#1e293b';
        ctx.fillRect(50 + depth * 70, currentY, 400 - (depth * 20), 30);
        
        ctx.font = '13px sans-serif';
        ctx.fillStyle = depth === 2 ? '#94a3b8' : '#ffffff';
        ctx.fillText(node.title || '', 60 + depth * 70, currentY + 20, 360);

        currentY += 45;

        if (node.children && Array.isArray(node.children)) {
          node.children.forEach((child: any) => drawNode(child, depth + 1));
        }
      };

      drawNode(parsed, 0);

      // Create download link
      const link = document.createElement('a');
      link.download = `topper_mindmap_${activeMap.id}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (e) {
      alert('Fail printing graphical diagram canvas.');
    }
  };

  return (
    <div className="space-y-6 animate-fade-in" id="ai-mind-maps-view">
      
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white flex items-center gap-2">
            <Network style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-8 w-8" />
            AI Mind Maps
          </h2>
          <p className="text-zinc-400 text-sm mt-1">
            Generate clean structured concept hierarchies, chapters flows, and relationship maps directly from video lectures.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={() => {
              setShowGenerator(!showGenerator);
              setActiveMap(null);
            }}
            style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
            className="flex items-center gap-1.5 rounded-lg hover:opacity-90 px-4 py-2.5 text-xs font-bold transition-all shadow-lg cursor-pointer"
          >
            <Sparkles className="h-4 w-4" />
            Create Mind Map
          </button>
          <button 
            onClick={fetchMaps}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-800 hover:bg-zinc-900 bg-[#121214] px-3.5 py-2.5 text-xs font-bold text-zinc-300 transition-all cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Generator Form */}
      {showGenerator && (
        <div className="rounded-3xl border border-white/10 bg-[#121214] p-6 space-y-6 animate-fade-in relative overflow-hidden">
          
          <div className="space-y-1.5">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" /> Setup Standalone Mind Map Curation
            </h3>
            <p className="text-xs text-zinc-400">
              Provide your lecture source. Note: this service utilizes a fresh transcript or text stream directly.
            </p>
          </div>

          <form onSubmit={handleGenerateMindMap} className="space-y-4">
            <div className="space-y-2">
              <SourceSelector 
                token={localStorage.getItem('token') || ''}
                onChange={(data) => {
                  setSourceData(data);
                  if (data && data.sourceType === 'youtube' && data.youtubeUrl) {
                    setYoutubeUrl(data.youtubeUrl);
                  }
                }}
                initialData={sourceData}
                onError={(err) => setGenError(err || '')}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono">STEP 2: TARGET LANGUAGE</label>
                <div className="flex bg-[#1e1e24] p-1 rounded-xl border border-zinc-800">
                  {['English', 'Hindi', 'Hinglish', 'Custom'].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLanguage(l as any)}
                      style={language === l ? { backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' } : {}}
                      className={`flex-1 text-center py-2 text-xs font-bold rounded-lg transition-all ${language === l ? '' : 'text-zinc-400 hover:text-white'}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                {language === 'Custom' && (
                  <input
                    type="text"
                    required
                    placeholder="Type custom language (e.g., German, Spanish)..."
                    value={customLanguageText}
                    onChange={(e) => setCustomLanguageText(e.target.value)}
                    className="w-full bg-[#1e1e24] text-white border border-zinc-800 focus:border-white/40 rounded-xl px-3.5 py-2 text-xs focus:outline-none mt-2"
                  />
                )}
              </div>

              <div className="space-y-2">
                <label className="text-xs text-zinc-400 font-mono">STEP 3: GRAPHICAL OUTLINE STYLE</label>
                <select
                  value={mindMapStyle}
                  onChange={(e) => setMindMapStyle(e.target.value)}
                  className="w-full bg-[#1e1e24] text-white border border-zinc-800 focus:border-white/40 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none cursor-pointer"
                >
                  {stylesList.map((st) => (
                    <option key={st} value={st}>{st}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 md:col-span-2">
                <label className="text-xs text-zinc-400 font-mono flex items-center justify-between">
                  <span>STEP 4: DETAIL & DEPTH COVERAGE</span>
                  <span className="text-[10px] text-emerald-400 font-bold uppercase">Recommended: Comprehensive</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setDetailLevel('comprehensive')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      detailLevel === 'comprehensive'
                        ? 'border-emerald-500/50 bg-emerald-500/10 text-white'
                        : 'border-zinc-800 bg-[#1e1e24] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-emerald-300 flex items-center justify-between">
                      <span>Exhaustive / All Details</span>
                      {detailLevel === 'comprehensive' && <span className="text-[10px] bg-emerald-500/30 text-emerald-200 px-1.5 py-0.5 rounded">Selected</span>}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      Covers 100% of all chapters, subtopics, formulas, definitions, and examples without omission.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailLevel('detailed')}
                    style={detailLevel === 'detailed' ? { borderColor: 'var(--brand-primary, #6366f1)', backgroundColor: 'rgba(255,255,255,0.08)' } : {}}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      detailLevel === 'detailed'
                        ? 'text-white'
                        : 'border-zinc-800 bg-[#1e1e24] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-zinc-200 flex items-center justify-between">
                      <span>High Detail</span>
                      {detailLevel === 'detailed' && (
                        <span 
                          style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
                          className="text-[10px] px-1.5 py-0.5 rounded font-bold"
                        >
                          Selected
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      Deep conceptual tree covering all primary and secondary themes with key subpoints.
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDetailLevel('overview')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      detailLevel === 'overview'
                        ? 'border-sky-500/50 bg-sky-500/10 text-white'
                        : 'border-zinc-800 bg-[#1e1e24] text-zinc-400 hover:text-white'
                    }`}
                  >
                    <div className="text-xs font-bold text-sky-300 flex items-center justify-between">
                      <span>Core Overview</span>
                      {detailLevel === 'overview' && <span className="text-[10px] bg-sky-500/30 text-sky-200 px-1.5 py-0.5 rounded">Selected</span>}
                    </div>
                    <div className="text-[11px] text-zinc-400 mt-1 leading-snug">
                      Focuses on primary structural pillars and high-level architectural milestones.
                    </div>
                  </button>
                </div>
              </div>
            </div>

            {genError && (
              <div className="text-xs text-rose-400 font-medium bg-rose-500/10 rounded-xl border border-rose-500/20 p-3">
                ⚠️ {genError}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-3">
              <button 
                type="button"
                onClick={() => setShowGenerator(false)}
                className="px-4 py-2 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                disabled={generating}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={generating}
                style={{ backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)' }}
                className="flex items-center gap-1.5 rounded-lg hover:opacity-90 px-5 py-2.5 text-xs font-bold shadow-lg transition-all cursor-pointer disabled:opacity-40"
              >
                {generating ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analyzing Subtitles & Building Map...
                  </>
                ) : (
                  <>
                    Synthesize Mind Map <ArrowRight className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Main View Grid / Screen */}
      {activeMap ? (() => {
        let mindmapContextText = "";
        try {
          const parsed = JSON.parse(activeMap.mindMapJson || '{}');
          mindmapContextText = `
Mind Map Title: ${activeMap.title || activeMap.videoTitle}
Style: ${activeMap.mindMapStyle || 'Expandable Tree Map'}
Language: ${activeMap.language || 'English'}
Hierarchy / Structure:
${JSON.stringify(parsed, null, 2)}
`;
        } catch (err) {
          mindmapContextText = `
Mind Map Title: ${activeMap.title || activeMap.videoTitle}
Style: ${activeMap.mindMapStyle || 'Expandable Tree Map'}
Language: ${activeMap.language || 'English'}
Raw Content:
${activeMap.mindMapJson || ''}
`;
        }

        return (
          <div className="flex flex-col lg:flex-row gap-6 animate-fade-in w-full">
            <div className="flex-1 space-y-6 min-w-0">
              <div className="flex items-center justify-between gap-3 bg-[#131316] p-4 rounded-2xl border border-white/5">
                <button 
                  onClick={() => setActiveMap(null)}
                  className="text-xs text-zinc-400 hover:text-white flex items-center gap-1.5 cursor-pointer font-bold"
                >
                  ← Back to Maps Gallery
                </button>
                <div className="flex items-center gap-3">
                  <span 
                    style={{ borderColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary, #6366f1)' }}
                    className="text-[10px] uppercase font-mono px-2.5 py-1 rounded bg-white/5 font-bold border"
                  >
                    {activeMap.mindMapStyle}
                  </span>
                  <button 
                    onClick={downloadAsPNG}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white transition-all cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Export PNG
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xl font-bold text-white leading-tight">{activeMap.title || activeMap.videoTitle}</h3>
                <p className="text-xs text-zinc-500 font-mono">Source Lecture: {activeMap.sourceUrl || "App Note Summary"}</p>
              </div>

              {/* Interactive Graphical Map Viewer (Pastel Bubble / Double Bubble / Tree) */}
              <MindMapViewer
                mindMapJson={activeMap.mindMapJson}
                title={activeMap.title || activeMap.videoTitle || 'Mind Map'}
                sourceUrl={activeMap.sourceUrl}
                styleName={activeMap.mindMapStyle}
              />
            </div>

            {/* Context-aware study chat */}
            <StudyChatPanel
              contextText={mindmapContextText}
              materialTitle={activeMap.title || activeMap.videoTitle}
              materialType="mindmap"
            />
          </div>
        );
      })() : (
        /* Listings gallery */
        <>
          {loading ? (
            <div className="p-20 text-center space-y-3">
              <div className="flex justify-center">
                <Loader2 style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-9 w-9 animate-spin" />
              </div>
              <p className="text-xs text-zinc-500 font-mono uppercase tracking-wide">Compiling academic node graphs...</p>
            </div>
          ) : error ? (
            <div className="p-8 text-center rounded-2xl bg-rose-500/10 border border-rose-500/20 max-w-md mx-auto space-y-2">
              <p className="text-xs font-semibold text-rose-300">{error}</p>
            </div>
          ) : (maps.length === 0) ? (
            <div className="rounded-3xl border border-white/5 bg-[#151515] p-10 text-center max-w-lg mx-auto space-y-5">
              <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center mx-auto text-amber-450">
                <Network className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-base font-bold text-zinc-200">
                  No Mind Maps Generated Yet!
                </h4>
                <p className="text-xs text-zinc-500 leading-relaxed max-w-sm mx-auto">
                  Click the 'Create Mind Map from YouTube' button above, or toggle structural nodes inside any saved note.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {maps
                .map((m) => (
                  <div 
                    key={m.id}
                    onClick={() => setActiveMap(m)}
                    className="rounded-2xl border border-white/5 bg-[#151515] p-5 space-y-4 hover:border-white/20 transition-all duration-300 cursor-pointer flex flex-col justify-between group"
                  >
                    <div className="space-y-3">
                      <div className="flex justify-between items-start gap-2">
                        <span 
                          style={{ color: 'var(--brand-primary, #6366f1)', borderColor: 'var(--brand-primary, #6366f1)' }}
                          className="text-[10px] bg-white/5 border px-2 py-0.5 rounded font-bold uppercase tracking-wider"
                        >
                          {m.mindMapStyle || "Expandable Tree Map"}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-zinc-500 font-mono">
                            {new Date(m.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      </div>

                    <div>
                      <h4 className="text-xs font-bold text-zinc-200 group-hover:text-white transition-colors line-clamp-2 leading-relaxed">
                        {m.title || m.videoTitle}
                      </h4>
                      {m.language && (
                        <p className="text-[10px] text-zinc-500 font-mono mt-1">Language: {m.language}</p>
                      )}
                    </div>
                  </div>

                  <div className="border-t border-white/5 pt-3 flex justify-between items-center text-[10px] font-mono text-zinc-500">
                     <span 
                       style={{ color: 'var(--brand-primary, #6366f1)' }}
                       className="flex items-center gap-1 font-bold uppercase tracking-wider group-hover:underline"
                     >
                      See Visual Tree →
                     </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// -------------------------------------------------------------
// Pure Component recursive Interactive Mind Map Visualizer
// -------------------------------------------------------------
interface MapNode {
  title: string;
  style?: string;
  children?: MapNode[];
}

function MapRenderTree({ data }: { data: MapNode }) {
  return (
    <div className="flex flex-col items-center">
      <TreeNodeItem node={data} depth={0} isLast={true} />
    </div>
  );
}

function TreeNodeItem({ node, depth, isLast }: { node: MapNode; depth: number; isLast: boolean }) {
  const [collapsed, setCollapsed] = useState(false);
  const hasChildren = node.children && node.children.length > 0;

  // Node hierarchy styling colors
  const pillClass = 
    depth === 0 
      ? 'shadow-xl text-sm font-extrabold px-6 py-4 rounded-2xl border-2'
      : depth === 1
        ? 'bg-[#18181c] text-white shadow-md text-xs font-bold px-4 py-2.5 rounded-xl border'
        : 'bg-[#18181c] text-zinc-300 text-xs px-3.5 py-2.5 rounded-lg border border-zinc-800';

  const pillDynamicStyle = 
    depth === 0
      ? { backgroundColor: 'var(--brand-primary, #6366f1)', color: 'var(--brand-primary-btn-text, #ffffff)', borderColor: 'var(--brand-secondary, #38bdf8)' }
      : depth === 1
        ? { borderColor: 'var(--brand-primary, #6366f1)' }
        : {};

  return (
    <div className="flex flex-col items-center relative w-full my-2 animate-fade-in">
      {/* Node Button Card */}
      <div className="flex items-center gap-2 group z-10">
        <div 
          style={pillDynamicStyle}
          className={`${pillClass} max-w-sm text-center select-none transition-all duration-300 transform group-hover:scale-[1.02]`}
        >
          {node.title}
        </div>
        
        {hasChildren && (
          <button 
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="h-6 w-6 rounded-full bg-zinc-850 border border-zinc-750 flex items-center justify-center text-zinc-400 hover:text-white transition-all hover:bg-zinc-800 cursor-pointer"
          >
            {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>

      {/* Children branches connector lines */}
      {hasChildren && !collapsed && (
        <React.Fragment>
          {/* Vertical direct link line */}
          <div className="h-8 w-0.5 bg-zinc-800" />
          
          {/* Row wrap of subnodes */}
          <div className="flex flex-col md:flex-row justify-center items-start gap-4 md:gap-8 w-full relative pt-2">
            {node.children!.map((child, idx) => (
              <TreeNodeItem 
                key={idx}
                node={child}
                depth={depth + 1}
                isLast={idx === node.children!.length - 1}
              />
            ))}
          </div>
        </React.Fragment>
      )}
    </div>
  );
}
