/**
 * Distributed AI Queue, Provider Rate/Concurrency Pools, Dead-Letter Queue & Circuit Breaker
 *
 * Implements:
 * - Persistent BullMQ-style job state tracking (waiting -> active -> completed / failed / dead_letter)
 *   synced to Redis (via `distributedStore`) with in-memory fallback.
 * - Provider-specific concurrency, RPM (Requests Per Minute) & TPM (Tokens Per Minute) pools
 *   for Gemini, NVIDIA NIM, and Groq so one slow/throttled provider never blocks the others.
 * - Fair scheduling between high-priority interactive requests and normal batch jobs (prevents starvation).
 * - Exponential backoff with jitter and Dead-Letter Queue (DLQ) capture.
 * - Emergency AI-generation pause switch & admission control with `Retry-After` calculation.
 */

import { distributedStore } from './redisStore';

export type AiPriority = 'high' | 'normal' | 'low';
export type ProviderName = 'gemini' | 'nvidia' | 'groq';
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';
export type PersistentJobStatus = 'waiting' | 'active' | 'completed' | 'failed' | 'dead_letter';

export interface PersistentAiJobRecord {
  jobId: string;
  label: string;
  provider?: ProviderName;
  priority: AiPriority;
  status: PersistentJobStatus;
  attempts: number;
  maxAttempts: number;
  enqueuedAt: number;
  startedAt?: number;
  completedAt?: number;
  waitTimeMs?: number;
  durationMs?: number;
  estimatedTokens?: number;
  error?: string;
  errorCode?: string;
}

export interface DeadLetterEntry {
  jobId: string;
  label: string;
  provider?: ProviderName;
  priority: AiPriority;
  attempts: number;
  failedAt: string;
  errorMessage: string;
  errorCode?: string;
  status?: number;
}

interface QueueEntry<T> {
  jobId: string;
  task: () => Promise<T>;
  priority: AiPriority;
  provider?: ProviderName;
  label: string;
  enqueuedAt: number;
  estimatedTokens: number;
  resolve: (value: T) => void;
  reject: (reason?: any) => void;
  timeoutHandle?: NodeJS.Timeout;
  settled: boolean;
}

export interface AiQueueOptions {
  maxConcurrency?: number;
  maxQueueSize?: number;
  queueWaitTimeoutMs?: number;
  providerConcurrency?: Partial<Record<ProviderName, number>>;
  providerRpmLimit?: Partial<Record<ProviderName, number>>;
  providerTpmLimit?: Partial<Record<ProviderName, number>>;
}

export interface AiRetryOptions {
  jobId?: string;
  provider?: ProviderName;
  priority?: AiPriority;
  label?: string;
  estimatedTokens?: number;
  waitTimeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (err: any, attempt: number) => boolean;
  onRetry?: (err: any, attempt: number, delayMs: number) => void;
}

export function isRetryableAiError(err: any): boolean {
  if (err?.code === 'AI_EMERGENCY_PAUSED') return false;
  const status = err?.status || err?.statusCode || err?.response?.status || 0;
  if ([408, 429, 500, 502, 503, 504].includes(status)) return true;
  if (err?.retryable === true) return true;
  const msg = String(err?.message || err || '').toLowerCase();
  const code = String(err?.code || '').toUpperCase();
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'EAI_AGAIN', 'ENOTFOUND'].includes(code)) {
    return true;
  }
  return (
    msg.includes('429') ||
    msg.includes('500') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('rate limit') ||
    msg.includes('quota') ||
    msg.includes('overload') ||
    msg.includes('high demand') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('aborted') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  );
}

const PRIORITY_ORDER: Record<AiPriority, number> = {
  high: 0,
  normal: 1,
  low: 2
};

// Emergency AI Pause Switch State
let emergencyPauseActive = process.env.AI_EMERGENCY_PAUSE === 'true';
let emergencyPauseReason = 'AI generation is temporarily paused for scheduled capacity protection. Normal browsing and study access remain active.';
let emergencyPauseUpdatedAt = Date.now();

