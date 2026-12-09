import React, { useEffect, useState } from 'react';
import { Clock, Loader2, LogOut, ShieldAlert, X } from 'lucide-react';

interface LogoutConfirmModalProps {
  open: boolean;
  userEmail: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}

export function LogoutConfirmModal({
  open,
  userEmail,
  onCancel,
  onConfirm,
}: LogoutConfirmModalProps) {
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!open) {
      setSigningOut(false);
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !signingOut) {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, signingOut, onCancel]);

  if (!open) return null;

  const handleConfirm = async () => {
    setSigningOut(true);
    try {
      await onConfirm();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-confirm-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget && !signingOut) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-[400px] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-9 h-9 rounded-lg bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 inline-flex items-center justify-center shrink-0">
              <LogOut className="w-4 h-4" />
            </span>
            <div className="space-y-1">
              <h2
                id="logout-confirm-heading"
                className="text-base font-bold text-[#0A0A0A] dark:text-[#FAFAFA]"
              >
                Confirm Sign Out
              </h2>
              <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
                Are you sure you want to sign out of{' '}
                <span className="font-mono text-[#0A0A0A] dark:text-[#FAFAFA] break-all">
                  {userEmail || 'your account'}
                </span>
                ?
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={signingOut}
            onClick={onCancel}
            aria-label="Cancel sign out"
            className="p-1.5 -mr-1 -mt-1 text-[#52525B] dark:text-[#A1A1AA] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-lg"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] rounded-lg px-3.5 py-2.5">
          Any unsaved edits in your current editor will be discarded and your session will be
          cleared from this browser. You will need to sign in again to continue.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            disabled={signingOut}
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-[#0A0A0A] dark:text-[#FAFAFA] bg-white dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:bg-[#FAFAFA] dark:hover:bg-[#27272A] rounded-lg transition-colors whitespace-nowrap"
          >
            Stay Signed In
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={() => void handleConfirm()}
            className="min-h-[40px] px-4 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            {signingOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            <span>{signingOut ? 'Signing out...' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

interface SessionTimeoutModalProps {
  open: boolean;
  secondsRemaining: number;
  onStaySignedIn: () => void;
  onSignOutNow: () => Promise<void>;
}

export function SessionTimeoutModal({
  open,
  secondsRemaining,
  onStaySignedIn,
  onSignOutNow,
}: SessionTimeoutModalProps) {
  const [signingOut, setSigningOut] = useState(false);

  if (!open) return null;

  const mins = Math.floor(secondsRemaining / 60);
  const secs = secondsRemaining % 60;
  const formattedTime = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="session-timeout-heading"
    >
      <div className="w-full max-w-[410px] bg-white dark:bg-[#111113] border border-[#E5E7EB] dark:border-[#27272A] rounded-xl p-6 shadow-xl space-y-5">
        <div className="flex items-start gap-3">
          <span className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 inline-flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </span>
          <div className="space-y-1">
            <h2
              id="session-timeout-heading"
              className="text-base font-bold text-[#0A0A0A] dark:text-[#FAFAFA]"
            >
              Session Timeout Warning
            </h2>
            <p className="text-xs text-[#52525B] dark:text-[#A1A1AA] leading-relaxed">
              For your account security, you will be automatically signed out due to inactivity.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-center gap-2 py-3 rounded-lg bg-[#FAFAFA] dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] text-sm font-semibold text-[#0A0A0A] dark:text-[#FAFAFA]">
          <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span className="font-mono tabular-nums">Signing out in {formattedTime}</span>
        </div>

        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={signingOut}
            onClick={async () => {
              setSigningOut(true);
              try {
                await onSignOutNow();
              } finally {
                setSigningOut(false);
              }
            }}
            className="min-h-[40px] px-4 py-2 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] bg-white dark:bg-[#18181B] border border-[#E5E7EB] dark:border-[#27272A] hover:text-[#0A0A0A] dark:hover:text-[#FAFAFA] rounded-lg transition-colors whitespace-nowrap"
          >
            {signingOut ? 'Signing out...' : 'Sign Out Now'}
          </button>
          <button
            type="button"
            disabled={signingOut}
            onClick={onStaySignedIn}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-[#4D70EB] hover:bg-[#3B5BDB] rounded-lg transition-colors whitespace-nowrap"
          >
            Stay Signed In
          </button>
        </div>
      </div>
    </div>
  );
}
