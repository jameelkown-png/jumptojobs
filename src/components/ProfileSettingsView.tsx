import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CreditCard,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Save,
  Shield,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { BillingUsageSummary, MasterProfileData, MasterProfileRecord } from '../types/career.ts';
import type { AuthActionResult } from '../context/AuthContext.tsx';
import type { LegalDocTab } from './LegalDocsModal.tsx';
import { apiRequest } from '../lib/api.ts';

interface ProfileSettingsViewProps {
  profileRecord: MasterProfileRecord;
  userEmail: string;
  isAdmin?: boolean;
  isPasswordAccount?: boolean;
  isGoogleAccount?: boolean;
  emailVerified?: boolean;
  lastSignInTime?: string | null;
  billing: BillingUsageSummary | null;
  onProfileUpdated: (updated: MasterProfileRecord) => void;
  onOpenUpgrade: (reason?: string) => void;
  onOpenLegal: (tab: LegalDocTab) => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<AuthActionResult>;
  onSendVerificationEmail?: () => Promise<AuthActionResult>;
  onAccountDeleted: () => Promise<void>;
  onSignOut: () => void | Promise<void>;
  onToast: (message: string, tone?: 'success' | 'error') => void;
}

const MARKET_OPTIONS = [
  'India (On-site, Hybrid, or Remote)',
  'US, UK, and Europe Remote',
  'UAE and Middle East',
  'Global roles open to relocation',
];

