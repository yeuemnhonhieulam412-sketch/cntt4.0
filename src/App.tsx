/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useLifeMasterStore } from './hooks/useLifeMasterStore';
import { getClientSessionId } from './utils/sessionTracker';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LayoutShell } from './components/LayoutShell';
import { CommandPalette } from './components/CommandPalette';
import { LegalSupportModal, type LegalTab } from './components/LegalSupportModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { DashboardView } from './components/views/DashboardView';
import { LumiAIView } from './components/views/LumiAIView';
import { ProjectsView } from './components/views/ProjectsView';
import { DocumentsView } from './components/views/DocumentsView';
import { ReportStudioView } from './components/views/ReportStudioView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { AutomationView } from './components/views/AutomationView';
import { KnowledgeView } from './components/views/KnowledgeView';
import { AdminView } from './components/views/AdminView';
import { SettingsView } from './components/views/SettingsView';
import { RoutineView } from './components/views/RoutineView';
import { FinanceView } from './components/views/FinanceView';
import { StudyView } from './components/views/StudyView';
import { TodosView } from './components/views/TodosView';
import { NotesView } from './components/views/NotesView';
import { PlansView } from './components/views/PlansView';
import { UnifiedCalendarView } from './components/views/UnifiedCalendarView';
import type {
  LumiChatMessage,
  NavTab,
  ProjectItem,
  WorkspaceDocument,
} from './types/lifemaster';
import {
  buildReportFromConversation,
  buildReportFromProject,
  buildSystemSnapshotReport,
  type CommandPaletteItem,
} from './utils/workspaceLogic';

