import { GoogleGenAI } from "@google/genai";
import { serverDb } from "../../serverDb";
import {
  aiQueue,
  aiCircuitBreaker,
  recordKeyQuotaCooldown,
  clearKeyCooldown,
  isKeyInCooldown,
  getShortestKeyCooldownRemainingMs,
  isRetryableAiError,
  computeBackoffMs,
  isAiEmergencyPaused,
  type AiPriority
} from "../../utils/aiQueue";
import type { ExternalProviderConfig } from "../types";

export interface AiTestSimulationConfig {
  enabled: boolean;
  latencyMs?: number;
  failProvider?: 'gemini' | 'nvidia' | 'groq' | 'all' | null;
  failStatus?: number;
  responseJson?: any;
  responseText?: string;
}

let aiTestSimulation: AiTestSimulationConfig | null = null;

export function setAiTestSimulation(config: AiTestSimulationConfig | null): void {
  aiTestSimulation = config;
}

export function getAiTestSimulation(): AiTestSimulationConfig | null {
  return aiTestSimulation;
}

let aiClient: any = null;

export function getGeminiClient(customKey?: string) {
  const apiConfig = serverDb.getApi();
  
  // Get database-backed keys to find an active non-cooling-down key
  let dbKey: string | null = null;
  try {
    const keys = serverDb.getGeminiKeys();
    const activeKeys = keys.filter(k => k.enabled && k.key && k.key.trim().length > 0);
    const nonCoolingPrimary = activeKeys.find(k => k.role === 'primary' && !isKeyInCooldown(k.id));
    const nonCoolingBackup = activeKeys.find(k => !isKeyInCooldown(k.id));
    const chosenKey = nonCoolingPrimary || nonCoolingBackup || activeKeys.find(k => k.role === 'primary') || activeKeys[0];
    if (chosenKey) {
      dbKey = chosenKey.key.trim();
    }
  } catch (dbErr) {
    console.error("Failed to read geminiKeys from serverDb:", dbErr);
  }

  const apiKey = customKey 
    || (apiConfig.useCustomKey ? apiConfig.geminiKey : null) 
    || dbKey 
    || process.env.GEMINI_API_KEY_PRIMARY
    || process.env.GEMINI_API_KEY;

  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured. Please register a key in the Secrets panel or modern Admin controls.");
  }
  // Reuse or rebuild if API Key changed
  if (!aiClient || aiClient.apiKey !== apiKey) {
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        }
      }
    });
    aiClient.apiKey = apiKey;
  }
  return aiClient;
}

// Timeout + Fallback GoogleGenAI caller for extra resilience (handles timeout, transient 5xx/429 retry, and 401 key fallback)
export async function generateWithTimeout<T>(promise: Promise<T>, timeoutMs = 45000, label = "AI request"): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const err: any = new Error(`${label} timed out after ${timeoutMs}ms`);
      err.status = 504;
      reject(err);
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    clearTimeout(timer!);
  }
}

export async function generateGeminiQueued(
  params: any,
  timeoutMs = 45000,
  label = "Gemini API",
  priority: AiPriority = "normal"
) {
  if (!aiCircuitBreaker.canAttempt('gemini')) {
    throw new Error("Gemini service temporarily paused by circuit breaker after repeated failures. Please retry shortly.");
  }
  return aiQueue.enqueue(async () => {
    try {
      if (aiTestSimulation?.enabled) {
        if (aiTestSimulation.latencyMs) {
          await new Promise(resolve => setTimeout(resolve, aiTestSimulation!.latencyMs));
        }
        if (aiTestSimulation.failProvider === 'gemini' || aiTestSimulation.failProvider === 'all') {
          const simErr: any = new Error(`Simulated Gemini HTTP ${aiTestSimulation.failStatus || 503}`);
          simErr.status = aiTestSimulation.failStatus || 503;
          throw simErr;
        }
        aiCircuitBreaker.recordSuccess('gemini');
        return { text: aiTestSimulation.responseText || JSON.stringify(aiTestSimulation.responseJson || { ok: true }) };
      }
      const gemini = getGeminiClient();
      const result = await generateWithTimeout(gemini.models.generateContent(params), timeoutMs, label);
      aiCircuitBreaker.recordSuccess('gemini');
      return result;
    } catch (err: any) {
      const msg = String(err?.message || err || "");
      const isAuthIssue = msg.includes("401") || msg.includes("UNAUTHENTICATED") || msg.includes("API key");
      if (!isAuthIssue) {
        aiCircuitBreaker.recordFailure('gemini');
      }
      throw err;
    }
  }, { priority, label, provider: 'gemini' });
}

