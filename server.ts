import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import multer from 'multer';
import mammoth from 'mammoth';
import { z } from 'zod';
import {
  ADMIN_EMAIL,
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  addSupportMessage,
  adminResetUserProfile,
  createCompleteJobWorkspace,
  createNewResumeVersion,
  createSupportTicket,
  deleteJobRecord,
  deleteUserAccountAndData,
  findDuplicateJob,
  getAdminOverviewData,
  getCoverLetterById,
  getDashboardStats,
  getOrCreateMasterProfile,
  getOrCreateSiteSettings,
  getSupportTicketOwnerId,
  getTailoredResumeById,
  getUserBillingSummary,
  getUserJobById,
  incrementUserUsage,
  listAllSupportTicketsForAdmin,
  listUserJobs,
  listUserSupportTickets,
  markSupportTicketRead,
  saveMasterAtsAudit,
  saveMasterProfile,
  setUserDisabledStatus,
  updateCoverLetterContent,
  updateJobTrackerFields,
  updateSiteSettings,
  updateSupportTicketByAdmin,
  updateTailoredResume,
  updateUserPlanById,
  upsertApplicationPrep,
  upsertInterviewPrep,
} from './src/db/repository.ts';
import { hasProfileCareerContent } from './src/db/seedProfile.ts';
import { fetchJobPageContent, normalizeJobUrl } from './src/server/urlExtractor.ts';
import {
  AiServiceError,
  analyzeJobDescription,
  evaluateMasterResumeAts,
  extractJobPostingFromMedia,
  generateApplicationPrepDraft,
  generateCoverLetterDraft,
  generateInterviewPrepGuide,
  generateSupportBotReply,
  generateTailoredResumeAndAts,
  parseCvIntoMasterProfile,
  rewriteResumeBullet,
  toFriendlyAiError,
  tryGeminiUrlExtraction,
} from './src/server/geminiService.ts';
import {
  buildDocumentFileBaseName,
  buildMasterResumeContent,
  generateCoverLetterDocxBuffer,
  generateCoverLetterPdfBuffer,
  generateResumeDocxBuffer,
  generateResumePdfBuffer,
  normalizeExportTemplate,
} from './src/server/documentGenerator.ts';
import {
  mergeProfileVisualsIntoResume,
  sanitizePhotoDataUrl,
  sanitizeRegionalDetails,
} from './src/lib/photoUtils.ts';
import {
  createAiRateLimiter,
  createLemonSqueezyCheckoutSession,
  normalizePlanTier,
  resolvePlanFromVariantId,
  verifyLemonSqueezySignature,
} from './src/server/billingService.ts';
import {
  APPLICATION_STATUSES,
  type ApplicationStatus,
  type PlanStatus,
  type PlanTier,
  type SupportTicketRecord,
} from './src/types/career.ts';
import { liveSupportHub } from './src/server/liveSupportHub.ts';

const app = express();
const PORT = 3000;

app.disable('x-powered-by');

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

app.use(
  express.json({
    limit: '4mb',
    verify: (req, _res, buf) => {
      (req as AuthRequest).rawBody = buf;
    },
  })
);

const aiHeavyRateLimit = createAiRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 8,
  bucketName: 'ai-heavy',
});

const aiRewriteRateLimit = createAiRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  bucketName: 'ai-rewrite',
});

const supportRateLimit = createAiRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 25,
  bucketName: 'support-messages',
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

function handleSingleFileUpload(req: AuthRequest, res: express.Response, next: express.NextFunction) {
  upload.single('file')(req, res, (err: unknown) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'This file is larger than 15 MB. Please upload a smaller image, PDF, DOCX, or TXT file.',
      });
    }
    return res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to read the uploaded file. Please try again.',
    });
  });
}

type ValidatedJobUpload =
  | { kind: 'image'; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' }
  | { kind: 'pdf'; mimeType: 'application/pdf' }
  | { kind: 'docx'; mimeType: string }
  | { kind: 'txt'; mimeType: 'text/plain' };

function detectValidatedJobUpload(
  buffer: Buffer,
  originalName: string,
  claimedMime: string
): ValidatedJobUpload | null {
  if (!buffer || buffer.length < 4) return null;
  const ext = path.extname(originalName || '').toLowerCase();
  const mime = (claimedMime || '').toLowerCase();

  // PNG magic bytes: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { kind: 'image', mimeType: 'image/png' };
  }
  // JPEG magic bytes: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { kind: 'image', mimeType: 'image/jpeg' };
  }
  // WEBP magic bytes: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { kind: 'image', mimeType: 'image/webp' };
  }
  // GIF magic bytes: GIF8
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') {
    return { kind: 'image', mimeType: 'image/gif' };
  }
  // PDF magic bytes: %PDF
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return { kind: 'pdf', mimeType: 'application/pdf' };
  }
  // DOCX (ZIP container PK\x03\x04)
  if (
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04 &&
    (ext === '.docx' ||
      mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  ) {
    return {
      kind: 'docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }
  // Plain text (.txt) — reject binary null bytes
  if (ext === '.txt' || mime === 'text/plain') {
    const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
    if (!sample.includes(0x00)) {
      return { kind: 'txt', mimeType: 'text/plain' };
    }
  }

  return null;
}

function sendAiRouteError(res: express.Response, error: unknown, fallbackMessage: string) {
  const friendly =
    error instanceof AiServiceError ? error : toFriendlyAiError(error, fallbackMessage);
  return res.status(friendly.statusCode).json({
    error: friendly.message,
    retryable: friendly.retryable,
  });
}

function sanitizeContentDispositionName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Public safe site configuration (brand name, tagline, announcement, maintenance status)
app.get('/api/site-config', async (_req, res) => {
  try {
    const settings = await getOrCreateSiteSettings();
    res.json(settings);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load site configuration.' });
  }
});

// Dashboard bootstrap (profile + stats + jobs + billing + admin flag + live site settings)
app.get('/api/bootstrap', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const [profile, stats, jobs, billing] = await Promise.all([
      getOrCreateMasterProfile(user.id, user.email, user.displayName),
      getDashboardStats(user.id),
      listUserJobs(user.id),
      getUserBillingSummary(user.id, Boolean(req.isAdmin)),
    ]);
    res.json({
      user,
      isAdmin: Boolean(req.isAdmin),
      siteSettings: req.siteSettings,
      billing,
      profile,
      stats,
      jobs,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load workspace.';
    res.status(500).json({ error: message });
  }
});

// Billing & Subscription Status
app.get('/api/billing/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const billing = await getUserBillingSummary(req.dbUser!.id, Boolean(req.isAdmin));
    res.json(billing);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load billing status.',
    });
  }
});

