import net from "net";
import http from "http";
import os from "os";

process.env.SKIP_DOTENV_OVERRIDE = "true";
process.env.SKIP_SERVER_AUTO_START = "true";
process.env.DISABLE_LOCAL_DISK_DB = "true";
process.env.USE_SUPABASE = "false";
process.env.NODE_ENV = "test";

interface LatencyStats {
  count: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  avgMs: number;
  maxMs: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  throughputRps: number;
}

function computePercentiles(latencies: number[], statusCounts: { s2xx: number; s4xx: number; s5xx: number }, durationMs: number): LatencyStats {
  const sorted = [...latencies].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return { count: 0, p50Ms: 0, p95Ms: 0, p99Ms: 0, avgMs: 0, maxMs: 0, status2xx: 0, status4xx: 0, status5xx: 0, throughputRps: 0 };
  }
  const pick = (p: number) => sorted[Math.min(n - 1, Math.floor(n * p))];
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: n,
    p50Ms: Number(pick(0.5).toFixed(2)),
    p95Ms: Number(pick(0.95).toFixed(2)),
    p99Ms: Number(pick(0.99).toFixed(2)),
    avgMs: Number((sum / n).toFixed(2)),
    maxMs: Number(sorted[n - 1].toFixed(2)),
    status2xx: statusCounts.s2xx,
    status4xx: statusCounts.s4xx,
    status5xx: statusCounts.s5xx,
    throughputRps: Number(((n / Math.max(1, durationMs)) * 1000).toFixed(1))
  };
}

/**
 * Lightweight embedded Redis RESP server for real wire-protocol distributed queue/cache/lock testing
 */
function startEmbeddedRedisServer(): Promise<{ port: number; close: () => Promise<void> }> {
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const lists = new Map<string, string[]>();

  function parseRespCommands(buf: string): { commands: string[][]; rest: string } {
    const commands: string[][] = [];
    let offset = 0;
    while (offset < buf.length) {
      if (buf[offset] !== "*") break;
      const lineEnd = buf.indexOf("\r\n", offset);
      if (lineEnd === -1) break;
      const count = parseInt(buf.slice(offset + 1, lineEnd), 10);
      if (isNaN(count) || count < 0) break;
      let cursor = lineEnd + 2;
      const args: string[] = [];
      let complete = true;
      for (let i = 0; i < count; i++) {
        if (cursor >= buf.length || buf[cursor] !== "$") {
          complete = false;
          break;
        }
        const lenEnd = buf.indexOf("\r\n", cursor);
        if (lenEnd === -1) {
          complete = false;
          break;
        }
        const byteLen = parseInt(buf.slice(cursor + 1, lenEnd), 10);
        const valStart = lenEnd + 2;
        const valEnd = valStart + byteLen;
        if (valEnd + 2 > buf.length) {
          complete = false;
          break;
        }
        args.push(buf.slice(valStart, valEnd));
        cursor = valEnd + 2;
      }
      if (!complete) break;
      commands.push(args);
      offset = cursor;
    }
    return { commands, rest: buf.slice(offset) };
  }

  function encodeBulk(val: string | null | undefined): string {
    if (val === null || val === undefined) return "$-1\r\n";
    const len = Buffer.byteLength(val, "utf8");
    return `$${len}\r\n${val}\r\n`;
  }

  const server = net.createServer((socket) => {
    let buffer = "";
    socket.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      const parsed = parseRespCommands(buffer);
      buffer = parsed.rest;
      for (const cmd of parsed.commands) {
        const op = (cmd[0] || "").toUpperCase();
        if (op === "PING") {
          socket.write("+PONG\r\n");
        } else if (op === "SET") {
          const key = cmd[1];
          const val = cmd[2] || "";
          const hasNx = cmd.some((c) => c.toUpperCase() === "NX");
          if (hasNx && kv.has(key)) {
            socket.write("$-1\r\n");
          } else {
            kv.set(key, val);
            socket.write("+OK\r\n");
          }
        } else if (op === "GET") {
          socket.write(encodeBulk(kv.get(cmd[1]) ?? null));
        } else if (op === "DEL") {
          const existed = kv.delete(cmd[1]) ? 1 : 0;
          socket.write(`:${existed}\r\n`);
        } else if (op === "INCR") {
          const cur = parseInt(kv.get(cmd[1]) || "0", 10) + 1;
          kv.set(cmd[1], String(cur));
          socket.write(`:${cur}\r\n`);
        } else if (op === "PEXPIRE" || op === "EXPIRE") {
          socket.write(":1\r\n");
        } else if (op === "HSET") {
          const hKey = cmd[1];
          const field = cmd[2];
          const val = cmd[3] || "";
          if (!hashes.has(hKey)) hashes.set(hKey, new Map());
          hashes.get(hKey)!.set(field, val);
          socket.write(":1\r\n");
        } else if (op === "HGET") {
          const h = hashes.get(cmd[1]);
          socket.write(encodeBulk(h ? h.get(cmd[2]) ?? null : null));
        } else if (op === "HDEL") {
          const h = hashes.get(cmd[1]);
          const deleted = h && h.delete(cmd[2]) ? 1 : 0;
          socket.write(`:${deleted}\r\n`);
        } else if (op === "HGETALL") {
          const h = hashes.get(cmd[1]);
          if (!h || h.size === 0) {
            socket.write("*0\r\n");
          } else {
            const entries = Array.from(h.entries());
            let out = `*${entries.length * 2}\r\n`;
            for (const [f, v] of entries) {
              out += encodeBulk(f) + encodeBulk(v);
            }
            socket.write(out);
          }
        } else if (op === "LPUSH") {
          const lKey = cmd[1];
          const val = cmd[2] || "";
          if (!lists.has(lKey)) lists.set(lKey, []);
          const arr = lists.get(lKey)!;
          arr.unshift(val);
          socket.write(`:${arr.length}\r\n`);
        } else if (op === "LTRIM") {
          const lKey = cmd[1];
          const start = parseInt(cmd[2] || "0", 10);
          const stop = parseInt(cmd[3] || "-1", 10);
          const arr = lists.get(lKey) || [];
          lists.set(lKey, arr.slice(start, stop + 1));
          socket.write("+OK\r\n");
        } else if (op === "LRANGE") {
          const lKey = cmd[1];
          const start = parseInt(cmd[2] || "0", 10);
          const stop = parseInt(cmd[3] || "0", 10);
          const arr = (lists.get(lKey) || []).slice(start, stop + 1);
          let out = `*${arr.length}\r\n`;
          for (const item of arr) out += encodeBulk(item);
          socket.write(out);
        } else {
          socket.write("+OK\r\n");
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as net.AddressInfo;
      resolve({
        port: addr.port,
        close: () => new Promise<void>((res) => server.close(() => res()))
      });
    });
  });
}

