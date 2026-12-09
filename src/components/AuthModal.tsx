import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  Loader2,
  Lock,
  Mail,
  User as UserIcon,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

export type AuthModalMode = 'signin' | 'signup';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthModalMode;
  brandName: string;
  allowNewSignups?: boolean;
  onClose: () => void;
  onAuthSuccess: (mode: 'signin' | 'signup' | 'google') => void;
}

type InternalAuthView = 'signin' | 'signup' | 'reset';

function GoogleMarkIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthModal({
  open,
  initialMode = 'signin',
  brandName,
  allowNewSignups = true,
  onClose,
  onAuthSuccess,
}: AuthModalProps) {
  const {
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    sendPasswordReset,
    clearAuthError,
  } = useAuth();

  const [view, setView] = useState<InternalAuthView>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);

  // Sync view and clear stale state whenever modal opens
  useEffect(() => {
    if (!open) return;
    setView(initialMode);
    setFormError(null);
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearAuthError();
  }, [open, initialMode]);

  // Escape key dismissal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting && !googleSubmitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, submitting, googleSubmitting, onClose]);

  if (!open) return null;

  const isBusy = submitting || googleSubmitting;
  const hasMinLength = password.length >= 8;
  const hasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  const switchView = (nextView: InternalAuthView) => {
    if (isBusy) return;
    setView(nextView);
    setFormError(null);
    setResetSent(false);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearAuthError();
  };

  const handleGoogleClick = async () => {
    setFormError(null);
    setGoogleSubmitting(true);
    try {
      const result = await signInWithGoogle();
      if (result.ok) {
        onAuthSuccess('google');
      } else if (result.error) {
        setFormError(result.error);
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setFormError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signInWithEmail(trimmedEmail, password);
      if (result.ok) {
        onAuthSuccess('signin');
      } else {
        setFormError(result.error || 'Unable to sign in. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!allowNewSignups) {
      setFormError('New account registration is currently paused by the site administrator.');
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      setFormError('Please enter your full name (at least 2 characters).');
      return;
    }
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!hasMinLength) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    if (!hasLetterAndNumber) {
      setFormError('Password must include at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match. Please re-enter to confirm.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await registerWithEmail(trimmedName, trimmedEmail, password);
      if (result.ok) {
        onAuthSuccess('signup');
      } else {
        setFormError(result.error || 'Unable to create your account. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setResetSent(false);

    const trimmedEmail = email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError('Please enter a valid email address.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await sendPasswordReset(trimmedEmail);
      if (result.ok) {
        setResetSent(true);
      } else {
        setFormError(result.error || 'Could not send password reset email.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] animate-[fadeIn_150ms_ease-out]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-[440px] max-h-[92vh] overflow-y-auto bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl p-6 sm:p-7 shadow-xl space-y-5">
        {/* Top Row: Brand & Close */}
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] dark:text-[#A1A1AA]">
              <span className="w-5 h-5 rounded bg-[#4D70EB] text-white inline-flex items-center justify-center">
                <FileText className="w-3 h-3" />
              </span>
              <span>{brandName}</span>
            </div>
            <h2
              id="auth-modal-heading"
              className="text-xl font-bold tracking-[-0.02em] text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              {view === 'signin'
                ? 'Sign in to your workspace'
                : view === 'signup'
                  ? 'Create your account'
                  : 'Reset your password'}
            </h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
              {view === 'signin'
                ? 'Access your saved resumes, ATS scores, job tailoring, and live support.'
                : view === 'signup'
                  ? 'Start building ATS-ready resumes and tracking job applications privately.'
                  : 'Enter your account email and we will send you a password reset link.'}
            </p>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-2 -mr-1.5 -mt-1.5 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] hover:bg-[#F4F4F5] dark:hover:bg-[#18181B] rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Mode Switcher (Sign In | Create Account) */}
        {view !== 'reset' && (
          <div
            role="tablist"
            aria-label="Authentication mode"
            className="grid grid-cols-2 gap-1 p-1 bg-[#F4F4F5] dark:bg-[#18181B] rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={view === 'signin'}
              disabled={isBusy}
              onClick={() => switchView('signin')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                view === 'signin'
                  ? 'bg-white dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] shadow-xs'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={view === 'signup'}
              disabled={isBusy}
              onClick={() => switchView('signup')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                view === 'signup'
                  ? 'bg-white dark:bg-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] shadow-xs'
                  : 'text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA]'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {/* Google Sign-In Button + Hairline Divider */}
        {view !== 'reset' && (
          <div className="space-y-4">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleGoogleClick()}
              className="w-full min-h-[42px] px-4 py-2.5 inline-flex items-center justify-center gap-2.5 text-xs font-semibold text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#27272A]/80 hover:border-[#D4D4D8] dark:hover:border-[#3F3F46] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {googleSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4D70EB]" />
              ) : (
                <GoogleMarkIcon />
              )}
              <span>{googleSubmitting ? 'Connecting to Google...' : 'Continue with Google'}</span>
            </button>

            <div className="flex items-center gap-3 text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
              <span className="h-px flex-1 bg-[#E5E7EB] dark:bg-[#27272A]" />
              <span>
                {view === 'signin' ? 'or sign in with email' : 'or create an account with email'}
              </span>
              <span className="h-px flex-1 bg-[#E5E7EB] dark:bg-[#27272A]" />
            </div>
          </div>
        )}

        {/* Inline Error Alert */}
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formError}</span>
          </div>
        )}

        {/* Admin Registration Paused Notice */}
        {view === 'signup' && !allowNewSignups && !formError && (
          <div
            role="status"
            className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300 leading-relaxed"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              New account registration is currently paused by the administrator. Existing users can
              still sign in.
            </span>
          </div>
        )}

        {/* VIEW 1: SIGN IN FORM */}
        {view === 'signin' && (
          <form onSubmit={(e) => void handleSignInSubmit(e)} className="space-y-4" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-signin-email"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signin-email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="auth-signin-password"
                  className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
                >
                  Password
                </label>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => switchView('reset')}
                  className="text-xs font-medium text-[#4D70EB] hover:text-[#3B5BDB] hover:underline whitespace-nowrap"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  disabled={isBusy}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
                <button
                  type="button"
                  tabIndex={0}
                  disabled={isBusy}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#71717A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full min-h-[42px] px-4 py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            </button>

            <p className="text-center text-xs text-[#52525B] dark:text-[#A1A1AA] pt-1">
              New to {brandName}?{' '}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => switchView('signup')}
                className="font-semibold text-[#4D70EB] hover:underline"
              >
                Create an account
              </button>
            </p>
          </form>
        )}

        {/* VIEW 2: MANUAL CREATE ACCOUNT FORM */}
        {view === 'signup' && (
          <form onSubmit={(e) => void handleSignUpSubmit(e)} className="space-y-3.5" noValidate>
            <div className="space-y-1.5">
              <label
                htmlFor="auth-signup-name"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signup-name"
                  type="text"
                  autoComplete="name"
                  required
                  disabled={isBusy || !allowNewSignups}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-signup-email"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isBusy || !allowNewSignups}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-signup-password"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signup-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  disabled={isBusy || !allowNewSignups}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#71717A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-0.5 text-[11px]">
                <span
                  className={`inline-flex items-center gap-1 ${
                    hasMinLength
                      ? 'text-[#047857] dark:text-emerald-400 font-medium'
                      : 'text-[#71717A] dark:text-[#A1A1AA]'
                  }`}
                >
                  <Check className={`w-3 h-3 ${hasMinLength ? 'opacity-100' : 'opacity-40'}`} />
                  8+ characters
                </span>
                <span
                  className={`inline-flex items-center gap-1 ${
                    hasLetterAndNumber
                      ? 'text-[#047857] dark:text-emerald-400 font-medium'
                      : 'text-[#71717A] dark:text-[#A1A1AA]'
                  }`}
                >
                  <Check
                    className={`w-3 h-3 ${hasLetterAndNumber ? 'opacity-100' : 'opacity-40'}`}
                  />
                  Letters & numbers
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-signup-confirm-password"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-signup-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  disabled={isBusy || !allowNewSignups}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full min-h-[42px] pl-9 pr-11 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 p-2 text-[#71717A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-md transition-colors"
                >
                  {showConfirmPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
              {confirmPassword.length > 0 && (
                <p
                  className={`text-[11px] inline-flex items-center gap-1 ${
                    passwordsMatch
                      ? 'text-[#047857] dark:text-emerald-400 font-medium'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {passwordsMatch ? (
                    <>
                      <Check className="w-3 h-3" />
                      Passwords match
                    </>
                  ) : (
                    'Passwords do not match'
                  )}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isBusy || !allowNewSignups}
              className="w-full min-h-[42px] px-4 py-2.5 mt-1 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Creating account...' : 'Create Account'}</span>
            </button>

            <p className="text-center text-xs text-[#52525B] dark:text-[#A1A1AA] pt-1">
              Already have an account?{' '}
              <button
                type="button"
                disabled={isBusy}
                onClick={() => switchView('signin')}
                className="font-semibold text-[#4D70EB] hover:underline"
              >
                Sign in
              </button>
            </p>
          </form>
        )}

        {/* VIEW 3: FORGOT PASSWORD RESET */}
        {view === 'reset' && (
          <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-4" noValidate>
            {resetSent && (
              <div
                role="status"
                className="flex items-start gap-2.5 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Password reset link sent to <strong className="font-mono">{email.trim()}</strong>.
                  Check your inbox and spam folder to choose a new password.
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="auth-reset-email"
                className="block text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Account Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-reset-email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-[#0A0A0A] dark:text-[#FAFAFA] placeholder:text-[#A1A1AA] rounded-lg focus:outline-none focus:border-[#4D70EB] focus:ring-2 focus:ring-[#4D70EB]/15 transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isBusy}
              className="w-full min-h-[42px] px-4 py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{submitting ? 'Sending link...' : 'Send Password Reset Link'}</span>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => switchView('signin')}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
