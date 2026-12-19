import React, { useState } from 'react';
import {
  Database,
  Download,
  FileText,
  HelpCircle,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import type { LifeMasterState } from '../../types/lifemaster';
import type { LegalTab } from '../LegalSupportModal';

interface SettingsViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  onResetSample: (mode: 'clear_sample' | 'restore_sample') => Promise<void>;
  onRestoreBackup: (imported: LifeMasterState) => Promise<void>;
  onOpenLegalTab: (tab: LegalTab) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  updateState,
  onResetSample,
  onRestoreBackup,
  onOpenLegalTab,
  pushToast,
}) => {
  const { account, updateAccountDisplayName, deleteAccountAndData } = useAuth();
  const [nameDraft, setNameDraft] = useState(state.profile.name);
  const [confirmDelete, setConfirmDelete] = useState('');
  const [deleting, setDeleting] = useState(false);

  const saveProfile = () => {
    const clean = nameDraft.trim();
    if (!clean) return;
    updateState(
      (prev) => ({ ...prev, profile: { ...prev.profile, name: clean } }),
      'Đã cập nhật hồ sơ cá nhân.',
    );
    void updateAccountDisplayName(clean);
  };

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifemaster-8.0-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Đã tải xuống tệp sao lưu JSON.');
  };

  const importBackup = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || '')) as LifeMasterState;
        if (!parsed.profile || !Array.isArray(parsed.transactions)) {
          throw new Error('Cấu trúc tệp sao lưu không hợp lệ.');
        }
        await onRestoreBackup(parsed);
      } catch (err) {
        pushToast('error', err instanceof Error ? err.message : 'Không thể đọc tệp sao lưu.');
      }
    };
    reader.readAsText(file);
  };

  const handleDeleteAccount = async () => {
    if (confirmDelete !== 'XOA TAI KHOAN') {
      pushToast('error', 'Vui lòng nhập chính xác "XOA TAI KHOAN" để xác nhận.');
      return;
    }
    setDeleting(true);
    try {
      await deleteAccountAndData();
    } catch {
      pushToast('error', 'Không thể xóa tài khoản ngay (có thể cần đăng nhập lại gần đây).');
      setDeleting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Cài đặt & Quyền riêng tư
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Quản lý hồ sơ, quyền truy cập của LUMI AI, sao lưu dữ liệu và bảo mật tài khoản.
        </p>
      </div>

      {/* Profile */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Hồ sơ tài khoản</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-slate-500">Tên hiển thị</label>
            <input
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-500">Email đã xác minh</label>
            <input
              disabled
              value={account?.email || state.profile.email}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-950/60"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vai trò: <strong className="font-mono">{account?.role || 'user'}</strong> • Hạn mức AI: <strong className="font-mono">{account?.dailyAiUsed ?? 0}/{account?.dailyAiLimit ?? 60}</strong> lượt hôm nay
          </p>
          <button
            onClick={saveProfile}
            className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Lưu hồ sơ
          </button>
        </div>
      </section>

      {/* AI Permissions */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Quyền đọc dữ liệu của LUMI AI
        </h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 text-xs">
          {([
            ['routine', 'Sinh hoạt'],
            ['finance', 'Tài chính'],
            ['study', 'Học tập'],
            ['todos', 'Công việc'],
            ['notes', 'Ghi chú'],
            ['plans', 'Kế hoạch'],
            ['allowMemory', 'Bộ nhớ AI'],
            ['allowToolProposals', 'Đề xuất hành động'],
          ] as const).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800"
            >
              <input
                type="checkbox"
                checked={Boolean(state.lumi.permissions[key])}
                onChange={() =>
                  updateState((prev) => ({
                    ...prev,
                    lumi: {
                      ...prev.lumi,
                      permissions: {
                        ...prev.lumi.permissions,
                        [key]: !prev.lumi.permissions[key],
                      },
                    },
                  }))
                }
              />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </section>

      {/* Backup & Sample data */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Database className="h-4 w-4 text-teal-700" />
          Sao lưu & Dữ liệu mẫu
        </h2>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={exportBackup}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất sao lưu JSON
          </button>
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            Khôi phục từ JSON
            <input
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) importBackup(f);
              }}
            />
          </label>
          <button
            onClick={() => void onResetSample('restore_sample')}
            className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Nạp dữ liệu mẫu để thử
          </button>
          <button
            onClick={() => void onResetSample('clear_sample')}
            className="rounded-lg border border-amber-300 px-3.5 py-2 text-xs font-medium text-amber-700 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300"
          >
            Xóa dữ liệu mẫu
          </button>
        </div>
      </section>

      {/* Support & Legal */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Pháp lý & Hỗ trợ
        </h2>
        <div className="flex flex-wrap gap-2 text-xs">
          <button onClick={() => onOpenLegalTab('help')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 hover:border-teal-600 dark:border-slate-700">
            <HelpCircle className="h-3.5 w-3.5" /> Trung tâm hướng dẫn
          </button>
          <button onClick={() => onOpenLegalTab('privacy')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 hover:border-teal-600 dark:border-slate-700">
            <ShieldCheck className="h-3.5 w-3.5" /> Chính sách bảo mật
          </button>
          <button onClick={() => onOpenLegalTab('terms')} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 hover:border-teal-600 dark:border-slate-700">
            <FileText className="h-3.5 w-3.5" /> Điều khoản sử dụng
          </button>
        </div>
      </section>

      {/* Account deletion */}
      <section className="rounded-xl border border-rose-200 bg-rose-50/50 p-5 space-y-3 dark:border-rose-900/60 dark:bg-rose-950/30">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-rose-800 dark:text-rose-300">
          <Trash2 className="h-4 w-4" />
          Xóa vĩnh viễn tài khoản & dữ liệu
        </h2>
        <p className="text-xs text-rose-700/90 dark:text-rose-300/80">
          Hành động này không thể hoàn tác. Nhập chính xác <strong className="font-mono">XOA TAI KHOAN</strong> để xác nhận xóa toàn bộ dữ liệu đám mây và đăng xuất.
        </p>
        <div className="flex flex-wrap gap-2">
          <input
            value={confirmDelete}
            onChange={(e) => setConfirmDelete(e.target.value)}
            placeholder="Nhập: XOA TAI KHOAN"
            className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs dark:border-rose-800 dark:bg-slate-950"
          />
          <button
            disabled={deleting}
            onClick={() => void handleDeleteAccount()}
            className="rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            {deleting ? 'Đang xóa...' : 'Xóa tài khoản'}
          </button>
        </div>
      </section>
    </div>
  );
};
