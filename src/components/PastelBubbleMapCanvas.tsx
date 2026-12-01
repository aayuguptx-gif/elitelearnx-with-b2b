import React, { useState, useRef } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Download, Maximize2, Minimize2, Sun, Moon, Copy, Check, Sparkles } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';

export interface PastelMapNode {
  title: string;
  shape?: 'pillow' | 'square' | 'rect' | 'oval';
  color?: string;
  children?: PastelMapNode[];
}

interface PastelBubbleMapCanvasProps {
  data: PastelMapNode;
  mapTitle?: string;
  styleName?: string;
}

// Organic pastel color palette matching user's reference
const PALETTE = {
  center: { bg: '#B29BE6', border: '#9B84D8', text: '#FFFFFF' }, // lavender pillow
  peach: { bg: '#F8A89A', border: '#E79788', text: '#2D3748' },   // soft coral/peach
  apricot: { bg: '#FFD8A8', border: '#F2C790', text: '#2D3748' }, // warm apricot
  mint: { bg: '#C3E8DD', border: '#AED8CB', text: '#2D3748' },    // soft sage/mint
  lavender: { bg: '#E3D5FF', border: '#D0C0FA', text: '#2D3748' },// light lavender
  sky: { bg: '#C6E7FF', border: '#B0D8F7', text: '#2D3748' },     // soft sky
  rose: { bg: '#FFCCD5', border: '#F0B7C2', text: '#2D3748' }     // soft blush rose
};

const BRANCH_CONFIGS = [
  { shape: 'square', colorKey: 'peach', pos: 'top-left' },
  { shape: 'square', colorKey: 'apricot', pos: 'top-right' },
  { shape: 'rect', colorKey: 'mint', pos: 'mid-left' },
  { shape: 'oval', colorKey: 'lavender', pos: 'mid-right' },
  { shape: 'square', colorKey: 'apricot', pos: 'bottom-left' },
  { shape: 'rect', colorKey: 'mint', pos: 'bottom-right' },
  { shape: 'oval', colorKey: 'sky', pos: 'top-center' },
  { shape: 'square', colorKey: 'rose', pos: 'bottom-center' }
];

