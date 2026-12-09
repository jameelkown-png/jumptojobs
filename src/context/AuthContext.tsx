import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  authError: string | null;
  isPasswordAccount: boolean;
  isGoogleAccount: boolean;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<AuthActionResult>;
  signInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  registerWithEmail: (
    fullName: string,
    email: string,
    password: string
  ) => Promise<AuthActionResult>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  sendVerificationEmail: () => Promise<AuthActionResult>;
  changePassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

export function formatFirebaseAuthError(error: unknown): string {
  const code = getFirebaseErrorCode(error);
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in or resetting your password.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose at least 8 characters with letters and numbers.';
    case 'auth/operation-not-allowed':
      return 'Email & Password sign-in is not enabled yet in Firebase Console. Enable the Email/Password provider in Firebase Authentication → Sign-in method, or use Continue with Google.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment before trying again.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support for assistance.';
    case 'auth/popup-closed-by-user':
      return 'Google Sign-In popup was closed before finishing. Please try again.';
    case 'auth/popup-blocked':
      return 'Popups were blocked by your browser. Please allow popups for this site and try again.';
    case 'auth/requires-recent-login':
      return 'For your security, please sign out and sign back in before changing your password.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Please check your connection.';
    default:
      if (error instanceof Error && error.message) {
        return error.message.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?$/i, '');
      }
      return 'Authentication could not be completed. Please try again.';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  // Prevents premature /api/bootstrap before updateProfile + token refresh finish on manual signup
  const suppressAuthStateRef = useRef(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (suppressAuthStateRef.current) return;
      setUser(firebaseUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const clearAuthError = () => setAuthError(null);

  const signInWithGoogle = async (): Promise<AuthActionResult> => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      return { ok: true };
    } catch (error: unknown) {
      const msg = formatFirebaseAuthError(error);
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  };

  const signInWithEmail = async (
    email: string,
    password: string
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      const msg = 'Please enter both your email address and password.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    try {
      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      return { ok: true };
    } catch (error: unknown) {
      const msg = formatFirebaseAuthError(error);
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  };

  const registerWithEmail = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (trimmedName.length < 2) {
      const msg = 'Please enter your full name.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    if (!trimmedEmail) {
      const msg = 'Please enter a valid email address.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    if (password.length < 8) {
      const msg = 'Password must be at least 8 characters long.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    suppressAuthStateRef.current = true;
    try {
      const credential = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
      await updateProfile(credential.user, { displayName: trimmedName });
      // Force-refresh ID token so the backend receives decoded.name on first /api/bootstrap call
      await credential.user.getIdToken(true);
      await credential.user.reload();
      suppressAuthStateRef.current = false;
      setUser(auth.currentUser);
      setLoading(false);
      return { ok: true };
    } catch (error: unknown) {
      suppressAuthStateRef.current = false;
      setUser(auth.currentUser);
      setLoading(false);
      const msg = formatFirebaseAuthError(error);
      setAuthError(msg);
      return { ok: false, error: msg };
    } finally {
      suppressAuthStateRef.current = false;
    }
  };

  const sendPasswordReset = async (email: string): Promise<AuthActionResult> => {
    setAuthError(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      const msg = 'Please enter the email address for your account.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      return { ok: true };
    } catch (error: unknown) {
      const msg = formatFirebaseAuthError(error);
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  };

  const changePassword = async (
    currentPassword: string,
    newPassword: string
  ): Promise<AuthActionResult> => {
    setAuthError(null);
    const currentUser = auth.currentUser;
    if (!currentUser || !currentUser.email) {
      return { ok: false, error: 'You must be signed in to update your password.' };
    }
    if (!currentPassword) {
      return { ok: false, error: 'Please enter your current password.' };
    }
    if (newPassword.length < 8) {
      return { ok: false, error: 'New password must be at least 8 characters long.' };
    }
    if (newPassword === currentPassword) {
      return { ok: false, error: 'New password must be different from your current password.' };
    }

    try {
      const credential = EmailAuthProvider.credential(currentUser.email, currentPassword);
      await reauthenticateWithCredential(currentUser, credential);
      await updatePassword(currentUser, newPassword);
      return { ok: true };
    } catch (error: unknown) {
      const code = getFirebaseErrorCode(error);
      if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') {
        return { ok: false, error: 'Your current password is incorrect.' };
      }
      return { ok: false, error: formatFirebaseAuthError(error) };
    }
  };

  const sendVerificationEmail = async (): Promise<AuthActionResult> => {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      return { ok: false, error: 'You must be signed in to verify your email.' };
    }
    if (currentUser.emailVerified) {
      return { ok: true };
    }
    try {
      await sendEmailVerification(currentUser);
      return { ok: true };
    } catch (error: unknown) {
      return { ok: false, error: formatFirebaseAuthError(error) };
    }
  };

  const logout = async () => {
    setAuthError(null);
    await signOut(auth);
  };

  const { isPasswordAccount, isGoogleAccount } = useMemo(() => {
    const providerIds = user?.providerData?.map((p) => p.providerId) || [];
    return {
      isPasswordAccount: providerIds.includes('password'),
      isGoogleAccount: providerIds.includes('google.com'),
    };
  }, [user]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        isPasswordAccount,
        isGoogleAccount,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        sendVerificationEmail,
        changePassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
