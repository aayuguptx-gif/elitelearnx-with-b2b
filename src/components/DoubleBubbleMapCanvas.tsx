import React, { useState, useRef, useMemo } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Download, Maximize2, Minimize2, Sun, Moon, Copy, Check, GitCompare, Sparkles, Plus, Trash2 } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export interface DoubleBubbleData {
  type?: 'double_bubble';
  title?: string;
  topicA?: string;
  topicB?: string;
  similarities?: string[];
  differencesA?: string[];
  differencesB?: string[];
  children?: Array<{
    title: string;
    children?: Array<{ title: string }>;
  }>;
}

interface DoubleBubbleMapCanvasProps {
  data: DoubleBubbleData;
  mapTitle?: string;
}

export default function DoubleBubbleMapCanvas({ data, mapTitle }: DoubleBubbleMapCanvasProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedNode, setSelectedNode] = useState<{ title: string; category: string } | null>(null);

  // For mind maps with standard children, allow selecting which 2 branches to compare
  const availableBranches = useMemo(() => {
    return (data.children || []).map(c => c.title);
  }, [data.children]);

  const [selectedBranchAIdx, setSelectedBranchAIdx] = useState<number>(0);
  const [selectedBranchBIdx, setSelectedBranchBIdx] = useState<number>(availableBranches.length > 1 ? 1 : 0);

  // Extract or derive double bubble comparison data
  const comparison = useMemo(() => {
    // If explicitly provided as double_bubble format
    if (data.topicA && data.topicB) {
      return {
        topicA: data.topicA,
        topicB: data.topicB,
        similarities: data.similarities && data.similarities.length > 0 ? data.similarities : ['Shared Core Principles', 'Context Relevance', 'Fundamental Objective'],
        differencesA: data.differencesA && data.differencesA.length > 0 ? data.differencesA : ['Distinctive Property A', 'Specialized Mechanism', 'Primary Focus'],
        differencesB: data.differencesB && data.differencesB.length > 0 ? data.differencesB : ['Distinctive Property B', 'Alternative Approach', 'Secondary Focus']
      };
    }

    // Otherwise derive from hierarchical children
    const children = data.children || [];
    if (children.length >= 2) {
      const branchA = children[selectedBranchAIdx] || children[0];
      const branchB = children[selectedBranchBIdx] || children[1];

      const diffsA = (branchA.children || []).map(c => c.title);
      const diffsB = (branchB.children || []).map(c => c.title);

      // Find any overlapping words or concepts for similarities
      const setA = new Set(diffsA.map(s => s.toLowerCase()));
      const common = diffsB.filter(s => setA.has(s.toLowerCase()));

      // Provide intelligent educational defaults if overlap is purely semantic
      const fallbackSimilarities = [
        `Both part of ${data.title || 'Study Core'}`,
        'Shared Theoretical Basis',
        'Exam Key Relevance'
      ];

      return {
        topicA: branchA.title || 'Concept A',
        topicB: branchB.title || 'Concept B',
        similarities: common.length > 0 ? common : fallbackSimilarities,
        differencesA: diffsA.length > 0 ? diffsA : ['Characteristic A1', 'Characteristic A2', 'Characteristic A3'],
        differencesB: diffsB.length > 0 ? diffsB : ['Characteristic B1', 'Characteristic B2', 'Characteristic B3']
      };
    }

    // Fallback single topic comparison
    const singleTitle = children[0]?.title || data.title || 'Core Concept';
    return {
      topicA: `${singleTitle} (Aspect 1)`,
      topicB: `${singleTitle} (Aspect 2)`,
      similarities: ['Common Foundation', 'Core Mechanism', 'Expected Outcome'],
      differencesA: ['Methodological Form', 'Direct Implementation', 'Input Requirement'],
      differencesB: ['Alternative Interpretation', 'Analytical Feedback', 'Execution Variation']
    };
  }, [data, selectedBranchAIdx, selectedBranchBIdx]);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const similarities = comparison.similarities;
  const diffsA = comparison.differencesA;
  const diffsB = comparison.differencesB;
  const maxItems = Math.max(similarities.length, diffsA.length, diffsB.length, 6);

  // SVG Dimension system
  const SVG_WIDTH = 1440;
  const SVG_HEIGHT = Math.max(880, maxItems * 94 + 200);
  const CX = SVG_WIDTH / 2;
  const CY = SVG_HEIGHT / 2;

  // Primary Bubbles Placement
  const BUBBLE_RADIUS = 72;
  const TOPIC_A_X = CX - 290;
  const TOPIC_A_Y = CY;
  const TOPIC_B_X = CX + 290;
  const TOPIC_B_Y = CY;

  // Shared Middle Bubbles (Between Topic A and B)
  const simCount = similarities.length;
  const simStepY = Math.min(94, (SVG_HEIGHT - 220) / Math.max(simCount - 1, 1));
  const simTotalHeight = (simCount - 1) * simStepY;
  const simStartY = CY - simTotalHeight / 2;

  const simBubbles = similarities.map((text, idx) => ({
    text,
    x: CX,
    y: simCount === 1 ? CY : simStartY + idx * simStepY,
    rx: 92,
    ry: 38
  }));

  // Outer Difference Bubbles A (Left of Topic A)
  const countA = diffsA.length;
  const stepYA = Math.min(90, (SVG_HEIGHT - 220) / Math.max(countA - 1, 1));
  const totalHeightA = (countA - 1) * stepYA;
  const startYA = CY - totalHeightA / 2;

  const diffBubblesA = diffsA.map((text, idx) => {
    const relIdx = idx - (countA - 1) / 2;
    const curveOffset = Math.abs(relIdx) * 36;
    return {
      text,
      x: TOPIC_A_X - 250 - curveOffset,
      y: countA === 1 ? CY : startYA + idx * stepYA,
      rx: 88,
      ry: 36
    };
  });

  // Outer Difference Bubbles B (Right of Topic B)
  const countB = diffsB.length;
  const stepYB = Math.min(90, (SVG_HEIGHT - 220) / Math.max(countB - 1, 1));
  const totalHeightB = (countB - 1) * stepYB;
  const startYB = CY - totalHeightB / 2;

  const diffBubblesB = diffsB.map((text, idx) => {
    const relIdx = idx - (countB - 1) / 2;
    const curveOffset = Math.abs(relIdx) * 36;
    return {
      text,
      x: TOPIC_B_X + 250 + curveOffset,
      y: countB === 1 ? CY : startYB + idx * stepYB,
      rx: 88,
      ry: 36
    };
  });

  // Helper for 2-line wrapped text inside bubbles
  const renderWrappedBubbleText = (text: string, isLightBg: boolean, lightFill: string, darkFill: string) => {
    if (text.length <= 22) {
      return (
        <text
          x="0"
          y="1"
          textAnchor="middle"
          dominantBaseline="central"
          fill={isLightBg ? lightFill : darkFill}
          fontFamily="system-ui, sans-serif"
          fontSize="12"
          fontWeight="750"
          className="select-none pointer-events-none"
        >
          {text}
        </text>
      );
    }
    const words = text.split(' ');
    const mid = Math.ceil(words.length / 2);
    const line1 = words.slice(0, mid).join(' ');
    const line2 = words.slice(mid).join(' ');
    return (
      <text
        x="0"
        textAnchor="middle"
        fill={isLightBg ? lightFill : darkFill}
        fontFamily="system-ui, sans-serif"
        fontSize="11"
        fontWeight="750"
        className="select-none pointer-events-none"
      >
        <tspan x="0" dy="-6">{line1.length > 60 ? line1.slice(0, 57) + '…' : line1}</tspan>
        <tspan x="0" dy="15">{line2.length > 60 ? line2.slice(0, 57) + '…' : line2}</tspan>
      </text>
    );
  };

  // Canvas Drag & Pan Handlers
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.target instanceof SVGElement && e.target.closest('.interactive-node')) return;
    setIsDragging(true);
    setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.x,
      y: e.clientY - dragStart.y
    });
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const exportAsPNG = () => {
    if (!svgRef.current) return;
    try {
      const svgElement = svgRef.current;
      const serializer = new XMLSerializer();
      const svgString = serializer.serializeToString(svgElement);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const blobURL = URL.createObjectURL(svgBlob);
      const image = new Image();

      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = SVG_WIDTH * 2;
        canvas.height = SVG_HEIGHT * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.scale(2, 2);
        ctx.fillStyle = isDark ? '#181818' : '#F7F2E9';
        ctx.fillRect(0, 0, SVG_WIDTH, SVG_HEIGHT);
        ctx.drawImage(image, 0, 0, SVG_WIDTH, SVG_HEIGHT);

        const pngURL = canvas.toDataURL('image/png');
        const downloadLink = document.createElement('a');
        downloadLink.href = pngURL;
        downloadLink.download = `double_bubble_${comparison.topicA}_vs_${comparison.topicB}.png`.replace(/\s+/g, '_').toLowerCase();
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URL.revokeObjectURL(blobURL);
      };

      image.src = blobURL;
    } catch (err) {
      console.error('Failed to export PNG:', err);
      alert('Unable to export PNG.');
    }
  };

  const copyComparisonMarkdown = () => {
    const md = `# Double Bubble Comparison: ${comparison.topicA} vs ${comparison.topicB}

## 🤝 Shared Similarities (Common to Both)
${comparison.similarities.map(s => `- ${s}`).join('\n')}

## 🔹 Unique to ${comparison.topicA}
${comparison.differencesA.map(d => `- ${d}`).join('\n')}

## 🔸 Unique to ${comparison.topicB}
${comparison.differencesB.map(d => `- ${d}`).join('\n')}
`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isLight = !isDark;
  const lineColor = isLight ? '#475569' : '#94A3B8';

  return (
    <div 
      ref={containerRef}
      className={`relative w-full rounded-3xl overflow-hidden border transition-all select-none ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen bg-[#FCF8F5]' : 'h-[620px] sm:h-[700px]'
      } bg-[#FCF8F5] border-[#E5DACE]`}
    >
      {/* Top Floating Bar */}
      <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#FFFFFF] px-3.5 py-1.5 rounded-2xl border border-[#E5DACE] shadow-xs">
          <GitCompare className="h-4 w-4 text-[#7C4DEF]" />
          <span className="text-xs font-extrabold tracking-wide text-[#171613]">
            Double Bubble Map
          </span>
          <span className="text-[10px] font-bold text-[#7C4DEF] bg-[#E9DFFF] border border-[#7C4DEF]/30 px-2 py-0.5 rounded-full">
            Compare & Contrast
          </span>
        </div>

        {/* Branch Compare Selector if available */}
        {availableBranches.length > 2 && (
          <div className="pointer-events-auto flex items-center gap-1.5 bg-[#FFFFFF] px-3 py-1.5 rounded-2xl border border-[#E5DACE] shadow-xs text-xs">
            <span className="text-[10px] font-bold text-[#625F58] uppercase">Compare:</span>
            <select
              value={selectedBranchAIdx}
              onChange={e => setSelectedBranchAIdx(Number(e.target.value))}
              className="bg-[#F0EFEC] border border-[#E5DACE] rounded-lg px-2 py-0.5 text-xs font-bold text-[#171613] outline-none cursor-pointer"
            >
              {availableBranches.map((name, i) => (
                <option key={i} value={i} disabled={i === selectedBranchBIdx}>{name}</option>
              ))}
            </select>
            <span className="text-[#8A867D] font-bold">vs</span>
            <select
              value={selectedBranchBIdx}
              onChange={e => setSelectedBranchBIdx(Number(e.target.value))}
              className="bg-[#E9DFFF] border border-[#7C4DEF]/30 rounded-lg px-2 py-0.5 text-xs font-bold text-[#7C4DEF] outline-none cursor-pointer"
            >
              {availableBranches.map((name, i) => (
                <option key={i} value={i} disabled={i === selectedBranchAIdx}>{name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Action Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#FFFFFF] p-1.5 rounded-2xl border border-[#E5DACE] shadow-xs">
          <button
            onClick={() => setZoom(prev => Math.min(prev + 0.15, 2.2))}
            title="Zoom In"
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <span className="text-[11px] font-mono font-bold px-1 text-[#171613] min-w-[42px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom(prev => Math.max(prev - 0.15, 0.5))}
            title="Zoom Out"
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            onClick={resetView}
            title="Reset View"
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <div className="h-4 w-px bg-[#E5DACE] mx-0.5" />

          <button
            onClick={copyComparisonMarkdown}
            title="Copy Comparison Markdown"
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer"
          >
            {copied ? <Check className="h-4 w-4 text-[#7C4DEF]" /> : <Copy className="h-4 w-4" />}
          </button>

          <button
            onClick={exportAsPNG}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#7C4DEF] hover:bg-[#6337D6] text-white text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer ml-1"
          >
            <Download className="h-3.5 w-3.5" />
            Export PNG
          </button>

          <button
            onClick={() => setIsFullscreen(!isFullscreen)}
            title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors ml-0.5 cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* SVG Canvas Workspace */}
      <div 
        className="w-full h-full cursor-grab active:cursor-grabbing flex items-center justify-center overflow-hidden"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          className="w-full h-full transition-transform duration-75"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center'
          }}
        >
          <defs>
            <marker
              id="db-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={lineColor} />
            </marker>

            <filter id="db-shadow" x="-10%" y="-10%" width="125%" height="125%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" floodOpacity={isLight ? '0.12' : '0.4'} />
            </filter>
          </defs>

          {/* ============================================================== */}
          {/* SECTION COLUMN HEADERS / LABELS                                */}
          {/* ============================================================== */}
          <g className="column-headers" opacity={isLight ? '0.7' : '0.85'}>
            {/* Left Header */}
            <text
              x={TOPIC_A_X - 180}
              y="70"
              textAnchor="middle"
              fill={isLight ? '#64748B' : '#94A3B8'}
              fontFamily="system-ui, sans-serif"
              fontSize="12"
              fontWeight="800"
              letterSpacing="1px"
              className="uppercase select-none"
            >
              Unique to {comparison.topicA}
            </text>

            {/* Center Header */}
            <text
              x={CX}
              y="70"
              textAnchor="middle"
              fill={isLight ? '#059669' : '#34D399'}
              fontFamily="system-ui, sans-serif"
              fontSize="12"
              fontWeight="900"
              letterSpacing="1px"
              className="uppercase select-none"
            >
              🤝 Shared Similarities (Both)
            </text>

            {/* Right Header */}
            <text
              x={TOPIC_B_X + 180}
              y="70"
              textAnchor="middle"
              fill={isLight ? '#64748B' : '#94A3B8'}
              fontFamily="system-ui, sans-serif"
              fontSize="12"
              fontWeight="800"
              letterSpacing="1px"
              className="uppercase select-none"
            >
              Unique to {comparison.topicB}
            </text>
          </g>

          {/* ============================================================== */}
          {/* CONNECTOR LINES                                                */}
          {/* ============================================================== */}
          <g className="connectors">
            {/* 1. Similarities Connectors: Connected to BOTH Topic A and Topic B! */}
            {simBubbles.map((sb, idx) => {
              // Left link from Topic A to this similarity bubble
              const pathA = `M ${TOPIC_A_X + BUBBLE_RADIUS * 0.8} ${TOPIC_A_Y} Q ${TOPIC_A_X + 120} ${sb.y}, ${sb.x - sb.rx} ${sb.y}`;
              // Right link from Topic B to this similarity bubble
              const pathB = `M ${TOPIC_B_X - BUBBLE_RADIUS * 0.8} ${TOPIC_B_Y} Q ${TOPIC_B_X - 120} ${sb.y}, ${sb.x + sb.rx} ${sb.y}`;

              return (
                <g key={`sim-link-${idx}`}>
                  <path
                    d={pathA}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    markerEnd="url(#db-arrow)"
                    className="transition-all duration-300"
                  />
                  <path
                    d={pathB}
                    fill="none"
                    stroke={lineColor}
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    markerEnd="url(#db-arrow)"
                    className="transition-all duration-300"
                  />
                </g>
              );
            })}

            {/* 2. Outer Differences A Connectors (From Topic A to Left Bubbles) */}
            {diffBubblesA.map((da, idx) => {
              const path = `M ${TOPIC_A_X - BUBBLE_RADIUS * 0.8} ${TOPIC_A_Y} Q ${TOPIC_A_X - 120} ${da.y}, ${da.x + da.rx} ${da.y}`;
              return (
                <path
                  key={`diffA-link-${idx}`}
                  d={path}
                  fill="none"
                  stroke={lineColor}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  markerEnd="url(#db-arrow)"
                  className="transition-all duration-300"
                />
              );
            })}

            {/* 3. Outer Differences B Connectors (From Topic B to Right Bubbles) */}
            {diffBubblesB.map((db, idx) => {
              const path = `M ${TOPIC_B_X + BUBBLE_RADIUS * 0.8} ${TOPIC_B_Y} Q ${TOPIC_B_X + 120} ${db.y}, ${db.x - db.rx} ${db.y}`;
              return (
                <path
                  key={`diffB-link-${idx}`}
                  d={path}
                  fill="none"
                  stroke={lineColor}
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  markerEnd="url(#db-arrow)"
                  className="transition-all duration-300"
                />
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* SHARED SIMILARITY BUBBLES (Center Column)                      */}
          {/* ============================================================== */}
          <g className="similarity-bubbles">
            {simBubbles.map((sb, idx) => {
              const isSel = selectedNode?.title === sb.text;
              return (
                <g
                  key={`sim-bubble-${idx}`}
                  transform={`translate(${sb.x}, ${sb.y})`}
                  className="interactive-node cursor-pointer group"
                  onClick={() => setSelectedNode({ title: sb.text, category: 'Shared Similarity (Common to Both)' })}
                  filter="url(#db-shadow)"
                >
                  <ellipse
                    cx="0"
                    cy="0"
                    rx={sb.rx}
                    ry={sb.ry}
                    fill={isLight ? '#C3E8DD' : '#064E3B'}
                    stroke={isSel ? '#10B981' : isLight ? '#A5D8CA' : '#059669'}
                    strokeWidth={isSel ? '3' : '1.8'}
                    className="transition-all duration-200 group-hover:scale-[1.03]"
                  />
                  {renderWrappedBubbleText(sb.text, isLight, '#1F2937', '#E6FFFA')}
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* DIFFERENCES A BUBBLES (Left Outer Column)                      */}
          {/* ============================================================== */}
          <g className="diff-bubbles-a">
            {diffBubblesA.map((da, idx) => {
              const isSel = selectedNode?.title === da.text;
              return (
                <g
                  key={`diffA-bubble-${idx}`}
                  transform={`translate(${da.x}, ${da.y})`}
                  className="interactive-node cursor-pointer group"
                  onClick={() => setSelectedNode({ title: da.text, category: `Unique to ${comparison.topicA}` })}
                  filter="url(#db-shadow)"
                >
                  <ellipse
                    cx="0"
                    cy="0"
                    rx={da.rx}
                    ry={da.ry}
                    fill={isLight ? '#FFD8A8' : '#78350F'}
                    stroke={isSel ? '#F59E0B' : isLight ? '#F2C790' : '#D97706'}
                    strokeWidth={isSel ? '3' : '1.8'}
                    className="transition-all duration-200 group-hover:scale-[1.03]"
                  />
                  {renderWrappedBubbleText(da.text, isLight, '#1F2937', '#FEF3C7')}
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* DIFFERENCES B BUBBLES (Right Outer Column)                     */}
          {/* ============================================================== */}
          <g className="diff-bubbles-b">
            {diffBubblesB.map((db, idx) => {
              const isSel = selectedNode?.title === db.text;
              return (
                <g
                  key={`diffB-bubble-${idx}`}
                  transform={`translate(${db.x}, ${db.y})`}
                  className="interactive-node cursor-pointer group"
                  onClick={() => setSelectedNode({ title: db.text, category: `Unique to ${comparison.topicB}` })}
                  filter="url(#db-shadow)"
                >
                  <ellipse
                    cx="0"
                    cy="0"
                    rx={db.rx}
                    ry={db.ry}
                    fill={isLight ? '#C6E7FF' : '#0C4A6E'}
                    stroke={isSel ? '#0284C7' : isLight ? '#B0D8F7' : '#0369A1'}
                    strokeWidth={isSel ? '3' : '1.8'}
                    className="transition-all duration-200 group-hover:scale-[1.03]"
                  />
                  {renderWrappedBubbleText(db.text, isLight, '#1F2937', '#F0F9FF')}
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* CENTRAL CORE BUBBLES (TOPIC A & TOPIC B)                       */}
          {/* ============================================================== */}
          {/* Central Topic A (Dynamic Brand Primary) */}
          <g
            transform={`translate(${TOPIC_A_X}, ${TOPIC_A_Y})`}
            className="interactive-node cursor-pointer group"
            onClick={() => setSelectedNode({ title: comparison.topicA, category: 'Primary Subject A' })}
            filter="url(#db-shadow)"
          >
            <circle
              cx="0"
              cy="0"
              r={BUBBLE_RADIUS}
              fill="var(--brand-primary, #4f46e5)"
              stroke="var(--brand-secondary, #6366f1)"
              strokeWidth="3.5"
              className="transition-all duration-300 group-hover:scale-105"
            />
            {(() => {
              const words = comparison.topicA.split(' ');
              if (words.length > 2) {
                const mid = Math.ceil(words.length / 2);
                const line1 = words.slice(0, mid).join(' ');
                const line2 = words.slice(mid).join(' ');
                return (
                  <text
                    x="0"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontFamily="system-ui, sans-serif"
                    fontSize="16"
                    fontWeight="900"
                    letterSpacing="0.4px"
                    className="select-none pointer-events-none uppercase"
                  >
                    <tspan x="0" dy="-8">{line1}</tspan>
                    <tspan x="0" dy="20">{line2}</tspan>
                  </text>
                );
              }
              return (
                <text
                  x="0"
                  y="2"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontFamily="system-ui, sans-serif"
                  fontSize="17"
                  fontWeight="900"
                  letterSpacing="0.5px"
                  className="select-none pointer-events-none uppercase"
                >
                  {comparison.topicA}
                </text>
              );
            })()}
          </g>

          {/* Central Topic B (Coral/Rose) */}
          <g
            transform={`translate(${TOPIC_B_X}, ${TOPIC_B_Y})`}
            className="interactive-node cursor-pointer group"
            onClick={() => setSelectedNode({ title: comparison.topicB, category: 'Primary Subject B' })}
            filter="url(#db-shadow)"
          >
            <circle
              cx="0"
              cy="0"
              r={BUBBLE_RADIUS}
              fill={isLight ? '#F8A89A' : '#9F1239'}
              stroke={isLight ? '#E79788' : '#E11D48'}
              strokeWidth="3.5"
              className="transition-all duration-300 group-hover:scale-105"
            />
            {(() => {
              const words = comparison.topicB.split(' ');
              if (words.length > 2) {
                const mid = Math.ceil(words.length / 2);
                const line1 = words.slice(0, mid).join(' ');
                const line2 = words.slice(mid).join(' ');
                return (
                  <text
                    x="0"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontFamily="system-ui, sans-serif"
                    fontSize="16"
                    fontWeight="900"
                    letterSpacing="0.4px"
                    className="select-none pointer-events-none uppercase"
                  >
                    <tspan x="0" dy="-8">{line1}</tspan>
                    <tspan x="0" dy="20">{line2}</tspan>
                  </text>
                );
              }
              return (
                <text
                  x="0"
                  y="2"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontFamily="system-ui, sans-serif"
                  fontSize="17"
                  fontWeight="900"
                  letterSpacing="0.5px"
                  className="select-none pointer-events-none uppercase"
                >
                  {comparison.topicB}
                </text>
              );
            })()}
          </g>
        </svg>
      </div>

      {/* Selected Node Details Tooltip */}
      {selectedNode && (
        <div className="absolute bottom-4 left-4 z-20 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-black/10 dark:border-white/10 shadow-lg flex items-center gap-2.5 max-w-sm animate-fade-in">
          <Sparkles style={{ color: 'var(--brand-primary, #6366f1)' }} className="h-4 w-4 shrink-0" />
          <div className="truncate">
            <span className="text-[10px] uppercase font-bold text-zinc-400 block">{selectedNode.category}</span>
            <span className="text-xs font-extrabold text-zinc-900 dark:text-white truncate block">{selectedNode.title}</span>
          </div>
          <button
            onClick={() => setSelectedNode(null)}
            className="text-[10px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 ml-2 px-1.5 py-0.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bottom Legend */}
      <div className="absolute bottom-3 right-4 z-10 pointer-events-none flex items-center gap-3 text-[10px] font-mono text-zinc-400 dark:text-zinc-500 hidden sm:flex">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-emerald-400" /> Similarities (Both)
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-400" /> Unique to A
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-sky-400" /> Unique to B
        </span>
      </div>
    </div>
  );
}