// Start Lemon Squeezy checkout session for a paid plan
app.post('/api/billing/checkout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const schema = z.object({
      plan: z.enum(['pro_monthly', 'job_pass', 'lifetime']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please select a valid paid plan.' });
    }

    const appUrl =
      process.env.APP_URL && /^https?:\/\//i.test(process.env.APP_URL.trim())
        ? process.env.APP_URL.trim().replace(/\/+$/, '')
        : `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const session = await createLemonSqueezyCheckoutSession({
      plan: parsed.data.plan,
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      redirectUrl: `${appUrl}/?checkout=success`,
    });

    if (!session.ok) {
      return res.status(session.statusCode).json({ error: session.error });
    }

    return res.json({ checkoutUrl: session.checkoutUrl });
  } catch (error: unknown) {
    console.error('Billing checkout error:', error);
    return res.status(500).json({
      error: 'Unable to initiate checkout right now. Please try again shortly.',
    });
  }
});

// Lemon Squeezy Webhook (strictly verified via HMAC-SHA256 on raw request bytes)
app.post('/api/billing/webhook', async (req: AuthRequest, res) => {
  try {
    const signature = req.get('x-signature') || req.get('X-Signature');
    const verified = verifyLemonSqueezySignature(req.rawBody, signature);
    if (!verified.ok) {
      return res.status(verified.statusCode).json({ error: verified.error });
    }

    const payload = req.body as {
      meta?: {
        event_name?: string;
        custom_data?: { user_id?: string | number; plan?: string };
      };
      data?: {
        id?: string;
        attributes?: {
          customer_id?: string | number;
          variant_id?: string | number;
          first_order_item?: { variant_id?: string | number };
          renews_at?: string | null;
          ends_at?: string | null;
          status?: string;
        };
      };
    };

    const eventName = payload?.meta?.event_name || '';
    const rawUserId = payload?.meta?.custom_data?.user_id;
    const targetUserId = Number(rawUserId);
    if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
      return res.status(200).json({ received: true, ignored: 'No matching user_id in custom_data' });
    }

    const attrs = payload?.data?.attributes || {};
    const variantId = attrs.variant_id ?? attrs.first_order_item?.variant_id;
    const planFromVariant = resolvePlanFromVariantId(variantId);
    const planFromCustom = payload?.meta?.custom_data?.plan
      ? normalizePlanTier(payload.meta.custom_data.plan)
      : null;
    const resolvedPlan: PlanTier =
      planFromVariant || (planFromCustom && planFromCustom !== 'free' ? planFromCustom : 'pro_monthly');

    const customerId = attrs.customer_id !== undefined ? String(attrs.customer_id) : undefined;
    const subscriptionId = payload?.data?.id ? String(payload.data.id) : undefined;

    if (
      eventName === 'order_created' ||
      eventName === 'subscription_created' ||
      eventName === 'subscription_updated' ||
      eventName === 'subscription_payment_success'
    ) {
      let planExpiresAt: Date | null = null;
      if (resolvedPlan === 'job_pass') {
        planExpiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000);
      } else if (attrs.renews_at || attrs.ends_at) {
        const parsedDate = new Date(attrs.ends_at || attrs.renews_at || '');
        if (!Number.isNaN(parsedDate.getTime())) planExpiresAt = parsedDate;
      }

      const planStatus: PlanStatus =
        attrs.status === 'cancelled' || attrs.status === 'canceled'
          ? 'canceled'
          : attrs.status === 'expired'
            ? 'expired'
            : 'active';

      await updateUserPlanById(targetUserId, {
        plan: resolvedPlan,
        planStatus,
        planExpiresAt,
        billingProvider: 'lemonsqueezy',
        billingCustomerId: customerId,
        billingSubscriptionId: subscriptionId,
      });
    } else if (eventName === 'subscription_cancelled') {
      const endsAt = attrs.ends_at ? new Date(attrs.ends_at) : null;
      await updateUserPlanById(targetUserId, {
        plan: resolvedPlan,
        planStatus: 'canceled',
        planExpiresAt: endsAt && !Number.isNaN(endsAt.getTime()) ? endsAt : null,
        billingProvider: 'lemonsqueezy',
        billingCustomerId: customerId,
        billingSubscriptionId: subscriptionId,
      });
    } else if (eventName === 'subscription_expired' || eventName === 'order_refunded') {
      await updateUserPlanById(targetUserId, {
        plan: 'free',
        planStatus: 'expired',
        planExpiresAt: new Date(),
        billingProvider: 'lemonsqueezy',
      });
    }

    return res.status(200).json({ received: true });
  } catch (error: unknown) {
    console.error('Billing webhook processing error:', error);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// Self-service GDPR / DPDP account & all personal data deletion
app.delete('/api/account', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      confirmation: z.literal('DELETE'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Please type DELETE to confirm permanent account and data deletion.',
      });
    }

    const result = await deleteUserAccountAndData(req.dbUser!.id, ADMIN_EMAIL);
    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Unable to delete account.' });
    }

    return res.json({ deleted: true });
  } catch (error: unknown) {
    return res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to delete account.',
    });
  }
});

// Master Career Profile
app.get('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    res.json(profile);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to fetch profile.' });
  }
});

app.put('/api/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const body = req.body as { profileData?: unknown; isVerified?: boolean };
    if (!body?.profileData || typeof body.profileData !== 'object') {
      return res.status(400).json({ error: 'Invalid profile payload.' });
    }
    const rawProfile = body.profileData as Record<string, unknown>;
    if (
      typeof rawProfile.photoDataUrl === 'string' &&
      rawProfile.photoDataUrl.trim().length > 0 &&
      !sanitizePhotoDataUrl(rawProfile.photoDataUrl)
    ) {
      return res.status(400).json({
        error: 'Invalid profile photo format or size. Upload a JPG, PNG, or WebP portrait.',
      });
    }
    const sanitizedProfileData = {
      ...(rawProfile as unknown as Parameters<typeof saveMasterProfile>[1]),
      photoDataUrl: sanitizePhotoDataUrl(rawProfile.photoDataUrl),
      showEuropassPhoto: Boolean(rawProfile.showEuropassPhoto),
      regionalDetails: sanitizeRegionalDetails(rawProfile.regionalDetails),
    };
    const updated = await saveMasterProfile(
      user.id,
      sanitizedProfileData,
      { isVerified: typeof body.isVerified === 'boolean' ? body.isVerified : undefined }
    );
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save profile.' });
  }
});

// Upload CV (PDF, DOCX, or TXT) to extract verified Master Career Profile preview
app.post('/api/profile/parse-cv', requireAuth, aiHeavyRateLimit, handleSingleFileUpload, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Please select a PDF, DOCX, or TXT CV file.' });
    }
    if (!file.buffer || file.buffer.length === 0) {
      return res.status(400).json({ error: 'The selected file appears to be empty.' });
    }

    const ext = path.extname(file.originalname).toLowerCase();
    const existing = await getOrCreateMasterProfile(user.id, user.email, user.displayName);

    let parsedResult;
    let rawText = '';

    if (ext === '.pdf' || file.mimetype === 'application/pdf') {
      parsedResult = await parseCvIntoMasterProfile(
        { pdfBase64: file.buffer.toString('base64') },
        existing.profileData
      );
      rawText = parsedResult.rawExtractedSummary;
    } else if (
      ext === '.docx' ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      const extracted = await mammoth.extractRawText({ buffer: file.buffer });
      rawText = extracted.value;
      if (!rawText.trim()) {
        return res.status(400).json({ error: 'Could not extract readable text from this DOCX file.' });
      }
      parsedResult = await parseCvIntoMasterProfile({ text: rawText }, existing.profileData);
    } else if (ext === '.txt' || file.mimetype === 'text/plain') {
      rawText = file.buffer.toString('utf-8');
      if (!rawText.trim()) {
        return res.status(400).json({ error: 'The uploaded TXT file is empty.' });
      }
      parsedResult = await parseCvIntoMasterProfile({ text: rawText }, existing.profileData);
    } else {
      return res.status(400).json({ error: 'Unsupported file type. Please upload PDF, DOCX, or TXT.' });
    }

    res.json({
      fileName: file.originalname,
      profileData: parsedResult.profileData,
      parsingNotes: parsedResult.notes,
      rawText: rawText.slice(0, 12000),
    });
  } catch (error: unknown) {
    console.error('CV upload parse failed:', error);
    return sendAiRouteError(res, error, 'Could not parse the uploaded CV. Please try again.');
  }
});

// Commit verified CV upload to Master Profile
app.post('/api/profile/confirm-cv', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const { profileData, fileName, rawText } = req.body as {
      profileData?: unknown;
      fileName?: string;
      rawText?: string;
    };
    if (!profileData || typeof profileData !== 'object') {
      return res.status(400).json({ error: 'Missing parsed profile data.' });
    }
    const saved = await saveMasterProfile(
      user.id,
      profileData as Parameters<typeof saveMasterProfile>[1],
      {
        isVerified: true,
        uploadedCvName: fileName || 'Uploaded CV',
        uploadedCvRawText: rawText || null,
      }
    );
    res.json(saved);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to save verified CV.',
    });
  }
});

// Evaluate & persist Master Resume ATS Readiness Score (0-100)
app.post('/api/profile/ats-score', requireAuth, aiHeavyRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (!req.siteSettings?.enableMasterAtsScore && !req.isAdmin) {
      return res.status(403).json({
        error: 'Master Resume ATS scoring is currently disabled by the administrator.',
      });
    }

    const billingBefore = await getUserBillingSummary(user.id, Boolean(req.isAdmin));
    if (
      billingBefore.usage.masterAtsChecksLimit !== null &&
      billingBefore.usage.masterAtsChecksUsed >= billingBefore.usage.masterAtsChecksLimit
    ) {
      return res.status(402).json({
        code: 'PLAN_LIMIT_REACHED',
        feature: 'master_ats_score',
        error: `You have used your ${billingBefore.usage.masterAtsChecksLimit} free deep AI ATS audit. Upgrade to Pro for unlimited Master Resume audits.`,
      });
    }

    const record = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    if (!hasProfileCareerContent(record.profileData)) {
      return res.status(400).json({
        error:
          'Your Master Career Profile is empty. Upload your CV or add your work history before calculating an ATS score.',
      });
    }

    const audit = await evaluateMasterResumeAts(record.profileData);
    const updated = await saveMasterAtsAudit(user.id, audit);
    await incrementUserUsage(user.id, 'masterAtsChecksCount');
    res.json(updated || { ...record, masterAtsScore: audit.overallScore, masterAtsAudit: audit });
  } catch (error: unknown) {
    console.error('Master ATS evaluation failed:', error);
    return sendAiRouteError(res, error, 'Could not evaluate your Master Resume ATS score. Please try again.');
  }
});

// AI Rewrite single experience bullet (ATS-optimized)
app.post('/api/profile/rewrite-bullet', requireAuth, aiRewriteRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const billingBefore = await getUserBillingSummary(user.id, Boolean(req.isAdmin));
    if (
      billingBefore.usage.bulletRewritesLimit !== null &&
      billingBefore.usage.bulletRewritesUsed >= billingBefore.usage.bulletRewritesLimit
    ) {
      return res.status(402).json({
        code: 'PLAN_LIMIT_REACHED',
        feature: 'bullet_rewrite',
        error: `You have used all ${billingBefore.usage.bulletRewritesLimit} free AI bullet rewrites. Upgrade to Pro for unlimited AI bullet rewrites.`,
      });
    }

    const schema = z.object({
      bullet: z.string().trim().min(3, 'Enter a short description before rewriting.').max(600),
      roleTitle: z.string().trim().max(120).optional(),
      company: z.string().trim().max(120).optional(),
      targetKeywords: z.array(z.string().trim().max(60)).max(8).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid bullet rewrite request.',
      });
    }
    const result = await rewriteResumeBullet(parsed.data);
    await incrementUserUsage(user.id, 'bulletRewritesCount');
    res.json(result);
  } catch (error: unknown) {
    console.error('Bullet rewrite failed:', error);
    return sendAiRouteError(res, error, 'Could not rewrite this bullet right now. Please try again.');
  }
});

// Export Master Resume (PDF or DOCX)
app.get('/api/profile/export/:format', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const format = req.params.format;
    if (format !== 'pdf' && format !== 'docx') {
      return res.status(400).json({ error: 'Format must be pdf or docx.' });
    }
    const record = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const showPhotoQuery =
      req.query.showPhoto === '1'
        ? true
        : req.query.showPhoto === '0'
          ? false
          : undefined;
    const content = mergeProfileVisualsIntoResume(
      buildMasterResumeContent(record.profileData),
      record.profileData,
      showPhotoQuery !== undefined ? { showEuropassPhoto: showPhotoQuery } : undefined
    );
    const baseName = buildDocumentFileBaseName(record.profileData, 'Master', 'Resume', 'CV');
    const template = normalizeExportTemplate(req.query.template);

    if (format === 'pdf') {
      const buf = await generateResumePdfBuffer(content, template);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeContentDispositionName(`${baseName}.pdf`)}"`
      );
      return res.send(buf);
    }

    const buf = await generateResumeDocxBuffer(content, template);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeContentDispositionName(`${baseName}.docx`)}"`
    );
    return res.send(buf);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to export master resume.',
    });
  }
});

