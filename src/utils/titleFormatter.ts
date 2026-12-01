/**
 * Robust title extraction and display formatting utility.
 * Ensures URLs (YouTube, Web, file paths, etc.) are converted into 
 * human-readable titles across EliteLearnX (Recent Activity, History, 
 * Learn Mode, Workspace, Mind Maps, Quizzes, Flashcards).
 */

export function isUrlOrLink(str?: string | null): boolean {
  if (!str) return false;
  const s = str.trim();
  if (/^https?:\/\//i.test(s)) return true;
  if (/^(?:www\.)|(?:youtu\.be\/)|(?:m\.youtube\.com\/)/i.test(s)) return true;
  return false;
}

/**
 * Extracts a clean, semantic title from note markdown, transcript, or metadata.
 * Strips out raw markdown symbols (#, ##, **, etc.) and boilerplates.
 */
export function extractTitleFromContent(content?: string | null): string | null {
  if (!content) return null;
  const lines = content.split('\n').map(l => l.trim()).filter(Boolean);
  
  for (const line of lines) {
    // If it's a markdown header line: # Topic Title
    if (/^#+\s+/.test(line)) {
      const candidate = cleanCandidateTitle(line);
      if (candidate && !isUrlOrLink(candidate) && candidate.length >= 3) {
        return candidate;
      }
    }
  }

  // If no markdown header, look for first non-URL bold or strong line
  for (const line of lines.slice(0, 10)) {
    if (line.startsWith('**') && line.endsWith('**')) {
      const candidate = cleanCandidateTitle(line);
      if (candidate && !isUrlOrLink(candidate) && candidate.length >= 3) {
        return candidate;
      }
    }
    // "Title: Something" or "Topic: Something"
    const prefixMatch = line.match(/^(?:Title|Topic|Subject|Chapter|Module|Lecture)\s*:\s*(.+)$/i);
    if (prefixMatch && prefixMatch[1]) {
      const candidate = cleanCandidateTitle(prefixMatch[1]);
      if (candidate && !isUrlOrLink(candidate) && candidate.length >= 3) {
        return candidate;
      }
    }
  }

  // Fallback to first line if it is descriptive text
  const firstLine = lines[0];
  if (firstLine && !isUrlOrLink(firstLine) && firstLine.length >= 4 && firstLine.length <= 80) {
    const candidate = cleanCandidateTitle(firstLine);
    if (candidate && candidate.length >= 3) {
      return candidate;
    }
  }

  return null;
}

function cleanCandidateTitle(raw: string): string {
  let s = raw.trim();
  // Strip leading headers & formatting
  s = s.replace(/^#+\s*/, '');
  s = s.replace(/^\*\*|\*\*$/g, '');
  s = s.replace(/^__|_$/g, '');
  s = s.replace(/^👑\s*SUPER\s*MASTER\s*TEST:\s*/i, '');
  // Strip common notes suffixes
  s = s.replace(/\s*[:\-–]\s*Comprehensive\s*Lecture\s*Notes.*$/i, '');
  s = s.replace(/\s*Comprehensive\s*Lecture\s*Notes.*$/i, '');
  s = s.replace(/\s*[:\-–]\s*Comprehensive\s*Revision\s*Notes.*$/i, '');
  s = s.replace(/\s*Comprehensive\s*Revision\s*Notes.*$/i, '');
  s = s.replace(/\s*[:\-–]\s*Interactive\s*Study\s*Notes.*$/i, '');
  s = s.replace(/\s*Study\s*Notes.*$/i, '');
  s = s.replace(/\s*Revision\s*Notes.*$/i, '');
  // Strip prefix chapters
  s = s.replace(/^Chapter\s+\d+[:\-–\s]*/i, '');
  s = s.replace(/^Module\s+\d+[:\-–\s]*/i, '');
  s = s.replace(/^Lecture\s+\d+[:\-–\s]*/i, '');
  s = s.replace(/^Part\s+[A-Za-z0-9]+[:\-–\s]*/i, '');
  // Clean surrounding punctuation
  s = s.replace(/^[:\-–\s|]+|[:\-–\s|]+$/g, '');
  return s.trim();
}

/**
 * Returns a human-friendly title for a note or course, guaranteeing no raw URLs.
 */
export function getDisplayTitle(item: {
  title?: string | null;
  sourceTitle?: string | null;
  source_name?: string | null;
  file_name?: string | null;
  notesText?: string | null;
  transcriptText?: string | null;
  source?: string | null;
  source_type?: string | null;
  sourceType?: string | null;
  youtubeUrl?: string | null;
}): string {
  if (!item) return 'Study Subject';

  // 1. Check if item.title is already a clean, descriptive name (not a URL)
  if (item.title && !isUrlOrLink(item.title) && item.title.trim().length >= 2) {
    const cleaned = cleanCandidateTitle(item.title);
    if (cleaned && !isUrlOrLink(cleaned)) return cleaned;
  }

  // 2. Check sourceTitle if available
  if (item.sourceTitle && !isUrlOrLink(item.sourceTitle) && item.sourceTitle.trim().length >= 2) {
    const cleaned = cleanCandidateTitle(item.sourceTitle);
    if (cleaned && !isUrlOrLink(cleaned)) return cleaned;
  }

  // 3. Check source_name / file_name if available (e.g. uploaded file name "Quantum_Mechanics_Lecture_4.pdf")
  const fileCandidate = item.file_name || item.source_name;
  if (fileCandidate && !isUrlOrLink(fileCandidate) && fileCandidate.trim().length >= 2) {
    // Strip file extension
    const cleanFileName = fileCandidate.replace(/\.[a-zA-Z0-9]+$/, '').replace(/[-_]+/g, ' ').trim();
    if (cleanFileName.length >= 2) return cleanFileName;
  }

  // 4. Try extracting from notesText (Markdown title)
  const fromNotes = extractTitleFromContent(item.notesText);
  if (fromNotes) return fromNotes;

  // 5. Try extracting from transcriptText
  const fromTranscript = extractTitleFromContent(item.transcriptText);
  if (fromTranscript) return fromTranscript;

  // 6. If it's a URL, format based on URL path or domain
  const rawUrl = item.youtubeUrl || (isUrlOrLink(item.title) ? item.title : null) || (isUrlOrLink(item.sourceTitle) ? item.sourceTitle : null);
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl.startsWith('http') ? rawUrl : `https://${rawUrl}`);
      // YouTube URL
      if (parsed.hostname.includes('youtube') || parsed.hostname.includes('youtu.be')) {
        return 'YouTube Video Lecture';
      }
      // Web link
      const pathname = parsed.pathname.replace(/^\/|\/$/g, '');
      const segments = pathname.split('/').filter(Boolean);
      if (segments.length > 0) {
        const lastSeg = segments[segments.length - 1]
          .replace(/\.[^.]+$/, '')
          .replace(/[-_]+/g, ' ')
          .replace(/[+]+/g, ' ')
          .trim();
        if (lastSeg.length >= 3) {
          return lastSeg.replace(/\b\w/g, l => l.toUpperCase());
        }
      }
      return `${parsed.hostname.replace(/^www\./, '')} Article`;
    } catch {
      // ignore
    }
  }

  const sType = item.sourceType || item.source_type || item.source;
  if (sType === 'AUDIO' || sType === 'audio' || sType === 'record') return 'Recorded Audio Lecture';
  if (sType === 'PDF' || sType === 'pdf' || sType === 'file') return 'Uploaded Study Document';
  if (sType === 'YOUTUBE' || sType === 'youtube') return 'YouTube Video Lecture';

  return 'Interactive Study Track';
}
