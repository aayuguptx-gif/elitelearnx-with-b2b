import type { Express } from "express";
import crypto from "crypto";
import { serverDb } from "../../serverDb";
import { supabase, supabaseAdmin } from "../../lib/supabase";
import { instituteStore } from "../../institute/instituteStore";
import type { User } from "../../types";

export interface PaymentRouteDependencies {
  useSupabase: boolean;
  getAuthUserId: (req: any) => Promise<string | null>;
  enrichUser: (user: User) => Promise<User>;
  isAdmin: (email: string | undefined, userObj?: any) => boolean;
  getSupabaseCredits: (userId: string, creditsRemaining: number, tier?: string) => Promise<{ creditsUsed: number; totalGranted: number }>;
}

export function registerPaymentRoutes(app: Express, deps: PaymentRouteDependencies) {
  const {
    useSupabase: USE_SUPABASE,
    getAuthUserId,
    enrichUser,
    isAdmin,
    getSupabaseCredits
  } = deps;

// ==========================================
// Plans & Coupons & Billing Payments
// ==========================================

app.get("/api/plans", (req, res) => {
  res.json({ plans: serverDb.getPlans() });
});

app.post("/api/coupons/apply", (req, res) => {
  const { code, planPrice } = req.body;
  if (!code) return res.status(400).json({ error: "Coupon code is empty" });

  const coupons = serverDb.getCoupons();
  const coupon = coupons.find(c => c.code.toUpperCase() === code.toUpperCase());

  if (!coupon) {
    return res.status(404).json({ error: "Invalid Coupon Code" });
  }

  const today = new Date();
  if (new Date(coupon.expiryDate) < today) {
    return res.status(400).json({ error: "Coupon has expired." });
  }

  if (coupon.usageCount >= coupon.usageLimit) {
    return res.status(400).json({ error: "Coupon usage limit reached." });
  }

  let discount = 0;
  if (coupon.discountType === "percentage") {
    discount = (planPrice * coupon.discountValue) / 100;
  } else {
    discount = coupon.discountValue;
  }

  const finalPrice = Math.max(0, planPrice - discount);

  res.json({
    success: true,
    discount,
    finalPrice,
    couponCode: coupon.code,
  });
});

app.post("/api/payment/checkout", async (req, res) => {
  const userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized Checkout Session" });
  }

  const { planId, couponCode } = req.body;
  const plan = serverDb.getPlans().find(p => p.id === planId);
  if (!plan) return res.status(404).json({ error: "SaaS Plan not found" });

  let finalPrice = plan.price;
  if (couponCode) {
    const coupons = serverDb.getCoupons();
    const coupon = coupons.find(c => c.code.toUpperCase() === String(couponCode).toUpperCase());
    if (coupon && coupon.usageCount < coupon.usageLimit) {
      const discount = coupon.discountType === "percentage"
        ? (plan.price * coupon.discountValue) / 100
        : coupon.discountValue;
      finalPrice = Math.max(0, plan.price - discount);
    }
  }

  if (finalPrice > 0 && process.env.ALLOW_DIRECT_CHECKOUT !== "true") {
    return res.status(402).json({
      error: "Payment verification required. Please complete payment via PhonePe checkout."
    });
  }

  const tierName = (plan.id === "monthly" ? "Monthly" : plan.id === "yearly" ? "Yearly" : plan.id === "lifetime" ? "Lifetime" : "Free");
  const creditsLimit = plan.noteLimit === -1 ? 99999 : plan.noteLimit;

  // Apply upgrade directly in local db
  const users = serverDb.getUsers();
  const userIdx = users.findIndex(u => u.id === userId);

  let updatedUserObj: any = null;
  if (userIdx !== -1) {
    users[userIdx].plan = tierName as any;
    users[userIdx].creditsRemaining = creditsLimit;
    serverDb.setUsers(users);
    updatedUserObj = users[userIdx];
  }

  // Apply upgrade directly in Supabase if enabled
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { error: supError } = await client
        .from("users")
        .update({
          tier: tierName,
          credits_remaining: creditsLimit
        })
        .eq("id", userId);

      if (supError) {
        console.error("Error updating user tier on Supabase:", supError);
      } else {
        console.log("Successfully upgraded user tier on Supabase:", userId, tierName);
      }

      if (tierName !== "Free" && plan.price > 0) {
              }

      // Retrieve fully updated and enriched user object from Supabase
      const { data: dbUser } = await client
        .from("users")
        .select("*")
        .eq("id", userId)
        .maybeSingle();

      if (dbUser) {
        const creditsRemaining = dbUser.credits_remaining ?? 0;
        const { creditsUsed, totalGranted } = await getSupabaseCredits(userId, creditsRemaining, dbUser.tier);
        const userObj: User = {
          id: dbUser.id,
          name: dbUser.name || "",
          email: dbUser.email,
          role: isAdmin(dbUser.email) ? "admin" : "user",
          plan: (dbUser.tier || "Free") as any,
          createdAt: dbUser.created_at || new Date().toISOString(),
          creditsRemaining,
          signupBonusGranted: true,
          creditsUsed,
          totalGranted
        };
        updatedUserObj = await enrichUser(userObj);
      }
    } catch (e) {
      console.error("Exception updating user tier on Supabase:", e);
    }
  }

  // Record coupon usage
  if (couponCode) {
    const coupons = serverDb.getCoupons();
    const couponIdx = coupons.findIndex(c => c.code.toUpperCase() === couponCode.toUpperCase());
    if (couponIdx !== -1) {
      coupons[couponIdx].usageCount += 1;
      serverDb.setCoupons(coupons);
    }
  }

  res.json({ success: true, message: `Successfully purchased plan: ${plan.name}`, updatedUser: updatedUserObj });
});