// Step 1: Fetch & inspect a job URL (returns extracted text or explicit access-blocked fallback)
app.post('/api/jobs/extract-url', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const schema = z.object({ url: z.string().min(6) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid job URL.' });
    }

    const rawUrl = parsed.data.url.trim();
    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeJobUrl(rawUrl);
    } catch {
      return res.status(400).json({ error: 'That does not look like a valid http:// or https:// job link.' });
    }

    const duplicate = await findDuplicateJob(user.id, { normalizedUrl });
    const direct = await fetchJobPageContent(rawUrl);

    if (direct.ok && direct.extractedText) {
      return res.json({
        ok: true,
        sourceMethod: direct.sourceMethod,
        normalizedUrl: direct.normalizedUrl,
        extractedText: direct.extractedText,
        duplicateJob: duplicate
          ? { id: duplicate.id, company: duplicate.company, jobTitle: duplicate.jobTitle }
          : null,
      });
    }

    // Secondary attempt via Gemini urlContext (strictly forbids guessing)
    const fallback = await tryGeminiUrlExtraction(rawUrl);
    if (fallback.ok && fallback.text) {
      return res.json({
        ok: true,
        sourceMethod: 'gemini_url_context',
        normalizedUrl,
        extractedText: fallback.text,
        duplicateJob: duplicate
          ? { id: duplicate.id, company: duplicate.company, jobTitle: duplicate.jobTitle }
          : null,
      });
    }

    return res.json({
      ok: false,
      sourceMethod: 'blocked',
      normalizedUrl,
      reason:
        direct.reason ||
        'This job site blocked automated retrieval. Please paste the full job description text directly so we never guess or fabricate requirements.',
      duplicateJob: duplicate
        ? { id: duplicate.id, company: duplicate.company, jobTitle: duplicate.jobTitle }
        : null,
    });
  } catch (error: unknown) {
    res.status(400).json({
      error: error instanceof Error ? error.message : 'Unable to fetch job URL.',
    });
  }
});