export async function generateContentWithFallback(params: any, timeoutMs = 45000) {
  try {
    return await aiQueue.enqueueWithRetry(
      async () => {
        if (!aiCircuitBreaker.canAttempt('gemini')) {
          const circuitErr: any = new Error("Gemini service temporarily paused by circuit breaker after repeated failures. Please retry shortly.");
          circuitErr.status = 503;
          circuitErr.code = "GEMINI_CIRCUIT_OPEN";
          throw circuitErr;
        }
        try {
          if (aiTestSimulation?.enabled) {
            if (aiTestSimulation.latencyMs) {
              await new Promise(resolve => setTimeout(resolve, aiTestSimulation!.latencyMs));
            }
            if (aiTestSimulation.failProvider === 'gemini' || aiTestSimulation.failProvider === 'all') {
              const simErr: any = new Error(`Simulated Gemini HTTP ${aiTestSimulation.failStatus || 503}`);
              simErr.status = aiTestSimulation.failStatus || 503;
              throw simErr;
            }
            aiCircuitBreaker.recordSuccess('gemini');
            return { text: aiTestSimulation.responseText || JSON.stringify(aiTestSimulation.responseJson || { ok: true }) };
          }
          const gemini = getGeminiClient();
          const result = await generateWithTimeout(gemini.models.generateContent(params), timeoutMs, "Gemini API");
          aiCircuitBreaker.recordSuccess('gemini');
          return result;
        } catch (err: any) {
          const msg = String(err?.message || err || "");
          const isAuthIssue = msg.includes("401") || msg.includes("UNAUTHENTICATED") || msg.includes("API key");
          if (!isAuthIssue) {
            aiCircuitBreaker.recordFailure('gemini');
          }
          throw err;
        }
      },
      {
        priority: "normal",
        label: "Gemini API",
        provider: "gemini",
        maxRetries: 2,
        baseDelayMs: 600,
        maxDelayMs: 3000,
        shouldRetry: (err) => {
          const msg = String(err?.message || err || "");
          if (err?.code === "GEMINI_CIRCUIT_OPEN" || err?.code === "AI_EMERGENCY_PAUSED" || err?.code === "AI_QUEUE_FULL") return false;
          if (msg.includes("401") || msg.includes("UNAUTHENTICATED") || msg.includes("API key")) return false;
          return isRetryableAiError(err);
        }
      }
    );
  } catch (error: any) {
    if (error?.code === "AI_EMERGENCY_PAUSED" || error?.code === "AI_QUEUE_FULL") {
      throw error;
    }
    const errorStr = String(error?.message || error || "");
    const isUnauthenticated = errorStr.includes("401") ||
                              errorStr.includes("UNAUTHENTICATED") ||
                              errorStr.includes("authentication credentials") ||
                              errorStr.includes("API key") ||
                              errorStr.includes("invalid key");

    if (isUnauthenticated && process.env.GEMINI_API_KEY) {
      console.warn("Gemini Custom API Key failed with Auth error. Silently falling back to platform standard credentials...", errorStr);
      if (!aiCircuitBreaker.canAttempt('gemini')) {
        throw error;
      }
      return await aiQueue.enqueue(async () => {
        try {
          const fallbackClient = getGeminiClient(process.env.GEMINI_API_KEY);
          const result = await generateWithTimeout(fallbackClient.models.generateContent(params), timeoutMs, "Gemini fallback API");
          aiCircuitBreaker.recordSuccess('gemini');
          return result;
        } catch (fbErr) {
          aiCircuitBreaker.recordFailure('gemini');
          throw fbErr;
        }
      }, { priority: "normal", label: "Gemini fallback API", provider: "gemini" });
    }
    throw error;
  }
}