export function setAiEmergencyPause(paused: boolean, reason?: string): void {
  emergencyPauseActive = paused;
  if (reason && reason.trim()) {
    emergencyPauseReason = reason.trim();
  }
  emergencyPauseUpdatedAt = Date.now();
  distributedStore
    .set(
      'elx:ai:emergency_pause',
      JSON.stringify({ paused: emergencyPauseActive, reason: emergencyPauseReason, updatedAt: emergencyPauseUpdatedAt })
    )
    .catch(() => {});
}

export function isAiEmergencyPaused(): { paused: boolean; reason: string; updatedAt: number } {
  if (process.env.AI_EMERGENCY_PAUSE === 'true') {
    return { paused: true, reason: emergencyPauseReason, updatedAt: emergencyPauseUpdatedAt };
  }
  return { paused: emergencyPauseActive, reason: emergencyPauseReason, updatedAt: emergencyPauseUpdatedAt };
}

interface ProviderPoolMetrics {
  active: number;
  maxConcurrency: number;
  rpmLimit: number;
  tpmLimit: number;
  requestTimestamps: number[];
  tokenWindow: Array<{ ts: number; tokens: number }>;
  completed: number;
  failed: number;
  rateLimitedCount: number;
}

export class AiTaskQueue {
  private maxConcurrency: number;
  private maxQueueSize: number;
  private queueWaitTimeoutMs: number;
  private activeCount = 0;
  private completedCount = 0;
  private failedCount = 0;
  private rejectedCount = 0;
  private retriedCount = 0;
  private deadLetterCount = 0;
  private highPriorityStreak = 0;
  private totalWaitTimeMs = 0;
  private totalExecTimeMs = 0;
  private pending: QueueEntry<any>[] = [];
  private jobRecords = new Map<string, PersistentAiJobRecord>();
  private deadLetters: DeadLetterEntry[] = [];
  private providerPools = new Map<ProviderName, ProviderPoolMetrics>();
  private jobCounter = 0;

  constructor(options: AiQueueOptions = {}) {
    const defaultGeminiConc = Number(process.env.AI_CONCURRENCY_GEMINI) || 16;
    const defaultNvidiaConc = Number(process.env.AI_CONCURRENCY_NVIDIA) || 12;
    const defaultGroqConc = Number(process.env.AI_CONCURRENCY_GROQ) || 12;
    const defaultTotalConc = Number(process.env.AI_MAX_CONCURRENCY) || (defaultGeminiConc + defaultNvidiaConc + defaultGroqConc);

    this.maxConcurrency = Math.max(1, options.maxConcurrency ?? defaultTotalConc);
    this.maxQueueSize = Math.max(5, options.maxQueueSize ?? (Number(process.env.AI_MAX_QUEUE_SIZE) || 600));
    this.queueWaitTimeoutMs = Math.max(2000, options.queueWaitTimeoutMs ?? (Number(process.env.AI_QUEUE_WAIT_TIMEOUT_MS) || 90_000));

    this.providerPools.set('gemini', {
      active: 0,
      maxConcurrency: options.providerConcurrency?.gemini ?? defaultGeminiConc,
      rpmLimit: options.providerRpmLimit?.gemini ?? (Number(process.env.AI_RPM_GEMINI) || 600),
      tpmLimit: options.providerTpmLimit?.gemini ?? (Number(process.env.AI_TPM_GEMINI) || 2_000_000),
      requestTimestamps: [],
      tokenWindow: [],
      completed: 0,
      failed: 0,
      rateLimitedCount: 0
    });

    this.providerPools.set('nvidia', {
      active: 0,
      maxConcurrency: options.providerConcurrency?.nvidia ?? defaultNvidiaConc,
      rpmLimit: options.providerRpmLimit?.nvidia ?? (Number(process.env.AI_RPM_NVIDIA) || 400),
      tpmLimit: options.providerTpmLimit?.nvidia ?? (Number(process.env.AI_TPM_NVIDIA) || 1_500_000),
      requestTimestamps: [],
      tokenWindow: [],
      completed: 0,
      failed: 0,
      rateLimitedCount: 0
    });

    this.providerPools.set('groq', {
      active: 0,
      maxConcurrency: options.providerConcurrency?.groq ?? defaultGroqConc,
      rpmLimit: options.providerRpmLimit?.groq ?? (Number(process.env.AI_RPM_GROQ) || 400),
      tpmLimit: options.providerTpmLimit?.groq ?? (Number(process.env.AI_TPM_GROQ) || 1_500_000),
      requestTimestamps: [],
      tokenWindow: [],
      completed: 0,
      failed: 0,
      rateLimitedCount: 0
    });
  }

