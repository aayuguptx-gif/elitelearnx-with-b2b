// ============================================================================
// BIOMETRIC FACE VERIFICATION, ACTIVE LIVENESS & ANTI-SPOOFING ENGINE
// Uses Gemini Vision multimodal inspection + single-use HMAC liveness challenges
// to block: (1) old/replayed codes, (2) proxy/other people, (3) photos/screens.
// ============================================================================

import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { serverDb } from '../serverDb';
import {
  generateWithTimeout,
  getAiTestSimulation,
  generateGeminiQueued
} from '../server/services/aiProviders';
import {
  isKeyInCooldown,
  recordKeyQuotaCooldown,
  clearKeyCooldown,
  isRetryableAiError
} from './aiQueue';

export interface LivenessChallengeDefinition {
  id: string;
  instruction: string;
}

export const LIVENESS_CHALLENGES: LivenessChallengeDefinition[] = [
  {
    id: 'show_two_fingers',
    instruction: 'Hold up 2 fingers (Peace / Victory sign) clearly next to your face'
  },
  {
    id: 'show_three_fingers',
    instruction: 'Hold up 3 fingers clearly next to your face'
  },
  {
    id: 'show_thumbs_up',
    instruction: 'Show a Thumbs Up clearly next to your face'
  },
  {
    id: 'show_open_palm',
    instruction: 'Show your open palm (5 fingers spread) clearly next to your face'
  },
  {
    id: 'turn_head_left',
    instruction: 'Turn your head clearly to your LEFT'
  },
  {
    id: 'turn_head_right',
    instruction: 'Turn your head clearly to your RIGHT'
  }
];

export interface LivenessChallengePayload {
  challengeId: string;
  sessionId: string;
  instituteId: string;
  studentId: string;
  actionId: string;
  instruction: string;
  expiresAt: number;
}

export interface ParsedBase64Image {
  mimeType: string;
  data: string;
  byteLength: number;
}

export interface FaceMatchResult {
  verified: boolean;
  confidenceScore: number;
  spoofDetected?: boolean;
  reason?: string;
}

const CHALLENGE_TTL_MS = 60_000;
const MIN_IMAGE_BYTES = 1500;
const MAX_IMAGE_BYTES = 3_000_000;
const consumedChallenges = new Map<string, number>();

function pruneConsumedChallenges(nowMs: number = Date.now()) {
  if (consumedChallenges.size < 200) return;
  for (const [cid, exp] of consumedChallenges.entries()) {
    if (exp < nowMs) {
      consumedChallenges.delete(cid);
    }
  }
}

export function isChallengeConsumed(challengeId: string): boolean {
  const exp = consumedChallenges.get(challengeId);
  if (exp === undefined) return false;
  if (exp < Date.now()) {
    consumedChallenges.delete(challengeId);
    return false;
  }
  return true;
}

export function markChallengeConsumed(challengeId: string, expiresAt?: number): void {
  const nowMs = Date.now();
  pruneConsumedChallenges(nowMs);
  consumedChallenges.set(challengeId, Math.max(expiresAt || 0, nowMs + CHALLENGE_TTL_MS * 2));
}

export function computeRollingQrToken(sessionId: string, secretToken: string, windowIndex: number): string {
  return crypto
    .createHmac('sha256', secretToken)
    .update(`${sessionId}:${windowIndex}`)
    .digest('hex')
    .slice(0, 16);
}