// ==========================================
// PhonePe Payment Gateway Integration
// ==========================================

app.get("/api/payment/phonepe/config", (req, res) => {
  const api = serverDb.getApi();
  res.json({ active: !!api.phonepeActive });
});

app.get("/api/payment/phonepe/test-diag", async (req, res) => {
  const authUserId = await getAuthUserId(req);
  const authUser = authUserId ? serverDb.getUsers().find(u => u.id === authUserId) : null;
  if (!authUser || !isAdmin(authUser.email, authUser)) {
    return res.status(403).json({ error: "Forbidden: Super Admin access required." });
  }
  try {
    const api = serverDb.getApi();
    const merchantId = api.phonepeMerchantId || process.env.PHONEPE_MERCHANT_ID || "";
    const saltKey = api.phonepeSaltKey || process.env.PHONEPE_SALT_KEY || "";
    const saltIndex = api.phonepeSaltIndex || process.env.PHONEPE_SALT_INDEX || "1";
    if (!merchantId || !saltKey) {
      return res.status(400).json({ success: false, error: "PhonePe credentials are not configured." });
    }

    const txnId = "TXN_DIAG_" + Date.now();
    const amountInPaise = 100; // 1 INR (100 paise) for testing

    const requestData = {
      merchantId: merchantId,
      merchantTransactionId: txnId,
      merchantUserId: "TEST_USER",
      amount: amountInPaise,
      redirectUrl: "https://example.com/callback",
      redirectMode: "REDIRECT",
      callbackUrl: "https://example.com/webhook",
      mobileNumber: "9999999999",
      paymentInstrument: {
        type: "PAY_PAGE"
      }
    };

    const buffer = Buffer.from(JSON.stringify(requestData));
    const base64Payload = buffer.toString("base64");
    const stringToSign = base64Payload + "/pg/v1/pay" + saltKey;
    const sha256 = crypto.createHash("sha256").update(stringToSign).digest("hex");
    const xVerify = sha256 + "###" + saltIndex;

    const response = await fetch("https://api.phonepe.com/apis/hermes/pg/v1/pay", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VERIFY": xVerify
      },
      body: JSON.stringify({ request: base64Payload })
    });

    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }

    res.json({
      success: response.ok,
      status: response.status,
      xVerify,
      payload: requestData,
      phonepeResponse: data
    });
  } catch (err: any) {
    res.json({ success: false, error: err.message, stack: err.stack });
  }
});