function UsageRow({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const atLimit = limit !== null && used >= limit;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#52525B]">{label}</span>
        <span
          className={`font-mono font-semibold tabular-nums ${
            atLimit ? 'text-[#B91C1C]' : 'text-[#18181B]'
          }`}
        >
          {limit === null ? `${used} used · Unlimited` : `${used} / ${limit}`}
        </span>
      </div>
      {limit !== null && (
        <div className="h-1.5 w-full bg-[#F4F4F5] rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all ${
              atLimit ? 'bg-[#B91C1C]' : 'bg-[#4D70EB]'
            }`}
            style={{ width: `${Math.max(4, pct)}%` }}
          />
        </div>
      )}
    </div>
  );
}

export function ProfileSettingsView({
  profileRecord,
  userEmail,
  isAdmin = false,
  isPasswordAccount = false,
  isGoogleAccount = false,
  emailVerified = false,
  lastSignInTime = null,
  billing,
  onProfileUpdated,
  onOpenUpgrade,
  onOpenLegal,
  onChangePassword,
  onSendVerificationEmail,
  onAccountDeleted,
  onSignOut,
  onToast,
}: ProfileSettingsViewProps) {
  const [draft, setDraft] = useState<MasterProfileData>(profileRecord.profileData);
  const [saving, setSaving] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  // Password management state (Email & Password accounts)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Two-step inline account deletion confirmation (GDPR / DPDP)
  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  useEffect(() => {
    setDraft(profileRecord.profileData);
  }, [profileRecord]);

  const toggleMarket = (market: string) => {
    const exists = draft.targetMarkets.includes(market);
    const next = exists
      ? draft.targetMarkets.filter((m) => m !== market)
      : [...draft.targetMarkets, market];
    setDraft({ ...draft, targetMarkets: next });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await apiRequest<MasterProfileRecord>('/api/profile', {
        method: 'PUT',
        body: { profileData: draft },
      });
      onProfileUpdated(saved);
      onToast('Career profile settings saved.', 'success');
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword) return;
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setPasswordError('New password must include at least one letter and one number.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError('New password must be different from your current password.');
      return;
    }

    setUpdatingPassword(true);
    try {
      const result = await onChangePassword(currentPassword, newPassword);
      if (result.ok) {
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setShowCurrentPassword(false);
        setShowNewPassword(false);
        setShowConfirmNewPassword(false);
        onToast('Your password has been updated.', 'success');
      } else {
        setPasswordError(result.error || 'Could not update your password.');
      }
    } finally {
      setUpdatingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim() !== 'DELETE') {
      onToast('Please type DELETE in all caps to confirm account deletion.', 'error');
      return;
    }
    setDeletingAccount(true);
    try {
      await apiRequest<{ deleted: boolean }>('/api/account', {
        method: 'DELETE',
        body: { confirmation: 'DELETE' },
      });
      onToast('Your account and all stored career data have been permanently deleted.', 'success');
      await onAccountDeleted();
    } catch (error: unknown) {
      onToast(error instanceof Error ? error.message : 'Unable to delete account.', 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  const authMethodLabel =
    isPasswordAccount && isGoogleAccount
      ? 'Email & Password · Google Account'
      : isPasswordAccount
        ? 'Email & Password'
        : 'Google Account';

  const sampleFilename = `${(draft.firstName || 'FirstName').replace(/\s+/g, '_')}_${(
    draft.lastName || 'LastName'
  ).replace(/\s+/g, '_')}_AcmeCorp_AccountManager_CV.pdf`;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold text-[#18181B]">Career Profile & Account Settings</h1>
        <p className="mt-1 text-sm text-[#52525B]">
          Manage your subscription plan, CV file naming, regional job-market weighting, screening defaults, and data privacy controls.
        </p>
      </div>

      {/* Plan & Usage Summary */}
      {billing && (
        <div className="bg-white border border-[#E5E7EB] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D70EB]">
                <CreditCard className="w-3.5 h-3.5" />
                <span>Subscription & Usage</span>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg font-semibold text-[#18181B]">{billing.planLabel}</h2>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded ${
                    billing.isPaidActive || billing.isAdminBypass
                      ? 'bg-[#10B981]/10 text-[#047857]'
                      : 'bg-[#F4F4F5] text-[#52525B]'
                  }`}
                >
                  {billing.isAdminBypass
                    ? 'Admin Unlimited'
                    : billing.isPaidActive
                      ? billing.planStatus === 'canceled'
                        ? 'Cancels at period end'
                        : 'Active'
                      : 'Free Tier'}
                </span>
              </div>
              {billing.planExpiresAt && billing.isPaidActive && (
                <p className="text-xs text-[#52525B]">
                  Active through{' '}
                  <span className="font-mono text-[#18181B]">
                    {new Date(billing.planExpiresAt).toLocaleDateString()}
                  </span>
                </p>
              )}
            </div>

            {!billing.isPaidActive && !billing.isAdminBypass && (
              <button
                type="button"
                onClick={() =>
                  onOpenUpgrade('Upgrade to unlock unlimited tailored resumes, AI bullet rewrites, and deep ATS audits.')
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Upgrade to Pro
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E5E7EB]">
            <UsageRow
              label="Tailored Job Applications"
              used={billing.usage.jobsUsed}
              limit={billing.usage.jobsLimit}
            />
            <UsageRow
              label="AI Bullet Rewrites"
              used={billing.usage.bulletRewritesUsed}
              limit={billing.usage.bulletRewritesLimit}
            />
            <UsageRow
              label="Deep AI Master ATS Audits"
              used={billing.usage.masterAtsChecksUsed}
              limit={billing.usage.masterAtsChecksLimit}
            />
          </div>
        </div>
      )}

      {/* Document Naming Convention */}
      <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[#18181B]">Resume File Naming Convention</h2>
          <p className="text-xs text-[#52525B] mt-0.5">
            Every exported PDF and DOCX follows <span className="font-mono">FirstName_LastName_Company_JobTitle_CV.pdf</span>.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">First Name</label>
            <input
              type="text"
              value={draft.firstName}
              onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">Last Name</label>
            <input
              type="text"
              value={draft.lastName}
              onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
        </div>
        <div className="text-xs text-[#52525B]">
          Preview output filename:{' '}
          <span className="font-mono text-[#18181B]">{sampleFilename}</span>
        </div>
      </div>

      {/* Target Job Markets */}
      <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[#18181B]">Target Regions & Markets</h2>
          <p className="text-xs text-[#52525B] mt-0.5">
            Used to calibrate estimated ATS suitability and regional market-fit scoring.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {MARKET_OPTIONS.map((market) => {
            const active = draft.targetMarkets.includes(market);
            return (
              <button
                key={market}
                type="button"
                onClick={() => toggleMarket(market)}
                className={`text-left px-4 py-3 text-sm border rounded-md transition-colors ${
                  active
                    ? 'border-[#4D70EB] bg-[#4D70EB]/5 text-[#18181B] font-medium'
                    : 'border-[#E5E7EB] bg-[#FAFAFA] text-[#52525B] hover:text-[#18181B]'
                }`}
              >
                {market}
              </button>
            );
          })}
        </div>
      </div>

      {/* Screening Defaults */}
      <div className="bg-white border border-[#E5E7EB] p-6 space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-[#18181B]">
            Application Form Screening Defaults
          </h2>
          <p className="text-xs text-[#52525B] mt-0.5">
            Any field left blank here will be flagged by the Application Assistant for your input rather than invented.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">Notice Period</label>
            <input
              type="text"
              value={draft.screeningDefaults.noticePeriod}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  screeningDefaults: { ...draft.screeningDefaults, noticePeriod: e.target.value },
                })
              }
              placeholder="e.g., 30 days / Immediate"
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">Expected Compensation</label>
            <input
              type="text"
              value={draft.screeningDefaults.expectedCompensation}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  screeningDefaults: {
                    ...draft.screeningDefaults,
                    expectedCompensation: e.target.value,
                  },
                })
              }
              placeholder="e.g., INR X LPA or USD $Y/yr (Negotiable)"
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">Work Authorization</label>
            <input
              type="text"
              value={draft.screeningDefaults.workAuthorization}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  screeningDefaults: {
                    ...draft.screeningDefaults,
                    workAuthorization: e.target.value,
                  },
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-[#52525B]">Relocation Preference</label>
            <input
              type="text"
              value={draft.screeningDefaults.willingToRelocate}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  screeningDefaults: {
                    ...draft.screeningDefaults,
                    willingToRelocate: e.target.value,
                  },
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#4D70EB]"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-medium text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-md"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </div>
      </div>

      {/* Personal Account, Password Security & Legal Links */}
      <div className="bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[#18181B] dark:text-[#FAFAFA]">
              Personal Account & Session Security
            </h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
              Signed in as{' '}
              <span className="font-mono text-[#18181B] dark:text-[#FAFAFA]">{userEmail}</span>
              <span aria-hidden="true"> · </span>
              <span>{authMethodLabel}</span>
              <span aria-hidden="true"> · </span>
              <span className={emailVerified ? 'text-[#047857] dark:text-emerald-400 font-medium' : 'text-amber-700 dark:text-amber-400 font-medium'}>
                {emailVerified ? 'Email verified' : 'Email unverified'}
              </span>
            </p>
            <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
              {lastSignInTime
                ? `Last sign-in: ${new Date(lastSignInTime).toLocaleString()}`
                : 'Active authenticated session'}
              <span aria-hidden="true"> · </span>
              <span>Sign-out confirmation & 30-minute inactivity lock enabled</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!emailVerified && isPasswordAccount && onSendVerificationEmail && (
              <button
                type="button"
                disabled={sendingVerification}
                onClick={async () => {
                  setSendingVerification(true);
                  try {
                    const res = await onSendVerificationEmail();
                    if (res.ok) {
                      onToast('Verification email sent. Please check your inbox.', 'success');
                    } else {
                      onToast(res.error || 'Could not send verification email.', 'error');
                    }
                  } finally {
                    setSendingVerification(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#4D70EB] border border-[#4D70EB]/35 bg-[#4D70EB]/5 hover:bg-[#4D70EB]/10 disabled:opacity-60 rounded-md whitespace-nowrap"
              >
                {sendingVerification && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Verify Email
              </button>
            )}
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#18181B] dark:text-[#FAFAFA] border border-[#E5E7EB] dark:border-[#27272A] bg-white dark:bg-[#18181B] hover:bg-[#FAFAFA] dark:hover:bg-[#27272A] rounded-md whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        {/* Password Security Section */}
        <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#27272A] space-y-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B] dark:text-[#FAFAFA]">
              <KeyRound className="w-3.5 h-3.5 text-[#4D70EB]" />
              <span>Password & Sign-In Security</span>
            </div>
            {isPasswordAccount ? (
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Update your password below. For security, you must verify your current password first.
              </p>
            ) : (
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
                Your account signs in with Google. Password and two-step verification settings are managed through your Google Account.
              </p>
            )}
          </div>

          {isPasswordAccount && onChangePassword && (
            <form onSubmit={(e) => void handleUpdatePassword(e)} className="space-y-4" noValidate>
              {passwordError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-md bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{passwordError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label
                    htmlFor="settings-current-password"
                    className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      id="settings-current-password"
                      type={showCurrentPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      disabled={updatingPassword}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Current password"
                      className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#18181B] dark:text-[#FAFAFA] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <button
                      type="button"
                      disabled={updatingPassword}
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA] rounded"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="settings-new-password"
                    className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="settings-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={updatingPassword}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="8+ chars, letters & numbers"
                      className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#18181B] dark:text-[#FAFAFA] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <button
                      type="button"
                      disabled={updatingPassword}
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA] rounded"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="settings-confirm-new-password"
                    className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      id="settings-confirm-new-password"
                      type={showConfirmNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      disabled={updatingPassword}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="w-full min-h-[40px] pl-3 pr-10 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#18181B] dark:text-[#FAFAFA] rounded-md focus:outline-none focus:border-[#4D70EB]"
                    />
                    <button
                      type="button"
                      disabled={updatingPassword}
                      onClick={() => setShowConfirmNewPassword((prev) => !prev)}
                      aria-label={
                        showConfirmNewPassword
                          ? 'Hide confirm new password'
                          : 'Show confirm new password'
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-[#71717A] hover:text-[#18181B] dark:hover:text-[#FAFAFA] rounded"
                    >
                      {showConfirmNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={updatingPassword}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] disabled:opacity-60 rounded-md whitespace-nowrap"
                >
                  {updatingPassword ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="w-3.5 h-3.5" />
                  )}
                  {updatingPassword ? 'Updating Password...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#27272A] flex flex-wrap items-center justify-between gap-3 text-xs text-[#52525B] dark:text-[#A1A1AA]">
          <div className="inline-flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-[#4D70EB]" />
            <span>Legal & Compliance Policies</span>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onOpenLegal('terms')}
              className="hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] underline"
            >
              Terms of Service
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('privacy')}
              className="hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] underline"
            >
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={() => onOpenLegal('refund')}
              className="hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] underline"
            >
              Refund Policy
            </button>
          </div>
        </div>
      </div>

      {/* Danger Zone: GDPR / DPDP Account & Data Deletion */}
      {!isAdmin && (
        <div className="bg-white border border-[#B91C1C]/30 p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1 max-w-xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C]">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Data Privacy & Account Deletion</span>
              </div>
              <h2 className="text-base font-semibold text-[#18181B]">
                Permanently Delete Account & All Data
              </h2>
              <p className="text-xs text-[#52525B] leading-relaxed">
                Immediately removes your Master Career Profile, uploaded CV text, saved jobs, tailored resumes, cover letters, and interview guides from our database. This action cannot be undone.
              </p>
            </div>
            {!showDeleteForm && (
              <button
                type="button"
                onClick={() => setShowDeleteForm(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#B91C1C] border border-[#B91C1C]/40 bg-white hover:bg-red-50 rounded-md whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete My Data
              </button>
            )}
          </div>

          {showDeleteForm && (
            <div className="pt-3 border-t border-[#E5E7EB] space-y-3">
              <label className="block text-xs text-[#52525B]">
                Type <span className="font-mono font-semibold text-[#18181B]">DELETE</span> to confirm permanent removal:
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="DELETE"
                  disabled={deletingAccount}
                  className="px-3 py-2 text-xs font-mono bg-[#FAFAFA] border border-[#E5E7EB] rounded-md focus:outline-none focus:border-[#B91C1C] w-44"
                />
                <button
                  type="button"
                  disabled={deletingAccount || deleteConfirmText.trim() !== 'DELETE'}
                  onClick={() => void handleDeleteAccount()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 rounded-md"
                >
                  {deletingAccount ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" />
                  )}
                  {deletingAccount ? 'Deleting...' : 'Permanently Delete'}
                </button>
                <button
                  type="button"
                  disabled={deletingAccount}
                  onClick={() => {
                    setShowDeleteForm(false);
                    setDeleteConfirmText('');
                  }}
                  className="px-3 py-2 text-xs font-medium text-[#52525B] bg-[#F4F4F5] hover:bg-[#E5E7EB] rounded-md"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
