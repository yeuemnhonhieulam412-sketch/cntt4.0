import React from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  FileBarChart2,
  FolderKanban,
  FolderOpen,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { LifeMasterState, NavTab, SmartAlert } from '../../types/lifemaster';
import {
  calculateFinanceSummary,
  calculateStudyMetrics,
  formatVND,
  getGreeting,
  getVNNow,
} from '../../utils/calculations';
import { getProjectProgress, PROJECT_STATUS_META } from '../../utils/workspaceLogic';

interface DashboardViewProps {
  state: LifeMasterState;
  alerts: SmartAlert[];
  onNavigate: (tab: NavTab) => void;
  onQuickCreateReport: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  alerts,
  onNavigate,
  onQuickCreateReport,
}) => {
  const vn = getVNNow();
  const fin = calculateFinanceSummary(state.transactions, vn.monthStr);
  const study = calculateStudyMetrics(
    state.studySessions,
    state.assignments,
    state.subjects,
    state.profile.weeklyStudyGoalHours,
    state.profile.monthlyStudyGoalHours,
    vn.isoMinute,
  );

  const projects = state.projects ?? [];
  const docs = state.workspaceDocuments ?? [];
  const reports = state.studioReports ?? [];
  const todayRoutines = state.routines.filter((r) => r.date === vn.dateStr);
  const routineDone = todayRoutines.filter((r) => r.completed).length;
  const routineRate = todayRoutines.length > 0 ? Math.round((routineDone / todayRoutines.length) * 100) : 0;

  const openTodos = state.todos.filter((t) => t.status !== 'hoan_thanh');
  const dueSoonTodos = openTodos
    .filter((t) => t.dueDate)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 5);

  const recentAiLogs = state.lumi.actionLogs.slice(0, 4);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {getGreeting(vn.hour)}, {state.profile.name}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Hôm nay {vn.dateStr} • {vn.timeStr} (Asia/Ho_Chi_Minh)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => onNavigate('lumi')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Mở LUMI AI
          </button>
          <button
            onClick={onQuickCreateReport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <FileBarChart2 className="h-3.5 w-3.5" />
            Tạo báo cáo nhanh
          </button>
        </div>
      </div>

      {/* Primary KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          onClick={() => onNavigate('projects')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/60 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Dự án đang hoạt động</span>
            <FolderKanban className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {projects.filter((p) => p.status !== 'hoan_thanh').length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tổng {projects.length} dự án trong Workspace
          </p>
        </button>

        <button
          onClick={() => onNavigate('todos')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/60 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Công việc cần xử lý</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {openTodos.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sinh hoạt hôm nay đạt {routineRate}% ({routineDone}/{todayRoutines.length})
          </p>
        </button>

        <button
          onClick={() => onNavigate('finance')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/60 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Dòng tiền ròng tháng {vn.monthStr.slice(5)}</span>
            <Wallet className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatVND(fin.periodSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Thu {formatVND(fin.periodIncome)} • Chi {formatVND(fin.periodExpense)}
          </p>
        </button>

        <button
          onClick={() => onNavigate('documents')}
          className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-teal-600/60 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tài liệu & Báo cáo</span>
            <FolderOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {docs.length} / {reports.length}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tài liệu trích xuất • Báo cáo Studio
          </p>
        </button>
      </div>

      {/* Main 2-column Workspace Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Projects + Tasks due soon */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Dự án trọng tâm</h2>
              <button
                onClick={() => onNavigate('projects')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Mở Project Center <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                Chưa có dự án nào. Hãy tạo dự án đầu tiên để theo dõi tiến độ Kanban và Timeline.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {projects.slice(0, 4).map((p) => {
                  const prog = getProjectProgress(p, state.todos);
                  return (
                    <div key={p.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                          {p.title}
                        </span>
                        <span className={`shrink-0 text-[11px] font-medium ${PROJECT_STATUS_META[p.status].color}`}>
                          {PROJECT_STATUS_META[p.status].label} • {prog.percent}%
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div className="h-full rounded-full bg-teal-600" style={{ width: `${prog.percent}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Công việc sắp đến hạn</h2>
              <button
                onClick={() => onNavigate('todos')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Xem tất cả <ArrowRight className="h-3 w-3" />
              </button>
            </div>
            {dueSoonTodos.length === 0 ? (
              <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                Hiện không có công việc nào sắp đến hạn.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {dueSoonTodos.map((t) => (
                  <div key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                    <span className="truncate font-medium text-slate-800 dark:text-slate-200">{t.title}</span>
                    <span className="shrink-0 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {t.dueDate}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Schedule, Reports/Docs, AI activity */}
        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                <Clock className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                Lịch hôm nay & Học tập
              </h2>
              <button
                onClick={() => onNavigate('calendar')}
                className="text-xs font-medium text-teal-700 hover:underline dark:text-teal-400"
              >
                Lịch hợp nhất
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Tuần này đã học <strong className="font-mono text-slate-800 dark:text-slate-200">{study.weeklyHours.toFixed(1)}h</strong> / {state.profile.weeklyStudyGoalHours}h mục tiêu • {study.overdueAssignments} bài quá hạn.
            </p>
            {todayRoutines.length > 0 && (
              <div className="mt-3 space-y-2">
                {todayRoutines.slice(0, 4).map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className={`truncate ${r.completed ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-300'}`}>
                      {r.title}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-500">
                      {r.startTime}–{r.endTime}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cảnh báo & Hoạt động AI gần đây
            </h2>
            {alerts.length === 0 && recentAiLogs.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                Mọi hệ thống đang ổn định. Chưa có cảnh báo hay tác vụ AI mới.
              </p>
            ) : (
              <div className="mt-3 space-y-2 text-xs">
                {alerts.slice(0, 3).map((a) => (
                  <button
                    key={a.id}
                    onClick={() => onNavigate(a.targetTab)}
                    className="block w-full rounded-lg bg-slate-50 p-2.5 text-left hover:bg-slate-100 dark:bg-slate-950/60 dark:hover:bg-slate-800"
                  >
                    <p className="font-semibold text-slate-800 dark:text-slate-100">{a.title}</p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{a.message}</p>
                  </button>
                ))}
                {recentAiLogs.map((l) => (
                  <div key={l.id} className="rounded-lg bg-teal-50/60 p-2.5 text-[11px] text-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
                    {l.description}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