// Step 1B: Extract job description text from an uploaded hiring poster image or document file
app.post(
  '/api/jobs/extract-file',
  requireAuth,
  aiHeavyRateLimit,
  handleSingleFileUpload,
  async (req: AuthRequest, res) => {
    try {
      if (!req.siteSettings?.enableJobProcessing && !req.isAdmin) {
        return res.status(503).json({
          error: 'Job analysis and tailoring is temporarily paused by the administrator.',
        });
      }

      const file = req.file;
      if (!file) {
        return res.status(400).json({
          error: 'Please select a job hiring poster image (PNG, JPG, WEBP) or document (PDF, DOCX, TXT).',
        });
      }
      if (!file.buffer || file.buffer.length === 0) {
        return res.status(400).json({ error: 'The selected file appears to be empty.' });
      }

      const detected = detectValidatedJobUpload(file.buffer, file.originalname, file.mimetype);
      if (!detected) {
        return res.status(400).json({
          error:
            'Unsupported or invalid file format. Please upload a PNG, JPG, WEBP, GIF hiring poster image or a PDF, DOCX, or TXT job file.',
        });
      }

      let extractedText = '';

      if (detected.kind === 'image' || detected.kind === 'pdf') {
        const result = await extractJobPostingFromMedia({
          base64: file.buffer.toString('base64'),
          mimeType: detected.mimeType,
          fileName: file.originalname,
        });
        if (!result.ok || !result.text) {
          return res.status(400).json({
            error:
              result.reason ||
              'Could not extract a job posting from this upload. Please try a clearer image or paste the job description.',
          });
        }
        extractedText = result.text;
      } else if (detected.kind === 'docx') {
        const extracted = await mammoth.extractRawText({ buffer: file.buffer });
        extractedText = (extracted.value || '').trim();
      } else {
        extractedText = file.buffer.toString('utf-8').trim();
      }

      if (extractedText.length < 40) {
        return res.status(400).json({
          error:
            'The uploaded file did not contain enough job description text (minimum 40 characters). Please upload a complete posting or paste the description directly.',
        });
      }

      return res.json({
        ok: true,
        fileName: file.originalname,
        fileKind: detected.kind,
        extractedText: extractedText.slice(0, 18000),
      });
    } catch (error: unknown) {
      console.error('Job file/poster extraction failed:', error);
      return sendAiRouteError(
        res,
        error,
        'Could not read the uploaded job poster or file. Please try again.'
      );
    }
  }
);

