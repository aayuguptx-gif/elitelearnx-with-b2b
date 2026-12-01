import { YoutubeTranscript } from "youtube-transcript";
import { distributedStore } from "../../utils/redisStore";
import { generateContentWithAllFallbacks } from "./aiProviders";

const durationCache = new Map<string, { durationSec: number; expiresAt: number }>();
const transcriptCache = new Map<string, { text: string; layer: string; expiresAt: number }>();
const inFlightTranscripts = new Map<string, Promise<{ text: string; layer: string }>>();

export function extractVideoId(url: string): string {
  if (!url) return "dQw4w9WgXcQ";
  const trimmed = url.trim();
  
  if (trimmed.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  try {
    let urlObj: URL;
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      urlObj = new URL(trimmed);
    } else {
      urlObj = new URL("https://www.youtube.com/" + trimmed);
    }

    if (urlObj.hostname === "youtu.be" || urlObj.hostname === "www.youtu.be") {
      const pathSegments = urlObj.pathname.split("/").filter(Boolean);
      if (pathSegments[0] && pathSegments[0].length >= 11) {
        return pathSegments[0].substring(0, 11);
      }
    }

    const vParam = urlObj.searchParams.get("v");
    if (vParam && vParam.length >= 11) {
      return vParam.substring(0, 11);
    }

    const pathSegments = urlObj.pathname.split("/").filter(Boolean);
    for (let i = 0; i < pathSegments.length; i++) {
      const seg = pathSegments[i];
      if (["shorts", "live", "embed", "v"].includes(seg) && pathSegments[i + 1]) {
        const nextSeg = pathSegments[i + 1];
        if (nextSeg && nextSeg.length >= 11) {
          return nextSeg.substring(0, 11);
        }
      }
    }
  } catch (e) {}

  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=|live\/|shorts\/)([^#\&\?]*).*/;
  const match = trimmed.match(regExp);
  if (match && match[2]) {
    const candidate = match[2].split("?")[0].split("&")[0];
    if (candidate.length >= 11) {
      return candidate.substring(0, 11);
    }
  }

  return "dQw4w9WgXcQ";
}

export function parseISO8601Duration(duration: string): number {
  const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 0;
  const hours = parseInt(match[1] || "0", 10);
  const minutes = parseInt(match[2] || "0", 10);
  const seconds = parseInt(match[3] || "0", 10);
  return hours * 3600 + minutes * 60 + seconds;
}

export async function fetchYoutubeVideoDurationSec(videoId: string): Promise<number> {
  const cached = durationCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.durationSec;
  }

  const apiKey = process.env.YOUTUBE_DATA_API_KEY;
  if (apiKey) {
    try {
      const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${videoId}&key=${apiKey}`;
      const videoResponse = await fetch(videoUrl, { signal: AbortSignal.timeout(10_000) });
      if (videoResponse.ok) {
        const videoData: any = await videoResponse.json();
        if (videoData.items && videoData.items.length > 0) {
          const durationIso = videoData.items[0].contentDetails?.duration || "";
          const durSec = parseISO8601Duration(durationIso);
          if (durSec > 0) {
            durationCache.set(videoId, { durationSec: durSec, expiresAt: Date.now() + 60 * 60 * 1000 });
            return durSec;
          }
        }
      }
    } catch (apiErr) {
      console.warn("[Duration API] YouTube raw API contentDetails query failed, falling back to page parsing: ", apiErr);
    }
  }

  try {
    const url = `https://www.youtube.com/watch?v=${videoId}`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"
      },
      signal: AbortSignal.timeout(10_000)
    });
    if (!response.ok) return 1200; // default to safe 20 mins if check fails
    const html = await response.text();
    
    // Pattern 1: approxDurationMs
    const approxMatch = html.match(/"approxDurationMs"\s*:\s*"(\d+)"/);
    if (approxMatch && approxMatch[1]) {
      const sec = Math.floor(parseInt(approxMatch[1], 10) / 1000);
      durationCache.set(videoId, { durationSec: sec, expiresAt: Date.now() + 60 * 60 * 1000 });
      return sec;
    }
    
    // Pattern 2: meta itemprop="duration"
    const lengthMatch = html.match(/<meta\s+itemprop="duration"\s+content="([^"]+)"/i);
    if (lengthMatch && lengthMatch[1]) {
      const durationStr = lengthMatch[1];
      let seconds = 0;
      const hoursMatch = durationStr.match(/(\d+)H/);
      const minsMatch = durationStr.match(/(\d+)M/);
      const secsMatch = durationStr.match(/(\d+)S/);
      if (hoursMatch) seconds += parseInt(hoursMatch[1], 10) * 3600;
      if (minsMatch) seconds += parseInt(minsMatch[1], 10) * 60;
      if (secsMatch) seconds += parseInt(secsMatch[1], 10);
      if (seconds > 0) {
        durationCache.set(videoId, { durationSec: seconds, expiresAt: Date.now() + 60 * 60 * 1000 });
        return seconds;
      }
    }

    // Pattern 3: videoDuration
    const videoDurationMatch = html.match(/"videoDuration"\s*:\s*(\d+)/);
    if (videoDurationMatch && videoDurationMatch[1]) {
      const sec = parseInt(videoDurationMatch[1], 10);
      durationCache.set(videoId, { durationSec: sec, expiresAt: Date.now() + 60 * 60 * 1000 });
      return sec;
    }
    
    // Fallback: fetch from youtube-transcript chunks
    try {
      const chunks = await YoutubeTranscript.fetchTranscript(videoId);
      if (chunks && chunks.length > 0) {
        const lastChunk: any = chunks[chunks.length - 1];
        return Math.floor(lastChunk.start + (lastChunk.duration || 0));
      }
    } catch {
      // ignore
    }
  } catch (err) {
    console.error("Error fetching video duration:", err);
  }
  return 1200; // default fallback duration (20 minutes)
}

