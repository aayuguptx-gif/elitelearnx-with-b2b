import React, { useState, useMemo } from 'react';
import { 
  Network, 
  Sparkles, 
  GitCompare, 
  FolderTree, 
  Palette, 
  Layers, 
  ListTree, 
  Search, 
  ChevronRight, 
  ChevronDown, 
  Check, 
  Copy, 
  Maximize2, 
  Minimize2,
  BookOpen,
  Atom,
  HelpCircle,
  Plus,
  Minus,
  RotateCcw,
  AlertCircle
} from 'lucide-react';

interface MindMapViewerProps {
  mindMapJson: string;
  title: string;
  sourceUrl?: string;
  styleName?: string;
  defaultViewMode?: 'tree' | 'exhaustive' | 'expandable-tree' | string;
}

// Recursively count nodes and gather all text
function analyzeMindMap(node: any): { totalNodes: number; maxDepth: number; branches: number } {
  if (!node) return { totalNodes: 0, maxDepth: 0, branches: 0 };
  let count = 1;
  let maxD = 0;
  const branches = (node.children || []).length;

  const traverse = (n: any, depth: number) => {
    if (depth > maxD) maxD = depth;
    if (n.children && Array.isArray(n.children)) {
      count += n.children.length;
      n.children.forEach((c: any) => traverse(c, depth + 1));
    }
  };

  traverse(node, 0);
  return { totalNodes: count, maxDepth: maxD, branches };
}

// Convert mind map node hierarchy to Markdown outline text
function convertToMarkdown(node: any, depth: number = 0): string {
  if (!node) return '';
  const indent = '  '.repeat(depth);
  const bullet = depth === 0 ? `# ${node.title || 'Central Topic'}` : `${indent}- **${node.title || ''}**`;
  let result = bullet + '\n';
  if (node.children && Array.isArray(node.children)) {
    for (const child of node.children) {
      result += convertToMarkdown(child, depth + 1);
    }
  }
  return result;
}

