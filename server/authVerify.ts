import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { Request, Response } from 'express';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import {
  evaluateCallerAccess,
  getConfiguredFounderEmail,
  type CallerAccessResult,
} from './rbac.ts';
import { recordSecurityAudit } from './securityAudit.ts';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });

const adminAuth = getAuth(adminApp);

export interface VerifiedCaller extends CallerAccessResult {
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
    // verifyIdToken() validates the cryptographic signature & requires no IAM role.
    const decoded = await adminAuth.verifyIdToken(token);
    const founderEmail = getConfiguredFounderEmail(process.env);
    const access = evaluateCallerAccess(
      {
        uid: decoded.uid,
        email: typeof decoded.email === 'string' ? decoded.email : '',
        email_verified: decoded.email_verified === true,
        name: typeof decoded.name === 'string' ? decoded.name : undefined,
        role: (decoded as Record<string, unknown>).role,
        founder: (decoded as Record<string, unknown>).founder,
      },
      founderEmail,
    );
    return {
      ...access,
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

export async function requireSuperAdmin(
  req: Request,
  res: Response,
): Promise<VerifiedCaller | null> {
  const caller = await verifyBearerToken(req);
  if (!caller || !caller.emailVerified) {
    recordSecurityAudit({
      eventType: 'admin_access_denied',
      targetPath: req.originalUrl || req.path,
      status: 'denied',
      detail: 'Yêu cầu quản trị không có phiên xác thực hợp lệ hoặc email chưa xác minh (HTTP 401).',
    });
    res.status(401).json({
      error: 'Yêu cầu đăng nhập bằng tài khoản đã xác minh email để truy cập khu vực quản trị.',
    });
    return null;
  }
  if (!caller.isSuperAdmin) {
    recordSecurityAudit({
      eventType: 'admin_access_denied',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: req.originalUrl || req.path,
      status: 'denied',
      detail: `Tài khoản vai trò "${caller.role}" bị từ chối truy cập API Super Admin (HTTP 403).`,
    });
    res.status(403).json({
      error: 'Truy cập bị từ chối (HTTP 403). Chỉ tài khoản Super Admin đã xác minh mới có quyền thực hiện thao tác này.',
    });
    return null;
  }
  return caller;
}
