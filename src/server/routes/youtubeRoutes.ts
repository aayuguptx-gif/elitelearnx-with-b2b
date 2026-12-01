import type { Express } from "express";
import {
  extractVideoId,
  parseISO8601Duration,
  fetchYoutubeVideoDurationSec,
  candidateVideos
} from "../services/youtubeService";

export function registerYoutubeRoutes(app: Express) {
app.post("/api/youtube/search", async (req, res) => {
  const { query } = req.body;
  const token = req.headers.authorization?.split(" ")[1] || "";
  const maxResults = 8;

  if (!query || !query.trim()) {
    return res.json({ results: candidateVideos });
  }

  const apiKey = process.env.YOUTUBE_DATA_API_KEY;
  if (!apiKey) {
    const term = query.toLowerCase();
    const filtered = candidateVideos.filter(v => v.title.toLowerCase().includes(term));
    return res.json({
      results: filtered.slice(0, maxResults).map(f => ({
        ...f,
        duration: "18:32",
        durationMin: 18.53
      }))
    });
  }

  try {
    const searchUrl = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${encodeURIComponent(query)}&type=video&maxResults=${maxResults}&key=${apiKey}`;
    const searchResponse = await fetch(searchUrl);
    if (!searchResponse.ok) {
      throw new Error(`YouTube API search returned status ${searchResponse.status}`);
    }
    const searchData: any = await searchResponse.json();
    const items = searchData.items || [];
    
    if (items.length === 0) {
      return res.json({ results: [] });
    }

    const videoIds = items.map((item: any) => item.id.videoId).filter(Boolean);

    // Fetch video contentDetails for durations
    let durationsMap: Record<string, string> = {};
    if (videoIds.length > 0) {
      const videoUrl = `https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${videoIds.join(",")}&key=${apiKey}`;
      const videoResponse = await fetch(videoUrl);
      if (videoResponse.ok) {
        const videoData: any = await videoResponse.json();
        (videoData.items || []).forEach((item: any) => {
          durationsMap[item.id] = item.contentDetails?.duration || "";
        });
      }
    }

    const results = items.map((item: any) => {
      const videoId = item.id.videoId;
      const snippet = item.snippet || {};
      const durationIso = durationsMap[videoId] || "";
      const durationSec = parseISO8601Duration(durationIso);
      
      // Convert duration to user friendly format (MM:SS)
      const minutes = Math.floor(durationSec / 60);
      const seconds = durationSec % 60;
      const durationStr = `${minutes}:${String(seconds).padStart(2, "0")}`;

      return {
        videoId,
        title: snippet.title || "No Title",
        thumbnail: snippet.thumbnails?.medium?.url || snippet.thumbnails?.default?.url || `https://img.youtube.com/vi/${videoId}/mqdefault.jpg`,
        channel: snippet.channelTitle || "Unknown Channel",
        duration: durationStr,
        durationMin: durationSec / 60
      };
    });

    res.json({ results });
  } catch (error: any) {
    console.error("YouTube search error:", error);
    const term = query.toLowerCase();
    const filtered = candidateVideos.filter(v => v.title.toLowerCase().includes(term));
    res.json({ 
      results: filtered.slice(0, maxResults).map(f => ({ 
        ...f, 
        duration: "18:32", 
        durationMin: 18.53 
      })) 
    });
  }
});

app.post("/api/youtube/info", async (req, res) => {
  const { youtubeUrl } = req.body;
  if (!youtubeUrl) return res.status(400).json({ error: "Missing YouTube URL" });
  
  const videoId = extractVideoId(youtubeUrl);
  if (!videoId) return res.status(400).json({ error: "Invalid YouTube URL" });
  
  const durationSec = await fetchYoutubeVideoDurationSec(videoId);
  res.json({ videoId, durationSec, durationMin: durationSec / 60 });
});


// ==========================================
// Elite Note Generation & Gemini Integrations
// ==========================================
}
