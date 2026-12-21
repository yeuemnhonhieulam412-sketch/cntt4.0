import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import type { UserAccountRecord, UserRole } from '../types/lifemaster';
import { getVNNow } from '../utils/calculations';
import { logFirestoreError, OperationType } from '../utils/firestoreErrors';
import { getClientSessionId, resetClientSessionId } from '../utils/sessionTracker';
import { startRtdbPresenceTracking } from '../utils/presenceService';

export type ClaimSource = 'custom_claim' | 'founder_env_match' | 'none';

export interface VerifiedAccessState {
  claimRole: UserRole | null;
  claimSource: ClaimSource;
  isFounder: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  founderDisplayName: string | null;
  founderEnvConfigured: boolean;
  customClaimActive: boolean;
  backendVerified: boolean;
}

const DEFAULT_ACCESS: VerifiedAccessState = {
  claimRole: null,
  claimSource: 'none',
  isFounder: false,
  isSuperAdmin: false,
  isAdmin: false,
  founderDisplayName: null,
  founderEnvConfigured: false,
  customClaimActive: false,
  backendVerified: false,
};

interface AuthContextValue {
  user: User | null;
  account: UserAccountRecord | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  isFounder: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  access: VerifiedAccessState;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
  refreshAccount: () => Promise<void>;
  refreshAccess: (forceRefreshToken?: boolean) => Promise<VerifiedAccessState>;
  updateAccountTheme: (theme: 'light' | 'dark') => Promise<void>;
  updateAccountDisplayName: (displayName: string) => Promise<void>;
  incrementDailyAiUsage: () => Promise<boolean>;
  deleteAccountAndData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccountRecord | null>(null);
  const [access, setAccess] = useState<VerifiedAccessState>(DEFAULT_ACCESS);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  /**
   * Verifies privileges strictly via Firebase Auth Custom Claims and the backend
   * /api/admin/me endpoint (which checks FOUNDER_ADMIN_EMAIL + email_verified).
   * Never trusts displayName, localStorage, or Firestore role fields.
   */
  const verifyServerAccess = useCallback(
    async (fbUser: User, forceRefresh = false): Promise<VerifiedAccessState> => {
      try {
        const tokenResult = await fbUser.getIdTokenResult(forceRefresh);
        const rawClaimRole = tokenResult.claims.role;
        const localClaimRole: UserRole | null =
          rawClaimRole === 'super_admin' ||
          rawClaimRole === 'admin' ||
          rawClaimRole === 'moderator' ||
          rawClaimRole === 'user'
            ? rawClaimRole
            : null;

        const resp = await fetch('/api/admin/me', {
          headers: { Authorization: `Bearer ${tokenResult.token}` },
        });
        if (!resp.ok) {
          const isSuper = fbUser.emailVerified && localClaimRole === 'super_admin';
          const fallback: VerifiedAccessState = {
            ...DEFAULT_ACCESS,
            claimRole: localClaimRole,
            claimSource: isSuper || localClaimRole === 'admin' ? 'custom_claim' : 'none',
            isSuperAdmin: isSuper,
            isAdmin: isSuper || (fbUser.emailVerified && localClaimRole === 'admin'),
            customClaimActive: isSuper,
          };
          setAccess(fallback);
          return fallback;
        }
        const data = (await resp.json()) as Partial<VerifiedAccessState>;
        const next: VerifiedAccessState = {
          claimRole:
            data.claimRole === 'super_admin' ||
            data.claimRole === 'admin' ||
            data.claimRole === 'moderator' ||
            data.claimRole === 'user'
              ? data.claimRole
              : null,
          claimSource:
            data.claimSource === 'custom_claim' || data.claimSource === 'founder_env_match'
              ? data.claimSource
              : 'none',
          isFounder: Boolean(data.isFounder),
          isSuperAdmin: Boolean(data.isSuperAdmin),
          isAdmin: Boolean(data.isAdmin),
          founderDisplayName: typeof data.founderDisplayName === 'string' ? data.founderDisplayName : null,
          founderEnvConfigured: Boolean(data.founderEnvConfigured),
          customClaimActive: Boolean(data.customClaimActive),
          backendVerified: true,
        };
        setAccess(next);
        return next;
      } catch {
        setAccess(DEFAULT_ACCESS);
        return DEFAULT_ACCESS;
      }
    },
    [],
  );

