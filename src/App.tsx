/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { LayoutShell } from './components/LayoutShell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SmartAssistantDrawer } from './components/SmartAssistantDrawer';
import { DashboardView } from './components/views/DashboardView';
import { FinanceView } from './components/views/FinanceView';
import { LumiAIView } from './components/views/LumiAIView';
import { NotesView } from './components/views/NotesView';
import { PlansView } from './components/views/PlansView';
import { ReportsView } from './components/views/ReportsView';
import { RoutineView } from './components/views/RoutineView';
import { SettingsView } from './components/views/SettingsView';
import { StudyView } from './components/views/StudyView';
import { TodosView } from './components/views/TodosView';
import { UnifiedCalendarView } from './components/views/UnifiedCalendarView';
import { useLifeMasterStore } from './hooks/useLifeMasterStore';
import {
  LumiChatMessage,
  LumiProposedAction,
  NavTab,
} from './types/lifemaster';
import { formatVND } from './utils/calculations';
import { applyConfirmedLumiAction } from './utils/lumiEngine';

export default function App() {
  const {
    state,
    loading,
    error,
    nowInfo,
    alerts,
    toasts,
    pushToast,
    dismissToast,
    updateState,
    resetSampleData,
    restoreBackup,
  } = useLifeMasterStore();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [assistantOpen, setAssistantOpen] = useState(false);

  if (loading || !state) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-3">
          <div className="h-5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-4 w-full rounded bg-slate-100 dark:bg-slate-800/70" />
          <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800/70" />
          <p className="text-xs text-slate-500 pt-2">Đang tải dữ liệu LIFE MASTER 5.0...</p>
        </div>
      </div>
    );
  }

  const handleLumiSendMessageResult = (
    conversationId: string,
    userMsg: LumiChatMessage,
    assistantMsg: LumiChatMessage,
    newTitle?: string,
  ) => {
    updateState((prev) => {
      const sameDay = prev.lumi.dailyUsageDate === nowInfo.dateStr;
      return {
        ...prev,
        lumi: {
          ...prev.lumi,
          dailyUsageDate: nowInfo.dateStr,
          dailyUsageCount: (sameDay ? prev.lumi.dailyUsageCount : 0) + 1,
          conversations: prev.lumi.conversations.map((c) =>
            c.id === conversationId
              ? {
                  ...c,
                  title: newTitle || c.title,
                  updatedAt: nowInfo.isoMinute,
                  messages: [...c.messages, userMsg, assistantMsg],
                }
              : c,
          ),
        },
      };
    });
  };

  const handleLumiCreateConversation = (): string => {
    const newId = `conv-${Date.now()}`;
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: [
          {
            id: newId,
            title: 'Cuộc trò chuyện mới',
            createdAt: nowInfo.isoMinute,
            updatedAt: nowInfo.isoMinute,
            messages: [
              {
                id: `msg-init-${Date.now()}`,
                role: 'assistant',
                text: `Xin chào ${prev.profile.name}! LUMI AI sẵn sàng hỗ trợ phân tích dữ liệu và lập kế hoạch cùng bạn.`,
                timestamp: nowInfo.isoMinute,
                sourceMode: 'local_analytics',
              },
            ],
          },
          ...prev.lumi.conversations,
        ],
      },
    }));
    return newId;
  };

  const handleLumiDeleteConversation = (convId: string) => {
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: prev.lumi.conversations.filter((c) => c.id !== convId),
      },
    }));
  };

  const handleLumiConfirmAction = (
    convId: string,
    msgId: string,
    action: LumiProposedAction,
  ) => {
    updateState(
      (prev) => {
        const applied = applyConfirmedLumiAction(prev, action, nowInfo);
        return {
          ...applied,
          lumi: {
            ...applied.lumi,
            conversations: applied.lumi.conversations.map((c) =>
              c.id === convId
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === msgId
                        ? {
                            ...m,
                            proposedActions: m.proposedActions?.map((a) =>
                              a.id === action.id ? { ...a, status: 'confirmed' } : a,
                            ),
                          }
                        : m,
                    ),
                  }
                : c,
            ),
          },
        };
      },
      `Đã xác nhận và lưu: ${action.label}.`,
    );
  };

  const handleLumiCancelAction = (
    convId: string,
    msgId: string,
    action: LumiProposedAction,
  ) => {
    updateState(
      (prev) => ({
        ...prev,
        lumi: {
          ...prev.lumi,
          actionLogs: [
            {
              id: `log-${Date.now()}`,
              actionType: action.actionType,
              description: `Đã hủy: ${action.label} (${action.summary})`,
              status: 'cancelled',
              timestamp: nowInfo.isoMinute,
            },
            ...prev.lumi.actionLogs,
          ],
          conversations: prev.lumi.conversations.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === msgId
                      ? {
                          ...m,
                          proposedActions: m.proposedActions?.map((a) =>
                            a.id === action.id ? { ...a, status: 'cancelled' } : a,
                          ),
                        }
                      : m,
                  ),
                }
              : c,
          ),
        },
      }),
      'Đã hủy đề xuất từ LUMI AI.',
    );
  };

  const handleLumiUpdateActionPayload = (
    convId: string,
    msgId: string,
    actionId: string,
    nextPayload: Record<string, unknown>,
  ) => {
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: prev.lumi.conversations.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === msgId
                    ? {
                        ...m,
                        proposedActions: m.proposedActions?.map((a) =>
                          a.id === actionId
                            ? {
                                ...a,
                                payload: nextPayload,
                                summary:
                                  a.actionType === 'create_transaction'
                                    ? `${nextPayload.type === 'thu' ? 'Thu' : 'Chi'} ${formatVND(Number(nextPayload.amount) || 0)} · Danh mục ${String(nextPayload.category || '')}`
                                    : a.summary,
                              }
                            : a,
                        ),
                      }
                    : m,
                ),
              }
            : c,
        ),
      },
    }));
  };

  return (
    <>
      <LayoutShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        state={state}
        nowInfo={nowInfo}
        alerts={alerts}
        toasts={toasts}
        onDismissToast={dismissToast}
        onToggleTheme={() =>
          updateState((prev) => ({
            ...prev,
            profile: {
              ...prev.profile,
              theme: prev.profile.theme === 'dark' ? 'light' : 'dark',
            },
          }))
        }
        onOpenAssistant={() => setAssistantOpen(true)}
      >
        {error && (
          <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
            {error}
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            state={state}
            nowInfo={nowInfo}
            alerts={alerts}
            onNavigate={setActiveTab}
            onToggleRoutine={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  routines: prev.routines.map((r) =>
                    r.id === id ? { ...r, completed: !r.completed } : r,
                  ),
                }),
                'Đã cập nhật trạng thái hoạt động.',
              )
            }
            onToggleTodo={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  todos: prev.todos.map((t) =>
                    t.id === id
                      ? {
                          ...t,
                          status: t.status === 'hoan_thanh' ? 'chua_xong' : 'hoan_thanh',
                        }
                      : t,
                  ),
                }),
                'Đã cập nhật trạng thái công việc.',
              )
            }
            onOpenAssistant={() => setAssistantOpen(true)}
          />
        )}

        {activeTab === 'routine' && (
          <RoutineView
            state={state}
            todayStr={nowInfo.dateStr}
            onSaveRoutine={(activity, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  routines: isEdit
                    ? prev.routines.map((r) => (r.id === activity.id ? activity : r))
                    : [...prev.routines, activity],
                }),
                isEdit ? 'Đã cập nhật lịch sinh hoạt.' : 'Đã thêm hoạt động sinh hoạt mới.',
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
                (prev) => ({
                  ...prev,
                  routines: prev.routines.filter((r) => r.id !== id),
                }),
                'Đã xóa hoạt động sinh hoạt.',
              )
            }
            onSaveDeviceLog={(log) =>
              updateState(
                (prev) => {
                  const exists = prev.deviceLogs.some((d) => d.date === log.date);
                  return {
                    ...prev,
                    deviceLogs: exists
                      ? prev.deviceLogs.map((d) => (d.date === log.date ? log : d))
                      : [...prev.deviceLogs, log],
                  };
                },
                'Đã lưu nhật ký giờ giấc & sử dụng thiết bị.',
              )
            }
            onUpdateWakeSleep={(wakeTime, sleepTime) =>
              updateState((prev) => ({
                ...prev,
                profile: { ...prev.profile, wakeTime, sleepTime },
              }))
            }
          />
        )}

        {activeTab === 'finance' && (
          <FinanceView
            state={state}
            todayStr={nowInfo.dateStr}
            monthStr={nowInfo.monthStr}
            onSaveTransaction={(tx, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  transactions: isEdit
                    ? prev.transactions.map((t) => (t.id === tx.id ? tx : t))
                    : [tx, ...prev.transactions],
                }),
                isEdit ? 'Đã cập nhật giao dịch tài chính.' : 'Đã ghi nhận giao dịch mới.',
              )
            }
            onDeleteTransaction={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  transactions: prev.transactions.filter((t) => t.id !== id),
                }),
                'Đã xóa giao dịch.',
              )
            }
            onSaveBudget={(budget, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  budgets: isEdit
                    ? prev.budgets.map((b) => (b.id === budget.id ? budget : b))
                    : [...prev.budgets, budget],
                }),
                isEdit ? 'Đã điều chỉnh ngân sách.' : 'Đã thiết lập ngân sách mới.',
              )
            }
            onDeleteBudget={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  budgets: prev.budgets.filter((b) => b.id !== id),
                }),
                'Đã xóa ngân sách.',
              )
            }
            onSaveSavingsGoal={(goal, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  savingsGoals: isEdit
                    ? prev.savingsGoals.map((g) => (g.id === goal.id ? goal : g))
                    : [...prev.savingsGoals, goal],
                }),
                'Đã lưu mục tiêu tiết kiệm.',
              )
            }
            onDeleteSavingsGoal={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  savingsGoals: prev.savingsGoals.filter((g) => g.id !== id),
                }),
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
                'Đã ghi nhận khoản đóng góp tiết kiệm.',
              )
            }
            onSaveAccount={(acc) =>
              updateState(
                (prev) => ({
                  ...prev,
                  accounts: [...(prev.accounts ?? []), acc],
                }),
                'Đã thêm tài khoản tài chính mới.',
              )
            }
            onDeleteAccount={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  accounts: (prev.accounts ?? []).filter((a) => a.id !== id),
                }),
                'Đã xóa tài khoản.',
              )
            }
            onSaveDebt={(debt, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  debts: isEdit
                    ? (prev.debts ?? []).map((d) => (d.id === debt.id ? debt : d))
                    : [debt, ...(prev.debts ?? [])],
                }),
                isEdit ? 'Đã cập nhật khoản nợ.' : 'Đã ghi nhận khoản nợ / hoàn lại.',
              )
            }
            onDeleteDebt={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  debts: (prev.debts ?? []).filter((d) => d.id !== id),
                }),
                'Đã xóa khoản nợ.',
              )
            }
          />
        )}

        {activeTab === 'study' && (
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
                    : [...prev.subjects, sub],
                }),
                isEdit ? 'Đã cập nhật môn học.' : 'Đã thêm môn học mới.',
              )
            }
            onDeleteSubject={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  subjects: prev.subjects.filter((s) => s.id !== id),
                }),
                'Đã xóa môn học.',
              )
            }
            onSaveSession={(sess, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studySessions: isEdit
                    ? prev.studySessions.map((s) => (s.id === sess.id ? sess : s))
                    : [...prev.studySessions, sess],
                }),
                'Đã lưu buổi học vào thời khóa biểu.',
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
                (prev) => ({
                  ...prev,
                  studySessions: prev.studySessions.filter((s) => s.id !== id),
                }),
                'Đã xóa buổi học.',
              )
            }
            onSaveAssignment={(asg, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  assignments: isEdit
                    ? prev.assignments.map((a) => (a.id === asg.id ? asg : a))
                    : [...prev.assignments, asg],
                }),
                isEdit ? 'Đã cập nhật bài tập.' : 'Đã thêm bài tập mới.',
              )
            }
            onDeleteAssignment={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  assignments: prev.assignments.filter((a) => a.id !== id),
                }),
                'Đã xóa bài tập.',
              )
            }
            onSaveGrade={(grade) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studyGrades: [...(prev.studyGrades ?? []), grade],
                }),
                'Đã lưu kết quả học tập.',
              )
            }
            onDeleteGrade={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studyGrades: (prev.studyGrades ?? []).filter((g) => g.id !== id),
                }),
                'Đã xóa kết quả.',
              )
            }
            onSaveMaterial={(mat) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studyMaterials: [mat, ...(prev.studyMaterials ?? [])],
                }),
                'Đã lưu tài liệu học tập.',
              )
            }
            onDeleteMaterial={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  studyMaterials: (prev.studyMaterials ?? []).filter((m) => m.id !== id),
                }),
                'Đã xóa tài liệu học tập.',
              )
            }
          />
        )}

        {activeTab === 'todos' && (
          <TodosView
            state={state}
            todayStr={nowInfo.dateStr}
            isoMinute={nowInfo.isoMinute}
            onSaveTodo={(todo, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  todos: isEdit
                    ? prev.todos.map((t) => (t.id === todo.id ? todo : t))
                    : [todo, ...prev.todos],
                }),
                isEdit ? 'Đã cập nhật công việc.' : 'Đã thêm việc cần làm mới.',
              )
            }
            onToggleTodo={(id) =>
              updateState((prev) => ({
                ...prev,
                todos: prev.todos.map((t) =>
                  t.id === id
                    ? {
                        ...t,
                        status: t.status === 'hoan_thanh' ? 'chua_xong' : 'hoan_thanh',
                      }
                    : t,
                ),
              }))
            }
            onDeleteTodo={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  todos: prev.todos.filter((t) => t.id !== id),
                }),
                'Đã xóa công việc.',
              )
            }
          />
        )}

        {activeTab === 'notes' && (
          <NotesView
            state={state}
            isoMinute={nowInfo.isoMinute}
            onSaveNote={(note, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  notes: isEdit
                    ? prev.notes.map((n) => (n.id === note.id ? note : n))
                    : [note, ...prev.notes],
                }),
                isEdit ? 'Đã cập nhật ghi chú.' : 'Đã lưu ghi chú mới.',
              )
            }
            onDeleteNote={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  notes: prev.notes.filter((n) => n.id !== id),
                }),
                'Đã xóa ghi chú.',
              )
            }
          />
        )}

        {activeTab === 'plans' && (
          <PlansView
            state={state}
            todayStr={nowInfo.dateStr}
            onSavePlan={(plan, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  plans: isEdit
                    ? prev.plans.map((p) => (p.id === plan.id ? plan : p))
                    : [plan, ...prev.plans],
                }),
                isEdit ? 'Đã cập nhật kế hoạch.' : 'Đã tạo kế hoạch tương lai mới.',
              )
            }
            onDeletePlan={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  plans: prev.plans.filter((p) => p.id !== id),
                }),
                'Đã xóa kế hoạch.',
              )
            }
          />
        )}

        {activeTab === 'calendar' && (
          <UnifiedCalendarView state={state} todayStr={nowInfo.dateStr} />
        )}

        {activeTab === 'lumi' && (
          <LumiAIView
            state={state}
            nowInfo={nowInfo}
            onSendMessageResult={handleLumiSendMessageResult}
            onCreateConversation={handleLumiCreateConversation}
            onDeleteConversation={handleLumiDeleteConversation}
            onConfirmAction={handleLumiConfirmAction}
            onCancelAction={handleLumiCancelAction}
            onUpdateActionPayload={handleLumiUpdateActionPayload}
            onUpdatePermissions={(permissions) =>
              updateState(
                (prev) => ({
                  ...prev,
                  lumi: { ...prev.lumi, permissions },
                }),
                'Đã cập nhật quyền truy cập LUMI AI.',
              )
            }
            onSaveMemory={(mem, isEdit) =>
              updateState(
                (prev) => ({
                  ...prev,
                  lumi: {
                    ...prev.lumi,
                    memories: isEdit
                      ? prev.lumi.memories.map((m) => (m.id === mem.id ? mem : m))
                      : [mem, ...prev.lumi.memories],
                  },
                }),
                isEdit ? 'Đã cập nhật bộ nhớ LUMI AI.' : 'Đã lưu mục ghi nhớ mới.',
              )
            }
            onDeleteMemory={(id) =>
              updateState(
                (prev) => ({
                  ...prev,
                  lumi: {
                    ...prev.lumi,
                    memories: prev.lumi.memories.filter((m) => m.id !== id),
                  },
                }),
                'Đã xóa mục ghi nhớ.',
              )
            }
            onSaveDocumentRecord={(doc) =>
              updateState((prev) => ({
                ...prev,
                lumi: {
                  ...prev.lumi,
                  documents: [doc, ...prev.lumi.documents],
                },
              }))
            }
            onQuickSaveExtractedTodo={(title, dueDate) =>
              updateState(
                (prev) => ({
                  ...prev,
                  todos: [
                    {
                      id: `td-${Date.now()}`,
                      title,
                      details: 'Trích xuất từ tài liệu qua LUMI AI',
                      createdAt: nowInfo.isoMinute,
                      dueDate,
                      reminderTime: '',
                      repeat: 'khong',
                      importance: 'cao',
                      status: 'chua_xong',
                      notes: '',
                      isSample: false,
                    },
                    ...prev.todos,
                  ],
                }),
                `Đã lưu công việc "${title}".`,
              )
            }
            onQuickSaveExtractedNote={(title, content) =>
              updateState(
                (prev) => ({
                  ...prev,
                  notes: [
                    {
                      id: `nt-${Date.now()}`,
                      title,
                      content,
                      category: 'ghi_chu_nhanh',
                      tags: ['tài liệu', 'lumi'],
                      pinned: false,
                      createdAt: nowInfo.isoMinute,
                      updatedAt: nowInfo.isoMinute,
                      isSample: false,
                    },
                    ...prev.notes,
                  ],
                }),
                `Đã lưu ghi chú "${title}".`,
              )
            }
            onNavigate={setActiveTab}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'reports' && (
          <ReportsView
            state={state}
            todayStr={nowInfo.dateStr}
            monthStr={nowInfo.monthStr}
            isoMinute={nowInfo.isoMinute}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            state={state}
            onUpdateProfile={(profile) =>
              updateState(
                (prev) => ({ ...prev, profile }),
                'Đã lưu cài đặt cá nhân.',
              )
            }
            onResetSample={(mode) => void resetSampleData(mode)}
            onRestoreBackup={(data) => void restoreBackup(data)}
            onNotifyError={(msg) => pushToast('error', msg)}
          />
        )}
      </LayoutShell>

      <SmartAssistantDrawer
        open={assistantOpen}
        onClose={() => setAssistantOpen(false)}
        state={state}
        nowInfo={nowInfo}
        onNavigate={setActiveTab}
        onSendMessageResult={handleLumiSendMessageResult}
        onConfirmAction={handleLumiConfirmAction}
        onCancelAction={handleLumiCancelAction}
      />

      <OfflineIndicator />
    </>
  );
}
