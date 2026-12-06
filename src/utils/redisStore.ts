/**
 * Distributed Redis & Shared State Engine (Phase 2 Launch Readiness)
 *
 * Provides a zero-external-dependency Redis RESP wire-protocol client over Node's
 * built-in `net` / `tls` modules with automatic failover to an in-process store
 * whenever `REDIS_URL` is unconfigured or temporarily disconnected.
 *
 * Supports:
 * - Distributed sliding-window / fixed-window rate limiting
 * - Distributed mutex locks (with TTL auto-expiry)
 * - Persistent AI job state & Dead-Letter Queue (DLQ) storage
 * - Shared hot caches (best streak, YouTube transcripts, Master Quiz room state)
 * - Live connection health & simulated disconnection recovery for chaos testing
 */

import net from 'net';
import tls from 'tls';

const ATOMIC_INCR_WITH_TTL_LUA =
  "local c = redis.call('INCR', KEYS[1]); " +
  "if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); end; " +
  "local ttl = redis.call('PTTL', KEYS[1]); " +
  "if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]); end; " +
  "return {c, ttl};";

export type RedisConnectionState = 'connected' | 'disconnected' | 'fallback_memory';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

class RespConnection {
  private socket: net.Socket | null = null;
  private connected = false;
  private buffer = Buffer.alloc(0);
  private pendingCallbacks: Array<{
    resolve: (val: any) => void;
    reject: (err: Error) => void;
  }> = [];
  private url: URL;

  constructor(redisUrl: string) {
    this.url = new URL(redisUrl);
  }