app.post("/api/payment/phonepe/initiate", async (req, res) => {
  let userId = await getAuthUserId(req);

  if (!userId) {
    return res.status(401).json({ error: "Unauthorized Checkout Session" });
  }

  const { planId, couponCode } = req.body;
  const plan = serverDb.getPlans().find(p => p.id === planId);
  if (!plan) return res.status(404).json({ error: "SaaS Plan not found" });

  // Calculate price with coupon if any
  let finalPrice = plan.price;
  if (couponCode) {
    const coupons = serverDb.getCoupons();
    const coupon = coupons.find(c => c.code.toUpperCase() === couponCode.toUpperCase());
    if (coupon) {
      let discount = 0;
      if (coupon.discountType === "percentage") {
        discount = (plan.price * coupon.discountValue) / 100;
      } else {
        discount = coupon.discountValue;
      }
      finalPrice = Math.max(0, plan.price - discount);
    }
  }

  const api = serverDb.getApi();
  const env: "sandbox" | "production" =
    api.phonepeEnv === "production" || process.env.PHONEPE_ENV === "production"
      ? "production"
      : "sandbox";
  const isProd = env === "production";

  let merchantId = (api.phonepeMerchantId || process.env.PHONEPE_MERCHANT_ID || "").trim();
  let saltKey = (api.phonepeSaltKey || process.env.PHONEPE_SALT_KEY || "").trim();
  let saltIndex = String(api.phonepeSaltIndex || process.env.PHONEPE_SALT_INDEX || "1").trim();

  if (!isProd) {
    merchantId = merchantId || "PGTESTPAYUAT";
    saltKey = saltKey || (process.env.PHONEPE_SANDBOX_SALT_KEY || "").trim();
  } else if (merchantId.toUpperCase() === "PGTESTPAYUAT") {
    return res.status(500).json({ error: "Sandbox merchant ID (PGTESTPAYUAT) cannot be used in production mode." });
  }

  if (!merchantId || !saltKey) {
    return res.status(500).json({ error: "Payment gateway credentials are not configured on server." });
  }

  const txnId = "TXN_" + Date.now() + "_" + crypto.randomBytes(4).toString("hex");
  const amountInPaise = Math.round(finalPrice * 83.5 * 100); // 1 USD = 83.5 INR, in Paise

  serverDb.registerPendingPaymentTxn({
    txnId,
    userId,
    planId,
    couponCode: couponCode || "",
    amountInPaise,
    purpose: "plan_upgrade",
    env,
    merchantId,
    saltKey,
    saltIndex
  });

  const protocol = req.headers["x-forwarded-proto"] || "http";
  const host = req.headers["host"];
  const appUrl = `${protocol}://${host}`;

  const redirectUrl = `${appUrl}/api/payment/phonepe/callback?txnId=${txnId}`;

  const requestData = {
    merchantId: merchantId,
    merchantTransactionId: txnId,
    merchantUserId: userId,
    amount: amountInPaise,
    redirectUrl: redirectUrl,
    redirectMode: "POST",
    callbackUrl: `${appUrl}/api/payment/phonepe/webhook`,
    mobileNumber: "9999999999",
    paymentInstrument: {
      type: "PAY_PAGE"
    }
  };

  const buffer = Buffer.from(JSON.stringify(requestData));
  const base64Payload = buffer.toString("base64");
  const stringToSign = base64Payload + "/pg/v1/pay" + saltKey;
  const sha256 = crypto.createHash("sha256").update(stringToSign).digest("hex");
  const xVerify = sha256 + "###" + saltIndex;

  const gatewayUrl = isProd
    ? "https://api.phonepe.com/apis/hermes/pg/v1/pay"
    : "https://api-preprod.phonepe.com/apis/pg-sandbox/pg/v1/pay";

  try {
    console.log(`Initiating PhonePe ${env} payment for Merchant: ${merchantId}, Txn: ${txnId}, Amount: ${amountInPaise} Paise`);
    const response = await fetch(gatewayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-VERIFY": xVerify
      },
      body: JSON.stringify({ request: base64Payload })
    });

    const data = await response.json() as any;
    console.log(`PhonePe ${env} response data:`, data);

    if (data && data.success && data.data && data.data.instrumentResponse && data.data.instrumentResponse.redirectInfo) {
      const liveRedirectUrl = data.data.instrumentResponse.redirectInfo.url;
      return res.json({
        success: true,
        simulationUrl: liveRedirectUrl, // Redirect directly to PhonePe checkout page!
        txnId,
        amount: amountInPaise,
        redirectUrl
      });
    } else {
      console.error(`PhonePe ${env} API response error:`, data);
      const simulationUrl = !isProd
        ? `/payment/phonepe/simulate?txnId=${txnId}&userId=${userId}&planId=${planId}&couponCode=${couponCode || ""}&amount=${amountInPaise}&base64=${encodeURIComponent(base64Payload)}&xVerify=${encodeURIComponent(xVerify)}&redirectUrl=${encodeURIComponent(redirectUrl)}`
        : undefined;
      return res.status(400).json({
        error: data.message || `PhonePe ${env} API failed to initiate transaction.`,
        code: data.code,
        ...(simulationUrl ? { simulationUrl } : {})
      });
    }
  } catch (err: any) {
    console.error(`PhonePe ${env} call error:`, err);
    const simulationUrl = !isProd
      ? `/payment/phonepe/simulate?txnId=${txnId}&userId=${userId}&planId=${planId}&couponCode=${couponCode || ""}&amount=${amountInPaise}&base64=${encodeURIComponent(base64Payload)}&xVerify=${encodeURIComponent(xVerify)}&redirectUrl=${encodeURIComponent(redirectUrl)}`
      : undefined;
    return res.status(500).json({
      error: `Failed to connect to PhonePe ${env} Gateway: ` + err.message,
      ...(simulationUrl ? { simulationUrl } : {})
    });
  }
});

