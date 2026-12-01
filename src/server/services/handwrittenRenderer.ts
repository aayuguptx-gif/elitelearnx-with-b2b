import katex from "katex";

export function generatePremiumHandwrittenBackupHTML(title: string, markdown: string): string {
  const rawBlocks: string[] = [];
  const lines = markdown.split('\n');
  
  let currentBlockType: 'p' | 'ul' | 'quote' | 'none' = 'none';
  let currentBlockContent: string[] = [];

  const flushBlock = () => {
    if (currentBlockContent.length === 0) return;
    const joined = currentBlockContent.join('\n');
    if (currentBlockType === 'p') {
      rawBlocks.push(`<p>${formatLineText(joined)}</p>`);
    } else if (currentBlockType === 'ul') {
      const items = currentBlockContent.map(item => `<li>${formatLineText(item.replace(/^[*•-]\s*/, ''))}</li>`).join('');
      rawBlocks.push(`<ul>${items}</ul>`);
    } else if (currentBlockType === 'quote') {
      rawBlocks.push(`<div class="note-card"><strong>Exam Tip / Memory Trick:</strong><br>${formatLineText(joined.replace(/^>\s*/gm, ''))}</div>`);
    }
    currentBlockContent = [];
    currentBlockType = 'none';
  };

  for (let line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushBlock();
      continue;
    }

    if (trimmed.startsWith('#')) {
      flushBlock();
      const level = (trimmed.match(/^#+/) || ['#'])[0].length;
      const headingText = trimmed.replace(/^#+\s*/, '');
      if (level <= 2) {
        rawBlocks.push(`<h2>${formatLineText(headingText)}</h2>`);
      } else {
        rawBlocks.push(`<h3>${formatLineText(headingText)}</h3>`);
      }
    } else if (trimmed.startsWith('* ') || trimmed.startsWith('- ') || trimmed.startsWith('• ')) {
      if (currentBlockType !== 'ul') {
        flushBlock();
        currentBlockType = 'ul';
      }
      currentBlockContent.push(trimmed);
    } else if (trimmed.startsWith('>')) {
      if (currentBlockType !== 'quote') {
        flushBlock();
        currentBlockType = 'quote';
      }
      currentBlockContent.push(trimmed);
    } else {
      if (currentBlockType !== 'p') {
        flushBlock();
        currentBlockType = 'p';
      }
      currentBlockContent.push(trimmed);
    }
  }
  flushBlock();

  const numBlocks = rawBlocks.length;
  const blocksPerPage = Math.max(1, Math.ceil(numBlocks / 4));
  
  const pagesHtml: string[] = ["", "", "", ""];
  for (let i = 0; i < 4; i++) {
    const start = i * blocksPerPage;
    const end = Math.min(start + blocksPerPage, numBlocks);
    if (start < numBlocks) {
      pagesHtml[i] = rawBlocks.slice(start, end).join('\n');
    } else {
      pagesHtml[i] = `
        <div class="note-card" style="text-align: center; border-color: rgba(147,197,253,.3);">
          <strong>End of Notes</strong><br>
          <span class="highlight">EliteLearnX Toppers Notebook</span>
        </div>
      `;
    }
  }

  function escapeForJsTemplate(html: string): string {
    return html
      .replace(/\\/g, '\\\\')
      .replace(/`/g, '\\`')
      .replace(/\$/g, '\\$');
  }

  const safePage1 = escapeForJsTemplate(pagesHtml[0]);
  const safePage2 = escapeForJsTemplate(pagesHtml[1]);
  const safePage3 = escapeForJsTemplate(pagesHtml[2]);
  const safePage4 = escapeForJsTemplate(pagesHtml[3]);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} | EliteLearnX Premium Canvas Notes</title>

  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Architects+Daughter&family=Caveat:wght@500;700&family=Kalam:wght@400;700&family=Patrick+Hand&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css" crossorigin="anonymous">

  <style>
    :root{
      --bg:#0b1020;
      --panel:#141b2d;
      --paper:#fffdf6;
      --line:rgba(147,197,253,.33);
      --margin:rgba(239,68,68,.38);
      --blue:#1e40af;
      --red:#dc2626;
      --yellow:rgba(254,240,138,.9);
      --muted:#94a3b8;
      --shadow:0 28px 80px rgba(0,0,0,.35);
      --hand:'Kalam', cursive;
      --title:'Caveat', cursive;
      --doodle:'Patrick Hand', cursive;
    }

    *{box-sizing:border-box}
    body{
      margin:0;
      background:
        radial-gradient(circle at top left, rgba(168,85,247,.18), transparent 32%),
        radial-gradient(circle at top right, rgba(59,130,246,.13), transparent 34%),
        var(--bg);
      color:#e5e7eb;
      font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;
      overflow-x:hidden;
    }

    .app-shell{max-width:1480px;margin:0 auto;padding:28px 28px 56px}

    /* Non sticky header: scrolls naturally */
    .canvas-header{
      position:relative;
      border:1px solid rgba(255,255,255,.12);
      background:linear-gradient(135deg, rgba(31,41,55,.96), rgba(15,23,42,.94));
      border-radius:28px;
      box-shadow:var(--shadow);
      padding:28px 34px 24px;
      margin-bottom:26px;
    }

    .top-line{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;flex-wrap:wrap}
    .title-wrap{display:flex;align-items:center;gap:16px}
    .logo{font-size:48px;filter:drop-shadow(0 10px 18px rgba(59,130,246,.35))}
    h1{
      margin:0;
      font-family:var(--title);
      font-size:clamp(42px,5vw,74px);
      line-height:.9;
      color:white;
      text-shadow:4px 5px 0 rgba(220,38,38,.85);
      letter-spacing:1px;
    }
    .brand-pill{
      display:inline-flex;align-items:center;gap:10px;
      padding:12px 22px;
      border-radius:999px;
      background:linear-gradient(135deg,#fde047,#f59e0b);
      color:#111827;
      font-family:var(--doodle);
      font-weight:700;
      font-size:22px;
      transform:rotate(2deg);
      box-shadow:0 16px 35px rgba(251,191,36,.32);
      white-space:nowrap;
    }
    .subtitle{text-align:center;color:#cbd5e1;font-size:22px;margin:18px 0 0}

    .nav-bar{
      margin:24px auto 0;
      display:flex;align-items:center;justify-content:center;gap:18px;flex-wrap:wrap;
    }
    .nav-btn{
      border:0;
      background:linear-gradient(135deg,#ef4444,#dc2626);
      color:white;
      font-family:var(--doodle);
      font-weight:700;
      font-size:24px;
      padding:14px 28px;
      border-radius:18px;
      cursor:pointer;
      box-shadow:0 12px 22px rgba(239,68,68,.28);
      transition:.22s ease;
    }
    .nav-btn:hover{transform:translateY(-2px);filter:brightness(1.04)}
    .page-chip{
      background:#0f172a;
      border:1px solid rgba(148,163,184,.28);
      color:white;
      padding:15px 30px;
      border-radius:16px;
      font-family:ui-monospace,SFMono-Regular,Menlo,monospace;
      font-size:22px;
      font-weight:800;
    }

    .book{
      max-width:1420px;
      margin:0 auto;
      display:grid;
      grid-template-columns:1fr 46px 1fr;
      align-items:stretch;
      filter:drop-shadow(0 26px 38px rgba(0,0,0,.32));
    }

    .paper{
      position:relative;
      min-height:980px;
      background-color:var(--paper);
      background-image:linear-gradient(var(--line) 1px, transparent 1px);
      background-size:100% 38px;
      overflow:hidden;
      color:var(--blue);
      font-family:var(--hand);
      font-size:22px;
      line-height:38px;
      padding:68px 48px 70px 96px;
      border:1px solid rgba(15,23,42,.12);
    }
    .paper.left{border-radius:28px 8px 8px 28px}
    .paper.right{border-radius:8px 28px 28px 8px}
    .paper::before,.paper::after{
      content:"";position:absolute;top:0;bottom:0;width:2px;background:var(--margin);z-index:1
    }
    .paper::before{left:76px}.paper::after{left:84px}

    .page-header,.page-footer{
      position:absolute;left:96px;right:36px;display:flex;justify-content:space-between;align-items:center;
      font-family:var(--doodle);color:#64748b;font-size:16px;line-height:1.2;z-index:2
    }
    .page-header{top:22px;border-bottom:1px dashed rgba(220,38,38,.22);padding-bottom:8px}
    .page-footer{bottom:18px;border-top:1px dashed rgba(220,38,38,.22);padding-top:8px}

    .margin-doodles{position:absolute;left:18px;top:95px;width:46px;text-align:center;font-family:var(--doodle);color:rgba(220,38,38,.74);font-size:18px;line-height:32px;z-index:3}
    .page-content{position:relative;z-index:2}

    .binder{
      position:relative;
      background:linear-gradient(90deg,#111827,#94a3b8 18%,#e5e7eb 48%,#64748b 74%,#111827);
      box-shadow:inset 10px 0 18px rgba(255,255,255,.22), inset -10px 0 22px rgba(0,0,0,.42);
      z-index:5;
    }
    .ring{position:absolute;left:50%;transform:translateX(-50%);width:78px;height:25px;border-radius:999px;background:linear-gradient(180deg,#e5e7eb,#94a3b8,#475569);box-shadow:0 8px 16px rgba(0,0,0,.35)}
    .ring:nth-child(1){top:10%}.ring:nth-child(2){top:27%}.ring:nth-child(3){top:44%}.ring:nth-child(4){top:61%}.ring:nth-child(5){top:78%}

    h2,h3{font-family:var(--title);color:var(--red);line-height:1.05;margin:18px 0 10px}
    h2{font-size:42px} h3{font-size:32px}
    p{margin:0 0 12px}
    ul,ol{margin:8px 0 16px;padding-left:26px}
    li{margin:3px 0}
    strong{color:#172554}
    .highlight{background:linear-gradient(104deg, transparent 0%, var(--yellow) 8%, rgba(254,240,138,.75) 92%, transparent 100%);padding:0 6px;border-radius:6px;color:#111827}
    .red{color:var(--red);font-weight:700}
    .rough-circle{border:2px dashed rgba(220,38,38,.7);border-radius:255px 15px 225px 15px/15px 225px 15px 255px;padding:2px 8px;display:inline-block}
    .note-card{background:rgba(254,240,138,.44);border:2px dashed rgba(217,119,6,.55);border-radius:18px;padding:14px 18px;margin:18px 0;color:#1f2937;line-height:30px;font-family:var(--doodle);font-size:21px;transform:rotate(-.6deg)}
    .diagram-box{background:rgba(239,246,255,.72);border:2px solid rgba(59,130,246,.35);border-radius:20px;padding:14px;margin:16px 0;text-align:center;color:#1e3a8a;line-height:28px}
    table{width:100%;border-collapse:collapse;margin:14px 0;font-size:18px;line-height:28px;background:rgba(255,255,255,.55)}
    th,td{border:1px solid rgba(30,64,175,.25);padding:8px 10px;text-align:left} th{color:var(--red);background:rgba(254,240,138,.55)}

    .fade{animation:fade .25s ease}
    @keyframes fade{from{opacity:.35;transform:translateY(8px)}to{opacity:1;transform:none}}

    .toolbar{position:fixed;right:22px;bottom:22px;display:flex;gap:10px;z-index:20}
    .tool{border:1px solid rgba(255,255,255,.14);background:rgba(15,23,42,.92);color:white;border-radius:14px;padding:12px 14px;box-shadow:0 14px 35px rgba(0,0,0,.35);cursor:pointer}

    @media(max-width:980px){
      .book{grid-template-columns:1fr;gap:22px}.binder{display:none}.paper{border-radius:26px!important;min-height:820px;padding:64px 24px 66px 82px}.canvas-header{padding:22px 18px}.brand-pill{font-size:18px}.nav-btn{font-size:20px}.page-chip{font-size:18px}.paper::before{left:62px}.paper::after{left:69px}.page-header,.page-footer{left:82px}.margin-doodles{left:9px}
    }

    @media print{
      body{background:white}.canvas-header,.toolbar{display:none}.app-shell{padding:0}.book{display:block;filter:none}.binder{display:none}.paper{box-shadow:none;border-radius:0!important;min-height:100vh;page-break-after:always;border:0}
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="canvas-header">
      <div class="top-line">
        <div class="title-wrap">
          <div class="logo">🎯</div>
          <h1>${title}</h1>
        </div>
        <div class="brand-pill">🔥 Powered by EliteLearnX</div>
      </div>
      <p class="subtitle">Premium handwritten canvas notes — topper notebook edition</p>
      <div class="nav-bar">
        <button class="nav-btn" onclick="changePage(-1)">← Previous</button>
        <div class="page-chip" id="pageIndicator">Page 1 / 4</div>
        <button class="nav-btn" onclick="changePage(1)">Next →</button>
      </div>
    </header>

    <main class="book" id="book">
      <section class="paper left fade">
        <div class="page-header"><span>EliteLearnX Premium Notes</span><span id="leftTop">Page 1</span></div>
        <div class="margin-doodles" id="leftMargin">⭐<br>IMP<br>💡<br>🎯</div>
        <div class="page-content" id="leftContent"></div>
        <div class="page-footer"><span>EliteLearnX Premium Toppers Notebook</span><span id="leftFoot">Page 1</span></div>
      </section>

      <aside class="binder"><div class="ring"></div><div class="ring"></div><div class="ring"></div><div class="ring"></div><div class="ring"></div></aside>

      <section class="paper right fade">
        <div class="page-header"><span>EliteLearnX Premium Notes</span><span id="rightTop">Page 2</span></div>
        <div class="margin-doodles" id="rightMargin">📌<br>TIP<br>⚠️<br>✍️</div>
        <div class="page-content" id="rightContent"></div>
        <div class="page-footer"><span>EliteLearnX Premium Toppers Notebook</span><span id="rightFoot">Page 2</span></div>
      </section>
    </main>
  </div>

  <div class="toolbar">
    <button class="tool" onclick="window.print()">🖨 Print</button>
    <button class="tool" onclick="document.body.style.zoom=(document.body.style.zoom==='1.08'?'1':'1.08')">🔍 Zoom</button>
  </div>

  <script>
    const pages = [
      {
        margin:'⭐<br>IMP<br>💡<br>🎯',
        html:\`${safePage1}\`
      },
      {
        margin:'📌<br>TIP<br>⚠️<br>✍️',
        html:\`${safePage2}\`
      },
      {
        margin:'🧠<br>KEY<br>🔥<br>REV',
        html:\`${safePage3}\`
      },
      {
        margin:'✅<br>EXAM<br>⭐<br>END',
        html:\`${safePage4}\`
      }
    ];

    let pair = 0;
    function render(){
      const leftIndex = pair * 2;
      const rightIndex = leftIndex + 1;
      const left = pages[leftIndex] || {margin:'',html:''};
      const right = pages[rightIndex] || {margin:'',html:''};

      document.getElementById('leftContent').innerHTML = left.html;
      document.getElementById('rightContent').innerHTML = right.html;
      document.getElementById('leftMargin').innerHTML = left.margin;
      document.getElementById('rightMargin').innerHTML = right.margin;
      document.getElementById('leftTop').textContent = 'Page ' + (leftIndex + 1);
      document.getElementById('rightTop').textContent = rightIndex < pages.length ? 'Page ' + (rightIndex + 1) : '';
      document.getElementById('leftFoot').textContent = 'Page ' + (leftIndex + 1);
      document.getElementById('rightFoot').textContent = rightIndex < pages.length ? 'Page ' + (rightIndex + 1) : '';
      document.getElementById('pageIndicator').textContent = 'Page ' + (leftIndex + 1) + ' - ' + Math.min(rightIndex + 1, pages.length) + ' / ' + pages.length;
      document.querySelectorAll('.paper').forEach(p=>{p.classList.remove('fade'); void p.offsetWidth; p.classList.add('fade')});
    }
    function changePage(dir){
      const maxPair = Math.ceil(pages.length/2)-1;
      pair = Math.max(0, Math.min(maxPair, pair + dir));
      render();
      document.getElementById('book').scrollIntoView({behavior:'smooth', block:'start'});
    }
    render();
  </script>
</body>
</html>`;
}

export function isLikelyMath(code: string): boolean {
  if (!code || typeof code !== "string") return false;
  const trimmed = code.trim();
  if (!trimmed) return false;
  if (/^\d+(?:,\d+)*(?:\.\d+)?$/.test(trimmed)) return false;
  if (/\\[a-zA-Z]+/.test(trimmed)) return true;
  if (/[=_^\{\}]/.test(trimmed)) return true;
  if (/[\+\-\*\/><≥≤≠≈]/.test(trimmed) && !/[a-zA-Z]{5,}\s+[a-zA-Z]{5,}/.test(trimmed)) return true;
  if (/^[a-zA-Z0-9\*\+\-\/.,_~^]{1,25}$/.test(trimmed)) return true;
  return false;
}

export function renderMathInHtml(html: string): string {
  if (!html || typeof html !== "string") return html || "";

  // 1. Display block math $$...$$
  let res = html.replace(/\$\$([\s\S]+?)\$\$/g, (match, formula) => {
    try {
      return katex.renderToString(formula.trim(), { displayMode: true, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 2. Display block math \[...\]
  res = res.replace(/\\\[([\s\S]+?)\\\]/g, (match, formula) => {
    try {
      return katex.renderToString(formula.trim(), { displayMode: true, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 3. Inline math $...$ (including trailing space like "$Q_s = ... = $")
  res = res.replace(/(^|[^\\])\$([^\$]+?)\$/g, (match, prefix, formula) => {
    const trimmed = formula.trim();
    if (!isLikelyMath(trimmed)) return match;
    try {
      return prefix + katex.renderToString(trimmed, { displayMode: false, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 4. Inline math \(...\)
  res = res.replace(/\\\(([\s\S]+?)\\\)/g, (match, formula) => {
    try {
      return katex.renderToString(formula.trim(), { displayMode: false, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 5. Bare LaTeX subscripts like Q_{sM}, Q_{sA}, TU_{n-1} outside of tags
  res = res.replace(/(?:^|[^\\])\b([A-Za-z]+)_\{([a-zA-Z0-9\+\-]+)\}/g, (match, base, sub) => {
    try {
      return katex.renderToString(`${base}_{${sub}}`, { displayMode: false, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 6. Bare common economics/math subscripts: Q_s, Q_d, TU_n, MU_n outside of $...$
  res = res.replace(/\b(Q|P|TU|MU|TC|TR|MR|MC)_(s|d|n|m|x|y|A|B|1|2|0)\b/g, (match, base, sub) => {
    try {
      return katex.renderToString(`${base}_{${sub}}`, { displayMode: false, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // 7. Bare superscript star like P^* or Q^*
  res = res.replace(/\b(P|Q|p|q)\^\*/g, (match, base) => {
    try {
      return katex.renderToString(`${base}^*`, { displayMode: false, throwOnError: false, strict: false });
    } catch {
      return match;
    }
  });

  // Inject KaTeX stylesheet and equation color matching blue ink
  const katexHead = `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css" crossorigin="anonymous">
<style>
  .katex { font-size: 1.08em; color: var(--blue, #1e40af); }
  .katex-display { margin: 12px 0; overflow-x: auto; color: var(--blue, #1e40af); }
</style>`;

  if (res.includes("<head>")) {
    if (!res.includes("katex.min.css")) {
      res = res.replace("<head>", `<head>\n  ${katexHead}`);
    }
  } else if (res.includes("<html")) {
    res = res.replace(/<html[^>]*>/, `$&<head>${katexHead}</head>`);
  } else {
    res = `${katexHead}\n${res}`;
  }

  return res;
}

export function formatLineText(text: string): string {
  if (!text) return "";
  let formatted = text;
  formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong class="red">$1</strong>');
  formatted = formatted.replace(/`(.*?)`/g, '<span class="highlight">$1</span>');
  formatted = formatted.replace(/\*(.*?)\*/g, '<span class="highlight">$1</span>');
  formatted = formatted.replace(/__(.*?)__/g, '<span class="rough-circle">$1</span>');
  if (formatted.includes('$') || formatted.includes('\\(') || formatted.includes('\\[')) {
    formatted = renderMathInHtml(formatted);
  }
  return formatted;
}
