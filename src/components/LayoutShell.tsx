import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Bell,
  BookOpen,
  Calendar,
  CheckSquare,
  Clock,
  Command,
  FileBarChart2,
  FolderKanban,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  Library,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  Shield,
  Sparkles,
  StickyNote,
  Sun,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import type {
  LifeMasterState,
  NavTab,
  SmartAlert,
} from '../types/lifemaster';
import { searchAllModules } from '../utils/calculations';
import type { LegalTab } from './LegalSupportModal';

interface LayoutShellProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  state: LifeMasterState;
  alerts: SmartAlert[];
  saving: boolean;
  onToggleTheme: () => void;
  onOpenCommandPalette: () => void;
  onOpenLegalTab: (tab: LegalTab) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  children: React.ReactNode;
}

interface NavGroup {
  label: string;
  items: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }>;
}

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeTab,
  onSelectTab,
  state,
  alerts,
  saving,
  onToggleTheme,
  onOpenCommandPalette,
  onOpenLegalTab,
  searchInputRef,
  children,
}) => {
  const { isAdmin, account, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [alertsOpen, setAlertsOpen] = useState(false);

  const navGroups: NavGroup[] = useMemo(() => {
    const groups: NavGroup[] = [
      {
        label: 'Workspace',
        items: [
          { id: 'dashboard', label: 'Bảng điều khiển', icon: LayoutDashboard },
          { id: 'lumi', label: 'LUMI AI Agent', icon: Sparkles },
          { id: 'projects', label: 'Dự án', icon: FolderKanban },
          { id: 'todos', label: 'Công việc', icon: CheckSquare },
          { id: 'calendar', label: 'Lịch hợp nhất', icon: Calendar },
          { id: 'analytics', label: 'Analytics & Insights', icon: BarChart3 },
        ],
      },
      {
        label: 'Cá nhân',
        items: [
          { id: 'routine', label: 'Sinh hoạt & Thói quen', icon: Clock },
          { id: 'finance', label: 'Tài chính Pro', icon: Wallet },
          { id: 'study', label: 'Học tập & SM-2', icon: GraduationCap },
          { id: 'notes', label: 'Ghi chú', icon: StickyNote },
        ],
      },
      {
        label: 'Tri thức & Báo cáo',
        items: [
          { id: 'knowledge', label: 'Knowledge Center', icon: Library },
          { id: 'documents', label: 'Document Center', icon: FolderOpen },
          { id: 'reports', label: 'Report Studio Pro', icon: FileBarChart2 },
        ],
      },
      {
        label: 'Tự động & Hệ thống',
        items: [
          { id: 'automation', label: 'Automation Center', icon: Zap },
          ...(isAdmin ? [{ id: 'admin' as NavTab, label: 'Quản trị', icon: Shield }] : []),
          { id: 'settings', label: 'Cài đặt', icon: Settings },
        ],
      },
    ];
    return groups;
  }, [isAdmin]);

  const searchResults = useMemo(
    () => (searchQuery.trim().length >= 2 ? searchAllModules(state, searchQuery) : []),
    [state, searchQuery],
  );

  const isDark = state.profile.theme === 'dark';

  const SidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4 dark:border-slate-800">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-xs font-bold text-white">
          LM
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
            LIFE MASTER 8.0
          </p>
          <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
            Intelligent Ecosystem
          </p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-teal-700 text-white'
                        : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2 dark:border-slate-800">
        <div className="flex items-center justify-between px-2 text-[11px] text-slate-500 dark:text-slate-400">
          <button onClick={() => onOpenLegalTab('help')} className="inline-flex items-center gap-1 hover:text-teal-700">
            <HelpCircle className="h-3.5 w-3.5" />
            Trợ giúp
          </button>
          <button onClick={() => onOpenLegalTab('privacy')} className="inline-flex items-center gap-1 hover:text-teal-700">
            <BookOpen className="h-3.5 w-3.5" />
            Bảo mật
          </button>
        </div>

        <div className="flex items-center gap-2.5 rounded-xl bg-slate-50 p-2 dark:bg-slate-950/60">
          {account?.avatarUrl ? (
            <img src={account.avatarUrl} alt="" className="h-8 w-8 rounded-full object-cover" />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-700/15 text-xs font-bold text-teal-700 dark:text-teal-300">
              {(account?.displayName || state.profile.name || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {account?.displayName || state.profile.name}
            </p>
            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
              {account?.role === 'super_admin' ? 'Founder / Super Admin' : account?.role === 'admin' ? 'Admin' : 'Thành viên'}
            </p>
          </div>
          <button
            onClick={() => void signOut()}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-rose-600 dark:hover:bg-slate-800"
            title="Đăng xuất"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-slate-900">
        <div className="sticky top-0 h-screen">{SidebarContent}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileOpen(false)} />
          <div className="relative z-10 w-64 bg-white dark:bg-slate-900">
            <button
              onClick={() => setMobileOpen(false)}
              className="absolute right-3 top-3 rounded-lg p-1 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-xs lg:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Mở menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative hidden max-w-sm flex-1 sm:block">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nhanh dữ liệu..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
              />
              {searchQuery.trim().length >= 2 && (
                <div className="absolute left-0 right-0 top-9 z-40 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                  {searchResults.length === 0 ? (
                    <p className="px-3 py-4 text-center text-xs text-slate-500">Không có kết quả.</p>
                  ) : (
                    searchResults.slice(0, 8).map((r) => (
                      <button
                        key={`${r.module}-${r.id}`}
                        onClick={() => {
                          onSelectTab(r.module);
                          setSearchQuery('');
                        }}
                        className="block w-full rounded-lg px-3 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <p className="font-semibold text-slate-800 dark:text-slate-100">{r.title}</p>
                        <p className="text-[11px] text-slate-500">{r.moduleLabel} • {r.subtitle}</p>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              onClick={onOpenCommandPalette}
              className="hidden items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:border-teal-600 md:inline-flex dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
            >
              <Command className="h-3 w-3" />
              <span>⌘K</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {saving && <span className="text-[11px] text-slate-400 hidden sm:inline">Đang lưu...</span>}

            <button
              onClick={() => onSelectTab('lumi')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">LUMI AI</span>
            </button>

            <div className="relative">
              <button
                onClick={() => setAlertsOpen((o) => !o)}
                className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Thông báo"
              >
                <Bell className="h-4 w-4" />
                {alerts.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500" />
                )}
              </button>
              {alertsOpen && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-slate-200 bg-white p-3 shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  <p className="mb-2 text-xs font-semibold text-slate-900 dark:text-white">
                    Cảnh báo thông minh ({alerts.length})
                  </p>
                  {alerts.length === 0 ? (
                    <p className="py-4 text-center text-xs text-slate-500">Không có cảnh báo mới.</p>
                  ) : (
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {alerts.slice(0, 8).map((a) => (
                        <button
                          key={a.id}
                          onClick={() => {
                            onSelectTab(a.targetTab);
                            setAlertsOpen(false);
                          }}
                          className="block w-full rounded-lg bg-slate-50 p-2.5 text-left text-xs hover:bg-slate-100 dark:bg-slate-950/70 dark:hover:bg-slate-800"
                        >
                          <p className="font-semibold text-slate-800 dark:text-slate-100">{a.title}</p>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{a.message}</p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={onToggleTheme}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Đổi giao diện Sáng / Tối"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
          {children}
        </main>
      </div>
    </div>
  );
};