export function computeRollingPasscode(sessionId: string, secretToken: string, windowIndex: number): string {
  return crypto
    .createHmac('sha256', secretToken)
    .update(`passcode:${sessionId}:${windowIndex}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
}

/**
 * Strictly validates ONLY the active currentWindow (no previous/future window grace),
 * ensuring expired/old QR codes and passcodes are rejected immediately upon rotation.
 */
export function verifyStrictLiveSessionCode(
  session: {
    id: string;
    secretToken: string;
    qrRotationIntervalSeconds?: number;
    status?: string;
    expiresAt?: string;
  },
  token?: string,
  passcode?: string,
  nowMs: number = Date.now()
): { valid: boolean; windowIndex: number; error?: string } {
  if (session.status !== 'active') {
    return { valid: false, windowIndex: 0, error: 'This attendance session has already ended.' };
  }
  if (session.expiresAt && new Date(session.expiresAt).getTime() < nowMs) {
    return { valid: false, windowIndex: 0, error: 'This attendance session has expired.' };
  }

  const rotationSec = Math.max(15, Math.min(120, Number(session.qrRotationIntervalSeconds || 60)));
  const currentWindow = Math.floor(nowMs / (rotationSec * 1000));

  if (token && String(token).trim().length > 0) {
    const expectedToken = computeRollingQrToken(session.id, session.secretToken, currentWindow);
    const provided = String(token).trim();
    if (provided !== expectedToken) {
      return {
        valid: false,
        windowIndex: currentWindow,
        error: 'Invalid or Expired QR Code! Old QR codes are strictly rejected — scan the current live screen QR.'
      };
    }
    return { valid: true, windowIndex: currentWindow };
  }

  if (passcode && String(passcode).trim().length > 0) {
    const expectedPass = computeRollingPasscode(session.id, session.secretToken, currentWindow);
    const cleanPass = String(passcode).replace(/[\s-]/g, '').toUpperCase();
    if (cleanPass !== expectedPass) {
      return {
        valid: false,
        windowIndex: currentWindow,
        error: 'Invalid or Expired Session Code! Old codes are strictly rejected — enter the current live code.'
      };
    }
    return { valid: true, windowIndex: currentWindow };
  }

  return { valid: false, windowIndex: currentWindow, error: 'Live QR token or 6-character code is required.' };
}

export function pickRandomLivenessChallenge(): LivenessChallengeDefinition {
  const idx = crypto.randomInt(0, LIVENESS_CHALLENGES.length);
  return LIVENESS_CHALLENGES[idx];
}

export function signLivenessChallenge(params: {
  sessionId: string;
  instituteId: string;
  studentId: string;
  secretToken: string;
  challenge: LivenessChallengeDefinition;
  ttlMs?: number;
}): { token: string; payload: LivenessChallengePayload } {
  const payload: LivenessChallengePayload = {
    challengeId: crypto.randomBytes(12).toString('hex'),
    sessionId: params.sessionId,
    instituteId: params.instituteId,
    studentId: params.studentId,
    actionId: params.challenge.id,
    instruction: params.challenge.instruction,
    expiresAt: Date.now() + (params.ttlMs || CHALLENGE_TTL_MS)
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', params.secretToken)
    .update(encoded)
    .digest('base64url');
  return { token: `${encoded}.${sig}`, payload };
}

export function verifyLivenessChallengeToken(params: {
  token: string;
  secretToken: string;
  expectedSessionId: string;
  expectedInstituteId: string;
  expectedStudentId: string;
}): { valid: boolean; payload?: LivenessChallengePayload; error?: string } {
  if (!params.token || typeof params.token !== 'string' || !params.token.includes('.')) {
    return { valid: false, error: 'Invalid liveness challenge token. Please scan the live QR/code again.' };
  }
  const [encoded, sig] = params.token.split('.');
  if (!encoded || !sig) {
    return { valid: false, error: 'Malformed liveness challenge token.' };
  }
  const expectedSig = crypto
    .createHmac('sha256', params.secretToken)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, error: 'Challenge signature mismatch. Please rescan the live QR/code.' };
  }

  let payload: LivenessChallengePayload;
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8'));
  } catch {
    return { valid: false, error: 'Corrupt challenge token.' };
  }

  if (
    payload.sessionId !== params.expectedSessionId ||
    payload.instituteId !== params.expectedInstituteId ||
    payload.studentId !== params.expectedStudentId
  ) {
    return { valid: false, error: 'Challenge token does not belong to this student or session.' };
  }

  if (!payload.expiresAt || Date.now() > payload.expiresAt) {
    return { valid: false, error: 'Liveness challenge expired! Please scan the live QR/code again.' };
  }

  if (isChallengeConsumed(payload.challengeId)) {
    return { valid: false, error: 'This liveness challenge has already been used. Please scan the live QR/code again.' };
  }

  return { valid: true, payload };
}

export function extractBase64Image(dataUrl: string): ParsedBase64Image | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.trim().match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
  const mimeType = match ? (match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase()) : 'image/jpeg';
  const rawBase64 = (match ? match[2] : dataUrl.replace(/^data:image\/\w+;base64,/, '')).replace(/\s+/g, '');
  if (!rawBase64 || rawBase64.length < 200) return null;

  let buf: Buffer;
  try {
    buf = Buffer.from(rawBase64, 'base64');
  } catch {
    return null;
  }
  if (buf.length < MIN_IMAGE_BYTES || buf.length > MAX_IMAGE_BYTES) {
    return null;
  }
  return {
    mimeType,
    data: rawBase64,
    byteLength: buf.length
  };
}

function parseJsonResponse(rawText: string): any | null {
  if (!rawText || typeof rawText !== 'string') return null;
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const objMatch = candidate.match(/\{[\s\S]*\}/);
    if (!objMatch) return null;
    try {
      return JSON.parse(objMatch[0]);
    } catch {
      return null;
    }
  }
}

async function runVisionJsonPrompt(parts: any[], label: string): Promise<any | null> {
  const models = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview'];

  // Preserve unit-test simulation path
  const sim = getAiTestSimulation();
  if (sim?.enabled) {
    for (const model of models.slice(0, 2)) {
      try {
        const response: any = await generateGeminiQueued(
          {
            model,
            contents: { parts },
            config: { responseMimeType: 'application/json', temperature: 0 }
          },
          25_000,
          label,
          'high'
        );
        const parsed = parseJsonResponse(response?.text || '');
        if (parsed && typeof parsed === 'object') return parsed;
      } catch (err: any) {
        console.warn(`[FaceBiometrics:${label}] Model ${model} failed:`, err?.message || err);
      }
    }
    return null;
  }

  // Build ordered key pool from all registered DB keys + env fallback
  const dbKeys = serverDb.getGeminiKeys().filter(k => k.enabled && k.key && k.key.trim().length > 0);
  const orderedKeys = [...dbKeys].sort((a, b) => {
    const aCool = isKeyInCooldown(a.id);
    const bCool = isKeyInCooldown(b.id);
    if (!aCool && bCool) return -1;
    if (aCool && !bCool) return 1;
    if (a.health === 'healthy' && b.health !== 'healthy') return -1;
    if (a.health !== 'healthy' && b.health === 'healthy') return 1;
    if (a.role === 'primary' && b.role !== 'primary') return -1;
    if (a.role !== 'primary' && b.role === 'primary') return 1;
    return (a.errorCount || 0) - (b.errorCount || 0);
  });

  const apiConfig = serverDb.getApi();
  const envKey = (apiConfig.useCustomKey ? apiConfig.geminiKey : '') ||
    process.env.GEMINI_API_KEY_PRIMARY ||
    process.env.GEMINI_API_KEY ||
    '';

  const keyEntries: Array<{ id?: string; key: string }> = orderedKeys.map(k => ({ id: k.id, key: k.key.trim() }));
  if (envKey.trim() && !keyEntries.some(e => e.key === envKey.trim())) {
    keyEntries.push({ key: envKey.trim() });
  }

  if (keyEntries.length === 0) {
    console.warn(`[FaceBiometrics:${label}] No active Gemini API keys configured.`);
    return null;
  }

  const maxKeysPerModel = Math.min(4, keyEntries.length);
  for (const model of models) {
    for (let i = 0; i < maxKeysPerModel; i++) {
      const entry = keyEntries[i];
      if (entry.id && isKeyInCooldown(entry.id) && i < maxKeysPerModel - 1) {
        continue;
      }
      try {
        const client = new GoogleGenAI({
          apiKey: entry.key,
          httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
        });
        const response: any = await generateWithTimeout(
          client.models.generateContent({
            model,
            contents: { parts },
            config: {
              responseMimeType: 'application/json',
              temperature: 0
            }
          }),
          20_000,
          `FaceBiometrics(${model})`
        );
        const parsed = parseJsonResponse(response?.text || '');
        if (parsed && typeof parsed === 'object') {
          if (entry.id) clearKeyCooldown(entry.id);
          return parsed;
        }
      } catch (err: any) {
        const msg = String(err?.message || err || '');
        const status = err?.status || err?.statusCode || 0;
        console.warn(`[FaceBiometrics:${label}] Model ${model} key #${i + 1} failed:`, msg.slice(0, 140));
        if (entry.id && (status === 429 || msg.includes('429') || msg.toLowerCase().includes('quota'))) {
          recordKeyQuotaCooldown(entry.id);
        } else if (!isRetryableAiError(err) && status !== 401 && status !== 403 && !msg.includes('404')) {
          break;
        }
      }
    }
  }
  return null;
}