  public async connect(timeoutMs = 2500): Promise<void> {
    if (this.connected && this.socket && !this.socket.destroyed) return;

    const isTls = this.url.protocol === 'rediss:';
    const port = Number(this.url.port) || (isTls ? 6380 : 6379);
    const host = this.url.hostname || '127.0.0.1';

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`Redis connection timeout after ${timeoutMs}ms`));
      }, timeoutMs);

      const onError = (err: Error) => {
        cleanup();
        reject(err);
      };

      const cleanup = () => {
        clearTimeout(timer);
        this.socket?.removeListener('error', onError);
      };

      const sock = isTls
        ? tls.connect({
            host,
            port,
            servername: host,
            rejectUnauthorized: process.env.REDIS_TLS_INSECURE !== 'true'
          })
        : net.createConnection({ host, port });

      this.socket = sock;
      sock.once('error', onError);

      const onConnect = () => {
        cleanup();
        this.connected = true;
        this.setupSocketHandlers(sock);
        resolve();
      };

      sock.once(isTls ? 'secureConnect' : 'connect', onConnect);
    });

    if (this.url.password) {
      const username = decodeURIComponent(this.url.username || '');
      const password = decodeURIComponent(this.url.password);
      if (username && username !== 'default') {
        await this.sendCommand(['AUTH', username, password]);
      } else {
        await this.sendCommand(['AUTH', password]);
      }
    }
  }

  private setupSocketHandlers(sock: net.Socket): void {
    sock.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.processBuffer();
    });

    sock.on('close', () => {
      this.connected = false;
      this.failAllPending(new Error('Redis connection closed'));
    });

    sock.on('error', (err) => {
      this.connected = false;
      this.failAllPending(err);
    });
  }

  private failAllPending(err: Error): void {
    while (this.pendingCallbacks.length > 0) {
      const cb = this.pendingCallbacks.shift()!;
      cb.reject(err);
    }
  }

  private processBuffer(): void {
    while (this.buffer.length > 0 && this.pendingCallbacks.length > 0) {
      const parsed = this.parseRespValue(this.buffer, 0);
      if (!parsed) break;
      this.buffer = this.buffer.subarray(parsed.nextOffset);
      const cb = this.pendingCallbacks.shift()!;
      if (parsed.isError) {
        cb.reject(new Error(String(parsed.value)));
      } else {
        cb.resolve(parsed.value);
      }
    }
  }

  private parseRespValue(
    buf: Buffer,
    offset: number
  ): { value: any; nextOffset: number; isError?: boolean } | null {
    if ( offset >= buf.length ) return null;
    const prefix = String.fromCharCode(buf[offset]);
    const lineEnd = buf.indexOf('\r\n', offset + 1);
    if (lineEnd === -1) return null;

    const header = buf.toString('utf8', offset + 1, lineEnd);
    const nextLineOffset = lineEnd + 2;

    if (prefix === '+') {
      return { value: header, nextOffset: nextLineOffset };
    }
    if (prefix === '-') {
      return { value: header, nextOffset: nextLineOffset, isError: true };
    }
    if (prefix === ':') {
      return { value: parseInt(header, 10), nextOffset: nextLineOffset };
    }
    if (prefix === '$') {
      const len = parseInt(header, 10);
      if (len === -1) {
        return { value: null, nextOffset: nextLineOffset };
      }
      const endBulk = nextLineOffset + len;
      if (buf.length < endBulk + 2) return null;
      const val = buf.toString('utf8', nextLineOffset, endBulk);
      return { value: val, nextOffset: endBulk + 2 };
    }
    if (prefix === '*') {
      const count = parseInt(header, 10);
      if (count === -1) {
        return { value: null, nextOffset: nextLineOffset };
      }
      const arr: any[] = [];
      let cur = nextLineOffset;
      for (let i = 0; i < count; i++) {
        const elem = this.parseRespValue(buf, cur);
        if (!elem) return null;
        arr.push(elem.value);
        cur = elem.nextOffset;
      }
      return { value: arr, nextOffset: cur };
    }
    return null;
  }

  public sendCommand(args: Array<string | number>): Promise<any> {
    if (!this.connected || !this.socket || this.socket.destroyed) {
      return Promise.reject(new Error('Redis socket not connected'));
    }

    const parts: string[] = [`*${args.length}\r\n`];
    for (const arg of args) {
      const str = String(arg);
      const byteLen = Buffer.byteLength(str, 'utf8');
      parts.push(`$${byteLen}\r\n${str}\r\n`);
    }

    return new Promise((resolve, reject) => {
      this.pendingCallbacks.push({ resolve, reject });
      this.socket!.write(parts.join(''));
    });
  }

  public isConnected(): boolean {
    return this.connected && !!this.socket && !this.socket.destroyed;
  }

  public disconnect(): void {
    this.connected = false;
    if (this.socket) {
      try {
        this.socket.destroy();
      } catch {}
      this.socket = null;
    }
    this.failAllPending(new Error('Redis manually disconnected'));
  }
}

export class DistributedStore {
  private memory = new Map<string, MemoryEntry>();
  private lists = new Map<string, string[]>();
  private hashes = new Map<string, Map<string, string>>();
  private respClient: RespConnection | null = null;
  private redisUrl: string | undefined;
  private upstashRestUrl: string | undefined;
  private upstashRestToken: string | undefined;
  private simulatedDisconnect = false;
  private fallbackCount = 0;
  private lastPingMs = 0;

  constructor(redisUrl?: string) {
    this.redisUrl = redisUrl || process.env.REDIS_URL;
    this.upstashRestUrl = process.env.UPSTASH_REDIS_REST_URL?.trim() || undefined;
    this.upstashRestToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim() || undefined;
    if (this.redisUrl) {
      this.respClient = new RespConnection(this.redisUrl);
      this.respClient.connect().catch((err) => {
        console.warn(`[DistributedStore] Initial Redis connection failed, using resilient fallback: ${err.message}`);
      });
    }
  }

  public configureUpstashRest(url?: string, token?: string): void {
    this.upstashRestUrl = url?.trim() || undefined;
    this.upstashRestToken = token?.trim() || undefined;
  }

  public async configureRedisUrl(url?: string): Promise<boolean> {
    if (this.respClient) {
      this.respClient.disconnect();
      this.respClient = null;
    }
    this.redisUrl = url;
    this.simulatedDisconnect = false;
    if (!url) return false;

    this.respClient = new RespConnection(url);
    try {
      await this.respClient.connect(2000);
      return true;
    } catch {
      return false;
    }
  }