export default function MindMapViewer({
  mindMapJson,
  title,
  sourceUrl,
  styleName,
  defaultViewMode
}: MindMapViewerProps) {
  const parsedData = useMemo(() => {
    try {
      const parsed = typeof mindMapJson === 'string' ? JSON.parse(mindMapJson) : mindMapJson;
      if (parsed && (parsed.error || parsed.message)) {
        return { error: parsed.error || parsed.message, title: 'Error', children: [] };
      }
      return parsed || { title: title || 'Concept Map', children: [] };
    } catch (e) {
      return { title: title || 'Concept Map', children: [] };
    }
  }, [mindMapJson, title]);

  const viewMode = useMemo<'exhaustive' | 'expandable-tree'>(() => {
    if (defaultViewMode === 'exhaustive') return 'exhaustive';
    if (defaultViewMode === 'expandable-tree' || defaultViewMode === 'tree') return 'expandable-tree';
    const s = (styleName || parsedData.style || '').toLowerCase();
    if (s.includes('exhaustive') || s.includes('detail') || s.includes('comprehensive')) {
      return 'exhaustive';
    }
    return 'expandable-tree';
  }, [defaultViewMode, styleName, parsedData]);

  const [searchTerm, setSearchTerm] = useState('');
  const [expandAll, setExpandAll] = useState(true);
  const [copied, setCopied] = useState(false);

  // Analysis metrics
  const stats = useMemo(() => analyzeMindMap(parsedData), [parsedData]);

  const handleCopyMarkdown = () => {
    const md = convertToMarkdown(parsedData);
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (parsedData.error) {
    return (
      <div className="p-8 rounded-3xl bg-[#FBE8E6] border border-[#B42318]/20 text-[#B42318] text-sm flex flex-col items-center justify-center gap-3 text-center min-h-[350px]">
        <AlertCircle className="h-8 w-8 text-[#B42318]" />
        <p className="font-bold text-base">Content Processing Failure</p>
        <p className="text-xs text-[#625F58] max-w-md">{parsedData.error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4 w-full">
      {/* Authoritative Header Info & Stats Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FFFFFF] p-3 rounded-2xl border border-[#E5DACE] shadow-xs">
        <div className="flex items-center gap-2">
          <span className="text-xs font-mono uppercase tracking-widest text-[#7C4DEF] font-bold px-2.5 py-1 rounded-lg bg-[#E9DFFF] border border-[#7C4DEF]/30">
            {styleName || (viewMode === 'expandable-tree' ? 'Expandable Tree Map' : 'Exhaustive Detail Map')}
          </span>
        </div>

        {/* Global Details Badge */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F0EFEC] border border-[#E5DACE] text-[11px] text-[#625F58] font-medium">
            <Atom className="h-3 w-3 text-[#7C4DEF]" />
            <span><strong className="text-[#171613]">{stats.totalNodes}</strong> points</span>
            <span className="text-[#8A867D]">•</span>
            <span><strong className="text-[#171613]">{stats.branches}</strong> main branches</span>
          </div>

          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-[11px] font-medium transition-colors border border-[#E5DACE] cursor-pointer"
            title="Copy entire mind map structure as Markdown outline"
          >
            {copied ? <Check className="h-3 w-3 text-[#7C4DEF]" /> : <Copy className="h-3 w-3 text-[#625F58]" />}
            {copied ? 'Copied Outline' : 'Copy Outline'}
          </button>
        </div>
      </div>

      {/* Main Map Render Area - Strictly One Authoritative Renderer */}
      {viewMode === 'expandable-tree' ? (
        <ExpandableTreeMapView data={parsedData} />
      ) : (
        <ExhaustiveDetailView 
          data={parsedData} 
          mapTitle={title} 
          searchTerm={searchTerm} 
          setSearchTerm={setSearchTerm}
          expandAll={expandAll}
          setExpandAll={setExpandAll}
          totalCount={stats.totalNodes}
        />
      )}
    </div>
  );
}

// =========================================================================
// EXHAUSTIVE DETAIL VIEW COMPONENT
// Breaks down every single chapter, subtopic, definition, and detail
// =========================================================================
function ExhaustiveDetailView({
  data,
  mapTitle,
  searchTerm,
  setSearchTerm,
  expandAll,
  setExpandAll,
  totalCount
}: {
  data: any;
  mapTitle: string;
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  expandAll: boolean;
  setExpandAll: (val: boolean) => void;
  totalCount: number;
}) {
  const branches: any[] = data.children || [];

  // Filter branches based on search query
  const filteredBranches = useMemo(() => {
    if (!searchTerm.trim()) return branches;
    const term = searchTerm.toLowerCase();

    const matches = (node: any): boolean => {
      if ((node.title || '').toLowerCase().includes(term)) return true;
      if (node.children && Array.isArray(node.children)) {
        return node.children.some((c: any) => matches(c));
      }
      return false;
    };

    return branches.filter(b => matches(b));
  }, [branches, searchTerm]);

  return (
    <div className="rounded-3xl border border-[#E5DACE] bg-[#FFFFFF] p-5 sm:p-7 space-y-6 shadow-xs">
      {/* Header controls bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#E5DACE] pb-5">
        <div>
          <h3 className="text-lg font-extrabold text-[#171613] flex items-center gap-2">
            <ListTree className="h-5 w-5 text-[#7C4DEF]" />
            Detailed Concept Breakdown
          </h3>
          <p className="text-xs text-[#625F58] mt-1">
            Complete exhaustive outline covering every theme, subtopic, mechanism, and detail from the lecture.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {/* Search filter input */}
          <div className="relative min-w-[220px]">
            <Search className="h-3.5 w-3.5 text-[#766C78] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search concepts..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-[#FFFCF7] text-[#171613] placeholder:text-[#766C78] text-xs pl-8 pr-3 py-2 rounded-xl border border-[#E5DACE] focus:border-[#7C4DEF] focus:outline-none transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#766C78] hover:text-[#171613] text-xs cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* Expand/Collapse Toggle */}
          <button
            onClick={() => setExpandAll(!expandAll)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-semibold border border-[#E5DACE] transition-colors cursor-pointer whitespace-nowrap"
          >
            {expandAll ? (
              <>
                <Minimize2 className="h-3.5 w-3.5 text-[#625F58]" />
                Collapse All
              </>
            ) : (
              <>
                <Maximize2 className="h-3.5 w-3.5 text-[#625F58]" />
                Expand All
              </>
            )}
          </button>
        </div>
      </div>

      {/* Central Topic Banner */}
      <div className="bg-[#E9DFFF] border border-[#7C4DEF]/30 rounded-2xl p-4 sm:p-5 flex items-center justify-between">
        <div className="space-y-1">
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#7C4DEF] font-bold">
            Central Subject / Core Theme
          </span>
          <h2 className="text-xl sm:text-2xl font-black text-[#171613] tracking-tight">
            {data.title || mapTitle || 'Subject Overview'}
          </h2>
        </div>
        <div className="hidden sm:flex items-center gap-2">
          <span className="text-xs px-3 py-1.5 rounded-xl bg-[#FFFFFF] text-[#7C4DEF] font-mono font-bold border border-[#7C4DEF]/30 shadow-xs">
            {branches.length} Chapters Mapped
          </span>
        </div>
      </div>

      {/* Branches List */}
      <div className="grid grid-cols-1 gap-4">
        {filteredBranches.length === 0 ? (
          <div className="p-10 text-center text-[#8A867D] text-sm">
            No concepts match "{searchTerm}". Try clearing your search.
          </div>
        ) : (
          filteredBranches.map((branch: any, bIdx: number) => (
            <DetailedBranchCard 
              key={bIdx} 
              branch={branch} 
              index={bIdx} 
              forceExpand={expandAll} 
            />
          ))
        )}
      </div>
    </div>
  );
}

// Color palette for branches
const BRANCH_PALETTES = [
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#DCEDE2] text-[#171613] border-[#E5DACE]', dot: 'bg-[#7C4DEF]' },
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30', dot: 'bg-[#7C4DEF]' },
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#F9E1D7] text-[#171613] border-[#E5DACE]', dot: 'bg-[#7C4DEF]' },
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#F0EFEC] text-[#171613] border-[#E5DACE]', dot: 'bg-[#7C4DEF]' },
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#E9DFFF] text-[#7C4DEF] border-[#7C4DEF]/30', dot: 'bg-[#7C4DEF]' },
  { border: 'border-[#E5DACE]', bg: 'bg-[#FFFFFF]', badge: 'bg-[#DCEDE2] text-[#171613] border-[#E5DACE]', dot: 'bg-[#7C4DEF]' }
];

// Single Chapter/Thematic Branch Card
function DetailedBranchCard({ branch, index, forceExpand }: { branch: any; index: number; forceExpand: boolean }) {
  const [open, setOpen] = useState(forceExpand);

  React.useEffect(() => {
    setOpen(forceExpand);
  }, [forceExpand]);

  const palette = BRANCH_PALETTES[index % BRANCH_PALETTES.length];
  const subnodes: any[] = branch.children || [];

  return (
    <div className={`rounded-2xl border ${palette.border} ${palette.bg} shadow-xs transition-all duration-200 overflow-hidden`}>
      {/* Branch Header */}
      <button
        onClick={() => setOpen(!open)}
        className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#F0EFEC] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-3">
          <span className={`h-2.5 w-2.5 rounded-full ${palette.dot} shadow-sm`} />
          <span className={`text-[11px] font-mono px-2 py-0.5 rounded-md border font-bold ${palette.badge}`}>
            CHAPTER {index + 1}
          </span>
          <h4 className="text-sm sm:text-base font-bold text-[#171613] tracking-wide">
            {branch.title}
          </h4>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="text-[11px] font-mono text-[#625F58]">
            {subnodes.length} {subnodes.length === 1 ? 'subtopic' : 'subtopics'}
          </span>
          <div className="h-6 w-6 rounded-lg bg-[#F0EFEC] border border-[#E5DACE] flex items-center justify-center text-[#625F58]">
            {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </div>
        </div>
      </button>

      {/* Subtopics and Leaf Details */}
      {open && subnodes.length > 0 && (
        <div className="px-5 pb-5 pt-1 space-y-3 border-t border-[#E5DACE]">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            {subnodes.map((sub: any, sIdx: number) => (
              <SubtopicDetailItem key={sIdx} node={sub} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// Subtopic card item (handles level 2 and nested level 3 leaf details)
function SubtopicDetailItem({ node }: { node: any }) {
  const leafNodes: any[] = node.children || [];

  return (
    <div className="p-3.5 rounded-xl bg-[#F0EFEC] border border-[#E5DACE] hover:border-[#7C4DEF]/30 transition-all space-y-2">
      <div className="flex items-start gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-[#7C4DEF] mt-2 shrink-0" />
        <h5 className="text-xs sm:text-sm font-bold text-[#171613] leading-snug">
          {node.title}
        </h5>
      </div>

      {/* If subtopic has further nested leaf details */}
      {leafNodes.length > 0 && (
        <div className="pl-3.5 border-l border-[#E5DACE] space-y-1.5 pt-1">
          {leafNodes.map((leaf: any, lIdx: number) => (
            <div key={lIdx} className="text-[11px] text-[#625F58] flex items-start gap-1.5">
              <span className="text-[#8A867D] font-mono select-none">↳</span>
              <span className="leading-relaxed text-[#171613] font-medium">
                {leaf.title}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// =========================================================================
// EXPANDABLE TREE MAP VIEW COMPONENT
// =========================================================================
function ExpandableTreeMapView({ data }: { data: any }) {
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});
  const [zoom, setZoom] = useState(1);

  const toggleNode = (path: string) => {
    setCollapsedMap(prev => ({ ...prev, [path]: !prev[path] }));
  };

  const expandAllNodes = () => {
    setCollapsedMap({});
  };

  const collapseAllNodes = () => {
    const newCollapsed: Record<string, boolean> = {};
    const markAll = (node: any, path: string) => {
      if (!node) return;
      if (node.children && Array.isArray(node.children) && node.children.length > 0) {
        newCollapsed[path] = true;
        node.children.forEach((c: any, i: number) => markAll(c, `${path}-${i}`));
      }
    };
    markAll(data, "root");
    setCollapsedMap(newCollapsed);
  };

  const renderNode = (node: any, depth: number, path: string) => {
    if (!node) return null;
    const hasChildren = node.children && Array.isArray(node.children) && node.children.length > 0;
    const isCollapsed = !!collapsedMap[path];
    const isRoot = depth === 0;
    const isLevel1 = depth === 1;

    const nodeStyle = isRoot
      ? 'bg-[#7C4DEF] text-white shadow-md px-6 py-3.5 rounded-2xl border-2 border-[#6337D6] font-extrabold text-sm tracking-wide'
      : isLevel1
        ? 'bg-[#E9DFFF] text-[#171613] border border-[#7C4DEF] hover:bg-[#E5DACE] px-4 py-2.5 rounded-xl text-xs font-semibold shadow-xs'
        : 'bg-[#FFFFFF] text-[#171613] border border-[#E5DACE] hover:border-[#7C4DEF] px-3.5 py-2 rounded-lg text-xs font-medium shadow-xs';

    return (
      <div key={path} className="flex flex-col items-start my-2 relative">
        <div className="flex items-center gap-3 group">
          <div className={`${nodeStyle} max-w-md text-left select-none transition-all flex items-center justify-between gap-3`}>
            <span className="leading-snug">{node.title || 'Untitled'}</span>
          </div>

          {hasChildren && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleNode(path);
              }}
              className="h-6 w-6 rounded-full bg-[#F0EFEC] hover:bg-[#E5DACE] border border-[#E5DACE] flex items-center justify-center text-[#171613] transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-xs"
              title={isCollapsed ? "Expand branch" : "Collapse branch"}
            >
              {isCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>

        {hasChildren && !isCollapsed && (
          <div className="pl-6 sm:pl-10 ml-3.5 border-l-2 border-[#7C4DEF]/30 space-y-3 mt-2.5 pt-1 relative">
            {node.children.map((child: any, cIdx: number) => 
              renderNode(child, depth + 1, `${path}-${cIdx}`)
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="rounded-3xl border border-[#E5DACE] bg-[#FCF8F5] p-4 sm:p-8 relative overflow-auto min-h-[400px] sm:min-h-[550px] max-w-full touch-pan-x touch-pan-y shadow-xs">
      {/* Viewport Control Bar */}
      <div className="sticky top-0 float-right mb-4 flex items-center gap-1.5 sm:gap-2 bg-[#FFFFFF] p-1.5 rounded-xl border border-[#E5DACE] shadow-sm z-20 overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={expandAllNodes}
          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-[11px] font-medium cursor-pointer whitespace-nowrap border border-[#E5DACE]"
          title="Expand All Branches"
        >
          Expand All
        </button>
        <button
          type="button"
          onClick={collapseAllNodes}
          className="min-h-[36px] px-2.5 py-1 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-[11px] font-medium cursor-pointer whitespace-nowrap border border-[#E5DACE]"
          title="Collapse All Branches"
        >
          Collapse All
        </button>
        <div className="h-4 w-px bg-[#E5DACE] mx-0.5 shrink-0" />
        <button
          type="button"
          onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.1).toFixed(1))))}
          className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-bold cursor-pointer flex items-center justify-center shrink-0 border border-[#E5DACE]"
          title="Zoom Out"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <span className="text-[11px] font-mono text-[#171613] px-1 shrink-0 font-semibold">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom(z => Math.min(1.5, Number((z + 0.1).toFixed(1))))}
          className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-bold cursor-pointer flex items-center justify-center shrink-0 border border-[#E5DACE]"
          title="Zoom In"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setZoom(1)}
          className="min-h-[36px] p-1.5 rounded-lg bg-[#F0EFEC] hover:bg-[#E5DACE] text-[#171613] text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0 border border-[#E5DACE]"
          title="Reset View"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="text-[11px] hidden sm:inline">Reset</span>
        </button>
      </div>

      <div 
        className="flex flex-col items-start w-full py-4 clear-both min-w-[280px]" 
        style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}
      >
        {renderNode(data, 0, "root")}
      </div>
    </div>
  );
}
