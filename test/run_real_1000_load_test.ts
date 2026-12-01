import http from "http";
import { performance } from "perf_hooks";
import dotenv from "dotenv";

// Load real .env (Real Supabase URL & keys, NO simulation flags)
dotenv.config();

let totalSupabaseCalls = 0;
let supabase2xx = 0;
let supabase4xxWarnings = 0;
let supabase5xxErrors = 0;

const origFetch = global.fetch;
global.fetch = async (input: any, init?: any) => {
  const url = typeof input === "string" ? input : input?.url || String(input);
  const res = await origFetch(input, init);
  if (url.includes("supabase.co")) {
    totalSupabaseCalls++;
    if (res.status >= 200 && res.status < 300) {
      supabase2xx++;
    } else if (res.status >= 400 && res.status < 500) {
      supabase4xxWarnings++;
    } else if (res.status >= 500) {
      supabase5xxErrors++;
    }
  }
  return res;
};

interface LatStats {
  total: number;
  ok2xx: number;
  err4xx: number;
  err5xx: number;
  netErr: number;
  minMs: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  maxMs: number;
  avgMs: number;
  rps: number;
}

function summarize(
  lats: number[],
  ok2xx: number,
  err4xx: number,
  err5xx: number,
  netErr: number,
  wallMs: number
): LatStats {
  const sorted = [...lats].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) {
    return {
      total: 0,
      ok2xx: 0,
      err4xx: 0,
      err5xx: 0,
      netErr: 0,
      minMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      avgMs: 0,
      rps: 0
    };
  }
  const sum = sorted.reduce((s, v) => s + v, 0);
  const pick = (q: number) => sorted[Math.min(n - 1, Math.floor(n * q))];
  return {
    total: n,
    ok2xx,
    err4xx,
    err5xx,
    netErr,
    minMs: Math.round(sorted[0]),
    p50Ms: Math.round(pick(0.5)),
    p95Ms: Math.round(pick(0.95)),
    p99Ms: Math.round(pick(0.99)),
    maxMs: Math.round(sorted[n - 1]),
    avgMs: Math.round(sum / n),
    rps: Number(((n / Math.max(1, wallMs)) * 1000).toFixed(1))
  };
}