/**
 * Verifies one-time student Face ID enrollment image is a real, clear, live human face
 * and NOT a photo displayed on another device/screen or printed paper. Fail-closed.
 */
export async function verifyFaceEnrollmentWithAI(faceBase64: string): Promise<FaceMatchResult> {
  const parsedImg = extractBase64Image(faceBase64);
  if (!parsedImg) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: 'Invalid or low-quality face snapshot. Please capture a clear front camera photo.'
    };
  }

  const prompt = `You are a strict forensic anti-spoofing and biometric enrollment auditor.
Inspect this selfie image for student Face ID registration.
Return ONLY valid JSON matching this exact schema:
{
  "hasSingleClearFace": boolean,
  "isLiveRealHuman": boolean,
  "spoofDetected": boolean,
  "reason": string
}
Rules:
1. "hasSingleClearFace": true ONLY if there is exactly ONE clearly visible, unobstructed human face looking toward the camera in adequate lighting (no face mask, no sunglasses, no covered lens, not blurry).
2. "spoofDetected": true if ANY sign suggests this is a photo or video played on another phone, tablet, laptop, or monitor screen (screen edges/bezels, pixel grid, moiré pattern, unnatural backlight/glare, someone holding a device/photo) OR a printed paper/ID card photograph.
3. "isLiveRealHuman": true ONLY if this is genuinely a live real person directly in front of the camera.
4. Keep "reason" concise (1 short sentence).`;

  const result = await runVisionJsonPrompt(
    [
      { text: prompt },
      { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } }
    ],
    'Face Enroll Anti-Spoof'
  );

  if (!result) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: 'Biometric AI verification service unavailable. Please retry in a moment.'
    };
  }

  if (result.spoofDetected === true || result.isLiveRealHuman !== true) {
    return {
      verified: false,
      confidenceScore: 0,
      spoofDetected: true,
      reason: 'Anti-Spoof Failed: Please register using your real live face directly — photos or screens are not allowed.'
    };
  }

  if (result.hasSingleClearFace !== true) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: result.reason || 'Face not clearly visible. Ensure good lighting and keep your entire face unobstructed.'
    };
  }

  return {
    verified: true,
    confidenceScore: 98,
    spoofDetected: false,
    reason: 'Live human face verified for enrollment.'
  };
}