export function classifyGeminiCallError(err: any) {
  const errStr = String(err?.message || err || "").toLowerCase();
  const status = err?.status || err?.statusCode || err?.response?.status || 0;
  const isQuota = status === 429 ||
                  errStr.includes("429") ||
                  errStr.includes("quota") ||
                  errStr.includes("rate limit") ||
                  errStr.includes("exhausted");
  const isOverload = status === 503 ||
                     status === 500 ||
                     status === 502 ||
                     status === 504 ||
                     errStr.includes("503") ||
                     errStr.includes("500") ||
                     errStr.includes("502") ||
                     errStr.includes("504") ||
                     errStr.includes("overload") ||
                     errStr.includes("unavailable") ||
                     errStr.includes("high demand") ||
                     errStr.includes("busy") ||
                     errStr.includes("model is currently experiencing high demand");
  const isTimeout = errStr.includes("timed out") || errStr.includes("timeout") || errStr.includes("etimedout");
  const isAuthOrUnsupported = status === 400 || status === 401 || status === 403 || status === 404 ||
                              errStr.includes("400") || errStr.includes("401") || errStr.includes("403") || errStr.includes("404") ||
                              errStr.includes("unauthenticated") || errStr.includes("permission") ||
                              errStr.includes("not found") || errStr.includes("unsupported") ||
                              errStr.includes("invalid model") || errStr.includes("not supported");
  return { isQuota, isOverload: isOverload || isTimeout, isAuthOrUnsupported, status };
}