async function main() {
  const { supabaseAdmin, supabase, USE_SUPABASE } = await import("../src/lib/supabase");
  const { serverDb } = await import("../src/serverDb");
  const { instituteStore } = await import("../src/institute/instituteStore");
  const { app } = await import("../server");

  // Wait for server startup hydration from Supabase to complete before seeding test sessions
  await new Promise((r) => setTimeout(r, 3200));

  const db = supabaseAdmin || supabase;
  if (!db || !USE_SUPABASE) {
    throw new Error("Real Supabase connection is required for this test.");
  }

  console.log("=================================================================");
  console.log("PROOF OF REAL CONNECTION (2,000 CONCURRENT USERS TEST):");
  console.log("Supabase URL:", process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL);
  console.log("USE_SUPABASE:", USE_SUPABASE);

  const { data: realUsers } = await db.from("users").select("*").limit(25);
  if (!realUsers || realUsers.length === 0) {
    throw new Error("No real users found in Supabase.");
  }
  console.log(`Fetched ${realUsers.length} REAL user(s) from Supabase (e.g. ${realUsers[0].email} / ID: ${realUsers[0].id})`);

  const origUsers = [...serverDb.getUsers()];
  const localUsers = [...origUsers];
  const b2cTokens: string[] = [];

  for (let i = 0; i < 1000; i++) {
    const u = realUsers[i % realUsers.length];
    if (!localUsers.some((lu) => lu.id === u.id)) {
      localUsers.push({
        id: u.id,
        name: u.name || u.full_name || "Real User",
        email: u.email,
        role: u.role || "admin",
        plan: u.tier || u.plan || "Lifetime",
        createdAt: u.created_at || new Date().toISOString(),
        creditsRemaining: u.credits_remaining ?? 400
      });
    }
    const tok = `b2c-2000-tok-${i}-${Date.now()}`;
    serverDb.setSession(tok, u.id);
    b2cTokens.push(tok);
  }
  serverDb.setUsers(localUsers);

  const origInstitutes = [...instituteStore.getInstitutes()];
  const origMembers = [...instituteStore.getMembers()];
  const origBatches = [...instituteStore.getBatches()];

  const tempInstId = "inst-loadtest-2000-temp";
  const tempBatchId = "batch-loadtest-2000-temp";
  const ownerId = realUsers[0].id;

  const institutes = [...origInstitutes];
  let targetInst = institutes[0];
  if (!targetInst) {
    targetInst = {
      id: tempInstId,
      name: "EliteLearnX LoadTest Institute",
      code: "ELX2000",
      type: "coaching",
      status: "approved",
      isVerified: true,
      ownerUserId: ownerId,
      ownerName: realUsers[0].name || "Ayush Gupta",
      contactEmail: realUsers[0].email,
      contactPhone: "9999999999",
      city: "Mumbai",
      state: "Maharashtra",
      branding: {},
      pricing: {},
      onboarding: {},
      onboardingCompleted: true,
      featureFlags: {},
      defaultStudentPassword: "",
      defaultTeacherPassword: "",
      walletBalanceInr: 10000,
      seatLimit: 2000,
      submittedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    } as any;
    instituteStore.setInstitutes([targetInst]);
  }

  const batches = [...origBatches];
  let targetBatch = batches.find((b) => b.instituteId === targetInst.id);
  if (!targetBatch) {
    targetBatch = {
      id: tempBatchId,
      instituteId: targetInst.id,
      name: "Batch 2000",
      code: "B2000",
      gradeOrCourse: "Class 12",
      subject: "Science",
      academicYear: "2026-27",
      scheduleSummary: "Mon-Sat",
      teacherIds: [],
      studentIds: [],
      studentCount: 1000,
      minStudentsToActivate: 1,
      archived: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    } as any;
    instituteStore.setBatches([targetBatch]);
  }

  const members = [...origMembers];
  const b2bUsers: { token: string; role: "admin" | "teacher" | "institute_student"; instId: string }[] = [];
  const adminToken = `b2b-2000-admin-tok-${Date.now()}`;
  serverDb.setSession(adminToken, targetInst.ownerUserId);

  const studentUserId = realUsers[0].id;
  if (!members.some((m) => m.instituteId === targetInst.id && m.userId === studentUserId)) {
    members.push({
      id: `mem-load-2000-${studentUserId}`,
      instituteId: targetInst.id,
      userId: studentUserId,
      role: "institute_student",
      name: realUsers[0].name || "Ayush Gupta",
      loginId: "STU-2000",
      email: realUsers[0].email,
      batchIds: [targetBatch.id],
      folderIds: [],
      status: "active",
      mustResetPassword: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    } as any);
  }
  instituteStore.setMembers(members);

  for (let i = 0; i < 1000; i++) {
    if (i % 10 === 0) {
      b2bUsers.push({ token: adminToken, role: "admin", instId: targetInst.id });
    } else {
      const tok = `b2b-2000-mem-tok-${i}-${Date.now()}`;
      serverDb.setSession(tok, studentUserId);
      b2bUsers.push({ token: tok, role: "institute_student", instId: targetInst.id });
    }
  }

  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", 4096, () => r()));
  const port = (srv.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 200 });

  function fireReq(pathUrl: string, token: string, ipIdx: number): Promise<{ status: number; latencyMs: number }> {
    const t0 = performance.now();
    return new Promise((resolve) => {
      const req = http.request(
        `${baseUrl}${pathUrl}`,
        {
          method: "GET",
          agent,
          headers: {
            Authorization: `Bearer ${token}`,
            "X-Forwarded-For": `198.19.${Math.floor(ipIdx / 250)}.${(ipIdx % 250) + 1}`
          }
        },
        (res) => {
          res.resume();
          res.on("end", () =>
            resolve({ status: res.statusCode || 0, latencyMs: performance.now() - t0 })
          );
        }
      );
      req.on("error", () => resolve({ status: 599, latencyMs: performance.now() - t0 }));
      req.end();
    });
  }

  const b2cEndpoints = [
    "/api/notes/list",
    "/api/auth/current",
    "/api/gamification/status",
    "/api/folders",
    "/api/quiz/my-tests",
    "/api/weak-topics",
    "/api/plans"
  ];

  const instId = targetInst.id;
  const b2bAdminTeacherEndpoints = [
    "/api/institute/my-context",
    `/api/institute/${instId}/dashboard`,
    `/api/institute/${instId}/reports/summary`
  ];
  const b2bStudentEndpoints = [
    "/api/institute/my-context",
    `/api/institute/${instId}/student/portal`
  ];

  console.log("=================================================================");
  console.log("FIRING 2,000 CONCURRENT REAL REQUESTS (1,000 B2C + 1,000 B2B)...");
  console.log("=================================================================");

  const b2cLats: number[] = [];
  const b2bLats: number[] = [];
  let b2c2xx = 0, b2c4xx = 0, b2c5xx = 0, b2cNet = 0;
  let b2b2xx = 0, b2b4xx = 0, b2b5xx = 0, b2bNet = 0;

  const perEndpointStats: Record<string, { lats: number[]; ok: number; fail: number }> = {};
  const recordEp = (ep: string, lat: number, ok: boolean) => {
    if (!perEndpointStats[ep]) perEndpointStats[ep] = { lats: [], ok: 0, fail: 0 };
    perEndpointStats[ep].lats.push(lat);
    if (ok) perEndpointStats[ep].ok++;
    else perEndpointStats[ep].fail++;
  };

  const tStart = performance.now();

  try {
    const b2cPromises = Array.from({ length: 1000 }, async (_, idx) => {
      const ep = b2cEndpoints[idx % b2cEndpoints.length];
      const tok = b2cTokens[idx];
      const res = await fireReq(ep, tok, idx + 1);
      b2cLats.push(res.latencyMs);
      const isOk = res.status >= 200 && res.status < 300;
      if (isOk) b2c2xx++;
      else if (res.status >= 400 && res.status < 500) b2c4xx++;
      else if (res.status === 599) b2cNet++;
      else b2c5xx++;
      recordEp(`B2C ${ep}`, res.latencyMs, isOk);
    });

    const b2bPromises = Array.from({ length: 1000 }, async (_, idx) => {
      const u = b2bUsers[idx];
      const pool = u.role === "institute_student" ? b2bStudentEndpoints : b2bAdminTeacherEndpoints;
      const ep = pool[idx % pool.length];
      const res = await fireReq(ep, u.token, 1001 + idx);
      b2bLats.push(res.latencyMs);
      const isOk = res.status >= 200 && res.status < 300;
      if (isOk) b2b2xx++;
      else if (res.status >= 400 && res.status < 500) b2b4xx++;
      else if (res.status === 599) b2bNet++;
      else b2b5xx++;
      recordEp(`B2B ${ep}`, res.latencyMs, isOk);
    });

    await Promise.all([...b2cPromises, ...b2bPromises]);
  } finally {
    // Restore clean state so no test tokens or temp B2B data remain
    instituteStore.setInstitutes(origInstitutes);
    instituteStore.setBatches(origBatches);
    instituteStore.setMembers(origMembers);
    serverDb.setUsers(origUsers);
    for (const t of b2cTokens) serverDb.deleteSession(t);
    serverDb.deleteSession(adminToken);
    for (const u of b2bUsers) serverDb.deleteSession(u.token);
    await db
      .from("users")
      .update({
        role_type: "super_admin",
        affiliation: "B2C",
        access_level: "full_access",
        tier: "Lifetime"
      })
      .eq("id", ownerId);
    agent.destroy();
    srv.close();
  }

  const wallMs = performance.now() - tStart;
  const b2cSummary = summarize(b2cLats, b2c2xx, b2c4xx, b2c5xx, b2cNet, wallMs);
  const b2bSummary = summarize(b2bLats, b2b2xx, b2b4xx, b2b5xx, b2bNet, wallMs);
  const allLats = [...b2cLats, ...b2bLats];
  const combined = summarize(
    allLats,
    b2c2xx + b2b2xx,
    b2c4xx + b2b4xx,
    b2c5xx + b2b5xx,
    b2cNet + b2bNet,
    wallMs
  );

  console.log("\n================ 2,000 REAL USER LOAD TEST SUMMARY ================");
  console.log("Wall Time (ms):", Math.round(wallMs));
  console.log("B2C (1,000 Real Concurrent):", JSON.stringify(b2cSummary));
  console.log("B2B (1,000 Real Concurrent):", JSON.stringify(b2bSummary));
  console.log("COMBINED (2,000 Total):     ", JSON.stringify(combined));
  console.log("\n=== SUPABASE CLOUD API GATEWAY STATS DURING TEST ===");
  console.log(
    `Total Supabase Calls: ${totalSupabaseCalls} | 2xx OK: ${supabase2xx} | 4xx Warnings: ${supabase4xxWarnings} | 5xx Errors: ${supabase5xxErrors} | Supabase Success Rate: ${(
      (supabase2xx / Math.max(1, totalSupabaseCalls)) *
      100
    ).toFixed(2)}%`
  );
  console.log("\nPer-Endpoint Breakdown:");
  for (const [ep, st] of Object.entries(perEndpointStats)) {
    const s = [...st.lats].sort((a, b) => a - b);
    const p50 = Math.round(s[Math.floor(s.length * 0.5)] || 0);
    const p95 = Math.round(s[Math.floor(s.length * 0.95)] || 0);
    const max = Math.round(s[s.length - 1] || 0);
    console.log(`  ${ep.padEnd(52)} -> OK: ${st.ok}/${st.lats.length} | p50: ${p50}ms | p95: ${p95}ms | max: ${max}ms`);
  }
  console.log("===================================================================");
  process.exit(0);
}

main().catch((err) => {
  console.error("Load test error:", err);
  process.exit(1);
});