  public setSimulateDisconnect(disconnected: boolean): void {
    this.simulatedDisconnect = disconnected;
  }

  public getConnectionState(): RedisConnectionState {
    if (this.simulatedDisconnect) return 'disconnected';
    if (this.upstashRestUrl && this.upstashRestToken) return 'connected';
    if (this.respClient && this.respClient.isConnected()) return 'connected';
    if (this.redisUrl) return 'disconnected';
    return 'fallback_memory';
  }

  public isRedisActive(): boolean {
    return this.getConnectionState() === 'connected';
  }

  public async connect(url?: string): Promise<boolean> {
    return this.configureRedisUrl(url || this.redisUrl);
  }

  public async close(): Promise<void> {
    if (this.respClient) {
      this.respClient.disconnect();
      this.respClient = null;
    }
  }

  private async execRedis(args: Array<string | number>): Promise<{ ok: boolean; value?: any }> {
    if (this.simulatedDisconnect) {
      if (this.redisUrl || (this.upstashRestUrl && this.upstashRestToken)) {
        this.fallbackCount++;
      }
      return { ok: false };
    }

    if (this.upstashRestUrl && this.upstashRestToken) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 1500);
      try {
        const start = Date.now();
        const resp = await fetch(this.upstashRestUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.upstashRestToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(args),
          signal: controller.signal
        });
        if (!resp.ok) {
          this.fallbackCount++;
          return { ok: false };
        }
        const json: any = await resp.json();
        this.lastPingMs = Date.now() - start;
        return { ok: true, value: json?.result };
      } catch {
        this.fallbackCount++;
        return { ok: false };
      } finally {
        clearTimeout(timeoutId);
      }
    }

    if (!this.respClient) {
      return { ok: false };
    }
    if (!this.respClient.isConnected()) {
      try {
        await this.respClient.connect(800);
      } catch {
        this.fallbackCount++;
        return { ok: false };
      }
    }
    try {
      const start = Date.now();
      const value = await this.respClient.sendCommand(args);
      this.lastPingMs = Date.now() - start;
      return { ok: true, value };
    } catch {
      this.fallbackCount++;
      return { ok: false };
    }
  }

  private pruneExpiredMemoryKey(key: string): void {
    const entry = this.memory.get(key);
    if (entry && entry.expiresAt !== null && Date.now() >= entry.expiresAt) {
      this.memory.delete(key);
    }
  }

  public async get(key: string): Promise<string | null> {
    const r = await this.execRedis(['GET', key]);
    if (r.ok) return r.value ?? null;
    this.pruneExpiredMemoryKey(key);
    return this.memory.get(key)?.value ?? null;
  }

  public async set(key: string, value: string, ttlMs?: number): Promise<void> {
    const expiresAt = ttlMs && ttlMs > 0 ? Date.now() + ttlMs : null;
    this.memory.set(key, { value, expiresAt });
    if (ttlMs && ttlMs > 0) {
      await this.execRedis(['SET', key, value, 'PX', Math.ceil(ttlMs)]);
    } else {
      await this.execRedis(['SET', key, value]);
    }
  }

  public async setNx(key: string, value: string, ttlMs: number): Promise<boolean> {
    const r = await this.execRedis(['SET', key, value, 'PX', Math.ceil(ttlMs), 'NX']);
    if (r.ok) {
      return r.value === 'OK';
    }
    this.pruneExpiredMemoryKey(key);
    if (this.memory.has(key)) return false;
    this.memory.set(key, { value, expiresAt: Date.now() + ttlMs });
    return true;
  }

  public async del(key: string): Promise<void> {
    this.memory.delete(key);
    this.lists.delete(key);
    this.hashes.delete(key);
    await this.execRedis(['DEL', key]);
  }

  public async pttl(key: string): Promise<number> {
    const r = await this.execRedis(['PTTL', key]);
    if (r.ok && typeof r.value === 'number') {
      return r.value;
    }
    this.pruneExpiredMemoryKey(key);
    const entry = this.memory.get(key);
    if (!entry) return -2;
    if (entry.expiresAt === null) return -1;
    return Math.max(0, entry.expiresAt - Date.now());
  }

  public async incrWithTtl(key: string, windowMs: number): Promise<{ count: number; ttlRemainingMs: number }> {
    const now = Date.now();
    this.pruneExpiredMemoryKey(key);
    let mem = this.memory.get(key);
    if (!mem) {
      mem = { value: '1', expiresAt: now + windowMs };
      this.memory.set(key, mem);
    } else {
      mem.value = String((parseInt(mem.value, 10) || 0) + 1);
    }
    const localCount = parseInt(mem.value, 10);
    const localTtl = Math.max(1000, (mem.expiresAt || now + windowMs) - now);

    const rEval = await this.execRedis(['EVAL', ATOMIC_INCR_WITH_TTL_LUA, 1, key, Math.ceil(windowMs)]);
    if (rEval.ok && Array.isArray(rEval.value) && rEval.value.length >= 2) {
      const count = Number(rEval.value[0]);
      const pttl = Number(rEval.value[1]);
      if (Number.isFinite(count) && count > 0) {
        const ttlRemainingMs = Math.max(1000, Number.isFinite(pttl) && pttl > 0 ? pttl : localTtl);
        return { count, ttlRemainingMs };
      }
    }
    return { count: localCount, ttlRemainingMs: localTtl };
  }

  public async hset(hashKey: string, field: string, value: string): Promise<void> {
    let map = this.hashes.get(hashKey);
    if (!map) {
      map = new Map<string, string>();
      this.hashes.set(hashKey, map);
    }
    map.set(field, value);
    await this.execRedis(['HSET', hashKey, field, value]);
  }

  public async hget(hashKey: string, field: string): Promise<string | null> {
    const r = await this.execRedis(['HGET', hashKey, field]);
    if (r.ok && r.value !== undefined) return r.value;
    return this.hashes.get(hashKey)?.get(field) ?? null;
  }

  public async hdel(hashKey: string, field: string): Promise<void> {
    this.hashes.get(hashKey)?.delete(field);
    await this.execRedis(['HDEL', hashKey, field]);
  }

  public async hgetall(hashKey: string): Promise<Record<string, string>> {
    const r = await this.execRedis(['HGETALL', hashKey]);
    if (r.ok && Array.isArray(r.value)) {
      const out: Record<string, string> = {};
      for (let i = 0; i < r.value.length; i += 2) {
        out[String(r.value[i])] = String(r.value[i + 1] ?? '');
      }
      return out;
    }
    const map = this.hashes.get(hashKey);
    if (!map) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of map.entries()) {
      out[k] = v;
    }
    return out;
  }

  public async lpush(listKey: string, value: string, maxLen = 500): Promise<void> {
    let list = this.lists.get(listKey);
    if (!list) {
      list = [];
      this.lists.set(listKey, list);
    }
    list.unshift(value);
    if (list.length > maxLen) {
      list.length = maxLen;
    }
    await this.execRedis(['LPUSH', listKey, value]);
    if (maxLen > 0) {
      await this.execRedis(['LTRIM', listKey, 0, maxLen - 1]);
    }
  }

  public async lrange(listKey: string, start = 0, stop = 99): Promise<string[]> {
    const r = await this.execRedis(['LRANGE', listKey, start, stop]);
    if (r.ok && Array.isArray(r.value)) {
      return r.value.map(String);
    }
    const list = this.lists.get(listKey) || [];
    return list.slice(start, stop + 1);
  }

  public getDiagnostics() {
    return {
      state: this.getConnectionState(),
      redisConfigured: !!this.redisUrl,
      upstashRestConfigured: Boolean(this.upstashRestUrl && this.upstashRestToken),
      simulatedDisconnect: this.simulatedDisconnect,
      fallbackCount: this.fallbackCount,
      lastPingMs: this.lastPingMs,
      memoryKeysCount: this.memory.size,
      hashCollectionsCount: this.hashes.size
    };
  }
}

export const distributedStore = new DistributedStore();
