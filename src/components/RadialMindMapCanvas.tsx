import React, { useState, useRef, useMemo } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Download, Maximize2, Minimize2, Sun, Moon, Copy, Check, Sparkles, Move } from 'lucide-react';

import { useTheme } from '../context/ThemeContext';

export interface RadialMapNode {
  title: string;
  children?: RadialMapNode[];
  color?: string;
}

interface RadialMindMapCanvasProps {
  data: RadialMapNode;
  mapTitle?: string;
  styleName?: string;
}

// Vibrant high-contrast academic branch colors
const BRANCH_PALETTES = [
  { stroke: '#818cf8', fill: '#1e1b4b', border: '#6366f1', text: '#e0e7ff', glow: 'rgba(99, 102, 241, 0.35)' }, // Indigo
  { stroke: '#34d399', fill: '#064e3b', border: '#10b981', text: '#d1fae5', glow: 'rgba(16, 185, 129, 0.35)' }, // Emerald
  { stroke: '#38bdf8', fill: '#082f49', border: '#0ea5e9', text: '#e0f2fe', glow: 'rgba(14, 165, 233, 0.35)' }, // Sky
  { stroke: '#fbbf24', fill: '#451a03', border: '#f59e0b', text: '#fef3c7', glow: 'rgba(245, 158, 11, 0.35)' }, // Amber
  { stroke: '#f472b6', fill: '#500724', border: '#ec4899', text: '#fce7f3', glow: 'rgba(236, 72, 153, 0.35)' }, // Pink/Rose
  { stroke: '#a78bfa', fill: '#2e1065', border: '#8b5cf6', text: '#ede9fe', glow: 'rgba(139, 92, 246, 0.35)' }, // Purple
  { stroke: '#2dd4bf', fill: '#134e4a', border: '#14b8a6', text: '#ccfbf1', glow: 'rgba(20, 184, 166, 0.35)' }, // Teal
  { stroke: '#fb923c', fill: '#431407', border: '#f97316', text: '#ffedd5', glow: 'rgba(249, 115, 22, 0.35)' }, // Orange
];