  const provisionOrLoadAccount = useCallback(async (fbUser: User): Promise<UserAccountRecord | null> => {
    const userRef = doc(db, 'users', fbUser.uid);
    const today = getVNNow().dateStr;

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        return {
          uid: String(data.uid ?? fbUser.uid),
          email: String(data.email ?? fbUser.email ?? ''),
          displayName: String(data.displayName ?? fbUser.displayName ?? 'Người dùng'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : fbUser.photoURL ?? '',
          role:
            data.role === 'super_admin' || data.role === 'admin' || data.role === 'moderator'
              ? data.role
              : 'user',
          dailyAiLimit: Number(data.dailyAiLimit ?? 60),
          dailyAiUsed: data.dailyAiDate === today ? Number(data.dailyAiUsed ?? 0) : 0,
          dailyAiDate: String(data.dailyAiDate ?? today),
          timezone: 'Asia/Ho_Chi_Minh',
          currency: 'VNĐ',
          theme: data.theme === 'dark' ? 'dark' : 'light',
        };
      }

      if (!fbUser.emailVerified) {
        setAuthError('Email tài khoản chưa được xác minh. Vui lòng dùng tài khoản Google đã xác minh.');
        return null;
      }

      // Every newly created profile document strictly defaults to role = 'user'.
      // Super Admin privileges come exclusively from verified Custom Claims / FOUNDER_ADMIN_EMAIL.
      const safeName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Người dùng LIFE MASTER').slice(0, 120);
      const safeAvatar = (fbUser.photoURL || '').slice(0, 500);

      await setDoc(userRef, {
        uid: fbUser.uid,
        email: fbUser.email ?? '',
        displayName: safeName,
        ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
        role: 'user',
        dailyAiLimit: 60,
        dailyAiUsed: 0,
        dailyAiDate: today,
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VNĐ',
        theme: 'light',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return {
        uid: fbUser.uid,
        email: fbUser.email ?? '',
        displayName: safeName,
        avatarUrl: safeAvatar,
        role: 'user',
        dailyAiLimit: 60,
        dailyAiUsed: 0,
        dailyAiDate: today,
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VNĐ',
        theme: 'light',
      };
    } catch (err) {
      logFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
      setAuthError('Không thể tải hồ sơ tài khoản từ Cloud Firestore. Vui lòng thử lại.');
      return null;
    }
  }, []);

  useEffect(() => {
    let stopPresence: (() => void) | null = null;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (stopPresence) {
        stopPresence();
        stopPresence = null;
      }
      setUser(fbUser);
      setAuthError(null);
      if (fbUser) {
        const [acc] = await Promise.all([
          provisionOrLoadAccount(fbUser),
          verifyServerAccess(fbUser),
        ]);
        setAccount(acc);
        if (fbUser.emailVerified) {
          const ua = navigator.userAgent.toLowerCase();
          const dev = /ipad|tablet/.test(ua) ? 'Tablet' : /mobi|android|iphone/.test(ua) ? 'Mobile' : 'Desktop';
          const bro = /edg\//.test(ua)
            ? 'Edge'
            : /firefox\//.test(ua)
              ? 'Firefox'
              : /chrome\//.test(ua)
                ? 'Chrome'
                : /safari\//.test(ua)
                  ? 'Safari'
                  : 'Other';
          stopPresence = startRtdbPresenceTracking({
            uid: fbUser.uid,
            sessionId: getClientSessionId(),
            deviceCategory: dev,
            browserCategory: bro,
          });
        }
      } else {
        setAccount(null);
        setAccess(DEFAULT_ACCESS);
      }
      setAuthReady(true);
    });
    return () => {
      if (stopPresence) stopPresence();
      unsub();
    };
  }, [provisionOrLoadAccount, verifyServerAccess]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        const [acc] = await Promise.all([
          provisionOrLoadAccount(cred.user),
          verifyServerAccess(cred.user, true),
        ]);
        setAccount(acc);
        const sessionId = resetClientSessionId();
        const isFirstLogin =
          cred.user.metadata.creationTime &&
          cred.user.metadata.lastSignInTime &&
          cred.user.metadata.creationTime === cred.user.metadata.lastSignInTime;
        cred.user
          .getIdToken()
          .then((tok) =>
            fetch('/api/activity/log', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
              body: JSON.stringify({
                eventType: isFirstLogin ? 'register' : 'login',
                moduleName: 'auth',
                sessionId,
                provider: cred.user.providerData[0]?.providerId || 'google.com',
                status: 'success',
              }),
            }),
          )
          .catch(() => {});
      }
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(null);
      } else if (code === 'auth/unauthorized-domain') {
        setAuthError('Tên miền hiện tại chưa được cấp phép trong Firebase Authentication.');
      } else {
        setAuthError('Đăng nhập Google không thành công. Vui lòng thử lại.');
      }
    } finally {
      setAuthBusy(false);
    }
  }, [provisionOrLoadAccount, verifyServerAccess]);

  const signOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      if (auth.currentUser) {
        const tok = await auth.currentUser.getIdToken().catch(() => null);
        if (tok) {
          await fetch('/api/activity/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
            body: JSON.stringify({
              eventType: 'logout',
              moduleName: 'auth',
              sessionId: getClientSessionId(),
              provider: auth.currentUser.providerData[0]?.providerId || 'google.com',
              status: 'success',
            }),
          }).catch(() => {});
        }
      }
      await firebaseSignOut(auth);
      resetClientSessionId();
      setAccount(null);
      setUser(null);
      setAccess(DEFAULT_ACCESS);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }, []);

  const refreshAccess = useCallback(
    async (forceRefreshToken = true): Promise<VerifiedAccessState> => {
      if (!auth.currentUser) {
        setAccess(DEFAULT_ACCESS);
        return DEFAULT_ACCESS;
      }
      return verifyServerAccess(auth.currentUser, forceRefreshToken);
    },
    [verifyServerAccess],
  );

  const refreshAccount = useCallback(async () => {
    if (!auth.currentUser) return;
    const [acc] = await Promise.all([
      provisionOrLoadAccount(auth.currentUser),
      verifyServerAccess(auth.currentUser),
    ]);
    if (acc) setAccount(acc);
  }, [provisionOrLoadAccount, verifyServerAccess]);

  const updateAccountTheme = useCallback(
    async (theme: 'light' | 'dark') => {
      if (!auth.currentUser || !account) return;
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          theme,
          updatedAt: serverTimestamp(),
        });
        setAccount((prev) => (prev ? { ...prev, theme } : prev));
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
      }
    },
    [account],
  );

  const updateAccountDisplayName = useCallback(
    async (displayName: string) => {
      if (!auth.currentUser || !account) return;
      const clean = displayName.trim().slice(0, 120);
      if (!clean) return;
      try {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          displayName: clean,
          updatedAt: serverTimestamp(),
        });
        setAccount((prev) => (prev ? { ...prev, displayName: clean } : prev));
      } catch (err) {
        logFirestoreError(err, OperationType.UPDATE, `users/${auth.currentUser.uid}`);
      }
    },
    [account],
  );

  const incrementDailyAiUsage = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser || !account) return true;
    const today = getVNNow().dateStr;
    const usedToday = account.dailyAiDate === today ? account.dailyAiUsed : 0;
    if (usedToday >= account.dailyAiLimit) {
      return false;
    }
    const nextUsed = usedToday + 1;
    setAccount((prev) => (prev ? { ...prev, dailyAiDate: today, dailyAiUsed: nextUsed } : prev));
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        dailyAiDate: today,
        dailyAiUsed: nextUsed,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // non-fatal for UX
    }
    return true;
  }, [account]);

  const deleteAccountAndData = useCallback(async () => {
    if (!auth.currentUser) return;
    const uid = auth.currentUser.uid;
    setAuthBusy(true);
    try {
      const subcollections = ['workspace', 'projects', 'documents', 'reports', 'memories', 'conversations'];
      for (const sub of subcollections) {
        const snap = await getDocs(query(collection(db, 'users', uid, sub), limit(100)));
        for (const d of snap.docs) {
          await deleteDoc(d.ref);
        }
      }
      await deleteDoc(doc(db, 'users', uid));
      localStorage.removeItem(`lifemaster_7_0_${uid}`);
      await deleteUser(auth.currentUser);
      setAccount(null);
      setUser(null);
      setAccess(DEFAULT_ACCESS);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      account,
      authReady,
      authBusy,
      authError,
      isFounder: access.isFounder,
      isAdmin: access.isAdmin,
      isSuperAdmin: access.isSuperAdmin,
      access,
      signInWithGoogle,
      signOut,
      getIdToken,
      refreshAccount,
      refreshAccess,
      updateAccountTheme,
      updateAccountDisplayName,
      incrementDailyAiUsage,
      deleteAccountAndData,
    }),
    [
      user,
      account,
      authReady,
      authBusy,
      authError,
      access,
      signInWithGoogle,
      signOut,
      getIdToken,
      refreshAccount,
      refreshAccess,
      updateAccountTheme,
      updateAccountDisplayName,
      incrementDailyAiUsage,
      deleteAccountAndData,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