export default function PastelBubbleMapCanvas({ data, mapTitle, styleName }: PastelBubbleMapCanvasProps) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === 'dark';
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // SVG coordinate bounds
  const SVG_WIDTH = 1300;
  const SVG_HEIGHT = 860;
  const CX = SVG_WIDTH / 2;
  const CY = SVG_HEIGHT / 2;

  // Center node dimensions
  const CENTER_W = 200;
  const CENTER_H = 76;

  // Compute Layout of Primary Branches and Subnodes
  const branches = data.children || [];
  const totalBranches = branches.length;

  interface PositionedBranch {
    node: PastelMapNode;
    x: number;
    y: number;
    w: number;
    h: number;
    shape: 'square' | 'rect' | 'oval';
    colorKey: keyof typeof PALETTE;
    pos: string;
    subnodes: Array<{
      node: PastelMapNode;
      x: number;
      y: number;
      w: number;
      h: number;
      shape: 'square' | 'rect' | 'oval';
      colorKey: keyof typeof PALETTE;
    }>;
  }

  const positionedBranches: PositionedBranch[] = branches.map((branch, idx) => {
    const config = BRANCH_CONFIGS[idx % BRANCH_CONFIGS.length];
    const shape = config.shape as 'square' | 'rect' | 'oval';
    const colorKey = config.colorKey as keyof typeof PALETTE;

    let x = CX;
    let y = CY;
    let w = 140;
    let h = 58;

    if (shape === 'square') {
      w = 118;
      h = 88;
    } else if (shape === 'rect') {
      w = 148;
      h = 56;
    } else if (shape === 'oval') {
      w = 144;
      h = 54;
    }

    // Distribute around center based on index and total count
    if (totalBranches <= 6) {
      if (idx === 0) { // Top-Left
        x = CX - 220;
        y = CY - 160;
      } else if (idx === 1) { // Top-Right
        x = CX + 220;
        y = CY - 160;
      } else if (idx === 2) { // Middle-Left
        x = CX - 270;
        y = CY;
      } else if (idx === 3) { // Middle-Right
        x = CX + 270;
        y = CY;
      } else if (idx === 4) { // Bottom-Left
        x = CX - 220;
        y = CY + 170;
      } else if (idx === 5) { // Bottom-Right
        x = CX + 220;
        y = CY + 170;
      }
    } else {
      // Radial layout for 7+ branches
      const angle = (idx / totalBranches) * 2 * Math.PI - Math.PI / 2;
      const rx = 320;
      const ry = 220;
      x = CX + rx * Math.cos(angle);
      y = CY + ry * Math.sin(angle);
    }

    // Position subnodes relative to this branch
    const children = branch.children || [];
    const subCount = children.length;
    const isLeftSide = x < CX - 50;
    const isRightSide = x > CX + 50;
    const isBottomCenter = Math.abs(x - CX) <= 50 && y > CY;

    const subnodes = children.map((sub, sIdx) => {
      let subShape: 'square' | 'rect' | 'oval' = 'rect';
      let subColorKey: keyof typeof PALETTE = 'mint';

      if (idx === 0) { // Top-left Habit subnodes (Plan, Study, System - mint rectangles)
        subShape = 'rect';
        subColorKey = 'mint';
      } else if (idx === 1) { // Top-right Goals subnodes (Research, Lecture, Conclusions - lavender ovals)
        subShape = 'oval';
        subColorKey = 'lavender';
      } else if (idx === 2) { // Mid-left (Breaks - apricot rounded square)
        subShape = 'square';
        subColorKey = 'apricot';
      } else if (idx === 3) { // Mid-right (Tips, Roadmap - apricot rounded squares)
        subShape = 'square';
        subColorKey = 'apricot';
      } else if (idx === 4) { // Bottom-left (Read, Listen, Summarize - lavender ovals)
        subShape = 'oval';
        subColorKey = 'lavender';
      } else if (idx === 5) { // Bottom-right (Notes, Method, Discuss - coral squares)
        subShape = 'square';
        subColorKey = 'peach';
      } else {
        const subColors: Array<keyof typeof PALETTE> = ['mint', 'lavender', 'apricot', 'peach', 'sky'];
        subColorKey = subColors[(idx + sIdx) % subColors.length];
        subShape = sIdx % 2 === 0 ? 'oval' : 'rect';
      }

      let subW = 120;
      let subH = 46;
      if (subShape === 'oval') {
        subW = 126;
        subH = 44;
      } else if (subShape === 'square') {
        subW = 88;
        subH = 68;
      }

      let subX = x;
      let subY = y;

      if (isLeftSide) {
        // Stack to the left of the branch
        subX = x - 180;
        const totalHeight = (subCount - 1) * 58;
        const startY = y - totalHeight / 2;
        subY = startY + sIdx * 58;
      } else if (isRightSide) {
        // Stack to the right of the branch
        subX = x + 180;
        const totalHeight = (subCount - 1) * 58;
        const startY = y - totalHeight / 2;
        subY = startY + sIdx * 58;
      } else if (isBottomCenter) {
        // Arrange horizontally below
        const totalWidth = (subCount - 1) * 105;
        const startX = x - totalWidth / 2;
        subX = startX + sIdx * 105;
        subY = y + 100;
      } else {
        subX = x + (x > CX ? 170 : -170);
        subY = y + (sIdx - (subCount - 1) / 2) * 56;
      }

      return {
        node: sub,
        x: subX,
        y: subY,
        w: subW,
        h: subH,
        shape: subShape,
        colorKey: subColorKey
      };
    });

    return {
      node: branch,
      x,
      y,
      w,
      h,
      shape,
      colorKey,
      pos: config.pos,
      subnodes
    };
  });

  // Pan and Drag Handlers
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
        // Render at 2x resolution for retina sharpness
        canvas.width = SVG_WIDTH * 2;
        canvas.height = SVG_HEIGHT * 2;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.scale(2, 2);
        // Fill canvas background
        ctx.fillStyle = isDark ? '#181818' : '#F7F2E9';
        ctx.fillRect(0, 0, SVG_WIDTH, SVG_HEIGHT);
        ctx.drawImage(image, 0, 0, SVG_WIDTH, SVG_HEIGHT);

        const pngURL = canvas.toDataURL('image/png');
        const downloadLink = document.createElement('a');
        downloadLink.href = pngURL;
        downloadLink.download = `${(mapTitle || 'pastel_bubble_map').replace(/\s+/g, '_').toLowerCase()}.png`;
        document.body.appendChild(downloadLink);
        downloadLink.click();
        document.body.removeChild(downloadLink);
        URL.revokeObjectURL(blobURL);
      };

      image.src = blobURL;
    } catch (err) {
      console.error('Failed to export PNG:', err);
      alert('Unable to export PNG image. Please try again.');
    }
  };

  const copyStructureJSON = () => {
    navigator.clipboard.writeText(JSON.stringify(data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isLight = !isDark;
  const arrowColor = isLight ? '#2D3748' : '#94A3B8';

  return (
    <div 
      ref={containerRef}
      className={`relative w-full rounded-3xl overflow-hidden border transition-all select-none ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none h-screen bg-[#FCF8F5]' : 'h-[620px] sm:h-[700px]'
      } bg-[#FCF8F5] border-[#E5DACE]`}
    >
      {/* Top Floating Controls Bar */}
      <div className="absolute top-4 left-4 right-4 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-[#FFFFFF] px-3.5 py-1.5 rounded-2xl border border-[#E5DACE] shadow-xs">
          <span className="h-2 w-2 rounded-full bg-[#7C4DEF] animate-pulse" />
          <span className="text-xs font-bold tracking-wide text-[#171613]">
            {mapTitle || data.title || 'Organic Pastel Bubble Map'}
          </span>
          <span className="text-[10px] font-semibold text-[#7C4DEF] bg-[#E9DFFF] border border-[#7C4DEF]/30 px-2 py-0.5 rounded-full">
            {styleName || 'Bubble Map'}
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
            {/* Charcoal Arrowhead matching screenshot */}
            <marker
              id="bubble-arrow"
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill={arrowColor} />
            </marker>

            {/* Subtle drop shadow for playful cards */}
            <filter id="soft-shadow" x="-8%" y="-8%" width="120%" height="120%">
              <feDropShadow dx="0" dy="3" stdDeviation="3" floodOpacity={isLight ? '0.08' : '0.35'} />
            </filter>
            <filter id="pill-shadow" x="-10%" y="-10%" width="125%" height="125%">
              <feDropShadow dx="0" dy="4" stdDeviation="4" floodOpacity={isLight ? '0.14' : '0.45'} />
            </filter>
          </defs>

          {/* ============================================================== */}
          {/* CONNECTOR ARROWS                                               */}
          {/* ============================================================== */}
          <g className="connectors">
            {positionedBranches.map((b, bIdx) => {
              // Vector from center to branch
              const dx = b.x - CX;
              const dy = b.y - CY;

              // Calculate border touch points
              let startX = CX;
              let startY = CY;
              if (Math.abs(dx) > Math.abs(dy)) {
                startX = dx > 0 ? CX + CENTER_W / 2 : CX - CENTER_W / 2;
                startY = CY + (dy / (Math.abs(dx) || 1)) * (CENTER_H / 3);
              } else {
                startY = dy > 0 ? CY + CENTER_H / 2 : CY - CENTER_H / 2;
                startX = CX + (dx / (Math.abs(dy) || 1)) * (CENTER_W / 3);
              }

              let endX = b.x;
              let endY = b.y;
              if (dx > 0) {
                endX = b.x - b.w / 2;
              } else if (dx < 0) {
                endX = b.x + b.w / 2;
              }

              // Smooth curved cubic bezier path
              const ctrlX1 = startX + (endX - startX) * 0.45;
              const ctrlY1 = startY;
              const ctrlX2 = startX + (endX - startX) * 0.55;
              const ctrlY2 = endY;

              const pathD = `M ${startX} ${startY} C ${ctrlX1} ${ctrlY1}, ${ctrlX2} ${ctrlY2}, ${endX} ${endY}`;

              return (
                <g key={`branch-connect-${bIdx}`}>
                  {/* Arrow path from center to primary branch */}
                  <path
                    d={pathD}
                    fill="none"
                    stroke={arrowColor}
                    strokeWidth="2.7"
                    strokeLinecap="round"
                    markerEnd="url(#bubble-arrow)"
                    className="transition-all duration-300"
                  />

                  {/* Connectors from branch to its subnodes */}
                  {b.subnodes.map((sub, sIdx) => {
                    const isLeft = sub.x < b.x;
                    const isDown = sub.y > b.y + 30 && Math.abs(sub.x - b.x) < 40;

                    let subStartX = b.x;
                    let subStartY = b.y;
                    let subEndX = sub.x;
                    let subEndY = sub.y;

                    if (isDown) {
                      subStartY = b.y + b.h / 2;
                      subEndY = sub.y - sub.h / 2;
                    } else if (isLeft) {
                      subStartX = b.x - b.w / 2;
                      subEndX = sub.x + sub.w / 2;
                    } else {
                      subStartX = b.x + b.w / 2;
                      subEndX = sub.x - sub.w / 2;
                    }

                    // S-curve connector like in user image
                    const sMidX = subStartX + (subEndX - subStartX) * 0.5;
                    const subD = isDown
                      ? `M ${subStartX} ${subStartY} L ${subEndX} ${subEndY}`
                      : `M ${subStartX} ${subStartY} C ${sMidX} ${subStartY}, ${sMidX} ${subEndY}, ${subEndX} ${subEndY}`;

                    return (
                      <path
                        key={`sub-connect-${bIdx}-${sIdx}`}
                        d={subD}
                        fill="none"
                        stroke={arrowColor}
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        markerEnd="url(#bubble-arrow)"
                        className="transition-all duration-300"
                      />
                    );
                  })}
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* PRIMARY BRANCH NODES                                           */}
          {/* ============================================================== */}
          <g className="branches">
            {positionedBranches.map((b, bIdx) => {
              const pal = PALETTE[b.colorKey];
              const isSelected = selectedNode === b.node.title;

              return (
                <g 
                  key={`branch-node-${bIdx}`}
                  transform={`translate(${b.x}, ${b.y})`}
                  className="interactive-node cursor-pointer group"
                  onClick={() => setSelectedNode(b.node.title === selectedNode ? null : b.node.title)}
                  filter="url(#soft-shadow)"
                >
                  {b.shape === 'oval' ? (
                    <ellipse
                      cx="0"
                      cy="0"
                      rx={b.w / 2}
                      ry={b.h / 2}
                      fill={pal.bg}
                      stroke={isSelected ? '#6366F1' : pal.border}
                      strokeWidth={isSelected ? '3' : '1.5'}
                      className="transition-all duration-200 group-hover:brightness-105"
                    />
                  ) : (
                    <rect
                      x={-b.w / 2}
                      y={-b.h / 2}
                      width={b.w}
                      height={b.h}
                      rx={b.shape === 'square' ? '22' : '16'}
                      ry={b.shape === 'square' ? '22' : '16'}
                      fill={pal.bg}
                      stroke={isSelected ? '#6366F1' : pal.border}
                      strokeWidth={isSelected ? '3' : '1.5'}
                      className="transition-all duration-200 group-hover:brightness-105"
                    />
                  )}

                  {/* Branch Text */}
                  <text
                    x="0"
                    y="1"
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={pal.text}
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fontSize="15"
                    fontWeight="800"
                    letterSpacing="-0.2px"
                    className="select-none pointer-events-none"
                  >
                    {b.node.title}
                  </text>
                </g>
              );
            })}
          </g>

          {/* ============================================================== */}
          {/* SUBNODES                                                       */}
          {/* ============================================================== */}
          <g className="subnodes">
            {positionedBranches.flatMap((b, bIdx) =>
              b.subnodes.map((sub, sIdx) => {
                const pal = PALETTE[sub.colorKey];
                const isSelected = selectedNode === sub.node.title;

                return (
                  <g
                    key={`sub-node-${bIdx}-${sIdx}`}
                    transform={`translate(${sub.x}, ${sub.y})`}
                    className="interactive-node cursor-pointer group"
                    onClick={() => setSelectedNode(sub.node.title === selectedNode ? null : sub.node.title)}
                    filter="url(#soft-shadow)"
                  >
                    {sub.shape === 'oval' ? (
                      <ellipse
                        cx="0"
                        cy="0"
                        rx={sub.w / 2}
                        ry={sub.h / 2}
                        fill={pal.bg}
                        stroke={isSelected ? '#6366F1' : pal.border}
                        strokeWidth={isSelected ? '2.5' : '1.2'}
                        className="transition-all duration-200 group-hover:brightness-105"
                      />
                    ) : (
                      <rect
                        x={-sub.w / 2}
                        y={-sub.h / 2}
                        width={sub.w}
                        height={sub.h}
                        rx={sub.shape === 'square' ? '18' : '14'}
                        ry={sub.shape === 'square' ? '18' : '14'}
                        fill={pal.bg}
                        stroke={isSelected ? '#6366F1' : pal.border}
                        strokeWidth={isSelected ? '2.5' : '1.2'}
                        className="transition-all duration-200 group-hover:brightness-105"
                      />
                    )}

                    <text
                      x="0"
                      y="1"
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={pal.text}
                      fontFamily="system-ui, -apple-system, sans-serif"
                      fontSize="13"
                      fontWeight="700"
                      className="select-none pointer-events-none"
                    >
                      {sub.node.title}
                    </text>
                  </g>
                );
              })
            )}
          </g>

          {/* ============================================================== */}
          {/* CENTER CORE TOPIC (Lavender Pillow Shape)                      */}
          {/* ============================================================== */}
          <g 
            className="center-node interactive-node cursor-pointer group"
            transform={`translate(${CX}, ${CY})`}
            filter="url(#pill-shadow)"
            onClick={() => setSelectedNode(data.title === selectedNode ? null : data.title)}
          >
            {/* Large Lavender Pillow Capsule */}
            <rect
              x={-CENTER_W / 2}
              y={-CENTER_H / 2}
              width={CENTER_W}
              height={CENTER_H}
              rx="24"
              ry="24"
              fill={PALETTE.center.bg}
              stroke={PALETTE.center.border}
              strokeWidth="2"
              className="transition-all duration-300 group-hover:scale-[1.02] group-hover:brightness-105"
            />

            {/* Centered Main Title (2 Lines if Long) */}
            {(() => {
              const words = (data.title || 'MIND MAPPING').split(' ');
              if (words.length > 2) {
                const mid = Math.ceil(words.length / 2);
                const line1 = words.slice(0, mid).join(' ');
                const line2 = words.slice(mid).join(' ');
                return (
                  <text
                    x="0"
                    textAnchor="middle"
                    fill={PALETTE.center.text}
                    fontFamily="system-ui, -apple-system, sans-serif"
                    fontSize="17"
                    fontWeight="900"
                    letterSpacing="0.8px"
                    className="select-none pointer-events-none uppercase"
                  >
                    <tspan x="0" dy="-10">{line1}</tspan>
                    <tspan x="0" dy="24">{line2}</tspan>
                  </text>
                );
              }
              return (
                <text
                  x="0"
                  y="2"
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill={PALETTE.center.text}
                  fontFamily="system-ui, -apple-system, sans-serif"
                  fontSize="19"
                  fontWeight="900"
                  letterSpacing="0.8px"
                  className="select-none pointer-events-none uppercase"
                >
                  {data.title || 'MIND MAPPING'}
                </text>
              );
            })()}
          </g>
        </svg>
      </div>

      {/* Selected Node Details Tooltip */}
      {selectedNode && (
        <div className="absolute bottom-4 left-4 z-20 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-black/10 dark:border-white/10 shadow-lg flex items-center gap-2.5 max-w-sm animate-fade-in">
          <Sparkles className="h-4 w-4 text-purple-500 shrink-0" />
          <div className="truncate">
            <span className="text-[10px] uppercase font-bold text-zinc-400 block">Selected Concept</span>
            <span className="text-xs font-extrabold text-zinc-900 dark:text-white truncate block">{selectedNode}</span>
          </div>
          <button
            onClick={() => setSelectedNode(null)}
            className="text-[10px] text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 ml-2 px-1.5 py-0.5 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="absolute bottom-3 right-4 z-10 pointer-events-none text-[10px] font-mono text-zinc-400 dark:text-zinc-500 hidden sm:block">
        Click & drag to pan • Scroll or buttons to zoom
      </div>
    </div>
  );
}
