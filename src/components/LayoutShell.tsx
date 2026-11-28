import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckSquare,
  Clock,
  LayoutDashboard,
  Menu,
  Moon,
  Search,
  Settings,
  Sparkles,
  StickyNote,
  Sun,
  Target,
  Wallet,
  X,
} from 'lucide-react';
import { LifeMasterState, NavTab, SmartAlert } from '../types/lifemaster';
import { formatVNDate, searchAllModules } from '../utils/calculations';
import { ToastMessage } from '../hooks/useLifeMasterStore';
import { PWAInstallButton } from './PWAInstallButton';

interface LayoutShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  state: LifeMasterState;
  nowInfo: { dateStr: string; timeStr: string };
  alerts: SmartAlert[];
  toasts: ToastMessage[];
  onDismissToast: (id: string) => void;
  onToggleTheme: () => void;
  onOpenAssistant: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
  { id: 'routine', label: 'Sinh hoạt', icon: Clock },
  { id: 'finance', label: 'Chi tiêu', icon: Wallet },
  { id: 'study', label: 'Học tập', icon: BookOpen },
  { id: 'todos', label: 'Công việc', icon: CheckSquare },
  { id: 'notes', label: 'Ghi chú', icon: StickyNote },
  { id: 'plans', label: 'Kế hoạch', icon: Target },
  { id: 'calendar', label: 'Lịch tổng hợp', icon: CalendarDays },
  { id: 'lumi', label: 'LUMI AI', icon: Sparkles },
  { id: 'reports', label: 'Báo cáo', icon: BarChart3 },
  { id: 'settings', label: 'Cài đặt', icon: Settings },
];

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeTab,
  onSelectTab,
  state,
  nowInfo,
  alerts,
  toasts,
  onDismissToast,
  onToggleTheme,
  onOpenAssistant,
  children,
}) => {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const searchResults = useMemo(
    () => searchAllModules(state, searchQuery),
    [state, searchQuery],
  );

  const activeNavLabel =
    NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Tổng quan';

  const handleNavClick = (tab: NavTab) => {
    onSelectTab(tab);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        aria-label="Điều hướng chính"
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => handleNavClick('dashboard')}
            className="text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded-md cursor-pointer"
          >
            <span className="block text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
              LIFE MASTER 5.0
            </span>
          </button>
          <button
            type="button"
            aria-label="Đóng thanh điều hướng"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenAssistant();
            }}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-teal-700/30 bg-teal-50 dark:bg-teal-950/40 px-3.5 py-2.5 text-sm font-semibold text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            Hỏi nhanh LUMI AI
          </button>
          <PWAInstallButton variant="compact" />
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Toolbar */}
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Mở menu điều hướng"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base lg:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeNavLabel}
            </h1>
          </div>

          {/* Global Search */}
          <div className="relative flex-1 max-w-md hidden sm:block">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Tìm kiếm toàn hệ thống"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
              placeholder="Tìm giao dịch, lịch học, việc cần làm, ghi chú..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
            {searchFocused && searchQuery.trim().length > 0 && (
              <div className="absolute left-0 right-0 mt-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg max-h-80 overflow-y-auto z-50 divide-y divide-slate-100 dark:divide-slate-800">
                {searchResults.length === 0 ? (
                  <div className="px-4 py-3 text-sm text-slate-500 dark:text-slate-400">
                    Không tìm thấy kết quả phù hợp với &ldquo;{searchQuery}&rdquo;.
                  </div>
                ) : (
                  searchResults.map((res) => (
                    <button
                      key={res.id}
                      type="button"
                      onMouseDown={() => {
                        onSelectTab(res.module);
                        setSearchQuery('');
                      }}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {res.title}
                        </span>
                        <span className="text-xs text-teal-700 dark:text-teal-400 shrink-0">
                          {res.moduleLabel}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {res.subtitle}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Right Controls: Date/Time, Theme Toggle, Notifications, Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums pr-2">
              <span>{formatVNDate(nowInfo.dateStr)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {nowInfo.timeStr}
              </span>
            </div>

            <button
              type="button"
              aria-label="Mở LUMI AI truy cập nhanh"
              onClick={onOpenAssistant}
              className="p-2 rounded-lg text-teal-700 dark:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
            </button>

            <button
              type="button"
              aria-label={
                state.profile.theme === 'dark'
                  ? 'Chuyển sang chế độ sáng'
                  : 'Chuyển sang chế độ tối'
              }
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {state.profile.theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                aria-label="Thông báo và nhắc nhở"
                onClick={() => setNotifOpen((o) => !o)}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-[10px] font-semibold text-white flex items-center justify-center font-mono tabular-nums">
                    {alerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl z-50">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Thông báo & Nhắc nhở ({alerts.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {alerts.length === 0 ? (
                      <div className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                        Hiện không có cảnh báo hoặc nhắc nhở gấp.
                      </div>
                    ) : (
                      alerts.map((al) => (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => {
                            onSelectTab(al.targetTab);
                            setNotifOpen(false);
                          }}
                          className="w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold ${
                                al.severity === 'danger'
                                  ? 'text-red-600 dark:text-red-400'
                                  : al.severity === 'warning'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-teal-700 dark:text-teal-400'
                              }`}
                            >
                              {al.severity === 'danger'
                                ? 'Khẩn cấp'
                                : al.severity === 'warning'
                                  ? 'Lưu ý'
                                  : 'Nhắc lịch'}
                            </span>
                            <span className="text-[11px] font-mono text-slate-400">
                              {al.timestamp.slice(11, 16) || formatVNDate(al.timestamp)}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                            {al.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {al.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleNavClick('settings')}
              aria-label="Hồ sơ cá nhân và cài đặt"
              className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {!avatarBroken && state.profile.avatarUrl ? (
                <img
                  src={state.profile.avatarUrl}
                  alt={state.profile.name}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarBroken(true)}
                  className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-teal-700 text-white text-xs font-semibold flex items-center justify-center">
                  {state.profile.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="hidden md:inline text-sm font-medium text-slate-700 dark:text-slate-200 max-w-28 truncate">
                {state.profile.name}
              </span>
            </button>
          </div>
        </header>

        {/* Mobile Search Bar */}
        <div className="sm:hidden px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Tìm kiếm nhanh"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm nhanh trong ứng dụng..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>
          {searchQuery.trim().length > 0 && (
            <div className="mt-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {searchResults.length === 0 ? (
                <p className="px-3 py-2 text-xs text-slate-500">Không có kết quả.</p>
              ) : (
                searchResults.map((res) => (
                  <button
                    key={res.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(res.module);
                      setSearchQuery('');
                    }}
                    className="w-full text-left px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {res.title}
                    </span>{' '}
                    <span className="text-teal-700 dark:text-teal-400">· {res.moduleLabel}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Main Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Toast Notifications */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-medium shadow-lg border ${
              t.type === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : t.type === 'success'
                  ? 'bg-slate-900 dark:bg-teal-700 text-white border-slate-800 dark:border-teal-600'
                  : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700'
            }`}
          >
            <span>{t.text}</span>
            <button
              type="button"
              aria-label="Đóng thông báo"
              onClick={() => onDismissToast(t.id)}
              className="opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