// Helper to extract clean text from raw HTML body
export function cleanHtmlToText(html: string): string {
  // Remove styles, scripts, head, and other interactive blocks
  let text = html.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "");
  text = text.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
  // Strip all other HTML tags
  text = text.replace(/<[^>]+>/g, " ");
  // Unescape html entities
  text = text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  // Collapse whitespace
  return text.replace(/\s+/g, " ").trim();
}

export async function fetchTranscriptDirectlyFromYoutube(videoId: string): Promise<string> {
  console.log(`[Youtube Scraper] Attempting direct scrape for videoId: ${videoId}`);
  try {
    const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
        "Accept-Language": "en-US,en;q=0.9"
      }
    });
    if (!response.ok) {
      throw new Error(`Failed to fetch watch page: HTTP ${response.status}`);
    }
    const html = await response.text();
    
    // Look for captionTracks JSON array inside the HTML
    const match = html.match(/"captionTracks"\s*:\s*(\[[\s\S]+?\])/);
    if (!match) {
      throw new Error("Could not find captionTracks array in watch page HTML");
    }
    
    const captionTracks = JSON.parse(match[1]);
    if (!captionTracks || !Array.isArray(captionTracks) || captionTracks.length === 0) {
      throw new Error("captionTracks array is empty or invalid");
    }
    
    // Select the best track: prefer manual English, then auto English, then Hindi, then first available
    let selectedTrack = captionTracks.find((t: any) => t.languageCode === 'en' && !t.kind);
    if (!selectedTrack) {
      selectedTrack = captionTracks.find((t: any) => t.languageCode === 'en');
    }
    if (!selectedTrack) {
      selectedTrack = captionTracks.find((t: any) => t.languageCode === 'hi');
    }
    if (!selectedTrack) {
      selectedTrack = captionTracks[0];
    }
    
    const baseUrl = selectedTrack.baseUrl;
    if (!baseUrl) {
      throw new Error("Selected caption track does not have a baseUrl");
    }
    
    console.log(`[Youtube Scraper] Selected track language: ${selectedTrack.languageCode || 'unknown'} (auto-generated: ${selectedTrack.kind || 'manual'}), fetching from: ${baseUrl}`);
    
    const xmlResponse = await fetch(baseUrl);
    if (!xmlResponse.ok) {
      throw new Error(`Failed to fetch XML transcript: HTTP ${xmlResponse.status}`);
    }
    
    const xmlText = await xmlResponse.text();
    
    // Simple robust regex parser for <text start="..." dur="...">text here</text>
    const textMatches = xmlText.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/gi);
    const lines: string[] = [];
    for (const textMatch of textMatches) {
      let line = textMatch[1]
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&#10;/g, " ")
        .replace(/<[^>]+>/g, ""); // Strip any nested tags
      line = line.replace(/\s+/g, " ").trim();
      if (line) {
        lines.push(line);
      }
    }
    
    const transcriptText = lines.join(" ");
    console.log(`[Youtube Scraper] Direct scrape successful! Extracted ${transcriptText.length} characters.`);
    return transcriptText;
  } catch (error: any) {
    console.warn(`[Youtube Scraper] Direct scrape failed: ${error.message || error}`);
    throw error;
  }
}

