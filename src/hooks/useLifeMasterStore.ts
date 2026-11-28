import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LifeMasterState, SmartAlert } from '../types/lifemaster';
import { generateSmartAlerts, getVNNow } from '../utils/calculations';
import {
  createInitialSeedState,
  normalizeLifeMasterState,
} from '../utils/seedData';

const LOCAL_CACHE_KEY = 'lifemaster_5_0_cache';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

export function useLifeMasterStore() {
  const [state, setState] = useState<LifeMasterState | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());
  const notifiedIdsRef = useRef<Set<string>>(new Set());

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

  // Load initial data from Express API with localStorage fallback
  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch('/api/data');
        if (!res.ok) throw new Error('Không thể tải dữ liệu từ máy chủ');
        const raw = (await res.json()) as Partial<LifeMasterState>;
        const data = normalizeLifeMasterState(raw);
        if (!active) return;
        setState(data);
        try {
          localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(data));
        } catch {
          // ignore quota error
        }
        setError(null);
      } catch {
        if (!active) return;
        try {
          const cached = localStorage.getItem(LOCAL_CACHE_KEY);
          if (cached) {
            setState(normalizeLifeMasterState(JSON.parse(cached) as Partial<LifeMasterState>));
            setError('Đang dùng bản lưu cục bộ (mất kết nối máy chủ).');
          } else {
            const fallback = createInitialSeedState();
            setState(fallback);
          }
        } catch {
          setState(createInitialSeedState());
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  // Sync dark mode class on <html>
  useEffect(() => {
    if (!state) return;
    const isDark = state.profile.theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
  }, [state?.profile.theme]);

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

  // Trigger browser notifications for new alerts if permitted
  useEffect(() => {
    if (!state || !state.profile.browserNotifications) return;
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    for (const alert of alerts) {
      if (!notifiedIdsRef.current.has(alert.id)) {
        notifiedIdsRef.current.add(alert.id);
        try {
          new Notification(alert.title, { body: alert.message, icon: '/icon.svg' });
        } catch {
          // Ignore if browser blocks background Notification constructor
        }
      }
    }
  }, [alerts, state]);

  const persistState = useCallback(
    async (nextState: LifeMasterState, successMsg?: string) => {
      setState(nextState);
      try {
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(nextState));
      } catch {
        // ignore storage quota
      }
      setSaving(true);
      try {
        const res = await fetch('/api/data', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(nextState),
        });
        if (!res.ok) {
          throw new Error('Máy chủ trả về lỗi khi lưu dữ liệu');
        }
        if (successMsg) pushToast('success', successMsg);
      } catch {
        pushToast('error', 'Không thể đồng bộ lên máy chủ, đã lưu tạm cục bộ.');
      } finally {
        setSaving(false);
      }
    },
    [pushToast],
  );

  const updateState = useCallback(
    (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => {
      setState((prev) => {
        if (!prev) return prev;
        const next = updater(prev);
        void persistState(next, successMsg);
        return next;
      });
    },
    [persistState],
  );

  const resetSampleData = useCallback(
    async (mode: 'clear_sample' | 'restore_sample') => {
      setSaving(true);
      try {
        const res = await fetch('/api/reset-sample', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode }),
        });
        if (!res.ok) throw new Error('Không thể cập nhật dữ liệu mẫu');
        const updated = (await res.json()) as LifeMasterState;
        setState(updated);
        localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(updated));
        pushToast(
          'success',
          mode === 'clear_sample'
            ? 'Đã xóa toàn bộ dữ liệu mẫu, giữ lại dữ liệu cá nhân.'
            : 'Đã khôi phục bộ dữ liệu mẫu để kiểm thử.',
        );
      } catch {
        pushToast('error', 'Thao tác cập nhật dữ liệu mẫu thất bại.');
      } finally {
        setSaving(false);
      }
    },
    [pushToast],
  );

  const restoreBackup = useCallback(
    async (imported: LifeMasterState) => {
      await persistState(
        normalizeLifeMasterState(imported),
        'Đã khôi phục dữ liệu từ tệp sao lưu thành công.',
      );
    },
    [persistState],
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