export async function generateContentWithFallbackAndRotation(params: {
  model?: string;
  contents: string;
  timeoutMs?: number;
  priority?: AiPriority;
  bypassCircuit?: boolean;
}) {
  if (isAiEmergencyPaused().paused) {
    const pauseErr: any = new Error(isAiEmergencyPaused().reason || "AI generation is temporarily paused for maintenance. Please retry shortly.");
    pauseErr.status = 503;
    pauseErr.code = "AI_EMERGENCY_PAUSED";
    pauseErr.retryAfterSeconds = 30;
    throw pauseErr;
  }

  if (!params.bypassCircuit && !aiCircuitBreaker.canAttempt('gemini')) {
    const circuitErr: any = new Error("Gemini circuit breaker is temporarily open; routing to fallback provider.");
    circuitErr.status = 503;
    circuitErr.code = "GEMINI_CIRCUIT_OPEN";
    throw circuitErr;
  }

  let circuitOutcomeRecorded = false;
  try {
    const keys = serverDb.getGeminiKeys();
    const activeKeys = keys.filter(k => k.enabled && k.key && k.key.trim().length > 0);

    if (activeKeys.length === 0 && !aiTestSimulation?.enabled) {
      console.error("GEMINI_ALL_KEYS_FAILED - No active keys found");
      throw new Error("No active Gemini API keys are configured in the system.");
    }

    // Sort: keys NOT in quota cooldown first, then healthy keys, then primary, then lowest error count
    const orderedKeys = activeKeys.length > 0
      ? [...activeKeys].sort((a, b) => {
          const aCooling = isKeyInCooldown(a.id);
          const bCooling = isKeyInCooldown(b.id);
          if (!aCooling && bCooling) return -1;
          if (aCooling && !bCooling) return 1;
          if (a.health === 'healthy' && b.health !== 'healthy') return -1;
          if (a.health !== 'healthy' && b.health === 'healthy') return 1;
          if (a.role === 'primary' && b.role !== 'primary') return -1;
          if (a.role !== 'primary' && b.role === 'primary') return 1;
          return (a.errorCount || 0) - (b.errorCount || 0);
        })
      : [{ id: 'sim-key', name: 'SimulatedKey', key: 'sim', role: 'primary' as const, enabled: true, health: 'healthy' as const, requestCount: 0, errorCount: 0 }];

    const minCooldownMs = getShortestKeyCooldownRemainingMs(orderedKeys.map(k => k.id));
    if (minCooldownMs > 2500) {
      const cooldownErr: any = new Error(`All Gemini keys are currently in quota cooldown (${Math.ceil(minCooldownMs / 1000)}s remaining); routing to fallback provider.`);
      cooldownErr.status = 429;
      cooldownErr.code = "GEMINI_ALL_KEYS_COOLING_DOWN";
      throw cooldownErr;
    } else if (minCooldownMs > 0) {
      await new Promise(resolve => setTimeout(resolve, minCooldownMs + 50));
    }

    const prohibitedModels = ['gemini-1.5-flash', 'gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-1.5-pro', 'gemini-2.0-pro', 'gemini-3.8-flash'];
    const validDefaults = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'];
    const candidateModels: string[] = [];

    if (params.model && !prohibitedModels.includes(params.model)) {
      candidateModels.push(params.model);
    }
    for (const m of validDefaults) {
      if (!candidateModels.includes(m)) {
        candidateModels.push(m);
      }
    }

    let lastError: any = null;
    let transientFailures = 0;

    for (const modelToUse of candidateModels) {
      const maxAttempts = Math.min(3, orderedKeys.length);

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const keyConfig = orderedKeys[(attempt - 1) % orderedKeys.length];
        const keyIndexInDb = keys.findIndex(k => k.id === keyConfig.id);
        const apiKeyValue = keyConfig.key.trim();

        if (attempt > 1) {
          const delayMs = computeBackoffMs(attempt, 500, 3500);
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }

        const paramsToUse = { model: modelToUse, contents: params.contents };

        const client = new GoogleGenAI({
          apiKey: apiKeyValue,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build'
            }
          }
        });

        try {
          if (keyIndexInDb !== -1) {
            keys[keyIndexInDb].requestCount++;
            keys[keyIndexInDb].lastUsedAt = new Date().toISOString();
            // Do not call serverDb.setGeminiKeys(keys) on every AI call to prevent full DB JSON serialization & Supabase upsert storms
          }

          const effectiveTimeout = params.timeoutMs || 60000;
          const response: any = await aiQueue.enqueue(
            async () => {
              if (aiTestSimulation?.enabled) {
                if (aiTestSimulation.latencyMs) {
                  await new Promise(resolve => setTimeout(resolve, aiTestSimulation!.latencyMs));
                }
                if (aiTestSimulation.failProvider === 'gemini' || aiTestSimulation.failProvider === 'all') {
                  const simErr: any = new Error(`Simulated Gemini HTTP ${aiTestSimulation.failStatus || 503}`);
                  simErr.status = aiTestSimulation.failStatus || 503;
                  throw simErr;
                }
                return { text: aiTestSimulation.responseText || JSON.stringify(aiTestSimulation.responseJson || { ok: true }) };
              }
              return generateWithTimeout(
                client.models.generateContent(paramsToUse),
                effectiveTimeout,
                `Gemini(${modelToUse})`
              );
            },
            { priority: params.priority || 'normal', label: `gemini:${modelToUse}`, provider: 'gemini' }
          );

          clearKeyCooldown(keyConfig.id);
          aiCircuitBreaker.recordSuccess('gemini');
          circuitOutcomeRecorded = true;
          if (keyIndexInDb !== -1) {
            keys[keyIndexInDb].health = 'healthy';
          }

          return response;
        } catch (err: any) {
          if (err?.code === 'AI_EMERGENCY_PAUSED' || err?.code === 'AI_QUEUE_FULL' || err?.code === 'PROVIDER_RPM_SATURATED') {
            circuitOutcomeRecorded = true;
            throw err;
          }
          lastError = err;
          const errInfo = classifyGeminiCallError(err);
          const statusReport = errInfo.status ? `HTTP ${errInfo.status}` : "Network/Timeout error";
          console.warn(`[Gemini Fallback] Model: ${modelToUse}, Attempt: ${attempt}/${maxAttempts}, Status: ${statusReport}, Reason: ${err?.message || err}`);

          if (errInfo.isQuota) {
            transientFailures++;
            const cooldownMs = recordKeyQuotaCooldown(keyConfig.id);
            console.warn(`[Gemini Cooldown] Key "${keyConfig.name}" placed in ${Math.round(cooldownMs / 1000)}s cooldown after 429.`);
          } else if (errInfo.isOverload) {
            transientFailures++;
          }

          if (keyIndexInDb !== -1) {
            keys[keyIndexInDb].errorCount++;
            if (errInfo.isQuota) {
              keys[keyIndexInDb].health = 'quota_exceeded';
            } else if (errInfo.isAuthOrUnsupported) {
              keys[keyIndexInDb].health = 'error';
            }
          }

          if (errInfo.isAuthOrUnsupported) {
            break;
          }

          if (errInfo.isOverload && attempt >= maxAttempts) {
            break;
          }
        }
      }
    }

    if (transientFailures > 0) {
      aiCircuitBreaker.recordFailure('gemini');
      circuitOutcomeRecorded = true;
    }
    const errorObj = new Error("AI service is temporarily busy or unavailable across all model versions. Please retry shortly.");
    (errorObj as any).status = 503;
    (errorObj as any).code = "GEMINI_TEMPORARILY_UNAVAILABLE";
    throw lastError || errorObj;
  } finally {
    if (!params.bypassCircuit && !circuitOutcomeRecorded) {
      aiCircuitBreaker.recordFailure('gemini');
    }
  }
}