async function run() {
  console.log("================================================================================");
  console.log("ELITELEARNX — NOVEMBER 14, 2026 — 500 SIMULTANEOUS USER LAUNCH READINESS SUITE");
  console.log("================================================================================");

  // 1. Start Embedded TCP Redis Server before importing distributedStore
  const redisSrv = await startEmbeddedRedisServer();
  process.env.REDIS_URL = `redis://127.0.0.1:${redisSrv.port}`;
  console.log(`[Setup] Embedded RESP Redis server listening at 127.0.0.1:${redisSrv.port}`);

  const { distributedStore } = await import("../src/utils/redisStore");
  await distributedStore.connect(`redis://127.0.0.1:${redisSrv.port}`);
  console.log(`[Setup] DistributedStore connected=${distributedStore.isRedisActive()}`);

  const { serverDb } = await import("../src/serverDb");
  const {
    aiQueue,
    aiCircuitBreaker,
    getAiRuntimeStats,
    setAiEmergencyPause,
    isAiEmergencyPaused
  } = await import("../src/utils/aiQueue");
  const { setAiTestSimulation, generateContentWithAllFallbacks, generateWithProviderFallback } = await import("../src/server/services/aiProviders");
  const { createCreditsService } = await import("../src/server/services/creditsService");
  const { app, recoverUnfinishedJobs } = await import("../server");

  // Seed 500 authenticated test users and sample notes in serverDb
  const existingUsers = serverDb.getUsers();
  const existingNotes = serverDb.getNotes();
  const baseUserTokens: string[] = [];

  for (let i = 1; i <= 500; i++) {
    const uid = `load-user-${i}`;
    const token = `load-token-${i}`;
    baseUserTokens.push(token);
    if (!existingUsers.some((u) => u.id === uid)) {
      existingUsers.push({
        id: uid,
        name: `Student ${i}`,
        email: `student${i}@LoadTest.edu`,
        role: "user",
        plan: "Monthly",
        createdAt: new Date().toISOString(),
        creditsRemaining: 25,
        signupBonusGranted: true
      });
    }
    serverDb.setSession(token, uid);
    if (i <= 50 && !existingNotes.some((n) => n.id === `load-note-${i}`)) {
      existingNotes.push({
        id: `load-note-${i}`,
        userId: uid,
        title: `Quantum Mechanics Lecture ${i}`,
        youtubeUrl: "https://www.youtube.com/watch?v=Air06YF2H6s",
        videoId: "Air06YF2H6s",
        thumbnail: "",
        date: new Date().toISOString(),
        language: "English",
        notesType: "detailed",
        notesText: "# Quantum Mechanics\n\nWave-particle duality, Schrödinger equation, and quantum superposition.",
        handwrittenText: "",
        transcriptText: "Wave particle duality and quantum mechanics lecture transcript.",
        source: "youtube",
        isDeleted: false
      });
    }
  }
  serverDb.setUsers(existingUsers);
  serverDb.setNotes(existingNotes);

  // Start HTTP server on ephemeral port with high keep-alive agent
  const httpServer = http.createServer(app);
  await new Promise<void>((resolve) => httpServer.listen(0, "127.0.0.1", () => resolve()));
  const srvAddr = httpServer.address() as net.AddressInfo;
  const baseUrl = `http://127.0.0.1:${srvAddr.port}`;
  const keepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 600 });

  console.log(`[Setup] Express API Server listening at ${baseUrl}`);

  async function fireHttpGet(pathUrl: string, token?: string, ipIndex = 1): Promise<{ status: number; latencyMs: number; headers: http.IncomingHttpHeaders; body: string }> {
    const t0 = performance.now();
    return new Promise((resolve) => {
      const req = http.request(
        `${baseUrl}${pathUrl}`,
        {
          method: "GET",
          agent: keepAliveAgent,
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            "X-Forwarded-For": `10.20.${Math.floor(ipIndex / 250)}.${(ipIndex % 250) + 1}`
          }
        },
        (res) => {
          let raw = "";
          res.on("data", (chunk) => { raw += chunk; });
          res.on("end", () => {
            resolve({
              status: res.statusCode || 0,
              latencyMs: performance.now() - t0,
              headers: res.headers,
              body: raw
            });
          });
        }
      );
      req.on("error", () => {
        resolve({ status: 599, latencyMs: performance.now() - t0, headers: {}, body: "" });
      });
      req.end();
    });
  }

  // =========================================================================
  // PHASE 3A: STAGED BROWSING LOAD TESTS (50 -> 100 -> 200 -> 500 VUs)
  // =========================================================================
  const browsingEndpoints = [
    "/api/notes/list",
    "/api/gamification/status",
    "/api/auth/current",
    "/api/quiz/my-tests",
    "/api/folders",
    "/api/health",
    "/api/ready",
    "/api/ai/queue-status"
  ];

  const stageResults: Record<number, LatencyStats & { rssMb: number; heapUsedMb: number }> = {};
  for (const vuCount of [50, 100, 200, 500]) {
    const latencies: number[] = [];
    const statusCounts = { s2xx: 0, s4xx: 0, s5xx: 0 };
    const tStart = performance.now();

    const tasks = Array.from({ length: vuCount }, async (_, idx) => {
      const token = baseUserTokens[idx % baseUserTokens.length];
      const ep = browsingEndpoints[idx % browsingEndpoints.length];
      const res = await fireHttpGet(ep, token, idx + 1);
      latencies.push(res.latencyMs);
      if (res.status >= 200 && res.status < 300) statusCounts.s2xx++;
      else if (res.status >= 400 && res.status < 500) statusCounts.s4xx++;
      else statusCounts.s5xx++;
    });

    await Promise.all(tasks);
    const durationMs = performance.now() - tStart;
    const mem = process.memoryUsage();
    const stats = computePercentiles(latencies, statusCounts, durationMs);
    stageResults[vuCount] = {
      ...stats,
      rssMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024))
    };
    console.log(`[Phase 3 Stage: ${vuCount} VUs] p50=${stats.p50Ms}ms p95=${stats.p95Ms}ms p99=${stats.p99Ms}ms 2xx=${stats.status2xx}/${vuCount} 5xx=${stats.status5xx} RPS=${stats.throughputRps} RSS=${stageResults[vuCount].rssMb}MB`);
    if (stats.status5xx > 0 || stats.status2xx !== vuCount) {
      throw new Error(`Stage ${vuCount} VUs failed with non-2xx responses: ${JSON.stringify(statusCounts)}`);
    }
  }

  // =========================================================================
  // PHASE 3B: 500 SIMULTANEOUS AI-JOB BURST + NORMAL API ISOLATION
  // =========================================================================
  setAiTestSimulation({
    enabled: true,
    latencyMs: 25,
    failProvider: null,
    responseText: "# Simulated AI Study Note\n\nComprehensive topper notes with equations and key takeaways. ".repeat(6)
  });

  const aiBurstLatencies: number[] = [];
  const apiDuringAiBurstLatencies: number[] = [];
  const aiBurstStatuses = { s2xx: 0, s4xx: 0, s5xx: 0 };
  const apiDuringAiStatuses = { s2xx: 0, s4xx: 0, s5xx: 0 };
  let peakQueueDepthObserved = 0;
  let peakActiveWorkersObserved = 0;

  const burstStart = performance.now();

  // Launch 500 concurrent AI jobs across Gemini/NVIDIA/Groq worker pools
  const aiBurstPromises = Array.from({ length: 500 }, async (_, idx) => {
    const t0 = performance.now();
    try {
      const priority = idx % 10 === 0 ? "high" : "normal";
      const res = await generateContentWithAllFallbacks({
        model: "gemini-3.5-flash-lite",
        contents: `Generate structured study notes for burst user ${idx + 1}`,
        priority
      });
      const qStats = aiQueue.getStats();
      if (qStats.queued > peakQueueDepthObserved) peakQueueDepthObserved = qStats.queued;
      if (qStats.activeCount > peakActiveWorkersObserved) peakActiveWorkersObserved = qStats.activeCount;
      if (res && res.text) {
        aiBurstStatuses.s2xx++;
      } else {
        aiBurstStatuses.s5xx++;
      }
    } catch {
      aiBurstStatuses.s5xx++;
    } finally {
      aiBurstLatencies.push(performance.now() - t0);
    }
  });

  // Simultaneously fire 100 normal browsing API calls while the 500 AI jobs are queued/running
  const normalProbePromises = Array.from({ length: 100 }, async (_, idx) => {
    await new Promise((r) => setTimeout(r, (idx % 5) * 10));
    const token = baseUserTokens[idx % baseUserTokens.length];
    const ep = browsingEndpoints[idx % browsingEndpoints.length];
    const res = await fireHttpGet(ep, token, idx + 1);
    apiDuringAiBurstLatencies.push(res.latencyMs);
    if (res.status >= 200 && res.status < 300) apiDuringAiStatuses.s2xx++;
    else if (res.status >= 400 && res.status < 500) apiDuringAiStatuses.s4xx++;
    else apiDuringAiStatuses.s5xx++;
  });

  await Promise.all([...aiBurstPromises, ...normalProbePromises]);
  const burstDurationMs = performance.now() - burstStart;
  const aiBurstStats = computePercentiles(aiBurstLatencies, aiBurstStatuses, burstDurationMs);
  const apiDuringAiStats = computePercentiles(apiDuringAiBurstLatencies, apiDuringAiStatuses, burstDurationMs);

  console.log(`[Phase 3: 500 AI-Job Burst] Completed=${aiBurstStats.status2xx}/500 Failed=${aiBurstStats.status5xx} AI_p50=${aiBurstStats.p50Ms}ms AI_p95=${aiBurstStats.p95Ms}ms AI_p99=${aiBurstStats.p99Ms}ms PeakQueue=${peakQueueDepthObserved} PeakWorkers=${peakActiveWorkersObserved}`);
  console.log(`[Phase 3: Normal API During 500 AI Burst] p50=${apiDuringAiStats.p50Ms}ms p95=${apiDuringAiStats.p95Ms}ms p99=${apiDuringAiStats.p99Ms}ms 2xx=${apiDuringAiStats.status2xx}/100`);

  if (aiBurstStats.status2xx !== 500 || apiDuringAiStats.status2xx !== 100) {
    throw new Error("500 AI-job burst or concurrent normal API probes did not achieve 100% completion.");
  }

  // =========================================================================
  // PHASE 3C: 500 SIMULTANEOUS MIXED WORKLOADS (350 BROWSING + 150 AI)
  // =========================================================================
  const mixedBrowseLatencies: number[] = [];
  const mixedAiLatencies: number[] = [];
  const mixedBrowseStatus = { s2xx: 0, s4xx: 0, s5xx: 0 };
  const mixedAiStatus = { s2xx: 0, s4xx: 0, s5xx: 0 };
  const mixedStart = performance.now();

  const mixedBrowseTasks = Array.from({ length: 350 }, async (_, idx) => {
    const token = baseUserTokens[idx % baseUserTokens.length];
    const ep = browsingEndpoints[idx % browsingEndpoints.length];
    const res = await fireHttpGet(ep, token, idx + 1);
    mixedBrowseLatencies.push(res.latencyMs);
    if (res.status >= 200 && res.status < 300) mixedBrowseStatus.s2xx++;
    else if (res.status >= 400 && res.status < 500) mixedBrowseStatus.s4xx++;
    else mixedBrowseStatus.s5xx++;
  });

  const mixedAiTasks = Array.from({ length: 150 }, async (_, idx) => {
    const t0 = performance.now();
    try {
      const res = await generateContentWithAllFallbacks({
        model: "gemini-3.5-flash-lite",
        contents: `Mixed workload AI generation #${idx + 1}`,
        priority: idx % 5 === 0 ? "high" : "normal"
      });
      if (res && res.text) mixedAiStatus.s2xx++;
      else mixedAiStatus.s5xx++;
    } catch {
      mixedAiStatus.s5xx++;
    } finally {
      mixedAiLatencies.push(performance.now() - t0);
    }
  });

  await Promise.all([...mixedBrowseTasks, ...mixedAiTasks]);
  const mixedDurationMs = performance.now() - mixedStart;
  const mixedBrowseStats = computePercentiles(mixedBrowseLatencies, mixedBrowseStatus, mixedDurationMs);
  const mixedAiStats = computePercentiles(mixedAiLatencies, mixedAiStatus, mixedDurationMs);

  console.log(`[Phase 3: 500 Mixed Workload] Browsing(350): p50=${mixedBrowseStats.p50Ms}ms p95=${mixedBrowseStats.p95Ms}ms p99=${mixedBrowseStats.p99Ms}ms 2xx=${mixedBrowseStats.status2xx}/350 | AI(150): p50=${mixedAiStats.p50Ms}ms p95=${mixedAiStats.p95Ms}ms p99=${mixedAiStats.p99Ms}ms 2xx=${mixedAiStats.status2xx}/150`);

  // =========================================================================
  // PHASE 3D: CHAOS & FAILURE SIMULATIONS
  // =========================================================================
  // 1. Provider 429 / 503 failover simulation (Gemini 429 -> automatic NVIDIA fallback)
  aiCircuitBreaker.resetAll();
  aiQueue.resetProviderWindows();
  setAiTestSimulation({
    enabled: true,
    latencyMs: 5,
    failProvider: "gemini",
    failStatus: 429,
    responseJson: {
      questions: [
        {
          question: "What does wave-particle duality state?",
          options: ["Matter exhibits both wave and particle properties", "Only light is a wave", "Electrons are stationary", "Energy is continuous"],
          correctAnswer: 0,
          explanation: "De Broglie showed all matter exhibits both wave and particle traits."
        }
      ]
    }
  });

  const failoverResult = await generateWithProviderFallback({
    feature: "quiz",
    prompt: "Generate 1 quiz question on quantum mechanics."
  });
  console.log(`[Chaos 1: Provider 429 Failover] Gemini 429 -> Succeeded via fallback provider: ${failoverResult.provider}`);
  if (failoverResult.provider !== "NVIDIA" && failoverResult.provider !== "Groq") {
    throw new Error(`Expected fallback provider NVIDIA or Groq, got ${failoverResult.provider}`);
  }

  // 2. Dead-Letter Queue (DLQ) verification on exhausted retries
  const dlqBefore = await aiQueue.getDeadLetterQueue(50);
  let dlqErrorCaught = false;
  try {
    await aiQueue.enqueueWithRetry(
      async () => {
        const err: any = new Error("Simulated HTTP 503 Service Unavailable");
        err.status = 503;
        throw err;
      },
      {
        label: "chaos-dlq-test-job",
        provider: "nvidia",
        maxRetries: 2,
        baseDelayMs: 10,
        maxDelayMs: 30
      }
    );
  } catch {
    dlqErrorCaught = true;
  }
  const dlqAfter = await aiQueue.getDeadLetterQueue(50);
  const dlqRecorded = dlqAfter.some((item) => item.label === "chaos-dlq-test-job" && item.attempts === 3);
  console.log(`[Chaos 2: Dead-Letter Queue] Exhausted job captured in DLQ=${dlqRecorded} (DLQ count=${dlqAfter.length})`);
  if (!dlqErrorCaught || !dlqRecorded) {
    throw new Error("Failed job was not recorded in Dead-Letter Queue after exhausting retries.");
  }

  // 3. Redis Disconnection Simulation during live traffic
  distributedStore.setSimulateDisconnect(true);
  const redisDownRes = await fireHttpGet("/api/ready", baseUserTokens[0], 1);
  const redisDownBody = JSON.parse(redisDownRes.body);
  console.log(`[Chaos 3: Redis Disconnection] /api/ready status=${redisDownRes.status} redis.connected=${redisDownBody.redis?.connected} fallbackActive=${!redisDownBody.redis?.connected}`);
  if (redisDownRes.status !== 200 || redisDownBody.redis?.connected !== false) {
    throw new Error("Redis disconnection simulation did not cleanly fall back.");
  }
  distributedStore.setSimulateDisconnect(false);
  const redisRestoredRes = await fireHttpGet("/api/ready", baseUserTokens[0], 1);
  const redisRestoredBody = JSON.parse(redisRestoredRes.body);
  console.log(`[Chaos 3: Redis Reconnected] /api/ready status=${redisRestoredRes.status} redis.connected=${redisRestoredBody.redis?.connected}`);

  // 4. Worker Restart Job Recovery Simulation
  aiCircuitBreaker.resetAll();
  aiQueue.resetProviderWindows();
  setAiTestSimulation({
    enabled: true,
    latencyMs: 10,
    failProvider: null,
    responseText: `# Quantum Mechanics Recovery Notes\n\nDetailed study notes on Schrödinger's wave equation, Hamiltonian operators, eigenvalues, and physical observables in Hilbert space. `.repeat(12)
  });
  const recoveryJobId = `recovery-job-${Date.now()}`;
  const activeJobs = serverDb.getActiveJobs();
  activeJobs.push({
    id: recoveryJobId,
    userId: "load-user-1",
    videoId: "text-source",
    videoTitle: "Quantum Wavefunctions & Operators",
    youtubeUrl: "text-source",
    notesType: "detailed",
    language: "English",
    status: "Pass1",
    progress: 45,
    statusText: "Interrupted by worker restart...",
    createdAt: new Date(Date.now() - 5000).toISOString(),
    updatedAt: new Date().toISOString(),
    extractedText: "Detailed lecture transcript covering quantum wavefunctions, operators, superposition, Born rule, and uncertainty principles in physics. ".repeat(15),
    studySource: "text",
    source_type: "plain_text",
    requiredCredits: 1
  });
  serverDb.setActiveJobs(activeJobs);
  recoverUnfinishedJobs();

  // Wait up to 3s for background recovery pipeline to complete
  let recoveredJob = serverDb.getActiveJobs().find((j) => j.id === recoveryJobId);
  for (let wait = 0; wait < 30; wait++) {
    recoveredJob = serverDb.getActiveJobs().find((j) => j.id === recoveryJobId);
    if (recoveredJob && (recoveredJob.status === "Completed" || recoveredJob.status === "Failed")) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  console.log(`[Chaos 4: Worker Restart Recovery] Job ${recoveryJobId} recovered to status=${recoveredJob?.status} noteId=${recoveredJob?.noteId}`);
  if (!recoveredJob || recoveredJob.status !== "Completed" || !recoveredJob.noteId) {
    throw new Error(`Worker restart recovery failed: status=${recoveredJob?.status} error=${recoveredJob?.error}`);
  }

  // 5. Database Connection Saturation Simulation (250 simultaneous data-intensive queries across /api/quiz/my-tests & /api/gamification/status)
  const dbSatLatencies: number[] = [];
  const dbSatStatuses = { s2xx: 0, s4xx: 0, s5xx: 0 };
  const dbSatStart = performance.now();
  await Promise.all(
    Array.from({ length: 250 }, async (_, idx) => {
      const ep = idx % 2 === 0 ? "/api/quiz/my-tests" : "/api/gamification/status";
      const res = await fireHttpGet(ep, baseUserTokens[idx % baseUserTokens.length], idx + 1);
      dbSatLatencies.push(res.latencyMs);
      if (res.status >= 200 && res.status < 300) dbSatStatuses.s2xx++;
      else if (res.status >= 400 && res.status < 500) dbSatStatuses.s4xx++;
      else dbSatStatuses.s5xx++;
    })
  );
  const dbSatStats = computePercentiles(dbSatLatencies, dbSatStatuses, performance.now() - dbSatStart);
  console.log(`[Chaos 5: DB Query Saturation (250 parallel queries)] p50=${dbSatStats.p50Ms}ms p95=${dbSatStats.p95Ms}ms p99=${dbSatStats.p99Ms}ms 2xx=${dbSatStats.status2xx}/250 5xx=${dbSatStats.status5xx}`);
  if (dbSatStats.status2xx !== 250 || dbSatStats.status5xx > 0) {
    throw new Error("DB saturation simulation encountered errors.");
  }

  // =========================================================================
  // PHASE 4: DATA & FINANCIAL INTEGRITY VERIFICATION
  // =========================================================================
  const creditsService = createCreditsService({
    useSupabase: false,
    enrichUser: async (u) => u
  });

  // 1. 10 Concurrent Credit Deductions on a User with ONLY 3 Credits
  const raceUserId = "credit-race-user-500";
  const allUsers = serverDb.getUsers().filter((u) => u.id !== raceUserId);
  allUsers.push({
    id: raceUserId,
    name: "Race Condition Tester",
    email: "race500@test.edu",
    role: "user",
    plan: "Free",
    createdAt: new Date().toISOString(),
    creditsRemaining: 3,
    signupBonusGranted: true
  });
  serverDb.setUsers(allUsers);

  const raceOutcomes = await Promise.allSettled(
    Array.from({ length: 10 }, (_, i) =>
      creditsService.handleCreditDeductionOnSuccess(
        raceUserId,
        `race-gen-${Date.now()}-${i}`,
        "quiz",
        "Concurrent quiz credit deduction",
        {},
        1
      )
    )
  );
  const raceSucceeded = raceOutcomes.filter((r) => r.status === "fulfilled").length;
  const raceRejected = raceOutcomes.filter((r) => r.status === "rejected" && (r.reason as any)?.code === "INSUFFICIENT_CREDITS").length;
  const finalRaceBalance = await creditsService.getUserCredits(raceUserId, {});
  console.log(`[Phase 4.1: Concurrent Credit Race (3 credits vs 10 parallel requests)] Succeeded=${raceSucceeded} Rejected(402)=${raceRejected} FinalBalance=${finalRaceBalance}`);
  if (raceSucceeded !== 3 || raceRejected !== 7 || finalRaceBalance !== 0) {
    throw new Error(`Credit race integrity check failed: succeeded=${raceSucceeded}, rejected=${raceRejected}, finalBalance=${finalRaceBalance}`);
  }

  // 2. Duplicate Generation Idempotency Check (10 parallel calls with SAME generationId)
  const idempUserId = "credit-idemp-user-500";
  const usersForIdemp = serverDb.getUsers().filter((u) => u.id !== idempUserId);
  usersForIdemp.push({
    id: idempUserId,
    name: "Idempotency Tester",
    email: "idemp500@test.edu",
    role: "user",
    plan: "Monthly",
    createdAt: new Date().toISOString(),
    creditsRemaining: 10,
    signupBonusGranted: true
  });
  serverDb.setUsers(usersForIdemp);

  const sharedGenId = `shared-gen-id-${Date.now()}`;
  await Promise.all(
    Array.from({ length: 10 }, () =>
      creditsService.handleCreditDeductionOnSuccess(
        idempUserId,
        sharedGenId,
        "flashcards",
        "Idempotent credit deduction",
        {},
        1
      )
    )
  );
  const postIdempBalance = await creditsService.getUserCredits(idempUserId, {});
  console.log(`[Phase 4.2: Idempotent Credit Deduction (10 duplicate calls with same generationId)] Starting=10 FinalBalance=${postIdempBalance}`);
  if (postIdempBalance !== 9) {
    throw new Error(`Expected idempotent deduction to charge exactly 1 credit (balance 9), got ${postIdempBalance}`);
  }

  // 3. Payment Double-Fulfillment Prevention (5 concurrent callbacks for same txnId)
  const testTxnId = `TXN_500_${Date.now()}`;
  serverDb.registerPendingPaymentTxn({
    txnId: testTxnId,
    userId: idempUserId,
    planId: "pro",
    amountInr: 199,
    amountInPaise: 19900,
    purpose: "plan_upgrade",
    env: "sandbox",
    merchantId: "PGTESTPAYUAT",
    saltKey: "test-salt",
    saltIndex: "1"
  });
  const paymentConsumptions = await Promise.all(
    Array.from({ length: 5 }, async () => serverDb.consumePendingPaymentTxn(testTxnId))
  );
  const nonNullConsumptions = paymentConsumptions.filter(Boolean).length;
  console.log(`[Phase 4.3: Payment Double-Fulfillment Guard] 5 concurrent consume calls -> Fulfilled=${nonNullConsumptions} Blocked=${5 - nonNullConsumptions}`);
  if (nonNullConsumptions !== 1) {
    throw new Error(`Expected exactly 1 payment consumption, got ${nonNullConsumptions}`);
  }

  // 4. Cross-User Isolation Check (User 2 attempting to delete User 1's note)
  const crossUserRes = await new Promise<{ status: number }>((resolve) => {
    const bodyStr = JSON.stringify({ noteId: "load-note-1" });
    const req = http.request(
      `${baseUrl}/api/notes/generate-handwritten`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(bodyStr),
          Authorization: `Bearer ${baseUserTokens[1]}` // load-user-2 trying to access load-user-1's note
        }
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode || 0 }));
      }
    );
    req.write(bodyStr);
    req.end();
  });
  console.log(`[Phase 4.4: Cross-User Isolation] User 2 accessing User 1 private note -> HTTP ${crossUserRes.status}`);
  if (crossUserRes.status !== 403 && crossUserRes.status !== 404) {
    throw new Error(`Expected 403/404 for cross-user private note access, got ${crossUserRes.status}`);
  }

  // =========================================================================
  // PHASE 5: EMERGENCY CONTROLS & PAUSE SWITCH VERIFICATION
  // =========================================================================
  setAiEmergencyPause(true, "Scheduled Peak Load Drill");
  let pauseBlocked = false;
  let pauseRetryAfter = 0;
  try {
    await generateContentWithAllFallbacks({
      model: "gemini-3.5-flash-lite",
      contents: "Should be blocked by emergency pause"
    });
  } catch (err: any) {
    if (err?.code === "AI_EMERGENCY_PAUSED" && err?.status === 503) {
      pauseBlocked = true;
      pauseRetryAfter = err.retryAfterSeconds || 0;
    }
  }
  const qStatusDuringPause = await fireHttpGet("/api/ai/queue-status", baseUserTokens[0], 1);
  const qStatusJson = JSON.parse(qStatusDuringPause.body);
  console.log(`[Phase 5: Emergency AI Pause Switch] Blocked=${pauseBlocked} RetryAfter=${pauseRetryAfter}s /api/ai/queue-status.emergencyPaused=${qStatusJson.emergencyPaused}`);
  if (!pauseBlocked || !qStatusJson.emergencyPaused) {
    throw new Error("Emergency AI Pause Switch did not block AI generation as expected.");
  }
  setAiEmergencyPause(false);
  setAiTestSimulation(null);

  console.log("================================================================================");
  console.log("ALL 500-USER LOAD, CHAOS, INTEGRITY & EMERGENCY CONTROL VERIFICATIONS PASSED!");
  console.log(JSON.stringify({
    stageResults,
    aiBurstStats,
    apiDuringAiStats,
    mixedBrowseStats,
    mixedAiStats,
    peakQueueDepthObserved,
    peakActiveWorkersObserved
  }, null, 2));
  console.log("================================================================================");

  keepAliveAgent.destroy();
  await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  await distributedStore.close();
  await redisSrv.close();
  process.exit(0);
}

run().catch((err) => {
  console.error("FATAL TEST FAILURE:", err);
  process.exit(1);
});