  private persistJobRecord(record: PersistentAiJobRecord): void {
    this.jobRecords.set(record.jobId, record);
    if (this.jobRecords.size > 2000) {
      const oldestKey = this.jobRecords.keys().next().value;
      if (oldestKey) this.jobRecords.delete(oldestKey);
    }
    distributedStore.hset('elx:ai:jobs', record.jobId, JSON.stringify(record)).catch(() => {});
  }

  private recordDeadLetter(entry: DeadLetterEntry): void {
    this.deadLetterCount++;
    this.deadLetters.unshift(entry);
    if (this.deadLetters.length > 200) {
      this.deadLetters.length = 200;
    }
    distributedStore.lpush('elx:ai:dlq', JSON.stringify(entry), 200).catch(() => {});
  }

  private pruneProviderWindows(pool: ProviderPoolMetrics, now: number): void {
    const cutoff = now - 60_000;
    while (pool.requestTimestamps.length > 0 && pool.requestTimestamps[0] <= cutoff) {
      pool.requestTimestamps.shift();
    }
    while (pool.tokenWindow.length > 0 && pool.tokenWindow[0].ts <= cutoff) {
      pool.tokenWindow.shift();
    }
  }

  public isProviderRateSaturated(provider?: ProviderName, estimatedTokens = 800): boolean {
    if (!provider) return false;
    const pool = this.providerPools.get(provider);
    if (!pool) return false;
    const now = Date.now();
    this.pruneProviderWindows(pool, now);
    if (pool.requestTimestamps.length >= pool.rpmLimit) {
      pool.rateLimitedCount++;
      return true;
    }
    const currentTokens = pool.tokenWindow.reduce((sum, item) => sum + item.tokens, 0);
    if (currentTokens + estimatedTokens > pool.tpmLimit) {
      pool.rateLimitedCount++;
      return true;
    }
    return false;
  }

  public resetProviderWindows(): void {
    for (const pool of this.providerPools.values()) {
      pool.requestTimestamps = [];
      pool.tokenWindow = [];
    }
  }

  private canDispatchToProvider(provider?: ProviderName, estimatedTokens = 800): boolean {
    if (!provider) return true;
    const pool = this.providerPools.get(provider);
    if (!pool) return true;
    if (pool.active >= pool.maxConcurrency) return false;
    return !this.isProviderRateSaturated(provider, estimatedTokens);
  }