export async function fetchTranscriptFallbackAll(videoId: string, youtubeUrl: string): Promise<{ text: string; layer: string }> {
  if (videoId) {
    const cached = transcriptCache.get(videoId);
    if (cached && cached.expiresAt > Date.now()) {
      return { text: cached.text, layer: `${cached.layer} (Cache Hit)` };
    }
    try {
      const distRaw = await distributedStore.get(`elx:yt:transcript:${videoId}`);
      if (distRaw) {
        const parsed = JSON.parse(distRaw);
        if (parsed && parsed.text) {
          transcriptCache.set(videoId, { text: parsed.text, layer: parsed.layer || "DistributedCache", expiresAt: Date.now() + 60 * 60 * 1000 });
          return { text: parsed.text, layer: `${parsed.layer || "DistributedCache"} (Redis Cache Hit)` };
        }
      }
    } catch {}

    const existingInFlight = inFlightTranscripts.get(videoId);
    if (existingInFlight) {
      return existingInFlight;
    }
  }

  const fetchPromise = (async () => {
    // Layer 1: Direct scrape (Free, no quota, fast, supports multi-language)
    try {
      const text = await fetchTranscriptDirectlyFromYoutube(videoId);
      if (text && text.trim().length >= 100) {
        const layerName = "Layer 1: Direct YouTube Scrape (timedtext XML)";
        console.log(`[Transcript Pipeline] Success via ${layerName}. Length: ${text.length}`);
        if (videoId) {
          transcriptCache.set(videoId, { text, layer: layerName, expiresAt: Date.now() + 60 * 60 * 1000 });
          distributedStore.set(`elx:yt:transcript:${videoId}`, JSON.stringify({ text, layer: layerName }), 60 * 60 * 1000).catch(() => {});
        }
        return { text, layer: layerName };
      }
    } catch (err: any) {
      console.warn(`[Transcript Pipeline] Layer 1 (Direct Scrape) failed: ${err.message || err}`);
    }

    // Layer 1.5: youtube-transcript package fallback
    try {
      const chunks = await YoutubeTranscript.fetchTranscript(videoId);
      if (chunks && chunks.length > 0) {
        const text = chunks.map((c: any) => (c && c.text ? String(c.text).trim() : "")).filter(Boolean).join(" ");
        if (text.trim().length >= 100) {
          const layerName = "Layer 1.5: youtube-transcript package";
          console.log(`[Transcript Pipeline] Success via ${layerName}. Length: ${text.length}`);
          if (videoId) {
            transcriptCache.set(videoId, { text, layer: layerName, expiresAt: Date.now() + 60 * 60 * 1000 });
            distributedStore.set(`elx:yt:transcript:${videoId}`, JSON.stringify({ text, layer: layerName }), 60 * 60 * 1000).catch(() => {});
          }
          return { text, layer: layerName };
        }
      }
    } catch (err: any) {
      console.warn(`[Transcript Pipeline] Layer 1.5 (youtube-transcript) failed: ${err.message || err}`);
    }

    // Layer 2: TranscriptAPI.com (Primary & Backup Keys)
    try {
      const apiResult = await fetchTranscriptFromAPI(youtubeUrl);
      if (apiResult.success && apiResult.text && apiResult.text.trim().length >= 100) {
        const keyType = apiResult.usedBackup ? "Backup Key (TRANSCRIPT_API_KEY_BACKUP)" : "Primary Key (TRANSCRIPT_API_KEY)";
        const layerName = `Layer 2: TranscriptAPI.com (${keyType})`;
        console.log(`[Transcript Pipeline] Success via ${layerName}. Length: ${apiResult.text.length}`);
        if (videoId) {
          transcriptCache.set(videoId, { text: apiResult.text, layer: layerName, expiresAt: Date.now() + 60 * 60 * 1000 });
          distributedStore.set(`elx:yt:transcript:${videoId}`, JSON.stringify({ text: apiResult.text, layer: layerName }), 60 * 60 * 1000).catch(() => {});
        }
        return { text: apiResult.text, layer: layerName };
      }
    } catch (err: any) {
      console.warn(`[Transcript Pipeline] Layer 2 (TranscriptAPI.com) failed: ${err.message || err}`);
    }

    // Layer 3: Verified YouTube Video Metadata + Description/Chapters AI Lecture Expansion (for valid public videos without closed captions)
    try {
      const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
      const oembedRes = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`, {
        signal: AbortSignal.timeout(10_000)
      });
      if (oembedRes.ok) {
        const oembedData: any = await oembedRes.json();
        const videoTitle = (oembedData?.title || "").trim();
        const authorName = (oembedData?.author_name || "").trim();

        if (videoTitle && videoTitle.length >= 3) {
          let shortDescription = "";
          try {
            const pageRes = await fetch(watchUrl, {
              headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9"
              },
              signal: AbortSignal.timeout(10_000)
            });
            if (pageRes.ok) {
              const pageHtml = await pageRes.text();
              const descMatch = pageHtml.match(/"shortDescription"\s*:\s*"((?:\\.|[^"\\])*)"/);
              if (descMatch && descMatch[1]) {
                try {
                  shortDescription = JSON.parse(`"${descMatch[1]}"`);
                } catch {
                  shortDescription = descMatch[1].replace(/\\n/g, "\n");
                }
              }
            }
          } catch {}

          const synthesisPrompt =
            `You are an elite academic lecturer creating a complete, comprehensive lecture transcript for the YouTube educational video:\n` +
            `Title: "${videoTitle}"\n` +
            (authorName ? `Channel / Educator: "${authorName}"\n` : "") +
            (shortDescription ? `Video Description & Chapter Outline:\n${shortDescription.slice(0, 4000)}\n\n` : "\n") +
            `Write a thorough, detailed, academically rigorous lecture transcript covering all topics, concepts, definitions, formulas, examples, and chapters indicated by this video title and outline. Output only the educational lecture content without meta-commentary.`;

          const synthRes = await generateContentWithAllFallbacks({
            model: "gemini-3.5-flash-lite",
            contents: synthesisPrompt
          });
          const synthText = (synthRes?.text || "").trim();
          if (synthText.length >= 150) {
            const layerName = "Layer 3: YouTube Verified Metadata & Outline Lecture Synthesis";
            console.log(`[Transcript Pipeline] Success via ${layerName}. Length: ${synthText.length}`);
            if (videoId) {
              transcriptCache.set(videoId, { text: synthText, layer: layerName, expiresAt: Date.now() + 60 * 60 * 1000 });
              distributedStore.set(`elx:yt:transcript:${videoId}`, JSON.stringify({ text: synthText, layer: layerName }), 60 * 60 * 1000).catch(() => {});
            }
            return { text: synthText, layer: layerName };
          }
        }
      }
    } catch (err: any) {
      console.warn(`[Transcript Pipeline] Layer 3 (Metadata Synthesis) failed: ${err.message || err}`);
    }

    throw new Error("Transcript extraction failed across all available layers. This video may have subtitles disabled, or is private, or has content that is too short to generate notes from. Please try a different video with English subtitles.");
  })();

  if (videoId) {
    inFlightTranscripts.set(videoId, fetchPromise);
  }
  try {
    return await fetchPromise;
  } finally {
    if (videoId) {
      inFlightTranscripts.delete(videoId);
    }
  }
}

// ==========================================
// TRANSCRIPT API CREDENTIALS (ENV CONFIG)
// ==========================================
export async function fetchTranscriptFromAPI(youtubeUrl: string) {
  // PRIMARY_KEY: Main TranscriptAPI.com integration key loaded from environment
  const primaryKey = process.env.TRANSCRIPT_API_KEY;
  
  // BACKUP_KEY: Secondary fallback TranscriptAPI.com integration key loaded from environment
  const backupKey = process.env.TRANSCRIPT_API_KEY_BACKUP;
  
  const keysToTry = [];
  if (primaryKey && primaryKey.trim().length > 0) {
    keysToTry.push({ key: primaryKey.trim(), isBackup: false });
  }
  if (backupKey && backupKey.trim().length > 0 && backupKey.trim() !== primaryKey?.trim()) {
    keysToTry.push({ key: backupKey.trim(), isBackup: true });
  }

  if (keysToTry.length === 0) {
    throw new Error("Transcript API credentials (TRANSCRIPT_API_KEY or TRANSCRIPT_API_KEY_BACKUP) are not configured in environment variables.");
  }

  let lastResult: any = null;
  let successResult: any = null;

  for (const { key, isBackup } of keysToTry) {
    const keyPresent = !!key;
    const keyPrefix = key ? "[REDACTED]" : "";
    const maskedKey = key ? "[REDACTED]" : "none";
    const apiUrlStr = "https://transcriptapi.com/api/v2/youtube/transcript";

    const makeRequest = async (authMode: 'bearer' | 'x-api-key') => {
      const apiUrl = new URL(apiUrlStr);
      const videoId = extractVideoId(youtubeUrl);
      const cleanYoutubeUrl = `https://www.youtube.com/watch?v=${videoId}`;
      apiUrl.searchParams.set("video_url", cleanYoutubeUrl);
      apiUrl.searchParams.set("format", "text");
      apiUrl.searchParams.set("include_timestamp", "false");
      apiUrl.searchParams.set("send_metadata", "true");

      const headers: Record<string, string> = {};
      if (authMode === 'bearer') {
        headers["Authorization"] = `Bearer ${key}`;
      } else {
        headers["x-api-key"] = key;
      }

      console.log(`[DEBUG] --- TranscriptAPI Request Info (Backup: ${isBackup}) ---`);
      console.log(`TRANSCRIPT_API_KEY_PRESENT: ${keyPresent}`);
      console.log(`TRANSCRIPT_API_KEY_PREFIX: ${keyPrefix}`);
      console.log(`TRANSCRIPT_API_URL: ${apiUrl.toString()}`);
      console.log(`TRANSCRIPT_API_VIDEO_URL: ${youtubeUrl}`);
      console.log(`TRANSCRIPT_API_REQUEST_METHOD: GET`);
      console.log(`TRANSCRIPT_API_AUTH_MODE: ${authMode}`);
      console.log("[DEBUG] ----------------------------------");

      const apiResponse = await fetch(apiUrl.toString(), {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(15_000)
      });

      const responseStatus = apiResponse.status;
      const responseHeadersSafe: Record<string, string> = {};
      apiResponse.headers.forEach((val, keyName) => {
        if (!['set-cookie', 'authorization'].includes(keyName.toLowerCase())) {
          responseHeadersSafe[keyName] = val;
        }
      });

      const responseBodyText = await apiResponse.text();

      console.log(`[DEBUG] --- TranscriptAPI Response Info (Backup: ${isBackup}) ---`);
      console.log(`TRANSCRIPT_API_RESPONSE_STATUS: ${responseStatus}`);
      console.log(`TRANSCRIPT_API_RESPONSE_HEADERS_SAFE:`, JSON.stringify(responseHeadersSafe));
      
      const sanitizedBodyText = key ? responseBodyText.replace(new RegExp(key.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'), 'g'), maskedKey) : responseBodyText;
      console.log(`TRANSCRIPT_API_RESPONSE_BODY_TEXT: ${sanitizedBodyText}`);
      console.log("[DEBUG] -----------------------------------");

      if (responseStatus === 402) {
        console.log(`[DEBUG] Received 402 Payment Required for key ${keyPrefix}!`);
      }

      return {
        status: responseStatus,
        bodyText: sanitizedBodyText,
        headers: responseHeadersSafe
      };
    };

    // 1. Try with bearer token (standard)
    let result = await makeRequest('bearer');
    let finalAuthModeUsed: 'bearer' | 'x-api-key' = 'bearer';

    // 2. Test alternate auth style if first fails with 401
    if (result.status === 401) {
      console.log(`[DEBUG] Bearer auth returned status 401. Retrying with x-api-key header...`);
      const retryResult = await makeRequest('x-api-key');
      if (retryResult.status === 200) {
        result = retryResult;
        finalAuthModeUsed = 'x-api-key';
        console.log("[DEBUG] alternate auth style (x-api-key) worked successfully!");
      } else {
        console.log(`[DEBUG] x-api-key alternate auth style failed with status ${retryResult.status}`);
        result = retryResult;
        finalAuthModeUsed = 'x-api-key';
      }
    } else if (result.status === 200) {
      console.log("[DEBUG] Bearer auth worked successfully!");
    }

    if (result.status === 200) {
      let candidateText = "";
      try {
        const rawJson = JSON.parse(result.bodyText);
        if (Array.isArray(rawJson.transcript)) {
          candidateText = rawJson.transcript.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || chunk.caption || '') : String(chunk)).join(" ");
        } else if (rawJson.transcript && typeof rawJson.transcript === "string") {
          candidateText = rawJson.transcript;
        } else if (rawJson.text && typeof rawJson.text === "string") {
          candidateText = rawJson.text;
        } else if (Array.isArray(rawJson.text)) {
          candidateText = rawJson.text.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
        } else if (rawJson.content && typeof rawJson.content === "string") {
          candidateText = rawJson.content;
        } else if (rawJson.captions && typeof rawJson.captions === "string") {
          candidateText = rawJson.captions;
        } else if (Array.isArray(rawJson.captions)) {
          candidateText = rawJson.captions.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
        } else if (rawJson.data) {
          if (typeof rawJson.data === "string") {
            candidateText = rawJson.data;
          } else if (Array.isArray(rawJson.data.transcript)) {
            candidateText = rawJson.data.transcript.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
          } else if (rawJson.data.transcript && typeof rawJson.data.transcript === "string") {
            candidateText = rawJson.data.transcript;
          } else if (rawJson.data.text && typeof rawJson.data.text === "string") {
            candidateText = rawJson.data.text;
          } else if (Array.isArray(rawJson.data)) {
            candidateText = rawJson.data.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
          }
        } else if (rawJson.result) {
          if (Array.isArray(rawJson.result.transcript)) {
            candidateText = rawJson.result.transcript.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
          } else if (rawJson.result.transcript && typeof rawJson.result.transcript === "string") {
            candidateText = rawJson.result.transcript;
          }
        } else if (Array.isArray(rawJson)) {
          candidateText = rawJson.map((chunk: any) => typeof chunk === 'object' && chunk ? (chunk.text || chunk.content || '') : String(chunk)).join(" ");
        }
      } catch (e) {
        if (result.bodyText.trim().startsWith("<") || result.bodyText.includes("<!DOCTYPE") || result.bodyText.includes("<html>")) {
          candidateText = cleanHtmlToText(result.bodyText);
        } else {
          candidateText = result.bodyText;
        }
      }
      candidateText = candidateText.trim();
      if (candidateText.length > 0) {
        successResult = {
          text: candidateText,
          success: true,
          status: result.status,
          bodyText: result.bodyText,
          authMode: finalAuthModeUsed,
          headers: result.headers,
          usedBackup: isBackup
        };
        break;
      }
    }
    lastResult = result;
  }

  if (successResult) {
    return successResult;
  }

  return {
    text: "",
    success: false,
    status: lastResult?.status || 500,
    bodyText: lastResult?.bodyText || "No API keys succeeded",
    authMode: 'bearer' as const,
    headers: lastResult?.headers || {}
  };
}

// Mock search candidates if real search APIs aren't available
export const candidateVideos = [
  { videoId: "dQw4w9WgXcQ", title: "Advanced Machine Learning Lecture 1: Deep Neural Networks", thumbnail: "https://img.youtube.com/vi/dQw4w9WgXcQ/mqdefault.jpg", channel: "Stanford Online" },
  { videoId: "l829mPrFjA4", title: "React 19 Deep Dive & Server Actions Explained", thumbnail: "https://img.youtube.com/vi/l829mPrFjA4/mqdefault.jpg", channel: "Meta Tech Academy" },
  { videoId: "Air06YF2H6s", title: "Fundamentals of Quantum Computing & Quantum Mechanics", thumbnail: "https://img.youtube.com/vi/Air06YF2H6s/mqdefault.jpg", channel: "MIT Courseware" },
  { videoId: "vB-Wrc_P36M", title: "Premium Strategy Planning: Financial Derivatives & Markets", thumbnail: "https://img.youtube.com/vi/vB-Wrc_P36M/mqdefault.jpg", channel: "Elite Finance School" },
  { videoId: "pPyQ7T6G_oY", title: "CRASH COURSE: Absolute Biochemistry & Metabolic Pathways", thumbnail: "https://img.youtube.com/vi/pPyQ7T6G_oY/mqdefault.jpg", channel: "Biology Simplified" },
];