// Full independent pipeline: Analyze Job -> Tailor New CV -> ATS Analysis -> Cover Letter
app.post('/api/jobs/process', requireAuth, aiHeavyRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    if (!req.siteSettings?.enableJobProcessing && !req.isAdmin) {
      return res.status(503).json({
        error: 'Job analysis and tailoring is temporarily paused by the administrator.',
      });
    }

    const billingBefore = await getUserBillingSummary(user.id, Boolean(req.isAdmin));
    if (
      billingBefore.usage.jobsLimit !== null &&
      billingBefore.usage.jobsUsed >= billingBefore.usage.jobsLimit
    ) {
      return res.status(402).json({
        code: 'PLAN_LIMIT_REACHED',
        feature: 'job_tailoring',
        error: `You have reached the Free plan limit of ${billingBefore.usage.jobsLimit} tailored job applications. Upgrade to Pro for unlimited tailored resumes and cover letters.`,
      });
    }
    const schema = z.object({
      jobUrl: z.string().optional().nullable(),
      rawDescription: z
        .string()
        .min(40, 'Please provide a complete job description (at least 40 characters).'),
      allowDuplicate: z.boolean().optional(),
      focusNotes: z.string().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job input.' });
    }

    const { jobUrl, rawDescription, allowDuplicate, focusNotes } = parsed.data;
    let normalizedUrl: string | null = null;
    if (jobUrl && jobUrl.trim()) {
      try {
        normalizedUrl = normalizeJobUrl(jobUrl.trim());
      } catch {
        normalizedUrl = null;
      }
    }

    const profileRecord = await getOrCreateMasterProfile(user.id, user.email, user.displayName);

    if (!hasProfileCareerContent(profileRecord.profileData)) {
      return res.status(400).json({
        error:
          'Your Master Career Profile is currently empty. Please upload your CV or enter your background on the Master Resume page before analyzing a job.',
      });
    }

    // 1. Analyze job description
    const analysisData = await analyzeJobDescription(rawDescription, jobUrl || null);

    // 2. Duplicate check unless user explicitly confirmed creating a fresh independent entry
    if (!allowDuplicate) {
      const duplicate = await findDuplicateJob(user.id, {
        normalizedUrl,
        company: analysisData.company,
        jobTitle: analysisData.jobTitle,
      });
      if (duplicate) {
        return res.status(409).json({
          duplicate: true,
          existingJob: {
            id: duplicate.id,
            company: duplicate.company,
            jobTitle: duplicate.jobTitle,
            createdAt: duplicate.createdAt.toISOString(),
          },
          error: `You already analyzed "${duplicate.jobTitle}" at ${duplicate.company}. Open the existing workspace or confirm creating a separate tailoring run.`,
        });
      }
    }

    // 3. Independent tailored resume & honest estimated ATS analysis from Master Career Profile
    const tailored = await generateTailoredResumeAndAts(
      profileRecord.profileData,
      analysisData,
      rawDescription,
      focusNotes
    );

    // 4. Personalized cover letter
    const coverLetter = await generateCoverLetterDraft(
      profileRecord.profileData,
      analysisData,
      tailored.resumeContent
    );

    const resumeFileBaseName = buildDocumentFileBaseName(
      profileRecord.profileData,
      analysisData.company,
      analysisData.jobTitle,
      'CV'
    );
    const coverLetterFileBaseName = buildDocumentFileBaseName(
      profileRecord.profileData,
      analysisData.company,
      analysisData.jobTitle,
      'CoverLetter'
    );

    // 5. Persist independent job record, tailored CV v1, and cover letter
    const createdJob = await createCompleteJobWorkspace({
      userId: user.id,
      jobUrl: jobUrl?.trim() || null,
      normalizedUrl,
      rawDescription,
      analysisData,
      resumeFileBaseName,
      resumeContent: tailored.resumeContent,
      whatChanged: tailored.whatChanged,
      changeHighlights: tailored.changeHighlights,
      atsAnalysis: tailored.atsAnalysis,
      coverLetterFileBaseName,
      coverLetter,
    });

    const stats = await getDashboardStats(user.id);
    res.status(201).json({ job: createdJob, stats });
  } catch (error: unknown) {
    console.error('Job processing pipeline error:', error);
    return sendAiRouteError(res, error, 'Failed to process job application pipeline. Please try again.');
  }
});

// List jobs
app.get('/api/jobs', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const [list, stats] = await Promise.all([listUserJobs(user.id), getDashboardStats(user.id)]);
    res.json({ jobs: list, stats });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load jobs.' });
  }
});

// Single job
app.get('/api/jobs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });
    const job = await getUserJobById(user.id, jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });
    res.json(job);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load job.' });
  }
});

// Update tracker fields
app.patch('/api/jobs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const body = req.body as {
      status?: ApplicationStatus;
      appliedDate?: string | null;
      followUpDate?: string | null;
      interviewStatus?: string | null;
      notes?: string | null;
    };

    if (body.status && !APPLICATION_STATUSES.includes(body.status)) {
      return res.status(400).json({ error: 'Invalid application status.' });
    }

    const updated = await updateJobTrackerFields(user.id, jobId, {
      status: body.status,
      appliedDate: body.appliedDate,
      followUpDate: body.followUpDate,
      interviewStatus: body.interviewStatus,
      notes: body.notes,
    });
    if (!updated) return res.status(404).json({ error: 'Job not found.' });

    const [fullJob, stats] = await Promise.all([
      getUserJobById(user.id, jobId),
      getDashboardStats(user.id),
    ]);
    res.json({ job: fullJob, stats });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update job.' });
  }
});

// Delete job
app.delete('/api/jobs/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });
    const deleted = await deleteJobRecord(user.id, jobId);
    if (!deleted) return res.status(404).json({ error: 'Job not found.' });
    const stats = await getDashboardStats(user.id);
    res.json({ deleted: true, stats });
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete job.' });
  }
});

// Regenerate a new tracked version of a tailored resume for an existing job (always from Master Profile)
app.post('/api/jobs/:id/regenerate-resume', requireAuth, aiHeavyRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const job = await getUserJobById(user.id, jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });

    const focusNotes = typeof req.body?.focusNotes === 'string' ? req.body.focusNotes.trim() : null;
    const profileRecord = await getOrCreateMasterProfile(user.id, user.email, user.displayName);

    const tailored = await generateTailoredResumeAndAts(
      profileRecord.profileData,
      job.analysisData,
      job.rawDescription,
      focusNotes
    );

    const fileBaseName = buildDocumentFileBaseName(
      profileRecord.profileData,
      job.company,
      job.jobTitle,
      'CV'
    );

    const newVersion = await createNewResumeVersion({
      userId: user.id,
      jobId: job.id,
      fileBaseName,
      resumeContent: tailored.resumeContent,
      whatChanged: tailored.whatChanged,
      changeHighlights: tailored.changeHighlights,
      atsAnalysis: tailored.atsAnalysis,
      focusNotes,
    });

    const [updatedJob, stats] = await Promise.all([
      getUserJobById(user.id, job.id),
      getDashboardStats(user.id),
    ]);
    res.status(201).json({ resume: newVersion, job: updatedJob, stats });
  } catch (error: unknown) {
    return sendAiRouteError(res, error, 'Failed to regenerate tailored resume. Please try again.');
  }
});

// Edit an existing tailored resume directly
app.put('/api/resumes/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const resumeId = Number(req.params.id);
    if (!Number.isInteger(resumeId)) return res.status(400).json({ error: 'Invalid resume ID.' });
    const { resumeContent } = req.body as { resumeContent?: unknown };
    if (!resumeContent || typeof resumeContent !== 'object') {
      return res.status(400).json({ error: 'Invalid resume content.' });
    }
    const updated = await updateTailoredResume(
      user.id,
      resumeId,
      resumeContent as Parameters<typeof updateTailoredResume>[2]
    );
    if (!updated) return res.status(404).json({ error: 'Tailored resume not found.' });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update resume.' });
  }
});