function safeCompareHex(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a.toLowerCase().trim());
  const bufB = Buffer.from(b.toLowerCase().trim());
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function fulfillPaymentTransaction(pendingTxn: any, txnId: string) {
  const userId = pendingTxn.userId;
  const planId = pendingTxn.planId || "";
  const couponCode = pendingTxn.couponCode || "";
  const instituteId = pendingTxn.instituteId || "";
  const purpose = pendingTxn.purpose;
  const amountInr = Number(pendingTxn.amountInr || 0);

  if (purpose === 'institute_topup' || instituteId) {
    const institutes = instituteStore.getInstitutes();
    const inst = institutes.find(i => i.id === instituteId);
    if (inst && amountInr > 0) {
      const balanceBeforeInr = inst.walletBalanceInr || 0;
      inst.walletBalanceInr = balanceBeforeInr + amountInr;
      instituteStore.setInstitutes(institutes);
      const txns = instituteStore.getWalletTransactions();
      txns.unshift({
        id: `tx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        instituteId,
        type: 'topup',
        amountInr,
        balanceBeforeInr,
        balanceAfterInr: inst.walletBalanceInr,
        description: `PhonePe Gateway Deposit (+₹${amountInr.toLocaleString('en-IN')})`,
        createdByUserId: userId || inst.ownerUserId,
        idempotencyKey: txnId,
        createdAt: new Date().toISOString()
      });
      instituteStore.setWalletTransactions(txns);
    }
    return;
  }

  if (!userId || !planId) return;

  const tierName = (planId === "monthly" ? "Monthly" : planId === "yearly" ? "Yearly" : planId === "lifetime" ? "Lifetime" : "Free");
  const plan = serverDb.getPlans().find(p => p.id === planId);
  const creditsLimit = plan ? (plan.noteLimit === -1 ? 99999 : plan.noteLimit) : 0;

  // Upgrade user in local db
  const users = serverDb.getUsers();
  const userIdx = users.findIndex(u => u.id === userId);
  if (userIdx !== -1) {
    users[userIdx].plan = tierName as any;
    users[userIdx].creditsRemaining = creditsLimit;
    serverDb.setUsers(users);
  }

  // Upgrade user in Supabase
  if (USE_SUPABASE && !userId.startsWith("guest-session-")) {
    try {
      const client = supabaseAdmin || supabase;
      const { error: supError } = await client
        .from("users")
        .update({
          tier: tierName,
          credits_remaining: creditsLimit
        })
        .eq("id", userId);

      if (supError) {
        console.error("Error updating user tier on Supabase in payment fulfillment:", supError);
      } else {
        console.log("Successfully upgraded user tier on Supabase in payment fulfillment:", userId, tierName);
      }

      if (tierName !== "Free" && plan && plan.price > 0) {
        const subPayload = {
          id: crypto.randomUUID(),
          user_id: userId,
          plan: tierName,
          status: 'active',
          start_date: new Date().toISOString(),
          end_date: planId === 'yearly' 
            ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString()
            : planId === 'lifetime'
              ? new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000).toISOString()
              : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          created_at: new Date().toISOString()
        };
        client.from("subscriptions").insert(subPayload).then(() => {
          console.log("[Subscriptions] Logged active subscription for user:", userId, tierName);
        }).catch((err: any) => {
          console.warn("[Subscriptions] Non-fatal subscription log error:", err?.message || err);
        });
      }
    } catch (e) {
      console.error("Exception updating user tier on Supabase in payment fulfillment:", e);
    }
  }

  // Consume coupon
  if (couponCode) {
    const coupons = serverDb.getCoupons();
    const couponIdx = coupons.findIndex(c => c.code.toUpperCase() === couponCode.toUpperCase());
    if (couponIdx !== -1) {
      coupons[couponIdx].usageCount += 1;
      serverDb.setCoupons(coupons);
    }
  }
}

app.post("/api/payment/phonepe/webhook", async (req, res) => {
  console.log("PHONEPE_WEBHOOK_RECEIVED");
  try {
    const rawVerify = String(req.headers["x-verify"] || req.headers["X-VERIFY"] || "").trim();
    if (!rawVerify) {
      console.warn("[PHONEPE_WEBHOOK_REJECTED] Missing X-VERIFY signature header.");
      return res.status(401).json({ success: false, error: "Missing signature header." });
    }

    const [receivedHash, receivedIndex] = rawVerify.split("###");
    if (!receivedHash || !receivedIndex) {
      console.warn("[PHONEPE_WEBHOOK_REJECTED] Malformed X-VERIFY format.");
      return res.status(400).json({ success: false, error: "Malformed signature format." });
    }

    const base64Response = String(req.body?.response || "").trim();
    if (!base64Response) {
      return res.status(400).json({ success: false, error: "Missing response payload." });
    }

    // Retrieve configured salt key (including sandbox fallback when not in production)
    const apiConfig = serverDb.getApi();
    const isProdEnv = apiConfig.phonepeEnv === "production" || process.env.PHONEPE_ENV === "production";
    const saltKey =
      apiConfig.phonepeSaltKey ||
      process.env.PHONEPE_SALT_KEY ||
      (!isProdEnv ? process.env.PHONEPE_SANDBOX_SALT_KEY : "") ||
      "";
    const saltIndex = String(apiConfig.phonepeSaltIndex || process.env.PHONEPE_SALT_INDEX || "1").trim();

    if (!saltKey) {
      console.warn("[PHONEPE_WEBHOOK_REJECTED] PhonePe salt key is unconfigured on server.");
      return res.status(503).json({ success: false, error: "Payment gateway webhook secret unconfigured." });
    }

    // Verify SHA256 signature & salt index using constant-time comparison
    const expectedHash = crypto.createHash("sha256").update(base64Response + saltKey).digest("hex");
    if (!safeCompareHex(receivedHash, expectedHash) || receivedIndex !== saltIndex) {
      console.warn("[PHONEPE_WEBHOOK_REJECTED] Invalid X-VERIFY signature mismatch.");
      return res.status(401).json({ success: false, error: "Invalid signature." });
    }

    let decoded: any = null;
    try {
      decoded = JSON.parse(Buffer.from(base64Response, "base64").toString("utf-8"));
    } catch (parseErr) {
      return res.status(400).json({ success: false, error: "Invalid base64 payload." });
    }

    const code = String(decoded?.code || "").trim();
    const state = String(decoded?.data?.state || "").trim();
    const isSuccess =
      Boolean(decoded?.success) &&
      code === "PAYMENT_SUCCESS" &&
      (!state || state === "COMPLETED");
    const isPending = code === "PAYMENT_PENDING" || state === "PENDING";
    const txnId = String(decoded?.data?.merchantTransactionId || "").trim();
    const webhookMerchantId = String(decoded?.data?.merchantId || "").trim();
    const amount = Number(decoded?.data?.amount || 0);

    if (!txnId) {
      return res.status(400).json({ success: false, error: "Missing merchantTransactionId in webhook payload." });
    }

    if (serverDb.isPaymentTxnProcessed(txnId)) {
      console.log(`[PHONEPE_WEBHOOK_IDEMPOTENT] Txn ${txnId} already processed.`);
      return res.json({ success: true, message: "Transaction already processed." });
    }

    // Inspect pending transaction before consuming so invalid/pending requests cannot burn a valid pending txn
    const pendingTxn = serverDb.peekPendingPaymentTxn(txnId);
    if (!pendingTxn) {
      console.log(`[PHONEPE_WEBHOOK_IDEMPOTENT] Txn ${txnId} not found or already consumed.`);
      return res.json({ success: true, message: "Transaction already processed." });
    }

    const expectedEnv = isProdEnv ? "production" : "sandbox";
    if (pendingTxn.env && pendingTxn.env !== expectedEnv) {
      console.error(`[PHONEPE_WEBHOOK_ENV_MISMATCH] Registered: ${pendingTxn.env}, Active: ${expectedEnv}`);
      return res.status(400).json({ success: false, error: "Transaction environment mismatch." });
    }

    // Verify merchantId match against the server's registered record
    if (webhookMerchantId && pendingTxn.merchantId && webhookMerchantId !== pendingTxn.merchantId) {
      console.error(`[PHONEPE_WEBHOOK_MERCHANT_MISMATCH] Registered: ${pendingTxn.merchantId}, Webhook: ${webhookMerchantId}`);
      return res.status(400).json({ success: false, error: "Transaction merchantId mismatch." });
    }

    // Verify amount match against the server's registered record
    if (pendingTxn.amountInPaise !== amount) {
      console.error(`[PHONEPE_WEBHOOK_AMOUNT_MISMATCH] Registered: ${pendingTxn.amountInPaise}, Webhook: ${amount}`);
      return res.status(400).json({ success: false, error: "Transaction amount mismatch." });
    }

    // Do not consume or fulfill while payment is still pending
    if (isPending) {
      console.log(`[PHONEPE_WEBHOOK_PENDING] Txn ${txnId} is still in PENDING state; awaiting final status.`);
      return res.json({ success: true, status: "PENDING" });
    }

    // Atomically consume pending transaction record (Strict Single-Use & Idempotency Protection)
    const consumedTxn = serverDb.consumePendingPaymentTxn(txnId);
    if (!consumedTxn) {
      return res.json({ success: true, message: "Transaction already processed." });
    }

    if (isSuccess) {
      await fulfillPaymentTransaction(consumedTxn, txnId);
      console.log(`[PHONEPE_WEBHOOK_FULFILLED] Successfully fulfilled txn: ${txnId}`);
      return res.json({ success: true, status: "COMPLETED" });
    }

    console.log(`[PHONEPE_WEBHOOK_CLOSED_UNFULFILLED] Txn ${txnId} closed with status code=${code} state=${state}`);
    return res.json({ success: true, status: "FAILED" });
  } catch (err: any) {
    console.error("Error processing PhonePe webhook:", err);
    return res.status(500).json({ success: false, error: "Internal webhook processing error." });
  }
});

app.all("/api/payment/phonepe/callback", async (req, res) => {
  const txnId = String(req.query.txnId || req.body?.txnId || req.body?.transactionId || "").trim();
  const code = String(req.query.code || req.body?.code || "").trim();

  if (code === "PAYMENT_PENDING" || code === "PENDING") {
    const peeked = serverDb.peekPendingPaymentTxn(txnId);
    if (!peeked) {
      return res.status(403).redirect("/dashboard?payment=failed&msg=Invalid%20or%20expired%20payment%20session");
    }
    return res.redirect("/dashboard?payment=pending&msg=Payment%20is%20still%20processing");
  }

  // Strictly require a server-initiated, unconsumed pending transaction record (prevents free upgrades, amount tampering & replays)
  const pendingTxn = serverDb.consumePendingPaymentTxn(txnId);
  if (!pendingTxn) {
    console.warn("[PHONEPE_CALLBACK_REJECTED] Unrecognized or already-processed txnId:", txnId);
    return res.status(403).redirect("/dashboard?payment=failed&msg=Invalid%20or%20expired%20payment%20session");
  }

  const callbackMerchantId = String(req.body?.merchantId || req.query?.merchantId || "").trim();
  const rawCallbackAmount = req.body?.amount ?? req.query?.amount;

  let verifiedSuccess = code === "PAYMENT_SUCCESS" || code === "SUCCESS";

  if (callbackMerchantId && pendingTxn.merchantId && callbackMerchantId !== pendingTxn.merchantId) {
    console.warn("[PHONEPE_CALLBACK_REJECTED] Merchant ID mismatch:", callbackMerchantId);
    verifiedSuccess = false;
  }
  if (rawCallbackAmount !== undefined && rawCallbackAmount !== "" && Number(rawCallbackAmount) !== pendingTxn.amountInPaise) {
    console.warn("[PHONEPE_CALLBACK_REJECTED] Amount mismatch:", rawCallbackAmount, "expected:", pendingTxn.amountInPaise);
    verifiedSuccess = false;
  }

  // Authoritative server-to-server Status API verification in production or live UAT mode
  if (verifiedSuccess && (pendingTxn.env === "production" || process.env.PHONEPE_LIVE_UAT === "true")) {
    try {
      const statusBaseUrl =
        pendingTxn.env === "production"
          ? "https://api.phonepe.com/apis/hermes"
          : "https://api-preprod.phonepe.com/apis/pg-sandbox";
      const statusPath = `/pg/v1/status/${pendingTxn.merchantId}/${txnId}`;
      const sha256 = crypto.createHash("sha256").update(statusPath + pendingTxn.saltKey).digest("hex");
      const statusResp = await fetch(`${statusBaseUrl}${statusPath}`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          "X-VERIFY": `${sha256}###${pendingTxn.saltIndex}`,
          "X-MERCHANT-ID": pendingTxn.merchantId
        }
      });
      const statusData: any = await statusResp.json().catch(() => null);
      verifiedSuccess = Boolean(
        statusResp.ok &&
        statusData?.success &&
        statusData?.code === "PAYMENT_SUCCESS" &&
        (!statusData?.data?.state || statusData.data.state === "COMPLETED") &&
        (!statusData?.data?.merchantId || statusData.data.merchantId === pendingTxn.merchantId) &&
        (!statusData?.data?.merchantTransactionId || statusData.data.merchantTransactionId === txnId) &&
        Number(statusData?.data?.amount) === pendingTxn.amountInPaise
      );
    } catch (verifyErr) {
      console.error("[PHONEPE_STATUS_VERIFY_ERROR]", verifyErr);
      verifiedSuccess = false;
    }
  }

  const userId = pendingTxn.userId;
  const planId = pendingTxn.planId || "";
  const instituteId = pendingTxn.instituteId || "";
  const purpose = pendingTxn.purpose;
  const amountInr = Number(pendingTxn.amountInr || 0);

  console.log("PHONEPE_CALLBACK_VERIFIED", { txnId, userId, planId, instituteId, verifiedSuccess });

  if (purpose === 'institute_topup' || instituteId) {
    if (verifiedSuccess) {
      await fulfillPaymentTransaction(pendingTxn, txnId);
      return res.redirect(`/?payment=success&tab=wallet&amount=${amountInr}&institute=${instituteId}`);
    } else {
      return res.redirect(`/?payment=failed&tab=wallet&msg=Transaction%20Failed&institute=${instituteId}`);
    }
  }

  if (!userId || !planId) {
    return res.redirect("/dashboard?payment=error&msg=Missing%20transaction%20parameters");
  }

  if (verifiedSuccess) {
    await fulfillPaymentTransaction(pendingTxn, txnId);
    return res.redirect("/dashboard?payment=success&plan=" + planId);
  } else {
    return res.redirect("/dashboard?payment=failed&msg=Payment%20failed%20or%20cancelled");
  }
});