const WorkspaceShell: React.FC = () => {
  const { user, authReady, isFounder, isSuperAdmin, getIdToken } = useAuth();
  const canAccessFounderCenter = isFounder && isSuperAdmin;
  const store = useLifeMasterStore();
  const {
    state,
    loading,
    saving,
    alerts,
    toasts,
    dismissToast,
    pushToast,
    updateState,
    resetSampleData,
    restoreBackup,
    nowInfo,
  } = store;

  const [activeTab, setActiveTabState] = useState<NavTab>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.toLowerCase();
      if (p === '/admin' || p.startsWith('/admin/')) return 'admin';
    }
    return 'dashboard';
  });
  const [adminInitialTab, setAdminInitialTab] = useState<'overview' | 'accounts'>(() => {
    if (typeof window !== 'undefined') {
      const p = window.location.pathname.toLowerCase();
      if (p.startsWith('/admin/users')) return 'accounts';
    }
    return 'overview';
  });

  const setActiveTab = (tab: NavTab) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      if (tab === 'admin') {
        setAdminInitialTab('accounts');
        if (window.location.pathname !== '/admin/users') {
          window.history.pushState({ tab, adminTab: 'accounts' }, '', '/admin/users');
        }
      } else if (window.location.pathname !== '/') {
        window.history.pushState({ tab }, '', '/');
      }
    }
  };

  useEffect(() => {
    const onPopState = () => {
      const p = window.location.pathname.toLowerCase();
      if (p.startsWith('/admin/users')) {
        setAdminInitialTab('accounts');
        setActiveTabState('admin');
      } else if (p === '/admin' || p.startsWith('/admin/')) {
        setAdminInitialTab('overview');
        setActiveTabState('admin');
      } else {
        setActiveTabState('dashboard');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [commandOpen, setCommandOpen] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [pendingLumiDoc, setPendingLumiDoc] = useState<WorkspaceDocument | null>(null);
  const [pendingReportId, setPendingReportId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const logActivityEvent = (eventType: string, moduleName: string) => {
    if (!authReady || !user || !user.emailVerified) return;
    void getIdToken().then((tok) => {
      if (!tok) return;
      void fetch('/api/activity/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tok}` },
        body: JSON.stringify({
          eventType,
          moduleName,
          sessionId: getClientSessionId(),
          status: 'success',
        }),
      }).catch(() => {});
    });
  };

  const appOpenLoggedRef = useRef(false);

  // Record app_open once per verified session mount (no private content)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || appOpenLoggedRef.current) return;
    appOpenLoggedRef.current = true;
    logActivityEvent('app_open', 'app');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user]);

  // Record minimal module-open telemetry (no private content)
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    const mapTabEvent: Record<string, string> = {
      dashboard: 'open_dashboard',
      routine: 'open_routine',
      finance: 'open_finance',
      study: 'open_study',
      todos: 'open_todos',
      notes: 'open_notes',
      plans: 'open_plans',
      calendar: 'open_calendar',
      lumi: 'use_lumi_ai',
    };
    const eventType = mapTabEvent[activeTab] || 'open_module';
    logActivityEvent(eventType, activeTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, authReady, getIdToken, user]);

  // Global keyboard shortcut Cmd/Ctrl + K for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Đang khởi tạo không gian làm việc LIFEMASTER ULTRA 4.0...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (loading || !state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 dark:bg-slate-950 dark:text-slate-400">
        Đang đồng bộ dữ liệu cá nhân từ Cloud Firestore...
      </div>
    );
  }

  const toggleTheme = () => {
    updateState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        theme: prev.profile.theme === 'dark' ? 'light' : 'dark',
      },
    }));
  };

  const handleCreateProjectReport = (project: ProjectItem) => {
    const report = buildReportFromProject({
      project,
      todos: state.todos,
      documents: state.workspaceDocuments ?? [],
      authorName: state.profile.name,
    });
    updateState(
      (prev) => ({ ...prev, studioReports: [report, ...(prev.studioReports ?? [])] }),
      `Đã tạo báo cáo dự án "${project.title}".`,
    );
    setPendingReportId(report.id);
    setActiveTab('reports');
  };

  const handleCreateReportFromChat = (title: string, messages: LumiChatMessage[]) => {
    const report = buildReportFromConversation({
      title,
      authorName: state.profile.name,
      messages,
    });
    updateState(
      (prev) => ({ ...prev, studioReports: [report, ...(prev.studioReports ?? [])] }),
      'Đã chuyển hội thoại thành báo cáo trong Report Studio.',
    );
    setPendingReportId(report.id);
    setActiveTab('reports');
  };

  const handleQuickCreateReport = () => {
    const report = buildSystemSnapshotReport(state, 'tong_hop', state.profile.name);
    updateState(
      (prev) => ({ ...prev, studioReports: [report, ...(prev.studioReports ?? [])] }),
      'Đã tạo báo cáo tổng hợp mới từ dữ liệu sống.',
    );
    setPendingReportId(report.id);
    setActiveTab('reports');
  };

  const handleSendDocumentToLumi = (doc: WorkspaceDocument) => {
    setPendingLumiDoc(doc);
    setActiveTab('lumi');
  };

  const handleCommandSelect = (item: CommandPaletteItem) => {
    if (item.targetTab) {
      setActiveTab(item.targetTab);
      return;
    }
    switch (item.actionKey) {
      case 'new_chat':
        setActiveTab('lumi');
        break;
      case 'new_project':
        setActiveTab('projects');
        break;
      case 'new_report':
        handleQuickCreateReport();
        break;
      case 'toggle_theme':
        toggleTheme();
        break;
      case 'show_help':
        setLegalTab('help');
        break;
      case 'focus_search':
        searchInputRef.current?.focus();
        break;
    }
  };

  const renderView = () => {
    switch (activeTab) {
      case 'dashboard':
        return (
          <DashboardView
            state={state}
            alerts={alerts}
            onNavigate={setActiveTab}
            onQuickCreateReport={handleQuickCreateReport}
          />
        );
      case 'lumi':
        return (
          <LumiAIView
            state={state}
            updateState={updateState}
            pushToast={pushToast}
            onCreateReportFromChat={handleCreateReportFromChat}
            initialAttachedDoc={pendingLumiDoc}
            onClearInitialDoc={() => setPendingLumiDoc(null)}
          />
        );
      case 'projects':
        return (
          <ProjectsView
            state={state}
            updateState={updateState}
            onCreateProjectReport={handleCreateProjectReport}
          />
        );
      case 'documents':
        return (
          <DocumentsView
            state={state}
            updateState={updateState}
            pushToast={pushToast}
            onSendDocumentToLumi={handleSendDocumentToLumi}
          />
        );
      case 'reports':
        return (
          <ReportStudioView
            state={state}
            updateState={updateState}
            pushToast={pushToast}
            initialReportId={pendingReportId}
          />
        );
      case 'analytics':
        return <AnalyticsView state={state} onNavigate={setActiveTab} />;
      case 'automation':
        return (
          <AutomationView
            state={state}
            updateState={updateState}
            pushToast={pushToast}
          />
        );
      case 'knowledge':
        return (
          <KnowledgeView
            state={state}
            updateState={updateState}
            pushToast={pushToast}
            onNavigate={setActiveTab}
            onSendDocumentToLumi={handleSendDocumentToLumi}
          />
        );
      case 'admin':
        return <AdminView pushToast={pushToast} initialTab={adminInitialTab} />;
      case 'settings':
        return (
          <SettingsView
            state={state}
            updateState={updateState}
            onResetSample={resetSampleData}
            onRestoreBackup={restoreBackup}
            onOpenLegalTab={setLegalTab}
            pushToast={pushToast}
          />
        );
      case 'routine':
        return (
          <RoutineView
            state={state}
            todayStr={nowInfo.dateStr}
            onSaveRoutine={(activity, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  routines: isEdit
                    ? prev.routines.map((r) => (r.id === activity.id ? activity : r))
                    : [activity, ...prev.routines],
                }),
                isEdit ? 'Đã cập nhật hoạt động sinh hoạt.' : 'Đã thêm hoạt động sinh hoạt.',
              )
            }
            onToggleRoutine={(id) =>
              updateState((prev) => ({
                ...prev,
                routines: prev.routines.map((r) =>
                  r.id === id ? { ...r, completed: !r.completed } : r,
                ),
              }))
            }
            onDeleteRoutine={(id) =>
              updateState(
                (prev) => ({ ...prev, routines: prev.routines.filter((r) => r.id !== id) }),
                'Đã xóa hoạt động sinh hoạt.',
              )
            }
            onSaveDeviceLog={(log) =>
              updateState(
                (prev) => ({
                  ...prev,
                  deviceLogs: [log, ...prev.deviceLogs.filter((d) => d.date !== log.date)],
                }),
                'Đã lưu nhật ký thiết bị.',
              )
            }
            onUpdateWakeSleep={(wakeTime, sleepTime) =>
              updateState(
                (prev) => ({
                  ...prev,
                  profile: { ...prev.profile, wakeTime, sleepTime },
                }),
                'Đã cập nhật giờ thức dậy và đi ngủ.',
              )
            }
            onUpdateHabits={(habits) =>
              updateState((prev) => ({ ...prev, habits }), 'Đã cập nhật thói quen.')
            }
          />
        );
      case 'finance':
        return (
          <FinanceView
            state={state}
            todayStr={nowInfo.dateStr}
            monthStr={nowInfo.monthStr}
            onSaveTransaction={(tx, isEdit) => {
              updateState(
                (prev) => ({
                  ...prev,
                  transactions: isEdit
                    ? prev.transactions.map((t) => (t.id === tx.id ? tx : t))
                    : [tx, ...prev.transactions],
                }),
                isEdit ? 'Đã cập nhật giao dịch.' : 'Đã thêm giao dịch mới.',
              );
              if (!isEdit) logActivityEvent('create_transaction', 'finance');
            }}
            onDeleteTransaction={(id) =>
              updateState(
                (prev) => ({ ...prev, transactions: prev.transactions.filter((t) => t.id !== id) }),
                'Đã xóa giao dịch.',
              )
            }
            onSaveBudget={(budget, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  budgets: isEdit
                    ? prev.budgets.map((b) => (b.id === budget.id ? budget : b))
                    : [budget, ...prev.budgets],
                }),
                'Đã lưu ngân sách.',
              )
            }
            onDeleteBudget={(id) =>
              updateState(
                (prev) => ({ ...prev, budgets: prev.budgets.filter((b) => b.id !== id) }),
                'Đã xóa ngân sách.',
              )
            }
            onSaveSavingsGoal={(goal, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  savingsGoals: isEdit
                    ? prev.savingsGoals.map((g) => (g.id === goal.id ? goal : g))
                    : [goal, ...prev.savingsGoals],
                }),
                'Đã lưu mục tiêu tiết kiệm.',
              )
            }
            onDeleteSavingsGoal={(id) =>
              updateState(
                (prev) => ({ ...prev, savingsGoals: prev.savingsGoals.filter((g) => g.id !== id) }),
                'Đã xóa mục tiêu tiết kiệm.',
              )
            }
            onAddSavingsContribution={(goalId, amount, date, note) =>
              updateState(
                (prev) => ({
                  ...prev,
                  savingsGoals: prev.savingsGoals.map((g) =>
                    g.id === goalId
                      ? {
                          ...g,
                          currentAmount: g.currentAmount + amount,
                          contributions: [
                            ...g.contributions,
                            { id: `sc-${Date.now()}`, amount, date, note },
                          ],
                        }
                      : g,
                  ),
                }),
                'Đã ghi nhận khoản tích lũy.',
              )
            }
            onSaveAccount={(acc) =>
              updateState(
                (prev) => {
                  const exists = prev.accounts.some((a) => a.id === acc.id);
                  return {
                    ...prev,
                    accounts: exists
                      ? prev.accounts.map((a) => (a.id === acc.id ? acc : a))
                      : [...prev.accounts, acc],
                  };
                },
                'Đã lưu tài khoản.',
              )
            }
            onDeleteAccount={(id) =>
              updateState(
                (prev) => ({ ...prev, accounts: prev.accounts.filter((a) => a.id !== id) }),
                'Đã xóa tài khoản.',
              )
            }
            onSaveDebt={(debt, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  debts: isEdit
                    ? prev.debts.map((d) => (d.id === debt.id ? debt : d))
                    : [debt, ...prev.debts],
                }),
                'Đã lưu khoản công nợ.',
              )
            }
            onDeleteDebt={(id) =>
              updateState(
                (prev) => ({ ...prev, debts: prev.debts.filter((d) => d.id !== id) }),
                'Đã xóa khoản công nợ.',
              )
            }
          />
        );
      case 'study':
        return (
          <StudyView
            state={state}
            todayStr={nowInfo.dateStr}
            isoMinute={nowInfo.isoMinute}
            onSaveSubject={(sub, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  subjects: isEdit
                    ? prev.subjects.map((s) => (s.id === sub.id ? sub : s))
                    : [sub, ...prev.subjects],
                }),
                'Đã lưu môn học.',
              )
            }
            onDeleteSubject={(id) =>
              updateState(
                (prev) => ({ ...prev, subjects: prev.subjects.filter((s) => s.id !== id) }),
                'Đã xóa môn học.',
              )
            }
            onSaveSession={(sess, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studySessions: isEdit
                    ? prev.studySessions.map((s) => (s.id === sess.id ? sess : s))
                    : [sess, ...prev.studySessions],
                }),
                'Đã lưu buổi học.',
              )
            }
            onToggleSession={(id) =>
              updateState((prev) => ({
                ...prev,
                studySessions: prev.studySessions.map((s) =>
                  s.id === id ? { ...s, completed: !s.completed } : s,
                ),
              }))
            }
            onDeleteSession={(id) =>
              updateState(
                (prev) => ({ ...prev, studySessions: prev.studySessions.filter((s) => s.id !== id) }),
                'Đã xóa buổi học.',
              )
            }
            onSaveAssignment={(asg, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  assignments: isEdit
                    ? prev.assignments.map((a) => (a.id === asg.id ? asg : a))
                    : [asg, ...prev.assignments],
                }),
                'Đã lưu bài tập.',
              )
            }
            onDeleteAssignment={(id) =>
              updateState(
                (prev) => ({ ...prev, assignments: prev.assignments.filter((a) => a.id !== id) }),
                'Đã xóa bài tập.',
              )
            }
            onSaveGrade={(grade) =>
              updateState(
                (prev) => ({ ...prev, studyGrades: [grade, ...prev.studyGrades] }),
                'Đã lưu điểm số.',
              )
            }
            onDeleteGrade={(id) =>
              updateState(
                (prev) => ({ ...prev, studyGrades: prev.studyGrades.filter((g) => g.id !== id) }),
                'Đã xóa điểm số.',
              )
            }
            onSaveMaterial={(material) =>
              updateState(
                (prev) => ({ ...prev, studyMaterials: [material, ...prev.studyMaterials] }),
                'Đã lưu tài liệu học tập.',
              )
            }
            onDeleteMaterial={(id) =>
              updateState(
                (prev) => ({ ...prev, studyMaterials: prev.studyMaterials.filter((m) => m.id !== id) }),
                'Đã xóa tài liệu học tập.',
              )
            }
            onUpdateFlashcards={(flashcards) =>
              updateState((prev) => ({ ...prev, flashcards }))
            }
            onAddPomodoro={(record) =>
              updateState(
                (prev) => ({ ...prev, pomodoroSessions: [record, ...(prev.pomodoroSessions ?? [])] }),
                'Đã hoàn thành phiên Pomodoro!',
              )
            }
          />
        );
      case 'todos':
        return (
          <TodosView
            state={state}
            todayStr={nowInfo.dateStr}
            isoMinute={nowInfo.isoMinute}
            onSaveTodo={(todo, isEdit) => {
              updateState(
                (prev) => ({
                  ...prev,
                  todos: isEdit
                    ? prev.todos.map((t) => (t.id === todo.id ? todo : t))
                    : [todo, ...prev.todos],
                }),
                'Đã lưu công việc.',
              );
              if (!isEdit) logActivityEvent('create_todo', 'todos');
            }}
            onToggleTodo={(id) =>
              updateState((prev) => ({
                ...prev,
                todos: prev.todos.map((t) =>
                  t.id === id
                    ? { ...t, status: t.status === 'hoan_thanh' ? 'chua_xong' : 'hoan_thanh' }
                    : t,
                ),
              }))
            }
            onDeleteTodo={(id) =>
              updateState(
                (prev) => ({ ...prev, todos: prev.todos.filter((t) => t.id !== id) }),
                'Đã xóa công việc.',
              )
            }
          />
        );
      case 'notes':
        return (
          <NotesView
            state={state}
            isoMinute={nowInfo.isoMinute}
            onSaveNote={(note, isEdit) => {
              updateState(
                (prev) => ({
                  ...prev,
                  notes: isEdit
                    ? prev.notes.map((n) => (n.id === note.id ? note : n))
                    : [note, ...prev.notes],
                }),
                'Đã lưu ghi chú.',
              );
              if (!isEdit) logActivityEvent('create_note', 'notes');
            }}
            onDeleteNote={(id) =>
              updateState(
                (prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== id) }),
                'Đã xóa ghi chú.',
              )
            }
          />
        );
      case 'plans':
        return (
          <PlansView
            state={state}
            todayStr={nowInfo.dateStr}
            onSavePlan={(plan, isEdit) => {
              updateState(
                (prev) => ({
                  ...prev,
                  plans: isEdit
                    ? prev.plans.map((p) => (p.id === plan.id ? plan : p))
                    : [plan, ...prev.plans],
                }),
                'Đã lưu kế hoạch.',
              );
              if (!isEdit) logActivityEvent('create_plan', 'plans');
            }}
            onDeletePlan={(id) =>
              updateState(
                (prev) => ({ ...prev, plans: prev.plans.filter((p) => p.id !== id) }),
                'Đã xóa kế hoạch.',
              )
            }
          />
        );
      case 'calendar':
        return <UnifiedCalendarView state={state} todayStr={nowInfo.dateStr} />;
      default:
        return (
          <DashboardView
            state={state}
            alerts={alerts}
            onNavigate={setActiveTab}
            onQuickCreateReport={handleQuickCreateReport}
          />
        );
    }
  };

  return (
    <>
      <OfflineIndicator />
      <LayoutShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        state={state}
        alerts={alerts}
        saving={saving}
        onToggleTheme={toggleTheme}
        onOpenCommandPalette={() => setCommandOpen(true)}
        onOpenLegalTab={setLegalTab}
        searchInputRef={searchInputRef}
      >
        {renderView()}
      </LayoutShell>

      <CommandPalette
        open={commandOpen}
        isAdmin={canAccessFounderCenter}
        onClose={() => setCommandOpen(false)}
        onSelect={handleCommandSelect}
      />

      <LegalSupportModal
        openTab={legalTab}
        onChangeTab={(tab) => setLegalTab(tab)}
        onClose={() => setLegalTab(null)}
      />

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((t) => (
            <button
              key={t.id}
              onClick={() => dismissToast(t.id)}
              className={`max-w-sm rounded-xl border px-4 py-2.5 text-left text-xs font-medium shadow-lg ${
                t.type === 'error'
                  ? 'border-rose-300 bg-rose-600 text-white'
                  : t.type === 'success'
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 bg-slate-900 text-white'
              }`}
            >
              {t.text}
            </button>
          ))}
        </div>
      )}
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <WorkspaceShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