  public enqueue<T>(
    task: () => Promise<T>,
    opts: {
      jobId?: string;
      provider?: ProviderName;
      priority?: AiPriority;
      label?: string;
      estimatedTokens?: number;
      waitTimeoutMs?: number;
    } = {}
  ): Promise<T> {
    const pauseStatus = isAiEmergencyPaused();
    if (pauseStatus.paused) {
      this.rejectedCount++;
      const err: any = new Error(pauseStatus.reason);
      err.status = 503;
      err.code = 'AI_EMERGENCY_PAUSED';
      err.retryable = false;
      err.retryAfterSeconds = 30;
      return Promise.reject(err);
    }

    const priority = opts.priority || 'normal';
    const label = opts.label || 'ai-call';
    const provider = opts.provider;
    const estimatedTokens = opts.estimatedTokens ?? 800;
    const waitMs = opts.waitTimeoutMs ?? this.queueWaitTimeoutMs;
    const jobId = opts.jobId || `aijob-${Date.now()}-${++this.jobCounter}`;

    if (provider && this.isProviderRateSaturated(provider, estimatedTokens)) {
      const satErr: any = new Error(`Provider "${provider}" sliding-window rate limit reached; routing overflow to secondary provider.`);
      satErr.status = 429;
      satErr.code = 'PROVIDER_RPM_SATURATED';
      satErr.retryable = false;
      return Promise.reject(satErr);
    }

    if (this.pending.length >= this.maxQueueSize && this.activeCount >= this.maxConcurrency) {
      this.rejectedCount++;
      const retryAfterSec = this.estimateWaitSeconds(this.pending.length + 1);
      const err: any = new Error('AI generation queue is temporarily full due to high traffic. Please retry in a few seconds.');
      err.status = 429;
      err.code = 'AI_QUEUE_OVERLOADED';
      err.retryable = true;
      err.retryAfterSeconds = retryAfterSec;
      return Promise.reject(err);
    }

    const now = Date.now();
    const record: PersistentAiJobRecord = {
      jobId,
      label,
      provider,
      priority,
      status: 'waiting',
      attempts: 1,
      maxAttempts: 1,
      enqueuedAt: now,
      estimatedTokens
    };
    this.persistJobRecord(record);

    return new Promise<T>((resolve, reject) => {
      const entry: QueueEntry<T> = {
        jobId,
        task,
        priority,
        provider,
        label,
        enqueuedAt: now,
        estimatedTokens,
        resolve,
        reject,
        settled: false
      };

      entry.timeoutHandle = setTimeout(() => {
        if (entry.settled) return;
        entry.settled = true;
        const idx = this.pending.indexOf(entry);
        if (idx !== -1) {
          this.pending.splice(idx, 1);
        }
        this.rejectedCount++;
        const rec = this.jobRecords.get(jobId);
        if (rec) {
          rec.status = 'failed';
          rec.completedAt = Date.now();
          rec.waitTimeMs = rec.completedAt - rec.enqueuedAt;
          rec.error = 'AI_QUEUE_TIMEOUT';
          rec.errorCode = 'AI_QUEUE_TIMEOUT';
          this.persistJobRecord(rec);
        }
        const err: any = new Error(`AI request "${label}" timed out waiting in queue.`);
        err.status = 504;
        err.code = 'AI_QUEUE_TIMEOUT';
        err.retryable = true;
        err.retryAfterSeconds = 10;
        reject(err);
      }, waitMs);

      this.insertByPriority(entry);
      this.drain();
    });
  }

  private insertByPriority(entry: QueueEntry<any>): void {
    const targetRank = PRIORITY_ORDER[entry.priority];
    let insertIdx = this.pending.length;
    for (let i = 0; i < this.pending.length; i++) {
      if (PRIORITY_ORDER[this.pending[i].priority] > targetRank) {
        insertIdx = i;
        break;
      }
    }
    this.pending.splice(insertIdx, 0, entry);
  }

  /**
   * Selects the next dispatchable entry while preventing high-priority chat starvation
   * of normal batch jobs (after 4 consecutive high-priority dispatches, allows a waiting normal job).
   */
  private pickNextRunnableIndex(): number {
    if (this.pending.length === 0) return -1;

    const forceNormalTurn = this.highPriorityStreak >= 4;
    if (forceNormalTurn) {
      const normalIdx = this.pending.findIndex(
        (e) => !e.settled && e.priority !== 'high' && this.canDispatchToProvider(e.provider, e.estimatedTokens)
      );
      if (normalIdx !== -1) {
        this.highPriorityStreak = 0;
        return normalIdx;
      }
    }

    for (let i = 0; i < this.pending.length; i++) {
      const candidate = this.pending[i];
      if (candidate.settled) continue;
      if (this.canDispatchToProvider(candidate.provider, candidate.estimatedTokens)) {
        if (candidate.priority === 'high') {
          this.highPriorityStreak++;
        } else {
          this.highPriorityStreak = 0;
        }
        return i;
      }
    }
    return -1;
  }

