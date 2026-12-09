import React, { useEffect, useState } from 'react';
import { Check, Loader2, Sparkles, X } from 'lucide-react';
import { apiRequest } from '../lib/api.ts';
import type { BillingUsageSummary, PlanTier } from '../types/career.ts';

interface PricingGridProps {
  currentPlan?: PlanTier | null;
  isSignedIn: boolean;
  onStartFree: () => void;
  onSignIn: () => void;
  onToast?: (message: string, tone?: 'success' | 'error') => void;
  compact?: boolean;
}

const PRICING_TIERS: Array<{
  id: PlanTier;
  name: string;
  price: string;
  cadence: string;
  description: string;
  highlight?: boolean;
  badge?: string;
  features: string[];
  cta: string;
}> = [
  {
    id: 'free',
    name: 'Free Starter',
    price: '$0',
    cadence: 'forever',
    description: 'Build your ATS-friendly resume with live A4 preview and instant scoring.',
    features: [
      'Interactive Resume Builder & 3 ATS Templates',
      'Clean PDF & DOCX export (zero watermarks)',
      'Up to 2 tailored job applications',
      '5 AI bullet rewrites & 1 deep AI Master ATS audit',
    ],
    cta: 'Start Free',
  },
  {
    id: 'job_pass',
    name: '3-Month Job Pass',
    price: '$45',
    cadence: 'for 90 days · $15/mo',
    description: 'Built for active job seekers targeting multiple roles without recurring renewals.',
    highlight: true,
    badge: 'Most Popular',
    features: [
      'Unlimited job-specific tailored resumes',
      'Unlimited AI bullet rewrites & deep ATS audits',
      'Unlimited personalized cover letters & STAR interview prep',
      'No auto-renewal — one-time 3-month pass',
    ],
    cta: 'Get 3-Month Pass',
  },
  {
    id: 'pro_monthly',
    name: 'Pro Monthly',
    price: '$19',
    cadence: 'per month · cancel anytime',
    description: 'Flexible month-to-month access to every AI tailoring and career tracking tool.',
    features: [
      'Unlimited job-specific tailored resumes',
      'Unlimited AI bullet rewrites & keyword matching',
      'Unlimited cover letters, screening prep & interview guides',
      'Priority AI processing · Cancel anytime',
    ],
    cta: 'Upgrade to Pro',
  },
];

export function PricingGrid({
  currentPlan = null,
  isSignedIn,
  onStartFree,
  onSignIn,
  onToast,
  compact = false,
}: PricingGridProps) {
  const [loadingPlan, setLoadingPlan] = useState<PlanTier | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSelectPlan = async (plan: PlanTier) => {
    setNotice(null);
    if (plan === 'free') {
      onStartFree();
      return;
    }

    if (!isSignedIn) {
      onSignIn();
      return;
    }

    setLoadingPlan(plan);
    try {
      const result = await apiRequest<{ checkoutUrl: string }>('/api/billing/checkout', {
        method: 'POST',
        body: { plan },
      });
      if (result.checkoutUrl && result.checkoutUrl.startsWith('https://')) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      throw new Error('Checkout provider did not return a valid link.');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Unable to start checkout right now. Please try again.';
      setNotice(msg);
      onToast?.(msg, 'error');
    } finally {
      setLoadingPlan(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {PRICING_TIERS.map((tier) => {
          const isCurrent = isSignedIn && currentPlan === tier.id;
          const isBusy = loadingPlan === tier.id;
          return (
            <div
              key={tier.id}
              className={`bg-white dark:bg-[#111113] rounded-xl border p-6 flex flex-col justify-between gap-6 ${
                tier.highlight
                  ? 'border-[#4D70EB] ring-1 ring-[#4D70EB]/20'
                  : 'border-[#E5E7EB] dark:border-[#27272A]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
                    {tier.name}
                  </h3>
                  {tier.badge && (
                    <span className="text-[11px] font-semibold text-[#4D70EB] bg-[#4D70EB]/10 px-2 py-0.5 rounded">
                      {tier.badge}
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-3xl font-mono font-bold tabular-nums text-[#0A0A0A] dark:text-[#FAFAFA]">
                      {tier.price}
                    </span>
                    <span className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{tier.cadence}</span>
                  </div>
                  <p className="mt-2 text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                    {tier.description}
                  </p>
                </div>

                <ul className="space-y-2.5 pt-3 border-t border-[#E5E7EB] dark:border-[#27272A] text-xs text-[#0A0A0A] dark:text-[#FAFAFA]">
                  {tier.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || Boolean(loadingPlan)}
                onClick={() => void handleSelectPlan(tier.id)}
                className={`w-full py-2.5 px-4 text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 ${
                  isCurrent
                    ? 'bg-[#F4F4F5] dark:bg-[#27272A] text-[#52525B] dark:text-[#A1A1AA] cursor-default'
                    : tier.highlight
                      ? 'bg-[#4D70EB] hover:bg-[#3B5BDB] text-white'
                      : 'bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] hover:border-[#4D70EB]'
                }`}
              >
                {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isCurrent ? 'Current Plan' : isBusy ? 'Starting Checkout...' : tier.cta}</span>
              </button>
            </div>
          );
        })}
      </div>

      {/* Compact Lifetime Option */}
      {!compact && (
        <div className="bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-sm font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Founders Lifetime Access · <span className="font-mono">$129</span> one-time
            </div>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Pay once and keep unlimited ATS resume tailoring, cover letters, and future template updates forever. Backed by our 7-day refund policy.
            </p>
          </div>
          <button
            type="button"
            disabled={(isSignedIn && currentPlan === 'lifetime') || Boolean(loadingPlan)}
            onClick={() => void handleSelectPlan('lifetime')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:border-[#4D70EB] rounded-lg whitespace-nowrap"
          >
            {loadingPlan === 'lifetime' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isSignedIn && currentPlan === 'lifetime' ? 'Active Lifetime Plan' : 'Unlock Lifetime ($129)'}
          </button>
        </div>
      )}

      {notice && (
        <div className="bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg px-4 py-3 text-xs text-[#52525B] dark:text-[#A1A1AA]">
          {notice}
        </div>
      )}
    </div>
  );
}

interface UpgradeModalProps {
  open: boolean;
  reason?: string | null;
  billing: BillingUsageSummary | null;
  isSignedIn: boolean;
  onSignIn: () => void;
  onClose: () => void;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

export function UpgradeModal({
  open,
  reason,
  billing,
  isSignedIn,
  onSignIn,
  onClose,
  onToast,
}: UpgradeModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upgrade Plan"
      className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#FAFAFA] dark:bg-[#09090B] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-white dark:bg-[#111113] border-b border-[#E5E7EB] dark:border-[#27272A] flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D70EB]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Unlock Unlimited AI Tailoring & ATS Audits</span>
            </div>
            <h2 className="text-lg font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              Choose the plan that fits your job search
            </h2>
            {reason && (
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">{reason}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close upgrade modal"
            className="p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          <PricingGrid
            currentPlan={billing?.plan ?? 'free'}
            isSignedIn={isSignedIn}
            onStartFree={onClose}
            onSignIn={() => {
              onClose();
              onSignIn();
            }}
            onToast={onToast}
          />
        </div>
      </div>
    </div>
  );
}