// Download tailored resume as PDF or DOCX with FirstName_LastName_Company_JobTitle_CV.{pdf|docx}
app.get('/api/resumes/:id/export/:format', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const resumeId = Number(req.params.id);
    const format = req.params.format;
    if (!Number.isInteger(resumeId) || (format !== 'pdf' && format !== 'docx')) {
      return res.status(400).json({ error: 'Invalid export request.' });
    }

    const resume = await getTailoredResumeById(user.id, resumeId);
    if (!resume) return res.status(404).json({ error: 'Tailored resume not found.' });

    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const job = await getUserJobById(user.id, resume.jobId);
    const fileBaseName = job
      ? buildDocumentFileBaseName(profile.profileData, job.company, job.jobTitle, 'CV')
      : resume.fileBaseName;

    const template = normalizeExportTemplate(req.query.template);
    const showPhotoQuery =
      req.query.showPhoto === '1'
        ? true
        : req.query.showPhoto === '0'
          ? false
          : undefined;
    const hydratedContent = mergeProfileVisualsIntoResume(
      resume.resumeContent,
      profile.profileData,
      showPhotoQuery !== undefined ? { showEuropassPhoto: showPhotoQuery } : undefined
    );

    if (format === 'pdf') {
      const buf = await generateResumePdfBuffer(hydratedContent, template);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeContentDispositionName(`${fileBaseName}.pdf`)}"`
      );
      return res.send(buf);
    }

    const buf = await generateResumeDocxBuffer(hydratedContent, template);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeContentDispositionName(`${fileBaseName}.docx`)}"`
    );
    return res.send(buf);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to export resume.' });
  }
});

// Update Cover Letter
app.put('/api/cover-letters/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const letterId = Number(req.params.id);
    if (!Number.isInteger(letterId)) return res.status(400).json({ error: 'Invalid cover letter ID.' });
    const schema = z.object({
      subject: z.string().min(1),
      salutation: z.string().min(1),
      paragraphs: z.array(z.string().min(1)).min(1),
      signOff: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid cover letter fields.' });

    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const fullName =
      [profile.profileData.firstName, profile.profileData.lastName].filter(Boolean).join(' ') || 'Candidate';
    const fullText = [
      `Subject: ${parsed.data.subject}`,
      '',
      parsed.data.salutation,
      '',
      ...parsed.data.paragraphs.flatMap((p) => [p, '']),
      parsed.data.signOff,
      fullName,
    ].join('\n');

    const updated = await updateCoverLetterContent(user.id, letterId, {
      ...parsed.data,
      fullText,
    });
    if (!updated) return res.status(404).json({ error: 'Cover letter not found.' });
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to save cover letter.' });
  }
});

// Export Cover Letter (PDF or DOCX)
app.get('/api/cover-letters/:id/export/:format', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const letterId = Number(req.params.id);
    const format = req.params.format;
    if (!Number.isInteger(letterId) || (format !== 'pdf' && format !== 'docx')) {
      return res.status(400).json({ error: 'Invalid export request.' });
    }

    const letter = await getCoverLetterById(user.id, letterId);
    if (!letter) return res.status(404).json({ error: 'Cover letter not found.' });

    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const job = await getUserJobById(user.id, letter.jobId);
    const fileBaseName = job
      ? buildDocumentFileBaseName(profile.profileData, job.company, job.jobTitle, 'CoverLetter')
      : letter.fileBaseName;

    if (format === 'pdf') {
      const buf = await generateCoverLetterPdfBuffer(profile.profileData, letter);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${sanitizeContentDispositionName(`${fileBaseName}.pdf`)}"`
      );
      return res.send(buf);
    }

    const buf = await generateCoverLetterDocxBuffer(profile.profileData, letter);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${sanitizeContentDispositionName(`${fileBaseName}.docx`)}"`
    );
    return res.send(buf);
  } catch (error: unknown) {
    res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to export cover letter.' });
  }
});

// Application Assistant: Generate screening answers grounded in Master Profile
app.post('/api/jobs/:id/application-prep/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const job = await getUserJobById(user.id, jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });

    const customQuestions = Array.isArray(req.body?.customQuestions)
      ? req.body.customQuestions.filter((q: unknown): q is string => typeof q === 'string' && q.trim().length > 0)
      : [];

    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const draft = await generateApplicationPrepDraft(profile.profileData, job.analysisData, customQuestions);

    const saved = await upsertApplicationPrep(user.id, job.id, {
      screeningItems: draft.screeningItems,
      missingInfoPrompts: draft.missingInfoPrompts,
      userApproved: false,
    });

    res.json(saved);
  } catch (error: unknown) {
    return sendAiRouteError(res, error, 'Failed to prepare application answers. Please try again.');
  }
});

// Application Assistant: Save user edits or explicitly approve application
app.put('/api/jobs/:id/application-prep', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const job = await getUserJobById(user.id, jobId);
    if (!job) return res.status(404).json({ error: 'Job not found.' });

    const { screeningItems, missingInfoPrompts, userApproved, markStatus } = req.body as {
      screeningItems?: unknown;
      missingInfoPrompts?: unknown;
      userApproved?: boolean;
      markStatus?: ApplicationStatus;
    };

    const saved = await upsertApplicationPrep(user.id, job.id, {
      screeningItems: Array.isArray(screeningItems)
        ? (screeningItems as Parameters<typeof upsertApplicationPrep>[2]['screeningItems'])
        : job.applicationPrep?.screeningItems || [],
      missingInfoPrompts: Array.isArray(missingInfoPrompts)
        ? (missingInfoPrompts as Parameters<typeof upsertApplicationPrep>[2]['missingInfoPrompts'])
        : job.applicationPrep?.missingInfoPrompts || [],
      userApproved: Boolean(userApproved),
    });

    if (markStatus && APPLICATION_STATUSES.includes(markStatus)) {
      const today = new Date().toISOString().slice(0, 10);
      await updateJobTrackerFields(user.id, job.id, {
        status: markStatus,
        appliedDate: markStatus === 'Applied' ? job.appliedDate || today : job.appliedDate,
      });
    }

    const [updatedJob, stats] = await Promise.all([
      getUserJobById(user.id, job.id),
      getDashboardStats(user.id),
    ]);
    res.json({ applicationPrep: saved, job: updatedJob, stats });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to save application preparation.',
    });
  }
});

