import React, { useState, useEffect } from 'react';
import { Note, MindMap, User } from '../../types';
import TeacherPendingState from './TeacherPendingState';
import { isInstituteStudentUser } from '../../utils/b2bUtils';
import { 
  Network, 
  Plus, 
  Minus, 
  RotateCcw, 
  Loader2, 
  Sparkles, 
  Layers, 
  AlertCircle,
  Palette
} from 'lucide-react';
import MindMapViewer from '../MindMapViewer';
import { classifyError } from '../../utils/errorMapper';
import { EliteMindMapIllustration } from '../illustrations/EliteIllustrations';
import { useSiteConfig } from '../../context/SiteConfigContext';

interface MindMapWorkspaceProps {
  note: Note;
  user?: User;
  onAskAI?: (nodeContext?: string) => void;
}

const MINDMAP_STYLES = [
  'Expandable Tree Map',
  'Exhaustive Detail Map'
];

export default function MindMapWorkspace({
  note,
  user,
  onAskAI
}: MindMapWorkspaceProps) {
  const { cms } = useSiteConfig();
  const isInstituteStudent = isInstituteStudentUser(user, note);
  const [mindMap, setMindMap] = useState<MindMap | null>(null);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [selectedStyle, setSelectedStyle] = useState<string>(MINDMAP_STYLES[0]);

  const inFlightRef = React.useRef(false);

  // Check if mind map exists on mount / note switch
  useEffect(() => {
    let isMounted = true;
    setMindMap(null);
    setError('');
    setSelectedStyle(MINDMAP_STYLES[0]);

    const fetchExistingMap = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('token') || '';
        const res = await fetch(`/api/mindmap/get/${note.id}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (res.ok) {
          const data = await res.json();
          const found = data.mindmap || data.mindMap;
          if (isMounted) {
            setMindMap(found || null);
            if (found && (found.style || found.mindMapStyle)) {
              setSelectedStyle(found.style || found.mindMapStyle);
            }
          }
        } else if (isMounted) {
          setMindMap(null);
        }
      } catch (err) {
        console.error("Error fetching mind map:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchExistingMap();
    return () => {
      isMounted = false;
    };
  }, [note.id]);

  // Generate automatically from note with synchronous in-flight guard
  const handleGenerateNow = async (forceRegenerate = false) => {
    if (isInstituteStudent) {
      setError('Concept mind maps must be generated and published by your institute instructor.');
      return;
    }
    if (inFlightRef.current || generating) return;
    inFlightRef.current = true;
    setGenerating(true);
    setError('');
    try {
      const token = localStorage.getItem('token') || '';
      const res = await fetch('/api/mindmap/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          noteId: note.id,
          title: note.title,
          noteText: note.notesText,
          mindMapStyle: selectedStyle,
          forceRegenerate
        })
      });

      const data = await res.json();
      if (!res.ok) {
        const classified = classifyError(data || res.statusText, res.status);
        throw new Error(classified.error);
      }

      const newMap = data.mindmap || data.mindMap;
      if (newMap) {
        setMindMap(newMap);
        if (data.creditsRemaining !== undefined) {
          window.dispatchEvent(new CustomEvent('sync-credits', { detail: data.creditsRemaining }));
        }
      }
    } catch (err: any) {
      console.error(err);
      const classified = classifyError(err);
      setError(classified.error);
    } finally {
      setGenerating(false);
      inFlightRef.current = false;
    }
  };

  // Convert note to structured JSON fallback if server returns minimal text
  const mindMapJsonString = React.useMemo(() => {
    if (!mindMap) return '';
    if (typeof mindMap.mindMapJson === 'string') return mindMap.mindMapJson;
    if (typeof (mindMap as any).mapData === 'string') return (mindMap as any).mapData;
    if (typeof mindMap.mindMapJson === 'object') return JSON.stringify(mindMap.mindMapJson);
    return '';
  }, [mindMap]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] text-[#B7AE9E] gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-[#7C4DEF]" />
        <p className="text-sm">Loading concept map...</p>
      </div>
    );
  }

  // State 1: Generator Setup Screen
  if (!mindMap || !mindMapJsonString) {
    if (isInstituteStudent) {
      return (
        <TeacherPendingState
          featureName="Concept Mind Map"
          title="Concept Mind Map Unavailable"
          description="Your institute teacher has not generated a concept mind map for this material yet. Please check back later or contact your instructor."
          mascotSrc={cms.mindmapMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_9.59.52_PM_16bbf87a.png"}
          noteTitle={note.title}
        />
      );
    }
    return (
      <div className="w-full max-w-2xl mx-auto py-12 px-4 sm:px-6 text-center animate-fade-in space-y-8">
        
        {/* Mascot Mind Map Illustration with Round #7C4DEF Glow */}
        <div className="relative mx-auto mb-2 flex items-center justify-center animate-fade-in">
          {/* Round Glow Effect in #7C4DEF */}
          <div className="absolute inset-0 m-auto w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-[#7C4DEF]/35 blur-xl pointer-events-none" />
          
          <img src={cms.mindmapMascotImageUrl || "/assets/aistudio/Screenshot_2026-10-24_at_9.59.52_PM_16bbf87a.png"}
            alt={`${cms.siteName || 'EliteLearnX'} Mind Map Mascot`}
            className="relative w-28 h-28 sm:w-32 sm:h-32 object-contain drop-shadow-[0_0_20px_rgba(124,77,239,0.7)] select-none"
          loading="lazy" decoding="async" />
        </div>

        <div className="space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-[#7C4DEF]/15 text-[#C3B1FF] border border-[#7C4DEF]/30">
            <Network className="h-4 w-4 text-[#C3B1FF]" />
            <span>Relational Knowledge Graph</span>
          </div>
          <h2 className="text-3xl font-extrabold text-[#F4F0E8] tracking-tight">
            AI Concept Mind Map
          </h2>
          <p className="text-sm text-[#B7AE9E] max-w-md mx-auto">
            Visualize the architectural relations, key hierarchies, and equations of <span className="text-[#F4F0E8] font-semibold">{note.title}</span>.
          </p>
        </div>

        <div className="p-6 sm:p-8 rounded-3xl bg-[#FFFFFF] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] shadow-sm space-y-6 text-left">
          
          <div className="space-y-3">
            <label className="text-xs font-semibold text-[#625F58] dark:text-[#B7AE9E] uppercase tracking-wider block">
              Mind Map Visual Style
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {MINDMAP_STYLES.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedStyle(st)}
                  className={`p-4 rounded-2xl text-xs font-medium transition-all cursor-pointer text-left flex flex-col justify-between gap-2 ${
                    selectedStyle === st
                      ? 'bg-[#F0EFEC] dark:bg-[#302D26] text-[#171613] dark:text-[#F4F0E8] border-2 border-[#7C4DEF] shadow-[0_2px_8px_rgba(124,77,239,0.25)]'
                      : 'bg-[#FFFFFF] dark:bg-[#211F1B] text-[#625F58] dark:text-[#B7AE9E] hover:text-[#171613] dark:hover:text-[#F4F0E8] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F]'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-bold text-sm text-[#171613] dark:text-[#F4F0E8]">{st}</span>
                    {selectedStyle === st && <span className="h-2.5 w-2.5 rounded-full bg-[#7C4DEF] shrink-0" />}
                  </div>
                  <p className="text-[11px] text-[#625F58] dark:text-[#B7AE9E] font-normal leading-relaxed">
                    {st === 'Expandable Tree Map'
                      ? 'Interactive tree map with expandable branches, circular controls, and left-to-right hierarchy.'
                      : 'Exhaustive breakdown covering 100% of concepts, definitions, mechanisms, and formulas.'}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => handleGenerateNow()}
            disabled={generating}
            className="w-full py-3.5 rounded-2xl bg-[#7C4DEF] hover:bg-[#6a3ed6] text-white font-bold text-sm transition-all shadow-[0_4px_14px_rgba(124,77,239,0.3)] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 active:scale-[0.99]"
          >
            {generating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Generating Mind Map Tree with AI...</span>
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 text-[#C3B1FF]" />
                <span>Generate Concept Map</span>
              </>
            )}
          </button>
        </div>

      </div>
    );
  }

  // State 2: Interactive Mind Map Canvas Viewer
  return (
    <div className="w-full max-w-5xl mx-auto py-6 sm:py-8 px-4 sm:px-6 text-left animate-fade-in space-y-6">
      
      {/* Top Bar with Styles Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E5DACE] dark:border-[#3B372F]">
        <div className="flex items-center gap-3">
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#171613] dark:text-[#F4F0E8]">
            Concept Map
          </span>
          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#7C4DEF]/15 text-[#7C4DEF] dark:text-[#C3B1FF] border border-[#7C4DEF]/30">
            {note.title}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-[#F0EFEC] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] rounded-xl px-2.5 py-1.5">
            <Palette className="h-3.5 w-3.5 text-[#7C4DEF]" />
            <select
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value)}
              title="Switch Visual Representation (No AI Calls)"
              className="bg-transparent text-xs font-semibold text-[#171613] dark:text-[#F4F0E8] focus:outline-none cursor-pointer"
            >
              {MINDMAP_STYLES.map(st => (
                <option key={st} value={st} className="bg-[#FFFFFF] dark:bg-[#26241F] text-[#171613] dark:text-[#F4F0E8]">{st}</option>
              ))}
            </select>
          </div>

          {onAskAI && (
            <button
              type="button"
              onClick={() => onAskAI(`Explain the key relationships shown in this mind map for ${note.title}`)}
              className="text-xs text-[#7C4DEF] dark:text-[#C3B1FF] hover:text-[#171613] dark:hover:text-white flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFFFFF] dark:bg-[#211F1B] border border-[#E5DACE] dark:border-[#3B372F] hover:bg-[#F0EFEC] active:bg-[#F0EFEC] dark:hover:bg-[#302D26] transition-colors cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ask AI</span>
            </button>
          )}
        </div>
      </div>

      {/* Embedded Full MindMapViewer Component */}
      <div className="w-full rounded-3xl bg-[#FFFFFF] dark:bg-[#26241F] border border-[#E5DACE] dark:border-[#3B372F] overflow-hidden shadow-sm p-2 sm:p-4">
        <MindMapViewer
          mindMapJson={mindMapJsonString}
          title={note.title}
          styleName={selectedStyle}
          defaultViewMode={selectedStyle === 'Expandable Tree Map' ? 'expandable-tree' : 'exhaustive'}
        />
      </div>

    </div>
  );
}
