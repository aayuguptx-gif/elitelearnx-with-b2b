import path from "path";
import { serverDb } from "../../serverDb";

export function generateId() {
  return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
}

const GUEST_TRACK_FILE = path.join(process.cwd(), "data", "guest_track.json");


export function computeDeviceKey(req: any) {
  const ip = req.headers["x-forwarded-for"] || req.socket?.remoteAddress || req.ip || "";
  const ua = req.headers["user-agent"] || "";
  const fp = req.headers["x-guest-fingerprint"] || "";
  return `${ip}___${ua}___${fp}`.replace(/[^a-zA-Z0-9_]/g, "_").substring(0, 150);
}

export function getMaxGuestCredits(): number {
  const rules: any = serverDb.getRules() || {};
  const freePlan = serverDb.getPlans().find(p => p.id === "free" || p.interval === "free" || p.name?.toLowerCase().includes("free") || p.name?.toLowerCase().includes("guest"));
  if (rules.guestTrialCredits !== undefined && rules.guestTrialCredits !== null && !isNaN(Number(rules.guestTrialCredits))) {
    return Number(rules.guestTrialCredits);
  }
  if (freePlan && freePlan.credits !== undefined) {
    return Number(freePlan.credits);
  }
  if (freePlan && freePlan.noteLimit !== undefined) {
    return Number(freePlan.noteLimit);
  }
  return 2; // Default trial credits
}

export function getGuestCredits(_deviceKey?: string): number {
  return 0; // Guest mode disabled: anonymous sessions have 0 credits
}

export function setGuestCredits(_deviceKey?: string, _remainingCredits?: number) {
  // Guest mode disabled: no-op
}

export function isAdmin(email: string | undefined, userObj?: any): boolean {
  if (!email) return false;
  const adminEmailsStr = process.env.ADMIN_EMAILS || "ayusheditz63@gmail.com";
  const adminEmails = adminEmailsStr.split(",").map(e => e.trim().toLowerCase());
  if (adminEmails.includes(email.toLowerCase())) return true;
  if (userObj && (userObj.role === 'admin' || userObj.role_type === 'super_admin' || userObj.roleType === 'super_admin')) return true;
  try {
    const localU = serverDb.getUsers().find(u => u.email?.toLowerCase() === email.toLowerCase());
    if (localU && (localU.role === 'admin' || localU.roleType === 'super_admin')) return true;
  } catch (e) {}
  return false;
}
