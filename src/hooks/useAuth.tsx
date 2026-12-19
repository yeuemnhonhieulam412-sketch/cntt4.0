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
import type { UserAccountRecord } from '../types/lifemaster';
import { getVNNow } from '../utils/calculations';
import { logFirestoreError, OperationType } from '../utils/firestoreErrors';

export const FOUNDER_EMAIL = 'yeuemnhonhieulam4.12@gmail.com';

interface AuthContextValue {
  user: User | null;
  account: UserAccountRecord | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  isFounder: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
  refreshAccount: () => Promise<void>;
  updateAccountTheme: (theme: 'light' | 'dark') => Promise<void>;
  updateAccountDisplayName: (displayName: string) => Promise<void>;
  incrementDailyAiUsage: () => Promise<boolean>;
  deleteAccountAndData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [account, setAccount] = useState<UserAccountRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const provisionOrLoadAccount = useCallback(async (fbUser: User): Promise<UserAccountRecord | null> => {
    const userRef = doc(db, 'users', fbUser.uid);
    const today = getVNNow().dateStr;
    const isFounderEmail =
      fbUser.emailVerified && (fbUser.email ?? '').toLowerCase() === FOUNDER_EMAIL.toLowerCase();

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        return {
          uid: String(data.uid ?? fbUser.uid),
          email: String(data.email ?? fbUser.email ?? ''),
          displayName: String(data.displayName ?? fbUser.displayName ?? 'Người dùng'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : fbUser.photoURL ?? '',
          role: (data.role === 'super_admin' || data.role === 'admin' ? data.role : 'user'),
          dailyAiLimit: Number(data.dailyAiLimit ?? (isFounderEmail ? 500 : 60)),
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

      const initialRole = isFounderEmail ? 'super_admin' : 'user';
      const initialLimit = isFounderEmail ? 500 : 60;
      const safeName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Người dùng LIFE MASTER').slice(0, 120);
      const safeAvatar = (fbUser.photoURL || '').slice(0, 500);

      await setDoc(userRef, {
        uid: fbUser.uid,
        email: fbUser.email ?? '',
        displayName: safeName,
        ...(safeAvatar ? { avatarUrl: safeAvatar } : {}),
        role: initialRole,
        dailyAiLimit: initialLimit,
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
        role: initialRole,
        dailyAiLimit: initialLimit,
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
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);
      setAuthError(null);
      if (fbUser) {
        const acc = await provisionOrLoadAccount(fbUser);
        setAccount(acc);
      } else {
        setAccount(null);
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, [provisionOrLoadAccount]);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user) {
        const acc = await provisionOrLoadAccount(cred.user);
        setAccount(acc);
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
  }, [provisionOrLoadAccount]);

  const signOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      await firebaseSignOut(auth);
      setAccount(null);
      setUser(null);
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      return null;
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    if (!auth.currentUser) return;
    const acc = await provisionOrLoadAccount(auth.currentUser);
    if (acc) setAccount(acc);
  }, [provisionOrLoadAccount]);

  const updateAccountTheme = useCallback(async (theme: 'light' | 'dark') => {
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
  }, [account]);

  const updateAccountDisplayName = useCallback(async (displayName: string) => {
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
  }, [account]);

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
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const isFounder =
      Boolean(user?.emailVerified) &&
      (user?.email ?? '').toLowerCase() === FOUNDER_EMAIL.toLowerCase();
    const isSuperAdmin = isFounder || account?.role === 'super_admin';
    const isAdmin = isSuperAdmin || account?.role === 'admin';
    return {
      user,
      account,
      authReady,
      authBusy,
      authError,
      isFounder,
      isAdmin,
      isSuperAdmin,
      signInWithGoogle,
      signOut,
      getIdToken,
      refreshAccount,
      updateAccountTheme,
      updateAccountDisplayName,
      incrementDailyAiUsage,
      deleteAccountAndData,
    };
  }, [
    user,
    account,
    authReady,
    authBusy,
    authError,
    signInWithGoogle,
    signOut,
    getIdToken,
    refreshAccount,
    updateAccountTheme,
    updateAccountDisplayName,
    incrementDailyAiUsage,
    deleteAccountAndData,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