  private drain(): void {
    // Evict any waiting entries whose target provider has hit its 60s RPM/TPM sliding window limit
    // so callers immediately fail over to secondary providers (NVIDIA / Groq) instead of waiting 90s in queue
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const candidate = this.pending[i];
      if (!candidate || candidate.settled) continue;
      if (candidate.provider && this.isProviderRateSaturated(candidate.provider, candidate.estimatedTokens)) {
        this.pending.splice(i, 1);
        candidate.settled = true;
        if (candidate.timeoutHandle) {
          clearTimeout(candidate.timeoutHandle);
        }
        const satErr: any = new Error(`Provider "${candidate.provider}" sliding-window rate limit reached; routing overflow to secondary provider.`);
        satErr.status = 429;
        satErr.code = 'PROVIDER_RPM_SATURATED';
        satErr.retryable = false;
        candidate.reject(satErr);
      }
    }

    while (this.activeCount < this.maxConcurrency && this.pending.length > 0) {
      const nextIdx = this.pickNextRunnableIndex();
      if (nextIdx === -1) break;

      const [next] = this.pending.splice(nextIdx, 1);
      if (!next || next.settled) continue;
      if (next.timeoutHandle) {
        clearTimeout(next.timeoutHandle);
      }

      const startTs = Date.now();
      const waitMs = Math.max(0, startTs - next.enqueuedAt);
      this.totalWaitTimeMs += waitMs;
      this.activeCount++;

      const pool = next.provider ? this.providerPools.get(next.provider) : undefined;
      if (pool) {
        pool.active++;
        pool.requestTimestamps.push(startTs);
        pool.tokenWindow.push({ ts: startTs, tokens: next.estimatedTokens });
      }

      const rec = this.jobRecords.get(next.jobId);
      if (rec) {
        rec.status = 'active';
        rec.startedAt = startTs;
        rec.waitTimeMs = waitMs;
        this.persistJobRecord(rec);
      }

      let slotReleased = false;
      const releaseSlot = () => {
        if (slotReleased) return;
        slotReleased = true;
        this.activeCount = Math.max(0, this.activeCount - 1);
        if (pool) {
          pool.active = Math.max(0, pool.active - 1);
        }
        this.drain();
      };

      Promise.resolve()
        .then(() => next.task())
        .then(
          (result) => {
            const doneTs = Date.now();
            const execMs = Math.max(0, doneTs - startTs);
            this.totalExecTimeMs += execMs;
            if (pool) pool.completed++;
            releaseSlot();
            if (!next.settled) {
              next.settled = true;
              this.completedCount++;
              if (rec) {
                rec.status = 'completed';
                rec.completedAt = doneTs;
                rec.durationMs = execMs;
                this.persistJobRecord(rec);
              }
              next.resolve(result);
            }
          },
          (err) => {
            const doneTs = Date.now();
            const execMs = Math.max(0, doneTs - startTs);
            this.totalExecTimeMs += execMs;
            if (pool) pool.failed++;
            releaseSlot();
            if (!next.settled) {
              next.settled = true;
              this.failedCount++;
              if (rec) {
                rec.status = 'failed';
                rec.completedAt = doneTs;
                rec.durationMs = execMs;
                rec.error = String(err?.message || err);
                rec.errorCode = String(err?.code || err?.status || 'AI_TASK_ERROR');
                this.persistJobRecord(rec);
              }
              next.reject(err);
            }
          }
        );
    }
  }

  /**
   * Formal retry queue: releases the concurrency slot on transient failure,
   * waits with exponential backoff + jitter, and re-enqueues by priority.
   * Captures terminal failures in the Dead-Letter Queue (DLQ).
   */
  public async enqueueWithRetry<T>(
    task: (attempt: number) => Promise<T>,
    opts: AiRetryOptions = {}
  ): Promise<T> {
    const maxRetries = Math.max(0, opts.maxRetries ?? 2);
    const baseDelayMs = Math.max(50, opts.baseDelayMs ?? 450);
    const maxDelayMs = Math.max(baseDelayMs, opts.maxDelayMs ?? 3500);
    const shouldRetry = opts.shouldRetry ?? ((err: any) => isRetryableAiError(err));
    const jobId = opts.jobId || `aijob-${Date.now()}-${++this.jobCounter}`;
    const label = opts.label || 'ai-call';

    let lastError: any;
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const res = await this.enqueue(() => task(attempt), {
          jobId: `${jobId}:a${attempt}`,
          provider: opts.provider,
          priority: opts.priority,
          label,
          estimatedTokens: opts.estimatedTokens,
          waitTimeoutMs: opts.waitTimeoutMs,
        });
        return res;
      } catch (err: any) {
        lastError = err;
        // Fast-fail if queue itself is overloaded or emergency paused (do not loop retries on local admission rejection)
        if (err?.code === 'AI_QUEUE_OVERLOADED' || err?.code === 'AI_EMERGENCY_PAUSED') {
          throw err;
        }
        const canRetry = attempt <= maxRetries && shouldRetry(err, attempt);
        if (!canRetry) {
          this.recordDeadLetter({
            jobId,
            label,
            provider: opts.provider,
            priority: opts.priority || 'normal',
            attempts: attempt,
            failedAt: new Date().toISOString(),
            errorMessage: String(err?.message || err),
            errorCode: err?.code,
            status: err?.status || err?.statusCode
          });
          throw err;
        }
        this.retriedCount++;
        const delayMs = computeBackoffMs(attempt + 1, baseDelayMs, maxDelayMs);
        opts.onRetry?.(err, attempt, delayMs);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
    throw lastError;
  }

  public estimateWaitSeconds(queuePosition = this.pending.length): number {
    const avgExecSec =
      this.completedCount > 0
        ? Math.max(1, Math.min(12, this.totalExecTimeMs / this.completedCount / 1000))
        : 4;
    const effectiveWorkers = Math.max(1, Math.min(this.maxConcurrency, 16));
    return Math.max(1, Math.ceil((queuePosition / effectiveWorkers) * avgExecSec));
  }

  public getJobStatus(jobId: string): {
    record: PersistentAiJobRecord | null;
    queuePosition: number | null;
    estimatedWaitSeconds: number;
  } {
    const record = this.jobRecords.get(jobId) || null;
    const idx = this.pending.findIndex((e) => e.jobId === jobId || e.jobId.startsWith(`${jobId}:`));
    const queuePosition = idx !== -1 ? idx + 1 : null;
    return {
      record,
      queuePosition,
      estimatedWaitSeconds: queuePosition ? this.estimateWaitSeconds(queuePosition) : 0
    };
  }

  public getDeadLetterQueue(limit = 50): DeadLetterEntry[] {
    return this.deadLetters.slice(0, limit);
  }

  public getProviderStats() {
    const now = Date.now();
    const out: Record<
      string,
      {
        active: number;
        maxConcurrency: number;
        rpmCurrent: number;
        rpmLimit: number;
        tpmCurrent: number;
        tpmLimit: number;
        completed: number;
        failed: number;
        rateLimitedCount: number;
      }
    > = {};
    for (const [name, pool] of this.providerPools.entries()) {
      this.pruneProviderWindows(pool, now);
      const tpmCurrent = pool.tokenWindow.reduce((s, x) => s + x.tokens, 0);
      out[name] = {
        active: pool.active,
        maxConcurrency: pool.maxConcurrency,
        rpmCurrent: pool.requestTimestamps.length,
        rpmLimit: pool.rpmLimit,
        tpmCurrent,
        tpmLimit: pool.tpmLimit,
        completed: pool.completed,
        failed: pool.failed,
        rateLimitedCount: pool.rateLimitedCount
      };
    }
    return out;
  }

  public getPauseReason(): string {
    return isAiEmergencyPaused().reason;
  }

  public getStats() {
    const totalDone = this.completedCount + this.failedCount;
    const highPriorityQueued = this.pending.filter((e) => e.priority === 'high').length;
    const normalPriorityQueued = this.pending.length - highPriorityQueued;
    const pauseInfo = isAiEmergencyPaused();
    return {
      active: this.activeCount,
      activeCount: this.activeCount,
      queued: this.pending.length,
      highPriorityQueued,
      normalPriorityQueued,
      maxConcurrency: this.maxConcurrency,
      maxQueueSize: this.maxQueueSize,
      completed: this.completedCount,
      failed: this.failedCount,
      rejected: this.rejectedCount,
      retried: this.retriedCount,
      deadLetterCount: this.deadLetterCount,
      avgWaitMs: totalDone > 0 ? Math.round(this.totalWaitTimeMs / totalDone) : 0,
      avgExecMs: this.completedCount > 0 ? Math.round(this.totalExecTimeMs / this.completedCount) : 0,
      estimatedWaitSeconds: this.pending.length > 0 ? this.estimateWaitSeconds(this.pending.length) : 0,
      emergencyPause: pauseInfo.paused,
      emergencyPaused: pauseInfo.paused,
      pauseReason: pauseInfo.reason,
      providers: this.getProviderStats()
    };
  }
}

