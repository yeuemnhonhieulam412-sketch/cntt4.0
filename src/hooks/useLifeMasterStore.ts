import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from './useAuth';
import type { LifeMasterState, SmartAlert } from '../types/lifemaster';
import { generateSmartAlerts, getVNNow } from '../utils/calculations';
import {
  createEmptyWorkspaceState,
  createInitialSeedState,
  normalizeLifeMasterState,
} from '../utils/seedData';
import { logFirestoreError, OperationType } from '../utils/firestoreErrors';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

const SCHEMA_VERSION = 7;

// Strip undefined values deeply because Firestore rejects undefined
function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}

export function useLifeMasterStore() {
  const { user, account, authReady, updateAccountTheme } = useAuth();
  const [state, setState] = useState<LifeMasterState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  const notifiedIdsRef = useRef<Set<string>>(new Set());
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const docExistsRef = useRef<boolean>(false);

  const cacheKey = user ? `lifemaster_7_0_${user.uid}` : 'lifemaster_7_0_anon';

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Load user's strictly isolated Firestore workspace document once authenticated
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setState(null);
      setLoading(false);
      docExistsRef.current = false;
      return;
    }

    let active = true;
    const currentUser = user;
    const uid = currentUser.uid;
    const wsRef = doc(db, 'users', uid, 'workspace', 'life_data');

    async function load() {
      setLoading(true);
      try {
        const snap = await getDoc(wsRef);
        if (!active) return;

        if (snap.exists()) {
          docExistsRef.current = true;
          const raw = snap.data() as { payload?: Partial<LifeMasterState> };
          const normalized = normalizeLifeMasterState(raw.payload ?? {});
          // Keep account identity synced
          normalized.profile.email = currentUser.email || normalized.profile.email;
          if (!normalized.profile.avatarUrl && currentUser.photoURL) {
            normalized.profile.avatarUrl = currentUser.photoURL;
          }
          if (account?.theme) {
            normalized.profile.theme = account.theme;
          }
          setState(normalized);
          try {
            localStorage.setItem(cacheKey, JSON.stringify(normalized));
          } catch {
            // ignore quota
          }
          setError(null);
        } else {
          // First-time user: start clean with their own empty workspace
          const fresh = createEmptyWorkspaceState({
            name: account?.displayName || currentUser.displayName || currentUser.email?.split('@')[0] || 'Người dùng',
            email: currentUser.email || '',
            avatarUrl: currentUser.photoURL || '',
          });
          setState(fresh);
          docExistsRef.current = false;
          try {
            await setDoc(wsRef, {
              ownerId: uid,
              schemaVersion: SCHEMA_VERSION,
              payload: stripUndefined(fresh),
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            docExistsRef.current = true;
            localStorage.setItem(cacheKey, JSON.stringify(fresh));
          } catch (err) {
            logFirestoreError(err, OperationType.CREATE, `users/${uid}/workspace/life_data`);
          }
          setError(null);
        }
      } catch (err) {
        if (!active) return;
        logFirestoreError(err, OperationType.GET, `users/${uid}/workspace/life_data`);
        try {
          const cached = localStorage.getItem(cacheKey) ?? '';
          if (cached.length > 0) {
            setState(normalizeLifeMasterState(JSON.parse(cached) as Partial<LifeMasterState>));
            setError('Đang hiển thị bản lưu tạm cục bộ (chưa đồng bộ đám mây).');
          } else {
            setState(
              createEmptyWorkspaceState({
                name: currentUser.displayName || 'Người dùng',
                email: currentUser.email || '',
                avatarUrl: currentUser.photoURL || '',
              }),
            );
          }
        } catch {
          setState(createEmptyWorkspaceState());
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [authReady, user, account?.displayName, account?.theme, cacheKey]);

  // Sync dark mode class on <html>
  useEffect(() => {
    const isDark = (state?.profile.theme ?? account?.theme ?? 'light') === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [state?.profile.theme, account?.theme]);

  // Live clock tick in Asia/Ho_Chi_Minh (every 20s)
  useEffect(() => {
    const timer = setInterval(() => {
      setNowTick(new Date());
    }, 20000);
    return () => clearInterval(timer);
  }, []);

  const nowInfo = useMemo(() => getVNNow(nowTick), [nowTick]);

  const alerts: SmartAlert[] = useMemo(() => {
    if (!state) return [];
    return generateSmartAlerts(state, nowInfo);
  }, [state, nowInfo]);

  useEffect(() => {
    if (!state || !state.profile.browserNotifications) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    for (const alert of alerts) {
      if (!notifiedIdsRef.current.has(alert.id)) {
        notifiedIdsRef.current.add(alert.id);
        try {
          new Notification(alert.title, { body: alert.message, icon: '/icon.svg' });
        } catch {
          // ignore
        }
      }
    }
  }, [alerts, state]);

  const writeFirestoreDebounced = useCallback(
    (nextState: LifeMasterState, successMsg?: string) => {
      if (!user) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

      const uid = user.uid;
      const wsRef = doc(db, 'users', uid, 'workspace', 'life_data');

      saveTimerRef.current = setTimeout(async () => {
        setSaving(true);
        try {
          const cleanPayload = stripUndefined({
            ...nextState,
            // Cap large extracted texts inside the single core workspace doc to stay well under 1MB Firestore limit
            workspaceDocuments: (nextState.workspaceDocuments ?? []).slice(0, 40).map((d) => ({
              ...d,
              extractedText: (d.extractedText || '').slice(0, 12000),
            })),
            lastUpdated: new Date().toISOString(),
          });

          if (docExistsRef.current) {
            await updateDoc(wsRef, {
              schemaVersion: SCHEMA_VERSION,
              payload: cleanPayload,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(wsRef, {
              ownerId: uid,
              schemaVersion: SCHEMA_VERSION,
              payload: cleanPayload,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            docExistsRef.current = true;
          }
          if (successMsg) pushToast('success', successMsg);
        } catch (err) {
          logFirestoreError(err, OperationType.WRITE, `users/${uid}/workspace/life_data`);
          pushToast('error', 'Không thể đồng bộ lên đám mây, đã lưu tạm trên thiết bị.');
        } finally {
          setSaving(false);
        }
      }, 650);
    },
    [user, pushToast],
  );

  const updateState = useCallback(
    (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        try {
          localStorage.setItem(cacheKey, JSON.stringify(next));
        } catch {
          // ignore storage quota
        }
        if (next.profile.theme !== prev.profile.theme) {
          void updateAccountTheme(next.profile.theme);
        }
        writeFirestoreDebounced(next, successMsg);
        return next;
      });
    },
    [cacheKey, updateAccountTheme, writeFirestoreDebounced],
  );

  const resetSampleData = useCallback(
    async (mode: 'clear_sample' | 'restore_sample') => {
      if (!state) return;
      if (mode === 'clear_sample') {
        updateState(
          (prev) => ({
            ...prev,
            accounts: prev.accounts.filter((i) => !i.isSample),
            debts: prev.debts.filter((i) => !i.isSample),
            routines: prev.routines.filter((i) => !i.isSample),
            transactions: prev.transactions.filter((i) => !i.isSample),
            budgets: prev.budgets.filter((i) => !i.isSample),
            savingsGoals: prev.savingsGoals.filter((i) => !i.isSample),
            subjects: prev.subjects.filter((i) => !i.isSample),
            studySessions: prev.studySessions.filter((i) => !i.isSample),
            assignments: prev.assignments.filter((i) => !i.isSample),
            studyGrades: prev.studyGrades.filter((i) => !i.isSample),
            studyMaterials: prev.studyMaterials.filter((i) => !i.isSample),
            todos: prev.todos.filter((i) => !i.isSample),
            notes: prev.notes.filter((i) => !i.isSample),
            plans: prev.plans.filter((i) => !i.isSample),
          }),
          'Đã xóa toàn bộ dữ liệu mẫu, giữ nguyên dữ liệu cá nhân của bạn.',
        );
      } else {
        const sample = createInitialSeedState();
        updateState(
          (prev) => ({
            ...sample,
            profile: prev.profile,
            projects: prev.projects ?? [],
            workspaceDocuments: prev.workspaceDocuments ?? [],
            studioReports: prev.studioReports ?? [],
            lumi: {
              ...prev.lumi,
              permissions: prev.lumi.permissions,
            },
          }),
          'Đã nạp bộ dữ liệu mẫu LIFE MASTER để trải nghiệm.',
        );
      }
    },
    [state, updateState],
  );

  const restoreBackup = useCallback(
    async (imported: LifeMasterState) => {
      const normalized = normalizeLifeMasterState(imported);
      updateState(() => normalized, 'Đã khôi phục dữ liệu từ tệp sao lưu thành công.');
    },
    [updateState],
  );

  return {
    state,
    loading,
    saving,
    error,
    nowInfo,
    alerts,
    toasts,
    pushToast,
    dismissToast,
    updateState,
    resetSampleData,
    restoreBackup,
  };
}
