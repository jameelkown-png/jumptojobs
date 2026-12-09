import crypto from 'node:crypto';
import type express from 'express';
import type { AuthRequest } from '../middleware/auth.ts';
import type { PlanStatus, PlanTier } from '../types/career.ts';

export const VALID_PLANS: readonly PlanTier[] = ['free', 'pro_monthly', 'job_pass', 'lifetime'];

export interface PlanConfig {
  id: PlanTier;
  label: string;
  priceDisplay: string;
  billingCycle: string;
  jobsLimit: number | null;
  bulletRewritesLimit: number | null;
  masterAtsChecksLimit: number | null;
}

export const PLAN_CONFIG: Record<PlanTier, PlanConfig> = {
  free: {
    id: 'free',
    label: 'Free',
    priceDisplay: '$0',
    billingCycle: 'forever',
    jobsLimit: 2,
    bulletRewritesLimit: 5,
    masterAtsChecksLimit: 1,
  },
  pro_monthly: {
    id: 'pro_monthly',
    label: 'Pro Monthly',
    priceDisplay: '$19',
    billingCycle: '/month',
    jobsLimit: null,
    bulletRewritesLimit: null,
    masterAtsChecksLimit: null,
  },
  job_pass: {
    id: 'job_pass',
    label: '3-Month Job Pass',
    priceDisplay: '$45',
    billingCycle: 'for 3 months',
    jobsLimit: null,
    bulletRewritesLimit: null,
    masterAtsChecksLimit: null,
  },
  lifetime: {
    id: 'lifetime',
    label: 'Lifetime Access',
    priceDisplay: '$129',
    billingCycle: 'one-time',
    jobsLimit: null,
    bulletRewritesLimit: null,
    masterAtsChecksLimit: null,
  },
};

export function normalizePlanTier(value: unknown): PlanTier {
  if (typeof value === 'string' && VALID_PLANS.includes(value as PlanTier)) {
    return value as PlanTier;
  }
  return 'free';
}

export function normalizePlanStatus(value: unknown): PlanStatus {
  if (value === 'active' || value === 'canceled' || value === 'expired') {
    return value;
  }
  return 'active';
}

export function isPaidPlanActive(user: {
  plan?: string | null;
  planStatus?: string | null;
  planExpiresAt?: Date | string | null;
}): boolean {
  const plan = normalizePlanTier(user.plan);
  if (plan === 'free') return false;
  const status = normalizePlanStatus(user.planStatus);
  if (status === 'expired') return false;
  if (plan === 'lifetime') return status === 'active';
  if (user.planExpiresAt) {
    const expMs = new Date(user.planExpiresAt).getTime();
    if (!Number.isNaN(expMs) && expMs < Date.now()) {
      return false;
    }
  }
  return status === 'active' || status === 'canceled';
}

export function getSupportEmail(): string {
  return process.env.SUPPORT_EMAIL?.trim() || 'support@applydesk.ai';
}

function getVariantIdForPlan(plan: Exclude<PlanTier, 'free'>): string | null {
  if (plan === 'pro_monthly') return process.env.LEMONSQUEEZY_PRO_VARIANT_ID?.trim() || null;
  if (plan === 'job_pass') return process.env.LEMONSQUEEZY_PASS_VARIANT_ID?.trim() || null;
  if (plan === 'lifetime') return process.env.LEMONSQUEEZY_LIFETIME_VARIANT_ID?.trim() || null;
  return null;
}

export function resolvePlanFromVariantId(variantId: string | number | null | undefined): PlanTier | null {
  if (variantId === null || variantId === undefined) return null;
  const idStr = String(variantId).trim();
  if (!idStr) return null;
  if (process.env.LEMONSQUEEZY_PRO_VARIANT_ID?.trim() === idStr) return 'pro_monthly';
  if (process.env.LEMONSQUEEZY_PASS_VARIANT_ID?.trim() === idStr) return 'job_pass';
  if (process.env.LEMONSQUEEZY_LIFETIME_VARIANT_ID?.trim() === idStr) return 'lifetime';
  return null;
}