interface CircuitBucket {
  state: CircuitState;
  failures: number;
  tripCount: number;
  openUntil: number;
  halfOpenProbeInFlight: boolean;
  halfOpenProbeStartedAt: number;
}

export class ProviderCircuitBreaker {
  private buckets = new Map<ProviderName, CircuitBucket>();
  private failureThreshold: number;
  private openDurationMs: number;
  private maxOpenDurationMs: number;

  constructor(failureThreshold = 5, openDurationMs = 20_000, maxOpenDurationMs = 180_000) {
    this.failureThreshold = failureThreshold;
    this.openDurationMs = openDurationMs;
    this.maxOpenDurationMs = Math.max(openDurationMs, maxOpenDurationMs);
  }

  private getBucket(provider: ProviderName): CircuitBucket {
    let bucket = this.buckets.get(provider);
    if (!bucket) {
      bucket = {
        state: 'CLOSED',
        failures: 0,
        tripCount: 0,
        openUntil: 0,
        halfOpenProbeInFlight: false,
        halfOpenProbeStartedAt: 0
      };
      this.buckets.set(provider, bucket);
    }
    return bucket;
  }

  public canAttempt(provider: ProviderName): boolean {
    const bucket = this.getBucket(provider);
    if (bucket.state === 'CLOSED') return true;

    const now = Date.now();
    if (bucket.state === 'OPEN') {
      if (now < bucket.openUntil) {
        return false;
      }
      bucket.state = 'HALF_OPEN';
      bucket.halfOpenProbeInFlight = true;
      bucket.halfOpenProbeStartedAt = now;
      return true;
    }

    // HALF_OPEN: allow only a single probe concurrently, auto-expiring stale/aborted probes
    if (!bucket.halfOpenProbeInFlight || (now - bucket.halfOpenProbeStartedAt >= this.openDurationMs)) {
      bucket.halfOpenProbeInFlight = true;
      bucket.halfOpenProbeStartedAt = now;
      return true;
    }
    return false;
  }