// Interview Preparation: Generate role-specific STAR guide
app.post('/api/jobs/:id/interview-prep/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const jobId = Number(req.params.id);
    if (!Number.isInteger(jobId)) return res.status(400).json({ error: 'Invalid job ID.' });

    const job = await getUserJobById(user.id, jobId);
    if (!job || !job.latestResume) {
      return res.status(404).json({ error: 'Job or tailored resume not found.' });
    }

    const profile = await getOrCreateMasterProfile(user.id, user.email, user.displayName);
    const guide = await generateInterviewPrepGuide(
      profile.profileData,
      job.analysisData,
      job.latestResume.atsAnalysis
    );

    const saved = await upsertInterviewPrep(user.id, job.id, guide);
    res.json(saved);
  } catch (error: unknown) {
    return sendAiRouteError(res, error, 'Failed to generate interview prep. Please try again.');
  }
});

// ============================================================
// LIVE SUPPORT REAL-TIME STREAM (SSE) & TYPING RELAY
// ============================================================

app.get('/api/support/stream', requireAuth, (req: AuthRequest, res) => {
  const user = req.dbUser!;
  const isAdmin = Boolean(req.isAdmin);

  const cleanup = liveSupportHub.addSseClient(res, {
    userId: user.id,
    role: isAdmin ? 'admin' : 'user',
    displayName: isAdmin
      ? 'Customer Support'
      : user.displayName?.trim() || user.email,
  });

  req.on('close', () => {
    cleanup();
  });
});

app.post('/api/support/typing', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const isAdmin = Boolean(req.isAdmin);
    const schema = z.object({
      ticketId: z.number().int().positive(),
      isTyping: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid typing payload.' });
    }

    const ownerId = await getSupportTicketOwnerId(parsed.data.ticketId);
    if (!ownerId) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    if (!isAdmin && ownerId !== user.id) {
      return res.status(403).json({ error: 'Forbidden.' });
    }

    liveSupportHub.broadcastTyping({
      ticketId: parsed.data.ticketId,
      ownerUserId: ownerId,
      senderRole: isAdmin ? 'admin' : 'user',
      senderName: isAdmin ? 'Customer Support' : user.displayName?.trim() || user.email,
      isTyping: parsed.data.isTyping,
    });
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to broadcast typing status.' });
  }
});

// ============================================================
// USER CUSTOMER SERVICE CHAT & BUG REPORT ROUTES (Non-Admin Users Only)
// ============================================================

const SUPPORT_BOT_NAME = 'Support Bot';

function triggerSupportBotIfEligible(ticket: SupportTicketRecord, userPlan: string) {
  // If a human admin has already joined and replied to this thread, do not interrupt with the bot.
  const humanAdminJoined = ticket.messages.some(
    (m) => m.senderRole === 'admin' && m.senderName !== SUPPORT_BOT_NAME
  );
  if (humanAdminJoined) return;

  // If the user explicitly clicked "Talk to Human Support", let human support handle follow-ups.
  const humanRequested = ticket.messages.some(
    (m) => m.senderName === SUPPORT_BOT_NAME && m.body.includes('Human support has been notified')
  );
  if (humanRequested) return;

  void (async () => {
    liveSupportHub.broadcastTyping({
      ticketId: ticket.id,
      ownerUserId: ticket.userId,
      senderRole: 'admin',
      senderName: SUPPORT_BOT_NAME,
      isTyping: true,
    });

    try {
      const botResult = await generateSupportBotReply({
        ticketType: ticket.type,
        subject: ticket.subject,
        pageContext: ticket.pageContext,
        errorDetails: ticket.errorDetails,
        userPlan,
        conversationHistory: ticket.messages.map((m) => ({
          senderRole: m.senderRole,
          senderName: m.senderName,
          body: m.body,
        })),
      });

      if (!botResult.reply) return;

      const updatedTicket = await addSupportMessage({
        ticketId: ticket.id,
        senderUserId: ticket.userId,
        senderRole: 'admin',
        senderName: SUPPORT_BOT_NAME,
        body: botResult.reply,
        preserveAdminUnread: botResult.shouldEscalateToHuman || ticket.type === 'bug',
        bumpPriorityIfLower: botResult.shouldEscalateToHuman ? 'high' : undefined,
      });

      if (updatedTicket) {
        liveSupportHub.broadcastMessageCreated(updatedTicket);
      }
    } catch (err) {
      console.error('Support Bot reply generation failed:', err);
    } finally {
      liveSupportHub.broadcastTyping({
        ticketId: ticket.id,
        ownerUserId: ticket.userId,
        senderRole: 'admin',
        senderName: SUPPORT_BOT_NAME,
        isTyping: false,
      });
    }
  })();
}

const requireNonAdminUser = (
  req: AuthRequest,
  res: express.Response,
  next: express.NextFunction
) => {
  if (req.isAdmin) {
    return res.status(403).json({
      error: 'Support & bug submission is for user accounts. Manage all support chats and bug insights in the Admin Console.',
    });
  }
  next();
};

app.get('/api/support/tickets', requireAuth, requireNonAdminUser, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const tickets = await listUserSupportTickets(user.id);
    res.json({ tickets });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load support conversations.',
    });
  }
});

app.post('/api/support/tickets', requireAuth, requireNonAdminUser, supportRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const schema = z.object({
      type: z.enum(['chat', 'bug']),
      subject: z.string().trim().min(3, 'Please enter a brief subject (at least 3 characters).').max(160),
      message: z.string().trim().min(3, 'Please enter a message describing how we can help.').max(4000),
      priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      pageContext: z.string().trim().max(120).optional().nullable(),
      errorDetails: z.string().trim().max(2000).optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid support request.',
      });
    }

    const ticket = await createSupportTicket({
      userId: user.id,
      senderName: user.displayName?.trim() || user.email,
      type: parsed.data.type,
      subject: parsed.data.subject,
      message: parsed.data.message,
      priority: parsed.data.priority,
      pageContext: parsed.data.pageContext ?? null,
      errorDetails: parsed.data.errorDetails ?? null,
    });
    liveSupportHub.broadcastTicketCreated(ticket);
    triggerSupportBotIfEligible(ticket, user.plan);
    res.status(201).json({ ticket });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Could not submit your support request.',
    });
  }
});