export function isLemonSqueezyConfigured(): boolean {
  const apiKey = process.env.LEMONSQUEEZY_API_KEY?.trim();
  const storeId = process.env.LEMONSQUEEZY_STORE_ID?.trim();
  const hasAnyVariant = Boolean(
    process.env.LEMONSQUEEZY_PRO_VARIANT_ID?.trim() ||
      process.env.LEMONSQUEEZY_PASS_VARIANT_ID?.trim() ||
      process.env.LEMONSQUEEZY_LIFETIME_VARIANT_ID?.trim()
  );
  return Boolean(apiKey && storeId && hasAnyVariant);
}

export async function createLemonSqueezyCheckoutSession(params: {
  plan: Exclude<PlanTier, 'free'>;
  userId: number;
  email: string;
  displayName?: string | null;
  redirectUrl: string;
}): Promise<{ ok: true; checkoutUrl: string } | { ok: false; statusCode: number; error: string }> {
  const apiKey = process.env.LEMONSQUEEZY_API_KEY?.trim();
  const storeId = process.env.LEMONSQUEEZY_STORE_ID?.trim();
  const variantId = getVariantIdForPlan(params.plan);

  if (!apiKey || !storeId || !variantId) {
    return {
      ok: false,
      statusCode: 503,
      error:
        'Online checkout is not activated yet. Add LEMONSQUEEZY_API_KEY, LEMONSQUEEZY_STORE_ID, and your plan variant IDs in server secrets to go live — or ask your administrator to upgrade your account directly.',
    };
  }

  const response = await fetch('https://api.lemonsqueezy.com/v1/checkouts', {
    method: 'POST',
    headers: {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      data: {
        type: 'checkouts',
        attributes: {
          checkout_data: {
            email: params.email,
            name: params.displayName || undefined,
            custom: {
              user_id: String(params.userId),
              plan: params.plan,
            },
          },
          product_options: {
            redirect_url: params.redirectUrl,
          },
        },
        relationships: {
          store: {
            data: { type: 'stores', id: storeId },
          },
          variant: {
            data: { type: 'variants', id: variantId },
          },
        },
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Lemon Squeezy checkout creation failed:', response.status, errText.slice(0, 300));
    return {
      ok: false,
      statusCode: 502,
      error: 'Unable to start the checkout session right now. Please try again in a moment.',
    };
  }

  const json = (await response.json()) as {
    data?: { attributes?: { url?: string } };
  };
  const checkoutUrl = json?.data?.attributes?.url;
  if (!checkoutUrl || !checkoutUrl.startsWith('https://')) {
    return {
      ok: false,
      statusCode: 502,
      error: 'Checkout provider returned an invalid redirect link.',
    };
  }

  return { ok: true, checkoutUrl };
}

export function verifyLemonSqueezySignature(
  rawBody: Buffer | undefined,
  signatureHeader: string | undefined
): { ok: boolean; statusCode: number; error?: string } {
  const secret = process.env.LEMONSQUEEZY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      statusCode: 503,
      error: 'Webhook signing secret is not configured on the server.',
    };
  }
  if (!rawBody || rawBody.length === 0 || !signatureHeader || !/^[0-9a-f]{64}$/i.test(signatureHeader.trim())) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Missing or invalid webhook signature.',
    };
  }

  const expectedHex = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const providedBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'hex');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Webhook signature verification failed.',
    };
  }

  return { ok: true, statusCode: 200 };
}

export function createAiRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}): express.RequestHandler {
  const store = new Map<string, number[]>();

  return (req: AuthRequest, res: express.Response, next: express.NextFunction) => {
    const key = req.dbUser
      ? `${options.bucketName}:u:${req.dbUser.id}`
      : `${options.bucketName}:ip:${req.ip || 'unknown'}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const timestamps = (store.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= options.maxRequests) {
      const oldest = timestamps[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Too many AI requests in a short window. Please wait ${retryAfterSec} seconds and try again.`,
        retryable: true,
      });
    }

    timestamps.push(now);
    store.set(key, timestamps);

    // Opportunistic cleanup so memory stays bounded
    if (store.size > 2000) {
      for (const [k, list] of store.entries()) {
        const fresh = list.filter((ts) => ts > cutoff);
        if (fresh.length === 0) store.delete(k);
        else store.set(k, fresh);
      }
    }

    return next();
  };
}