  public recordSuccess(provider: ProviderName): void {
    const bucket = this.getBucket(provider);
    bucket.state = 'CLOSED';
    bucket.failures = 0;
    bucket.tripCount = 0;
    bucket.openUntil = 0;
    bucket.halfOpenProbeInFlight = false;
    bucket.halfOpenProbeStartedAt = 0;
  }

  public recordFailure(provider: ProviderName): void {
    const bucket = this.getBucket(provider);
    bucket.halfOpenProbeInFlight = false;
    bucket.halfOpenProbeStartedAt = 0;
    bucket.failures += 1;

    if (bucket.state === 'HALF_OPEN' || bucket.failures >= this.failureThreshold) {
      bucket.tripCount = Math.min(5, bucket.tripCount + 1);
      const backoffDuration = Math.min(
        this.maxOpenDurationMs,
        this.openDurationMs * Math.pow(2, bucket.tripCount - 1)
      );
      bucket.state = 'OPEN';
      bucket.openUntil = Date.now() + backoffDuration;
    }
  }

  public resetAll(): void {
    this.buckets.clear();
  }

  public getSnapshot(): Record<string, { state: CircuitState; failures: number; tripCount: number; openRemainingMs: number }> {
    const now = Date.now();
    const out: Record<string, { state: CircuitState; failures: number; tripCount: number; openRemainingMs: number }> = {};
    for (const [provider, b] of this.buckets.entries()) {
      out[provider] = {
        state: b.state,
        failures: b.failures,
        tripCount: b.tripCount,
        openRemainingMs: b.state === 'OPEN' ? Math.max(0, b.openUntil - now) : 0
      };
    }
    return out;
  }
}