export default function RadialMindMapCanvas({ data, mapTitle, styleName }: RadialMindMapCanvasProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [activeNode, setActiveNode] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Canvas bounds
  const SVG_WIDTH = 1400;
  const SVG_HEIGHT = 900;
  const CX = SVG_WIDTH / 2;
  const CY = SVG_HEIGHT / 2;

  // Central hub dimensions
  const centerTitle = data.title || mapTitle || 'Central Topic';
  const CENTER_R = 75;

  // Main branch ring radii (elliptical for widescreen 16:9 viewports)
  const R_MAIN_X = 320;
  const R_MAIN_Y = 220;

  // Sub-concept extension distance
  const R_SUB_DIST = 160;

  // Compute Radial Coordinates for Main Branches and Sub-concepts
  const branches = data.children || [];
  const totalBranches = Math.max(1, branches.length);

  interface PositionedSubNode {
    title: string;
    x: number;
    y: number;
    color: string;
    parentX: number;
    parentY: number;
  }

  interface PositionedBranch {
    title: string;
    x: number;
    y: number;
    angle: number;
    palette: typeof BRANCH_PALETTES[0];
    subnodes: PositionedSubNode[];
  }

  const radialLayout = useMemo<PositionedBranch[]>(() => {
    return branches.map((branch, i) => {
      // Distribute evenly around 360 degrees, starting from top (-PI/2)
      const angle = (i / totalBranches) * (2 * Math.PI) - (Math.PI / 2);
      const palette = BRANCH_PALETTES[i % BRANCH_PALETTES.length];

      // Main Concept coordinate on the inner ellipse
      const mainX = CX + R_MAIN_X * Math.cos(angle);
      const mainY = CY + R_MAIN_Y * Math.sin(angle);

      // Sub-concepts radiating outward from the main concept
      const children = branch.children || [];
      const subCount = children.length;

      // Angular spread for sub-nodes around the main branch angle
      const maxSpread = Math.min(Math.PI / 3, (2 * Math.PI / totalBranches) * 0.7);
      const subnodes: PositionedSubNode[] = children.map((sub, j) => {
        let subAngle = angle;
        if (subCount > 1) {
          const offset = (j / (subCount - 1) - 0.5) * maxSpread;
          subAngle = angle + offset;
        }

        const subX = mainX + R_SUB_DIST * Math.cos(subAngle);
        const subY = mainY + (R_SUB_DIST * 0.85) * Math.sin(subAngle);

        return {
          title: sub.title || `Point ${j + 1}`,
          x: subX,
          y: subY,
          color: palette.stroke,
          parentX: mainX,
          parentY: mainY
        };
      });

      return {
        title: branch.title || `Concept ${i + 1}`,
        x: mainX,
        y: mainY,
        angle,
        palette,
        subnodes
      };
    });
  }, [branches, totalBranches]);

  // Pan interaction
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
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

  // Export as high-res PNG
  const exportAsPNG = () => {
    const svgElement = svgRef.current;
    if (!svgElement) return;

    try {
      const svgString = new XMLSerializer().serializeToString(svgElement);
      const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const URLObj = window.URL || (window as any).webkitURL;
      const blobURL = URLObj.createObjectURL(svgBlob);

      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = SVG_WIDTH * 2;
        canvas.height = SVG_HEIGHT * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.scale(2, 2);
        ctx.fillStyle = theme === 'dark' ? '#0b0f19' : '#ffffff';
        ctx.fillRect(0, 0, SVG_WIDTH, SVG_HEIGHT);
        ctx.drawImage(image, 0, 0, SVG_WIDTH, SVG_HEIGHT);

        const pngURL = canvas.toDataURL('image/png');
        const downloadLink = document.createElement('a');
        downloadLink.href = pngURL;
        downloadLink.download = `${(mapTitle || 'radial_mind_map').replace(/\s+/g, '_').toLowerCase()}.png`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URLObj.revokeObjectURL(blobURL);
      };
      image.src = blobURL;
    } catch (err) {
      console.error('Failed to export PNG:', err);
    }
  };

  const copyStructureJSON = () => {
    navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const bgColor = 'bg-[#FCF8F5]';
  const borderColor = 'border-[#E5DACE]';
  const textColor = 'text-[#171613]';

  return (
    <div
      ref={containerRef}
      className={`relative w-full rounded-3xl overflow-hidden border ${borderColor} ${bgColor} transition-all select-none shadow-xs ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen' : 'h-[620px] sm:h-[720px]'
      }`}
    >
      {/* Top Floating Controls Bar */}
      <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#FFFFFF] px-3.5 py-1.5 rounded-2xl border border-[#E5DACE] shadow-xs">
          <span className="h-2 w-2 rounded-full bg-[#7C4DEF] animate-pulse" />
          <span className="text-xs font-bold tracking-wide text-[#171613]">
            {mapTitle || centerTitle}
          </span>
          <span className="text-[10px] font-semibold text-[#7C4DEF] bg-[#E9DFFF] border border-[#7C4DEF]/30 px-2 py-0.5 rounded-full">
            Radial Mind Map
          </span>
        </div>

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
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            title={isDark ? 'Switch to Light Canvas' : 'Switch to Dark Canvas'}
            className="p-1.5 rounded-xl hover:bg-[#F0EFEC] text-[#625F58] hover:text-[#171613] transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4 text-amber-500" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            onClick={copyStructureJSON}
            title="Copy Map JSON"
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

      {/* Helper drag indicator */}
      <div className="absolute bottom-4 left-4 z-20 pointer-events-none flex items-center gap-1.5 text-[11px] text-[#625F58] bg-[#FFFFFF]/90 px-2.5 py-1 rounded-xl border border-[#E5DACE] shadow-xs">
        <Move className="h-3 w-3" />
        <span>Click and drag to pan • Scroll to zoom</span>
      </div>

      {/* SVG Canvas Area */}
      <div
        className="w-full h-full cursor-grab active:cursor-grabbing overflow-hidden"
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
            {/* Center Node Radial Glow */}
            <radialGradient id="centerGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.4" />
              <stop offset="70%" stopColor="#4f46e5" stopOpacity="0.15" />
              <stop offset="100%" stopColor="#312e81" stopOpacity="0" />
            </radialGradient>

            {/* Subtle drop shadow */}
            <filter id="nodeShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="4" stdDeviation="6" floodOpacity={isDark ? '0.45' : '0.15'} />
            </filter>
          </defs>

          {/* Background grid dots for spatial orientation */}
          <pattern id="radialGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <circle cx="20" cy="20" r="1" fill={isDark ? '#1e293b' : '#e2e8f0'} />
          </pattern>
          <rect width={SVG_WIDTH} height={SVG_HEIGHT} fill="url(#radialGrid)" opacity="0.6" />

          {/* Ambient center aura */}
          <circle cx={CX} cy={CY} r="240" fill="url(#centerGlow)" />

          {/* ============================================================== */}
          {/* LAYER 1: RADIAL RAYS / SPOKES (CENTER -> MAIN CONCEPTS)        */}
          {/* ============================================================== */}
          <g className="primary-rays">
            {radialLayout.map((b, i) => (
              <line
                key={`primary-ray-${i}`}
                x1={CX}
                y1={CY}
                x2={b.x}
                y2={b.y}
                stroke={b.palette.stroke}
                strokeWidth="2.8"
                strokeLinecap="round"
                strokeDasharray="none"
                opacity="0.85"
              />
            ))}
          </g>

          {/* ============================================================== */}
          {/* LAYER 2: SECONDARY RAYS (MAIN CONCEPTS -> SUB-CONCEPTS)        */}
          {/* ============================================================== */}
          <g className="sub-rays">
            {radialLayout.map((b, i) =>
              b.subnodes.map((sub, j) => (
                <line
                  key={`sub-ray-${i}-${j}`}
                  x1={b.x}
                  y1={b.y}
                  x2={sub.x}
                  y2={sub.y}
                  stroke={b.palette.stroke}
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray="4 3"
                  opacity="0.65"
                />
              ))
            )}
          </g>

          {/* ============================================================== */}
          {/* LAYER 3: SUB-CONCEPT NODES                                     */}
          {/* ============================================================== */}
          <g className="sub-nodes">
            {radialLayout.map((b, i) =>
              b.subnodes.map((sub, j) => {
                const subWidth = Math.min(180, Math.max(90, sub.title.length * 7.5 + 24));
                const subHeight = 32;

                return (
                  <g
                    key={`sub-node-${i}-${j}`}
                    transform={`translate(${sub.x}, ${sub.y})`}
                    className="cursor-pointer transition-transform hover:scale-105"
                    onClick={() => setActiveNode(sub.title)}
                  >
                    {/* Node Capsule */}
                    <rect
                      x={-subWidth / 2}
                      y={-subHeight / 2}
                      width={subWidth}
                      height={subHeight}
                      rx="16"
                      fill="#FFFFFF"
                      stroke={b.palette.stroke}
                      strokeWidth="1.4"
                      filter="url(#nodeShadow)"
                    />
                    {/* Sub-node text */}
                    <text
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize="11"
                      fontWeight="500"
                      fill="#171613"
                      className="pointer-events-none select-none"
                    >
                      {sub.title.length > 55 ? sub.title.slice(0, 52) + '...' : sub.title}
                    </text>
                  </g>
                );
              })
            )}
          </g>

          {/* ============================================================== */}
          {/* LAYER 4: MAIN CONCEPT NODES (AROUND CENTER)                    */}
          {/* ============================================================== */}
          <g className="main-concepts">
            {radialLayout.map((b, i) => {
              const displayTitle = b.title.length > 50 ? b.title.slice(0, 47) + '...' : b.title;
              const nodeWidth = Math.min(320, Math.max(140, displayTitle.length * 8 + 36));
              const nodeHeight = 44;

              return (
                <g
                  key={`main-node-${i}`}
                  transform={`translate(${b.x}, ${b.y})`}
                  className="cursor-pointer transition-transform hover:scale-110"
                  onClick={() => setActiveNode(b.title)}
                >
                  {/* Outer Glow Halo */}
                  <rect
                    x={-nodeWidth / 2 - 2}
                    y={-nodeHeight / 2 - 2}
                    width={nodeWidth + 4}
                    height={nodeHeight + 4}
                    rx="22"
                    fill="none"
                    stroke={b.palette.stroke}
                    strokeWidth="1.5"
                    opacity="0.3"
                  />

                  {/* Main Node Box */}
                  <rect
                    x={-nodeWidth / 2}
                    y={-nodeHeight / 2}
                    width={nodeWidth}
                    height={nodeHeight}
                    rx="20"
                    fill="#FFFFFF"
                    stroke={b.palette.stroke}
                    strokeWidth="2.4"
                    filter="url(#nodeShadow)"
                  />

                  {/* Number Badge Indicator */}
                  <circle
                    cx={-nodeWidth / 2 + 14}
                    cy={0}
                    r="8"
                    fill={b.palette.stroke}
                  />
                  <text
                    x={-nodeWidth / 2 + 14}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="9"
                    fontWeight="800"
                    fill="#FFFFFF"
                  >
                    {i + 1}
                  </text>

                  {/* Concept Title */}
                  <text
                    x={8}
                    y={0}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="12.5"
                    fontWeight="700"
                    fill="#171613"
                    className="pointer-events-none select-none"
                  >
                    {displayTitle}
                  </text>
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* LAYER 5: CENTER TOPIC HUB                                      */}
          {/* ============================================================== */}
          <g className="center-topic" transform={`translate(${CX}, ${CY})`}>
            {/* Center Halo Rings */}
            <circle cx="0" cy="0" r={CENTER_R + 14} fill="none" stroke="#7C4DEF" strokeWidth="1.5" opacity="0.3" strokeDasharray="6 4" />
            <circle cx="0" cy="0" r={CENTER_R + 6} fill="none" stroke="#7C4DEF" strokeWidth="2" opacity="0.6" />

            {/* Core Solid Center Hub */}
            <circle
              cx="0"
              cy="0"
              r={CENTER_R}
              fill="#7C4DEF"
              stroke="#E9DFFF"
              strokeWidth="3.5"
              filter="url(#nodeShadow)"
            />

            {/* Center Label (Multi-line wrap) */}
            <text
              x="0"
              y="-10"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="10"
              fontWeight="800"
              fill="#c7d2fe"
              letterSpacing="1.5"
              className="uppercase tracking-widest pointer-events-none select-none"
            >
              Core Topic
            </text>

            <text
              x="0"
              y="12"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="14.5"
              fontWeight="800"
              fill="#ffffff"
              className="pointer-events-none select-none"
            >
              {centerTitle.length > 45 ? centerTitle.slice(0, 42) + '...' : centerTitle}
            </text>
          </g>
        </svg>
      </div>
    </div>
  );
}