/**
 * Verifies live attendance against:
 * 1. Enrolled baseline Face ID (identity match >= 80%)
 * 2. Active randomized liveness challenge between Frame 1 (neutral) and Frame 2 (challenge)
 * 3. Forensic anti-spoof inspection (blocks phone/laptop screen photos, printed photos, static frames)
 * Fail-closed on any uncertainty or AI failure.
 */
export async function verifyAttendanceFaceWithAI(params: {
  referenceBase64: string;
  neutralBase64: string;
  challengeBase64: string;
  challengeInstruction: string;
}): Promise<FaceMatchResult> {
  const refImg = extractBase64Image(params.referenceBase64);
  const neutralImg = extractBase64Image(params.neutralBase64);
  const challengeImg = extractBase64Image(params.challengeBase64);

  if (!refImg) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: 'Student Face ID is not enrolled. Please enroll your Face ID first.'
    };
  }
  if (!neutralImg || !challengeImg) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: 'Both live camera verification frames are required. Please capture clearly.'
    };
  }
  if (neutralImg.data === challengeImg.data) {
    return {
      verified: false,
      confidenceScore: 0,
      spoofDetected: true,
      reason: 'Anti-Spoof Failed: Static/identical camera frame detected. Perform the live liveness action.'
    };
  }

  const prompt = `You are a strict forensic biometric identity and anti-spoofing auditor for classroom attendance.
You are given THREE images in order:
- IMAGE 1: The student's official enrolled Reference Face ID.
- IMAGE 2: Live Camera Frame 1 (student looking straight at the camera).
- IMAGE 3: Live Camera Frame 2 (captured seconds later while performing the assigned liveness action).

Assigned Liveness Action for IMAGE 3: "${params.challengeInstruction}"

Return ONLY valid JSON with this exact schema:
{
  "isSamePerson": boolean,
  "identityConfidence": number,
  "isLiveRealHuman": boolean,
  "spoofDetected": boolean,
  "challengeCompleted": boolean,
  "singleClearFace": boolean,
  "reason": string
}

Strict forensic rules:
1. IDENTITY MATCH ("isSamePerson" and "identityConfidence" 0-100): Compare facial bone structure, eyes, nose bridge, jawline, eyebrows, mouth, and ears across IMAGE 1, IMAGE 2, and IMAGE 3. If IMAGE 2 or IMAGE 3 is a DIFFERENT person from IMAGE 1 (even slightly), set "isSamePerson": false and "identityConfidence" below 50.
2. ANTI-SPOOFING ("spoofDetected", "isLiveRealHuman"): Inspect IMAGE 2 and IMAGE 3 carefully for ANY sign of a presentation attack — a photo or video shown on another smartphone, tablet, laptop, or monitor (screen bezels/edges, glare/reflection, moiré/pixel grid, rectangular frame held up, hands holding a phone/printout, flat 2D photograph with background mismatch, or no natural 3D depth change between IMAGE 2 and IMAGE 3). If ANY spoofing is suspected, set "spoofDetected": true and "isLiveRealHuman": false.
3. LIVENESS CHALLENGE ("challengeCompleted"): Verify IMAGE 3 genuinely performs "${params.challengeInstruction}" AND shows natural live motion/pose change compared to IMAGE 2. If the action was NOT performed or fingers/head turn are wrong/missing, set "challengeCompleted": false.
4. FACE VISIBILITY ("singleClearFace"): Both IMAGE 2 and IMAGE 3 must show exactly ONE unobstructed human face clearly.
5. Keep "reason" concise (1 short sentence).`;

  const result = await runVisionJsonPrompt(
    [
      { text: prompt },
      { text: 'IMAGE 1 (Enrolled Official Reference Face ID):' },
      { inlineData: { mimeType: refImg.mimeType, data: refImg.data } },
      { text: 'IMAGE 2 (Live Frame 1 - Straight Neutral):' },
      { inlineData: { mimeType: neutralImg.mimeType, data: neutralImg.data } },
      { text: `IMAGE 3 (Live Frame 2 - Performing "${params.challengeInstruction}"):` },
      { inlineData: { mimeType: challengeImg.mimeType, data: challengeImg.data } }
    ],
    'Attendance Biometric Verify'
  );

  if (!result) {
    return {
      verified: false,
      confidenceScore: 0,
      reason: 'Biometric AI verification could not be completed. Please retry in good lighting.'
    };
  }

  const confidence = Math.max(0, Math.min(100, Math.round(Number(result.identityConfidence || 0))));

  if (result.spoofDetected === true || result.isLiveRealHuman !== true) {
    return {
      verified: false,
      confidenceScore: confidence,
      spoofDetected: true,
      reason: result.reason || 'Anti-Spoof Failed: Photo, screen, or another device detected! Show your real live face.'
    };
  }

  if (result.singleClearFace !== true) {
    return {
      verified: false,
      confidenceScore: confidence,
      spoofDetected: false,
      reason: result.reason || 'Face Not Clear: Ensure only your unobstructed face is visible in good lighting.'
    };
  }

  if (result.challengeCompleted !== true) {
    return {
      verified: false,
      confidenceScore: confidence,
      spoofDetected: false,
      reason: `Liveness Challenge Failed: Please perform "${params.challengeInstruction}" clearly in front of the camera.`
    };
  }

  if (result.isSamePerson !== true || confidence < 80) {
    return {
      verified: false,
      confidenceScore: confidence,
      spoofDetected: false,
      reason: `Biometric Face Mismatch (${confidence}%): Camera face does not match the student's registered Face ID.`
    };
  }

  return {
    verified: true,
    confidenceScore: confidence,
    spoofDetected: false,
    reason: `Live face & liveness verified (${confidence}% match).`
  };
}