app.get("/payment/phonepe/simulate", (req, res) => {
  const api = serverDb.getApi();
  if (api.phonepeEnv === "production" || process.env.PHONEPE_ENV === "production") {
    return res.status(403).send("Payment simulator is disabled in production mode.");
  }
  const { txnId, userId, planId, couponCode, amount, base64, xVerify, redirectUrl, instituteId, amountInr, purpose } = req.query;
  const isInstituteTopup = purpose === "institute_topup" || Boolean(instituteId);
  const institute = isInstituteTopup && instituteId
    ? instituteStore.getInstitutes().find((i: any) => i.id === instituteId)
    : null;
  const plan = serverDb.getPlans().find(p => p.id === planId);
  const planName = isInstituteTopup
    ? `Institute B2B Wallet Top-Up (${institute?.name || "Institute"})`
    : (plan ? plan.name : "Elite Study Plan");
  const costInr = amountInr ? Number(amountInr) : Number(amount) / 100;

  let decodedPayload = "";
  try {
    decodedPayload = Buffer.from(base64 as string, "base64").toString("utf-8");
    decodedPayload = JSON.stringify(JSON.parse(decodedPayload), null, 2);
  } catch (e) {
    decodedPayload = "Error decoding payload";
  }

  const html = `
  <!DOCTYPE html>
  <html>
  <head>
    <title>PhonePe Payment Gateway Simulator</title>
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <script src="https://cdn.tailwindcss.com"></script>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
    <style>
      body {
        font-family: 'Inter', sans-serif;
        background-color: #0b071e;
        color: #f1f1f1;
      }
      .font-mono {
        font-family: 'JetBrains Mono', monospace;
      }
    </style>
  </head>
  <body class="min-h-screen flex items-center justify-center p-4">
    <div class="max-w-2xl w-full bg-zinc-950/80 border border-purple-900/40 rounded-3xl p-6 sm:p-10 shadow-2xl relative overflow-hidden backdrop-blur-md">
      <div class="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600"></div>
      
      <div class="flex items-center justify-between border-b border-zinc-900 pb-6 mb-6">
        <div class="flex items-center gap-3">
          <div class="bg-purple-600 p-2 rounded-2xl text-white shadow-lg shadow-purple-600/20">
            <svg class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <rect x="5" y="2" width="14" height="20" rx="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
          </div>
          <div>
            <h1 class="text-lg font-black tracking-tight text-white flex items-center gap-1.5">
              PhonePe <span class="text-xs bg-purple-900/50 text-purple-400 font-extrabold px-2 py-0.5 rounded-full border border-purple-800/20 font-mono">UAT SIMULATOR</span>
            </h1>
            <p class="text-xs text-zinc-500 mt-0.5 font-medium">Standard merchant-hosted redirect integration model</p>
          </div>
        </div>
        <div class="text-right">
          <span class="text-[10px] uppercase font-mono tracking-wider text-zinc-500 font-bold block">Transaction ID</span>
          <span class="text-xs font-mono font-bold text-zinc-300">${txnId}</span>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-4 bg-zinc-900/30 border border-zinc-900 p-4 rounded-2xl mb-6">
        <div>
          <span class="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">${isInstituteTopup ? "Transaction Purpose" : "SaaS Upgrade Plan"}</span>
          <strong class="text-base font-extrabold text-white mt-0.5 block">${planName}</strong>
        </div>
        <div class="text-right">
          <span class="text-[10px] uppercase font-mono tracking-wider text-zinc-500 block">INR Equivalent Cost</span>
          <strong class="text-2xl font-black text-emerald-400 mt-0.5 block">₹${costInr.toLocaleString("en-IN", {minimumFractionDigits: 2, maximumFractionDigits: 2})}</strong>
          <span class="text-[10px] text-zinc-500 font-medium block">calculated in paise (${amount} paise)</span>
        </div>
      </div>

      <div class="space-y-4 mb-8">
        <div>
          <h3 class="text-xs font-bold text-purple-400 uppercase tracking-wider mb-2">Security Header Checksum Verification</h3>
          <div class="bg-zinc-900/50 rounded-xl p-3 border border-zinc-900/80 space-y-2 text-xs">
            <div class="flex items-start justify-between gap-4 border-b border-zinc-900/50 pb-2">
              <span class="font-mono text-[10px] text-zinc-500 shrink-0">X-VERIFY</span>
              <span class="font-mono text-[11px] text-zinc-300 break-all text-right select-all font-semibold">${xVerify}</span>
            </div>
            <p class="text-[10px] text-zinc-500 leading-normal">
              Calculated dynamically via SHA256 hashing of the Base64 Request Payload concatenated with <code class="bg-zinc-950 px-1 py-0.5 rounded text-zinc-400">/pg/v1/pay</code> and your configured Merchant Salt Key.
            </p>
          </div>
        </div>

        <div>
          <h3 class="text-xs font-bold text-purple-400 uppercase tracking-wider mb-2">JSON Request Payload (Decoded Base64)</h3>
          <pre class="bg-[#05030e] text-zinc-400 p-4 rounded-xl border border-zinc-900/80 text-[10px] font-mono overflow-x-auto select-all max-h-48 leading-relaxed">${decodedPayload}</pre>
        </div>
      </div>

      <div class="flex flex-col sm:flex-row gap-3 pt-4 border-t border-zinc-900">
        <form action="${redirectUrl}" method="POST" class="flex-1">
          <input type="hidden" name="txnId" value="${txnId}">
          <input type="hidden" name="userId" value="${userId}">
          <input type="hidden" name="planId" value="${planId || ''}">
          <input type="hidden" name="couponCode" value="${couponCode || ''}">
          <input type="hidden" name="instituteId" value="${instituteId || ''}">
          <input type="hidden" name="amountInr" value="${costInr}">
          <input type="hidden" name="purpose" value="${purpose || ''}">
          <input type="hidden" name="code" value="PAYMENT_SUCCESS">
          <button type="submit" class="w-full bg-purple-600 hover:bg-purple-500 active:scale-95 text-white font-bold py-4.5 rounded-2xl text-sm transition-all shadow-lg shadow-purple-600/10 cursor-pointer">
            ✓ Complete Payment (Simulate Success)
          </button>
        </form>
        
        <form action="${redirectUrl}" method="POST" class="sm:w-1/3">
          <input type="hidden" name="txnId" value="${txnId}">
          <input type="hidden" name="userId" value="${userId}">
          <input type="hidden" name="planId" value="${planId || ''}">
          <input type="hidden" name="couponCode" value="${couponCode || ''}">
          <input type="hidden" name="instituteId" value="${instituteId || ''}">
          <input type="hidden" name="amountInr" value="${costInr}">
          <input type="hidden" name="purpose" value="${purpose || ''}">
          <input type="hidden" name="code" value="PAYMENT_FAILED">
          <button type="submit" class="w-full bg-zinc-900 hover:bg-zinc-850 active:scale-95 text-zinc-400 font-bold py-4.5 rounded-2xl text-sm transition-all border border-zinc-800 cursor-pointer">
            ✗ Cancel / Fail
          </button>
        </form>
      </div>
    </div>
  </body>
  </html>
  `;
  res.send(html);
});

}