app.post('/api/support/tickets/:id/messages', requireAuth, requireNonAdminUser, supportRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const schema = z.object({
      body: z.string().trim().min(1, 'Message cannot be empty.').max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    }

    const updated = await addSupportMessage({
      ticketId,
      senderUserId: user.id,
      senderRole: 'user',
      senderName: user.displayName?.trim() || user.email,
      body: parsed.data.body,
      enforceUserId: user.id,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    liveSupportHub.broadcastMessageCreated(updated);
    triggerSupportBotIfEligible(updated, user.plan);
    res.json({ ticket: updated });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Could not send message.',
    });
  }
});

app.post('/api/support/tickets/:id/escalate', requireAuth, requireNonAdminUser, supportRateLimit, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }

    const updated = await addSupportMessage({
      ticketId,
      senderUserId: user.id,
      senderRole: 'admin',
      senderName: SUPPORT_BOT_NAME,
      body: 'Human support has been notified and prioritized your conversation. A support specialist will reply right here in live chat shortly—feel free to share any additional details in the meantime.',
      enforceUserId: user.id,
      preserveAdminUnread: true,
      bumpPriorityIfLower: 'high',
    });
    if (!updated) {
      return res.status(404).json({ error: 'Conversation not found.' });
    }
    liveSupportHub.broadcastMessageCreated(updated);
    res.json({ ticket: updated });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Could not connect you to human support.',
    });
  }
});

app.post('/api/support/tickets/:id/read', requireAuth, requireNonAdminUser, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const ok = await markSupportTicketRead({
      ticketId,
      readerRole: 'user',
      enforceUserId: user.id,
    });
    if (ok) {
      liveSupportHub.broadcastTicketRead(ticketId, user.id, 'user');
    }
    res.json({ ok: true });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Could not mark conversation as read.',
    });
  }
});

// ============================================================
// ADMIN ROUTES (Strictly restricted to ADMIN_EMAIL)
// ============================================================

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const overview = await getAdminOverviewData(ADMIN_EMAIL);
    res.json(overview);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load admin analytics.',
    });
  }
});

app.put('/api/admin/settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      siteName: z.string().trim().min(1, 'Website name is required.').max(60),
      siteTagline: z.string().trim().max(100),
      announcementBanner: z.string().trim().max(280),
      maintenanceMode: z.boolean(),
      allowNewSignups: z.boolean(),
      enableMasterAtsScore: z.boolean(),
      enableJobProcessing: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid website settings payload.',
      });
    }
    const updated = await updateSiteSettings(parsed.data);
    res.json(updated);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to update website settings.',
    });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const schema = z
      .object({
        isDisabled: z.boolean().optional(),
        plan: z.enum(['free', 'pro_monthly', 'job_pass', 'lifetime']).optional(),
      })
      .refine((v) => v.isDisabled !== undefined || v.plan !== undefined, {
        message: 'Provide isDisabled or plan to update.',
      });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Invalid user update payload.',
      });
    }

    if (parsed.data.isDisabled !== undefined) {
      const result = await setUserDisabledStatus(targetUserId, parsed.data.isDisabled, ADMIN_EMAIL);
      if (!result.ok) {
        return res.status(400).json({ error: result.error || 'Could not update user status.' });
      }
    }

    if (parsed.data.plan !== undefined) {
      const plan = parsed.data.plan;
      const planExpiresAt =
        plan === 'job_pass'
          ? new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
          : plan === 'pro_monthly'
            ? new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
            : null;
      const planResult = await updateUserPlanById(targetUserId, {
        plan,
        planStatus: 'active',
        planExpiresAt,
        billingProvider: plan === 'free' ? null : 'admin_grant',
      });
      if (!planResult.ok) {
        return res.status(400).json({ error: planResult.error || 'Could not update user plan.' });
      }
    }

    const overview = await getAdminOverviewData(ADMIN_EMAIL);
    res.json(overview);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to update user account.',
    });
  }
});

app.post('/api/admin/users/:id/reset-profile', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetUserId = Number(req.params.id);
    if (!Number.isInteger(targetUserId)) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const result = await adminResetUserProfile(targetUserId, ADMIN_EMAIL);
    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Could not reset user profile.' });
    }
    const overview = await getAdminOverviewData(ADMIN_EMAIL);
    res.json(overview);
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to reset user profile.',
    });
  }
});

app.get('/api/admin/support/tickets', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const tickets = await listAllSupportTicketsForAdmin();
    res.json({ tickets });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to load customer support tickets.',
    });
  }
});

app.post('/api/admin/support/tickets/:id/messages', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const adminUser = req.dbUser!;
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const schema = z.object({
      body: z.string().trim().min(1, 'Reply message cannot be empty.').max(4000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reply.' });
    }

    const updated = await addSupportMessage({
      ticketId,
      senderUserId: adminUser.id,
      senderRole: 'admin',
      senderName: 'Customer Support',
      body: parsed.data.body,
    });
    if (!updated) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }
    liveSupportHub.broadcastMessageCreated(updated);
    res.json({ ticket: updated });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to send support reply.',
    });
  }
});

app.patch('/api/admin/support/tickets/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const schema = z
      .object({
        status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(),
        priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
      })
      .refine((v) => v.status !== undefined || v.priority !== undefined, {
        message: 'Provide status or priority to update.',
      });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
    }

    const updated = await updateSupportTicketByAdmin(ticketId, parsed.data);
    if (!updated) {
      return res.status(404).json({ error: 'Support ticket not found.' });
    }
    liveSupportHub.broadcastTicketUpdated(updated);
    res.json({ ticket: updated });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to update support ticket.',
    });
  }
});

app.post('/api/admin/support/tickets/:id/read', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId) || ticketId <= 0) {
      return res.status(400).json({ error: 'Invalid ticket ID.' });
    }
    const ok = await markSupportTicketRead({ ticketId, readerRole: 'admin' });
    if (ok) {
      const ownerId = await getSupportTicketOwnerId(ticketId);
      if (ownerId) {
        liveSupportHub.broadcastTicketRead(ticketId, ownerId, 'admin');
      }
    }
    res.json({ ok: true });
  } catch (error: unknown) {
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Failed to mark ticket as read.',
    });
  }
});

// Mount Vite in development or static dist in production
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  liveSupportHub.attach(httpServer);

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`ApplyDesk.ai server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ApplyDesk.ai server:', err);
  process.exit(1);
});
