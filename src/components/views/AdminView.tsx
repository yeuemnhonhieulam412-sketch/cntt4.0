import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { RefreshCw, Shield, Users } from 'lucide-react';
import { db } from '../../firebase';
import { useAuth } from '../../hooks/useAuth';
import type { UserAccountRecord, UserRole } from '../../types/lifemaster';
import { logFirestoreError, OperationType } from '../../utils/firestoreErrors';

interface AdminViewProps {
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ pushToast }) => {
  const { isAdmin, isSuperAdmin, user } = useAuth();
  const [users, setUsers] = useState<UserAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyUid, setBusyUid] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
      const snap = await getDocs(q);
      const list: UserAccountRecord[] = snap.docs.map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          uid: String(data.uid ?? d.id),
          email: String(data.email ?? ''),
          displayName: String(data.displayName ?? 'Người dùng'),
          avatarUrl: typeof data.avatarUrl === 'string' ? data.avatarUrl : '',
          role: (data.role === 'super_admin' || data.role === 'admin' ? data.role : 'user'),
          dailyAiLimit: Number(data.dailyAiLimit ?? 60),
          dailyAiUsed: Number(data.dailyAiUsed ?? 0),
          dailyAiDate: String(data.dailyAiDate ?? ''),
          timezone: 'Asia/Ho_Chi_Minh',
          currency: 'VNĐ',
          theme: data.theme === 'dark' ? 'dark' : 'light',
        };
      });
      setUsers(list);
    } catch (err) {
      logFirestoreError(err, OperationType.LIST, 'users');
      pushToast('error', 'Không thể tải danh sách người dùng từ Firestore.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, pushToast]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleUpdateLimit = async (target: UserAccountRecord, newLimit: number) => {
    const safeLimit = Math.max(5, Math.min(1000, Math.round(newLimit)));
    setBusyUid(target.uid);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        dailyAiLimit: safeLimit,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) =>
        prev.map((u) => (u.uid === target.uid ? { ...u, dailyAiLimit: safeLimit } : u)),
      );
      pushToast('success', `Đã cập nhật hạn mức AI của ${target.displayName} thành ${safeLimit}/ngày.`);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      pushToast('error', 'Không thể cập nhật hạn mức (kiểm tra quyền vai trò).');
    } finally {
      setBusyUid(null);
    }
  };

  const handleUpdateRole = async (target: UserAccountRecord, role: UserRole) => {
    if (!isSuperAdmin) return;
    setBusyUid(target.uid);
    try {
      await updateDoc(doc(db, 'users', target.uid), {
        role,
        updatedAt: serverTimestamp(),
      });
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role } : u)));
      pushToast('success', `Đã cập nhật vai trò của ${target.displayName} thành ${role}.`);
    } catch (err) {
      logFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
      pushToast('error', 'Chỉ Super Admin mới có quyền đổi vai trò.');
    } finally {
      setBusyUid(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300">
        Bạn không có quyền truy cập khu vực quản trị hệ thống.
      </div>
    );
  }

  const totalUsedToday = users.reduce((sum, u) => sum + u.dailyAiUsed, 0);
  const adminCount = users.filter((u) => u.role === 'admin' || u.role === 'super_admin').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Quản trị hệ thống (RBAC)
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Quản lý tài khoản người dùng, phân quyền và hạn mức truy vấn LUMI AI.
          </p>
        </div>
        <button
          onClick={() => void loadUsers()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tổng người dùng</span>
            <Users className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {users.length}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Quản trị viên</span>
            <Shield className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {adminCount}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Lượt AI sử dụng (ngày gần nhất)</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalUsedToday}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-semibold">Người dùng</th>
                <th className="px-4 py-3 font-semibold">Email</th>
                <th className="px-4 py-3 font-semibold">Vai trò</th>
                <th className="px-4 py-3 font-semibold">Lượt AI</th>
                <th className="px-4 py-3 font-semibold">Hạn mức / ngày</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Đang tải danh sách tài khoản...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Chưa có tài khoản nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.uid === user?.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                        {u.displayName} {isSelf && <span className="text-teal-700 dark:text-teal-400">(Bạn)</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600 dark:text-slate-400">
                        {u.email}
                      </td>
                      <td className="px-4 py-3">
                        {isSuperAdmin && !isSelf ? (
                          <select
                            value={u.role}
                            disabled={busyUid === u.uid}
                            onChange={(e) => void handleUpdateRole(u, e.target.value as UserRole)}
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          >
                            <option value="user">user</option>
                            <option value="admin">admin</option>
                            <option value="super_admin">super_admin</option>
                          </select>
                        ) : (
                          <span className="font-mono font-medium text-slate-700 dark:text-slate-300">
                            {u.role}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {u.dailyAiUsed}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={5}
                            max={1000}
                            defaultValue={u.dailyAiLimit}
                            disabled={busyUid === u.uid || (!isSuperAdmin && u.role !== 'user')}
                            onBlur={(e) => {
                              const val = Number(e.target.value);
                              if (val && val !== u.dailyAiLimit) {
                                void handleUpdateLimit(u, val);
                              }
                            }}
                            className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 font-mono text-xs tabular-nums text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