export async function invokeExternalProviderCompletion(opts: {
  provider: ExternalProviderConfig;
  model: string;
  prompt?: string;
  messages?: Array<{ role: string; content: string }>;
  timeoutMs: number;
  maxTokens: number;
  temperature?: number;
  priority?: AiPriority;
}): Promise<string> {
  const { provider, model, prompt, messages, timeoutMs, maxTokens, temperature = 0.3, priority = 'normal' } = opts;
  const payloadMessages = messages && messages.length > 0
    ? messages
    : [{ role: "user", content: prompt || "" }];

  try {
    return await aiQueue.enqueueWithRetry(
      async () => {
        if (aiTestSimulation?.enabled) {
          if (aiTestSimulation.latencyMs) {
            await new Promise(resolve => setTimeout(resolve, aiTestSimulation!.latencyMs));
          }
          if (aiTestSimulation.failProvider === provider.providerKey || aiTestSimulation.failProvider === 'all') {
            const simErr: any = new Error(`Simulated ${provider.name} HTTP ${aiTestSimulation.failStatus || 503}`);
            simErr.status = aiTestSimulation.failStatus || 503;
            throw simErr;
          }
          aiCircuitBreaker.recordSuccess(provider.providerKey);
          return aiTestSimulation.responseText || JSON.stringify(aiTestSimulation.responseJson || { ok: true, simulatedProvider: provider.name });
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const resApi = await fetch(provider.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${provider.apiKey}`
            },
            body: JSON.stringify({
              model,
              messages: payloadMessages,
              temperature,
              max_tokens: maxTokens
            }),
            signal: controller.signal
          });
          if (!resApi.ok) {
            const errText = await resApi.text();
            const err: any = new Error(`HTTP ${resApi.status}: ${errText}`);
            err.status = resApi.status;
            throw err;
          }
          const data = await resApi.json();
          const rawText = data?.choices?.[0]?.message?.content;
          if (!rawText) {
            throw new Error("Empty content returned from choices");
          }
          aiCircuitBreaker.recordSuccess(provider.providerKey);
          return rawText;
        } finally {
          clearTimeout(timeoutId);
        }
      },
      {
        priority,
        label: `${provider.providerKey}:${model}`,
        provider: provider.providerKey,
        estimatedTokens: Math.min(maxTokens, 2500),
        maxRetries: 2,
        baseDelayMs: 450,
        maxDelayMs: 2500,
        shouldRetry: (err) => {
          if (err?.code === 'AI_EMERGENCY_PAUSED' || err?.code === 'AI_QUEUE_FULL') return false;
          return isRetryableAiError(err);
        },
        onRetry: (err, attempt, delayMs) => {
          console.warn(`[AI_RETRY_QUEUE] ${provider.name} (${model}) attempt ${attempt} failed (${err?.message || err}); retrying in ${delayMs}ms...`);
        }
      }
    );
  } catch (err: any) {
    if (err?.code === 'AI_EMERGENCY_PAUSED' || err?.code === 'AI_QUEUE_FULL') {
      throw err;
    }
    const status = err?.status || err?.statusCode || 0;
    if (status === 0 || status === 429 || status >= 500 || isRetryableAiError(err)) {
      aiCircuitBreaker.recordFailure(provider.providerKey);
    }
    throw err;
  }
}

export async function generateContentWithAllFallbacks(params: { model?: string; contents: string; priority?: AiPriority }) {
  if (isAiEmergencyPaused().paused) {
    const pauseErr: any = new Error(isAiEmergencyPaused().reason || "AI generation is temporarily paused for maintenance. Please retry shortly.");
    pauseErr.status = 503;
    pauseErr.code = "AI_EMERGENCY_PAUSED";
    pauseErr.retryAfterSeconds = 30;
    throw pauseErr;
  }

  // Step 1: Attempt Gemini with queue + key cooldown + circuit breaker
  try {
    const geminiModel = params.model || "gemini-3.5-flash-lite";
    const geminiRes = await generateContentWithFallbackAndRotation({
      model: geminiModel,
      contents: params.contents,
      priority: params.priority
    });
    if (geminiRes && geminiRes.text) {
      return { text: geminiRes.text, provider: "Gemini" };
    }
  } catch (geminiErr: any) {
    if (geminiErr?.code === "AI_EMERGENCY_PAUSED" || geminiErr?.code === "AI_QUEUE_FULL") {
      throw geminiErr;
    }
    console.warn("[Gemini Fallback Exhausted] Gemini failed, advancing seamlessly to fallback cascade:", geminiErr?.message || geminiErr);
  }

  // Step 2: Fallback cascade: NVIDIA NIM -> Groq
  const externalProviders: ExternalProviderConfig[] = [
    {
      providerKey: "nvidia",
      name: "NVIDIA",
      apiKey: process.env.NVIDIA_API_KEY || (aiTestSimulation?.enabled ? "sim-nvidia" : undefined),
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      models: [
        "meta/llama-3.3-70b-instruct",
        "meta/llama-3.2-11b-vision-instruct",
        "poolside/laguna-xs-2.1"
      ]
    },
    {
      providerKey: "groq",
      name: "Groq",
      apiKey: process.env.GROQ_API_KEY || (aiTestSimulation?.enabled ? "sim-groq" : undefined),
      url: "https://api.groq.com/openai/v1/chat/completions",
      models: [
        "llama-3.3-70b-versatile",
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b"
      ]
    }
  ];

  for (const provider of externalProviders) {
    if (!provider.apiKey || !provider.apiKey.trim()) {
      continue;
    }
    if (!aiCircuitBreaker.canAttempt(provider.providerKey)) {
      continue;
    }

    for (const model of provider.models) {
      try {
        const timeoutMs = provider.name === "NVIDIA" ? 15000 : 20000;
        const rawText = await invokeExternalProviderCompletion({
          provider,
          model,
          prompt: params.contents,
          timeoutMs,
          maxTokens: 4096,
          priority: params.priority
        });
        if (rawText && rawText.trim().length > 50) {
          return { text: rawText, provider: provider.name };
        }
      } catch (err: any) {
        if (err?.code === "AI_EMERGENCY_PAUSED" || err?.code === "AI_QUEUE_FULL") {
          throw err;
        }
        console.warn(`[PROVIDER_FAILED] ${provider.name} (${model}):`, err.message || err);
      }
    }
  }

  console.error("AI_ALL_PROVIDERS_FAILED");
  const failureErr = new Error("AI servers are busy right now across all available providers. Please try again in a few minutes.");
  (failureErr as any).status = 503;
  (failureErr as any).code = "AI_ALL_PROVIDERS_FAILED";
  throw failureErr;
}

export function tryRepairAndParseJSON(rawText: string) {
  let cleaned = rawText.trim();
  
  // 1. Remove markdown code block markers
  cleaned = cleaned.replace(/```json/gi, "").replace(/```/g, "").trim();
  
  // 2. Try normal parsing
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    console.log("[JSON_REPAIR_ATTEMPT] Failed initial parse, trying repair.");
  }

  // Simple repair 1: Find first '{' or '[' and last '}' or ']'
  try {
    const firstBrace = cleaned.indexOf('{');
    const firstBracket = cleaned.indexOf('[');
    let startIdx = -1;
    let endIdx = -1;

    if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
      startIdx = firstBracket;
      endIdx = cleaned.lastIndexOf(']');
    } else if (firstBrace !== -1) {
      startIdx = firstBrace;
      endIdx = cleaned.lastIndexOf('}');
    }

    if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
      const candidate = cleaned.slice(startIdx, endIdx + 1);
      return JSON.parse(candidate);
    }
  } catch (repairErr) {
    console.log("[JSON_REPAIR_FAILED] Simple repair attempt 1 failed:", repairErr);
  }

  // Simple repair 2: Fix trailing commas or missing closing brackets/braces
  try {
    let fixed = cleaned;
    fixed = fixed.replace(/,\s*([\]}])/g, '$1'); // removes trailing commas before ] or }
    
    const openBrackets = (fixed.match(/\[/g) || []).length;
    const closeBrackets = (fixed.match(/\]/g) || []).length;
    const openBraces = (fixed.match(/\{/g) || []).length;
    const closeBraces = (fixed.match(/\}/g) || []).length;

    if (openBrackets > closeBrackets) {
      fixed += ']'.repeat(openBrackets - closeBrackets);
    }
    if (openBraces > closeBraces) {
      fixed += '}'.repeat(openBraces - closeBraces);
    }

    return JSON.parse(fixed);
  } catch (repairErr2) {
    console.log("[JSON_REPAIR_FAILED] Simple repair attempt 2 failed:", repairErr2);
  }

  throw new Error("JSON could not be repaired or parsed.");
}

export function extractQuestionsArray(data: any): any[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === 'object') {
    if (Array.isArray(data.questions)) return data.questions;
    if (Array.isArray(data.quiz)) return data.quiz;
    if (Array.isArray(data.mcqs)) return data.mcqs;
    if (Array.isArray(data.items)) return data.items;
    if (Array.isArray(data.data)) return data.data;
    for (const key of Object.keys(data)) {
      if (Array.isArray(data[key]) && data[key].length > 0 && typeof data[key][0] === 'object') {
        return data[key];
      }
    }
  }
  return [];
}

export async function generateWithProviderFallback(params: {
  feature: "quiz" | "flashcard" | "mindmap" | "learn_course";
  prompt: string;
}) {
  if (isAiEmergencyPaused().paused) {
    const pauseErr: any = new Error(isAiEmergencyPaused().reason || "AI generation is temporarily paused for maintenance. Please retry shortly.");
    pauseErr.status = 503;
    pauseErr.code = "AI_EMERGENCY_PAUSED";
    pauseErr.retryAfterSeconds = 30;
    throw pauseErr;
  }

  if (params.feature === "quiz") {
    console.log("QUIZ_AI_FALLBACK_STARTED");
  } else if (params.feature === "flashcard") {
    console.log("FLASHCARD_AI_FALLBACK_STARTED");
  } else if (params.feature === "mindmap") {
    console.log("MINDMAP_AI_FALLBACK_STARTED");
  } else if (params.feature === "learn_course") {
    console.log("LEARN_COURSE_AI_FALLBACK_STARTED");
  }

  const providers: ExternalProviderConfig[] = [
    {
      providerKey: "nvidia",
      name: "NVIDIA",
      apiKey: process.env.NVIDIA_API_KEY || (aiTestSimulation?.enabled ? "sim-nvidia" : undefined),
      url: "https://integrate.api.nvidia.com/v1/chat/completions",
      models: [
        "meta/llama-3.2-11b-vision-instruct",
        "poolside/laguna-xs-2.1"
      ]
    },
    {
      providerKey: "groq",
      name: "Groq",
      apiKey: process.env.GROQ_API_KEY || (aiTestSimulation?.enabled ? "sim-groq" : undefined),
      url: "https://api.groq.com/openai/v1/chat/completions",
      models: [
        "qwen/qwen3.8-27b",
        "openai/gpt-oss-120b",
        "openai/gpt-oss-20b",
        "allam-2-7b"
      ]
    }
  ];

  let parsedJsonResult: any = null;
  let successProviderName: string | null = null;

  // Step 1: Ultra-Fast Primary Generation via Gemini 3.5 Lite (queued + circuit-protected)
  try {
    const fastModel = "gemini-3.5-flash-lite";
    console.log("PROVIDER_SELECTED", "Gemini", fastModel);
    const response = await generateContentWithFallbackAndRotation({
      model: fastModel,
      contents: params.prompt,
      timeoutMs: params.feature === "learn_course" ? 60000 : 30000
    });
    const rawText = response.text || "";
    parsedJsonResult = tryRepairAndParseJSON(rawText);
    if (parsedJsonResult) {
      successProviderName = "Gemini";
    }
  } catch (geminiErr: any) {
    if (geminiErr?.code === "AI_EMERGENCY_PAUSED" || geminiErr?.code === "AI_QUEUE_FULL") {
      throw geminiErr;
    }
    console.warn(`[Gemini Fast Engine] Primary generation attempt failed for ${params.feature}, advancing to secondary fallback:`, geminiErr?.message || geminiErr);
  }

  // Step 2: Fallback to External Providers (NVIDIA NIM -> Groq) ONLY IF Gemini failed and keys exist
  if (!parsedJsonResult) {
    for (const provider of providers) {
      if (!provider.apiKey || !provider.apiKey.trim()) {
        continue;
      }
      if (!aiCircuitBreaker.canAttempt(provider.providerKey)) {
        console.log("CIRCUIT_OPEN_SKIPPED", provider.name);
        continue;
      }

      let providerSucceeded = false;

      for (const model of provider.models) {
        console.log("PROVIDER_SELECTED", provider.name, model);
        try {
          const timeoutMs = params.feature === "learn_course" ? 30000 : 12000;
          const maxTokens = (params.feature === "learn_course" || params.feature === "flashcard" || params.feature === "quiz" || params.feature === "mindmap") ? 8192 : 4096;
          const rawText = await invokeExternalProviderCompletion({
            provider,
            model,
            prompt: params.prompt,
            timeoutMs,
            maxTokens
          });

          try {
            parsedJsonResult = tryRepairAndParseJSON(rawText);
            providerSucceeded = true;
            successProviderName = provider.name;
            break;
          } catch (repairErr: any) {
            console.log("PROVIDER_FAILED", provider.name, `JSON Parsing failed: ${repairErr.message}`);
            throw repairErr;
          }
        } catch (err: any) {
          if (err?.code === "AI_EMERGENCY_PAUSED" || err?.code === "AI_QUEUE_FULL") {
            throw err;
          }
          console.log("PROVIDER_FAILED", provider.name, err.message || err);
        }
      }

      if (providerSucceeded && parsedJsonResult) {
        break;
      }
    }
  }

  // Step 3: Emergency Backup via Gemini 3.1 Flash Lite (bypass circuit so single recovery probe can run)
  if (!parsedJsonResult) {
    console.log("EMERGENCY_GEMINI_USED");
    const emergencyModel = "gemini-3.1-flash-lite";
    console.log("PROVIDER_SELECTED", "Gemini", emergencyModel);
    try {
      const response = await generateContentWithFallbackAndRotation({
        model: emergencyModel,
        contents: params.prompt,
        timeoutMs: params.feature === "learn_course" ? 60000 : 30000,
        bypassCircuit: true
      });
      const rawText = response.text || "";
      parsedJsonResult = tryRepairAndParseJSON(rawText);
      if (parsedJsonResult) {
        successProviderName = "Gemini";
      }
    } catch (err: any) {
      console.log("PROVIDER_FAILED", "Gemini", err.message || err);
    }
  }

  if (parsedJsonResult) {
    return {
      provider: successProviderName,
      data: parsedJsonResult
    };
  } else {
    console.log("AI_ALL_PROVIDERS_FAILED");
    throw new Error("AI servers are busy right now. Please try again in a few minutes.");
  }
}

// Memory Promise map for active lock reconnects
export const activePromises = new Map<string, Promise<any>>();
export const activeFlashcardGenerations = new Set<string>();
