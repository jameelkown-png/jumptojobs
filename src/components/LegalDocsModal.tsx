import React, { useEffect } from 'react';
import { FileText, RefreshCw, Shield, X } from 'lucide-react';

export type LegalDocTab = 'terms' | 'privacy' | 'refund';

interface LegalDocsModalProps {
  activeTab: LegalDocTab | null;
  brandName: string;
  supportEmail?: string;
  onChangeTab: (tab: LegalDocTab) => void;
  onClose: () => void;
}

export function LegalDocsModal({
  activeTab,
  brandName,
  supportEmail = 'support@applydesk.ai',
  onChangeTab,
  onClose,
}: LegalDocsModalProps) {
  useEffect(() => {
    if (!activeTab) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, onClose]);

  if (!activeTab) return null;

  const tabs: Array<{ id: LegalDocTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'terms', label: 'Terms of Service', icon: FileText },
    { id: 'privacy', label: 'Privacy Policy', icon: Shield },
    { id: 'refund', label: 'Refund Policy', icon: RefreshCw },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Legal & Compliance Policies"
      className="no-print fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E5E7EB] dark:border-[#27272A] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-[#0A0A0A] dark:text-[#FAFAFA]">
              {brandName} · Legal & Policies
            </h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
              Effective Date: January 1, 2026 · Contact: {supportEmail}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close legal policies"
            className="p-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-6 pt-3 pb-2 bg-[#FAFAFA] dark:bg-[#18181B] border-b border-[#E5E7EB] dark:border-[#27272A] flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onChangeTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  selected
                    ? 'bg-[#4D70EB] text-white'
                    : 'text-[#52525B] dark:text-[#A1A1AA] hover:bg-[#E5E7EB]/60 dark:hover:bg-[#27272A]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
          {activeTab === 'terms' && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  1. Service Description
                </h3>
                <p>
                  {brandName} provides an AI-assisted resume builder, ATS keyword analysis, job-specific resume tailoring, cover letter drafting, and application tracking workspace. By creating an account or using the editor, you agree to these Terms of Service.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  2. ATS Score & AI Content Disclaimer
                </h3>
                <p>
                  All ATS readiness scores, keyword match indicators, and AI bullet rewrites are <strong>heuristic estimates</strong> intended to help improve clarity and alignment with job descriptions. {brandName} does not guarantee interviews, job offers, or acceptance by any specific employer or third-party Applicant Tracking System. You are solely responsible for reviewing and verifying the factual accuracy of every resume, cover letter, and screening answer before submitting it to an employer.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  3. User Content & Acceptable Use
                </h3>
                <p>
                  You retain full ownership of the career history, resumes, and documents you upload or create in {brandName}. You agree not to automate abusive scraping, bypass usage limits, attempt unauthorized access to other accounts, or use the platform for unlawful or deceptive purposes.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  4. Subscriptions & Billing
                </h3>
                <p>
                  Free accounts include core editing and preview features plus capped AI tailoring and rewrite usage. Paid plans (Pro Monthly, 3-Month Job Pass, and Lifetime Access) unlock unlimited tailoring and AI tools for personal job-search use. Payments are processed securely via our Merchant of Record payment partner, which also handles applicable global sales tax, VAT, or GST.
                </p>
              </section>
            </>
          )}

          {activeTab === 'privacy' && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  1. Information We Collect
                </h3>
                <p>
                  When you sign in with Google, we store your account email, display name, and authentication identifier. When you use the cloud workspace, we store your Master Career Profile, uploaded CV text, saved job descriptions, tailored resumes, cover letters, and interview prep guides in your private database workspace.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  2. How Your Data Is Used & AI Processing
                </h3>
                <p>
                  Your resume content and pasted job descriptions are processed strictly to provide the features you request (CV parsing, ATS scoring, bullet rewriting, tailoring, and document export). We do <strong>not</strong> sell your personal data, resume history, or contact details to recruiters, data brokers, or third-party advertisers.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  3. Data Security & Isolation
                </h3>
                <p>
                  Every API request is authenticated using verified bearer tokens, and every database query is strictly scoped to your user account so other users cannot view or modify your career records.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  4. Your Deletion Rights (GDPR / DPDP)
                </h3>
                <p>
                  You can permanently delete your account and all associated career profiles, jobs, tailored resumes, cover letters, and interview guides at any time from <strong>Settings → Delete Account & All Data</strong>, or by emailing <span className="font-mono text-[#0A0A0A] dark:text-[#FAFAFA]">{supportEmail}</span>.
                </p>
              </section>
            </>
          )}

          {activeTab === 'refund' && (
            <>
              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  1. Cancel Anytime
                </h3>
                <p>
                  You may cancel a recurring Pro Monthly subscription at any time before your next billing date. After cancellation, you keep full Pro access through the end of your current paid billing period, and you will not be charged again.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  2. 7-Day Satisfaction Refund Policy
                </h3>
                <p>
                  If you purchase a Pro Monthly plan, 3-Month Job Pass, or Lifetime Access and experience a technical issue or find that {brandName} does not meet your expectations, you may request a full refund within <strong>7 calendar days</strong> of your initial purchase.
                </p>
              </section>

              <section className="space-y-1.5">
                <h3 className="text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
                  3. How to Request a Refund
                </h3>
                <p>
                  Email <span className="font-mono text-[#0A0A0A] dark:text-[#FAFAFA]">{supportEmail}</span> from the email address associated with your account along with your order receipt ID. Approved refunds are processed back to your original payment method within 5–10 business days via our payment processor.
                </p>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-[#E5E7EB] dark:border-[#27272A] bg-[#FAFAFA] dark:bg-[#18181B] flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
