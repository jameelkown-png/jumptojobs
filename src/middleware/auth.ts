import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  findUserByUid,
  getOrCreateSiteSettings,
  getOrCreateUser,
} from '../db/repository.ts';
import type { SiteSettings } from '../types/career.ts';

export const ADMIN_EMAIL = 'jameelkown@gmail.com';

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  isDisabled: boolean;
  plan: string;
  planStatus: string;
  planExpiresAt: Date | null;
  bulletRewritesCount: number;
  masterAtsChecksCount: number;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
  isAdmin?: boolean;
  siteSettings?: SiteSettings;
  rawBody?: Buffer;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decoded;

    const isAdmin = isAdminEmail(decoded.email) && decoded.email_verified === true;
    const settings = await getOrCreateSiteSettings();

    if (settings.maintenanceMode && !isAdmin) {
      return res.status(503).json({
        error: `${settings.siteName} is currently undergoing scheduled maintenance. Please check back shortly.`,
        maintenanceMode: true,
      });
    }

    if (!settings.allowNewSignups && !isAdmin) {
      const existing = await findUserByUid(decoded.uid);
      if (!existing) {
        return res.status(403).json({
          error: 'New account registration is currently paused by the site administrator.',
        });
      }
    }

    const dbUser = await getOrCreateUser(
      decoded.uid,
      decoded.email || `${decoded.uid}@user.local`,
      decoded.name || null
    );

    if (dbUser.isDisabled && !isAdmin) {
      return res.status(403).json({
        error: 'Your account access has been paused by the site administrator.',
      });
    }

    req.dbUser = dbUser;
    req.isAdmin = isAdmin;
    req.siteSettings = settings;
    next();
  } catch (error) {
    console.error('Token verification or user sync failed:', error);
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.isAdmin) {
    return res.status(403).json({ error: 'Administrator privileges are required.' });
  }
  next();
};
