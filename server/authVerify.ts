import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Request } from 'express';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };

export const FOUNDER_EMAIL = 'yeuemnhonhieulam4.12@gmail.com';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);

export interface VerifiedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  isFounder: boolean;
  name?: string;
}

export async function verifyBearerToken(req: Request): Promise<VerifiedCaller | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return null;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = typeof decoded.email === 'string' ? decoded.email : '';
    const emailVerified = decoded.email_verified === true;
    return {
      uid: decoded.uid,
      email,
      emailVerified,
      isFounder: emailVerified && email.toLowerCase() === FOUNDER_EMAIL.toLowerCase(),
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
    };
  } catch {
    return null;
  }
}

export async function requireVerifiedCaller(req: Request): Promise<VerifiedCaller | null> {
  const caller = await verifyBearerToken(req);
  if (!caller || !caller.emailVerified) {
    return null;
  }
  return caller;
}