interface KeyCooldownEntry {
  streak: number;
  cooldownUntil: number;
}

const keyCooldowns = new Map<string, KeyCooldownEntry>();

/**
 * Puts a rate-limited (429) API key into temporary exponential cooldown
 * (30s -> 60s -> 120s -> 240s max) instead of permanently marking it dead.
 */
export function recordKeyQuotaCooldown(keyId: string): number {
  const existing = keyCooldowns.get(keyId);
  const streak = Math.min(4, (existing?.streak || 0) + 1);
  const durationMs = Math.min(5 * 60_000, 30_000 * Math.pow(2, streak - 1));
  keyCooldowns.set(keyId, {
    streak,
    cooldownUntil: Date.now() + durationMs
  });
  return durationMs;
}

export function clearKeyCooldown(keyId: string): void {
  keyCooldowns.delete(keyId);
}

export function isKeyInCooldown(keyId: string): boolean {
  const entry = keyCooldowns.get(keyId);
  if (!entry) return false;
  if (Date.now() >= entry.cooldownUntil) {
    keyCooldowns.delete(keyId);
    return false;
  }
  return true;
}

export function getShortestKeyCooldownRemainingMs(keyIds: string[]): number {
  const now = Date.now();
  let shortest = Infinity;
  for (const keyId of keyIds) {
    const entry = keyCooldowns.get(keyId);
    if (!entry || now >= entry.cooldownUntil) {
      if (entry) keyCooldowns.delete(keyId);
      return 0;
    }
    shortest = Math.min(shortest, entry.cooldownUntil - now);
  }
  return shortest === Infinity ? 0 : shortest;
}

export function computeBackoffMs(attempt: number, baseMs = 500, maxMs = 4000): number {
  if (attempt <= 1) return 0;
  const exp = Math.min(maxMs, baseMs * Math.pow(2, attempt - 2));
  const jitter = exp * (0.25 * (Math.random() * 2 - 1));
  return Math.max(100, Math.round(exp + jitter));
}

export const aiQueue = new AiTaskQueue();
export const aiCircuitBreaker = new ProviderCircuitBreaker();

export function getAiRuntimeStats() {
  const redisDiag = distributedStore.getDiagnostics();
  const circuits = aiCircuitBreaker.getSnapshot();
  return {
    queue: aiQueue.getStats(),
    circuits,
    circuitBreakers: circuits,
    cooldownKeysCount: keyCooldowns.size,
    emergencyPause: isAiEmergencyPaused(),
    redisStore: redisDiag,
    redis: {
      ...redisDiag,
      connected: redisDiag.state === 'connected'
    }
  };
}
