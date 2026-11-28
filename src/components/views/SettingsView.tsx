import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { LifeMasterState, UserProfile } from '../../types/lifemaster';
import { PWAInstallButton } from '../PWAInstallButton';

interface SettingsViewProps {
  state: LifeMasterState;
  onUpdateProfile: (profile: UserProfile) => void;
  onResetSample: (mode: 'clear_sample' | 'restore_sample') => void;
  onRestoreBackup: (data: LifeMasterState) => void;
  onNotifyError: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  onUpdateProfile,
  onResetSample,
  onRestoreBackup,
  onNotifyError,
}) => {
  const [name, setName] = useState(state.profile.name);
  const [email, setEmail] = useState(state.profile.email);
  const [wakeTime, setWakeTime] = useState(state.profile.wakeTime);
  const [sleepTime, setSleepTime] = useState(state.profile.sleepTime);
  const [weeklyGoal, setWeeklyGoal] = useState(String(state.profile.weeklyStudyGoalHours));
  const [monthlyGoal, setMonthlyGoal] = useState(String(state.profile.monthlyStudyGoalHours));
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onUpdateProfile({
      ...state.profile,
      name: name.trim(),
      email: email.trim(),
      wakeTime,
      sleepTime,
      weeklyStudyGoalHours: Math.max(1, Number(weeklyGoal) || 20),
      monthlyStudyGoalHours: Math.max(1, Number(monthlyGoal) || 80),
    });
  };

  const handleToggleBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      onNotifyError('Trình duyệt này không hỗ trợ Web Notifications.');
      return;
    }
    if (!state.profile.browserNotifications) {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        onUpdateProfile({ ...state.profile, browserNotifications: true });
      } else {
        onNotifyError('Bạn chưa cấp quyền thông báo cho trình duyệt.');
      }
    } else {
      onUpdateProfile({ ...state.profile, browserNotifications: false });
    }
  };

  const handleExportJSON = () => {
    const json = JSON.stringify(state, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifemaster-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJSON = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as LifeMasterState;
        if (!parsed.profile || !Array.isArray(parsed.transactions)) {
          throw new Error('Invalid');
        }
        onRestoreBackup(parsed);
      } catch {
        onNotifyError('Tệp sao lưu JSON không đúng định dạng LIFE MASTER 5.0.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* User Profile & Goals */}
      <form
        onSubmit={handleProfileSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
      >
        <h2 className="text-base font-semibold">Hồ sơ cá nhân & Mục tiêu mặc định</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="pf-name" className="block text-xs text-slate-500 mb-1">
              Tên hiển thị *
            </label>
            <input
              id="pf-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pf-email" className="block text-xs text-slate-500 mb-1">
              Email cá nhân
            </label>
            <input
              id="pf-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          <div>
            <label htmlFor="pf-wake" className="block text-xs text-slate-500 mb-1">
              Giờ thức dậy mặc định
            </label>
            <input
              id="pf-wake"
              type="time"
              value={wakeTime}
              onChange={(e) => setWakeTime(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor="pf-sleep" className="block text-xs text-slate-500 mb-1">
              Giờ đi ngủ mặc định
            </label>
            <input
              id="pf-sleep"
              type="time"
              value={sleepTime}
              onChange={(e) => setSleepTime(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor="pf-wgoal" className="block text-xs text-slate-500 mb-1">
              Mục tiêu học tập mỗi tuần (giờ)
            </label>
            <input
              id="pf-wgoal"
              type="number"
              min={1}
              value={weeklyGoal}
              onChange={(e) => setWeeklyGoal(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor="pf-mgoal" className="block text-xs text-slate-500 mb-1">
              Mục tiêu học tập mỗi tháng (giờ)
            </label>
            <input
              id="pf-mgoal"
              type="number"
              min={1}
              value={monthlyGoal}
              onChange={(e) => setMonthlyGoal(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
          </div>
        </div>
        <div className="flex items-center justify-between pt-2">
          <p className="text-xs text-slate-500">
            Múi giờ: {state.profile.timezone} · Tiền tệ: {state.profile.currency}
          </p>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
          >
            Lưu hồ sơ
          </button>
        </div>
      </form>

      {/* Appearance & Notifications */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-semibold">Giao diện & Nhắc nhở</h2>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium">Chế độ hiển thị (Sáng / Tối)</p>
            <p className="text-xs text-slate-500">
              Đang sử dụng: {state.profile.theme === 'dark' ? 'Chế độ tối' : 'Chế độ sáng'}
            </p>
          </div>
          <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {(['light', 'dark'] as const).map((th) => (
              <button
                key={th}
                type="button"
                onClick={() => onUpdateProfile({ ...state.profile, theme: th })}
                className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                  state.profile.theme === th
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-500'
                }`}
              >
                {th === 'light' ? 'Sáng' : 'Tối'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-sm font-medium">Thông báo trình duyệt (Web Notifications)</p>
            <p className="text-xs text-slate-500">
              Nhận thông báo khi lịch học, công việc hoặc ngân sách chạm ngưỡng cảnh báo
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleToggleBrowserNotifications()}
            className={`px-3.5 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
              state.profile.browserNotifications
                ? 'bg-teal-700 text-white border-teal-700'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
            }`}
          >
            {state.profile.browserNotifications ? 'Đang bật' : 'Bật thông báo trình duyệt'}
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div>
            <p className="text-sm font-medium">Cài đặt ứng dụng (PWA)</p>
            <p className="text-xs text-slate-500">
              Sử dụng như ứng dụng độc lập trên điện thoại hoặc máy tính
            </p>
          </div>
          <PWAInstallButton variant="full" />
        </div>
      </section>

      {/* Backup, Restore & Sample Data Control */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-semibold">Sao lưu, Khôi phục & Dữ liệu mẫu</h2>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportJSON}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Download className="w-4 h-4" /> Sao lưu toàn bộ dữ liệu (JSON)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-4 h-4" /> Khôi phục từ tệp JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleImportJSON}
          />

          <button
            type="button"
            onClick={() => onResetSample('clear_sample')}
            className="inline-flex items-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 px-4 py-2 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" /> Xóa dữ liệu mẫu
          </button>

          <button
            type="button"
            onClick={() => onResetSample('restore_sample')}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> Khôi phục dữ liệu mẫu
          </button>
        </div>
      </section>
    </div>
  );
};
