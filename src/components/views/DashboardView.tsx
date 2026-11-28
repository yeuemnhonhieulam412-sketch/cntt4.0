import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Check, Circle, Sparkles } from 'lucide-react';
import { LifeMasterState, NavTab, SmartAlert } from '../../types/lifemaster';
import {
  analyzeTimeAllocation,
  buildRealDataSummaryForAssistant,
  calculateBudgetUsage,
  calculateFinanceSummary,
  calculatePlanProgress,
  calculateSavingsForecast,
  calculateStudyMetrics,
  formatVNDate,
  formatVND,
  getGreeting,
  getVNNow,
  minutesToDurationLabel,
} from '../../utils/calculations';

interface DashboardViewProps {
  state: LifeMasterState;
  nowInfo: ReturnType<typeof getVNNow>;
  alerts: SmartAlert[];
  onNavigate: (tab: NavTab) => void;
  onToggleRoutine: (id: string) => void;
  onToggleTodo: (id: string) => void;
  onOpenAssistant: () => void;
}

const CHART_COLORS = ['#0F766E', '#2563EB', '#D97706', '#64748B', '#059669', '#DC2626'];

const ROUTINE_CAT_LABELS: Record<string, string> = {
  thuc_day: 'Thức dậy',
  di_ngu: 'Đi ngủ',
  an_uong: 'Ăn uống',
  the_duc: 'Thể dục',
  nghi_ngoi: 'Nghỉ ngơi',
  giai_tri: 'Giải trí',
  lam_viec: 'Làm việc',
  khac: 'Khác',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  nowInfo,
  alerts,
  onNavigate,
  onToggleRoutine,
  onToggleTodo,
  onOpenAssistant,
}) => {
  const finance = useMemo(
    () => calculateFinanceSummary(state.transactions, nowInfo.monthStr),
    [state.transactions, nowInfo.monthStr],
  );

  const budgetStatuses = useMemo(
    () => calculateBudgetUsage(state.budgets, state.transactions, nowInfo.dateStr),
    [state.budgets, state.transactions, nowInfo.dateStr],
  );

  const overallBudget = useMemo(() => {
    const monthlyAll = budgetStatuses.find(
      (b) => b.budget.period === 'thang' && b.budget.category === 'Tất cả',
    );
    if (monthlyAll) return monthlyAll;
    const totalLimit = state.budgets
      .filter((b) => b.period === 'thang')
      .reduce((acc, b) => acc + b.limitAmount, 0);
    return {
      remaining: totalLimit - finance.periodExpense,
      limit: totalLimit,
    };
  }, [budgetStatuses, state.budgets, finance.periodExpense]);

  const remainingBudgetValue =
    'budget' in overallBudget ? overallBudget.remaining : overallBudget.remaining;

  const todayRoutines = useMemo(
    () =>
      state.routines
        .filter((r) => r.date === nowInfo.dateStr)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.routines, nowInfo.dateStr],
  );

  const todayStudy = useMemo(
    () =>
      state.studySessions
        .filter((s) => s.date === nowInfo.dateStr)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.studySessions, nowInfo.dateStr],
  );

  const activeTodos = useMemo(
    () =>
      state.todos
        .filter((t) => t.status !== 'hoan_thanh')
        .sort((a, b) => (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')),
    [state.todos],
  );

  const studyMetrics = useMemo(
    () =>
      calculateStudyMetrics(
        state.studySessions,
        state.assignments,
        state.subjects,
        state.profile.weeklyStudyGoalHours,
        state.profile.monthlyStudyGoalHours,
        nowInfo.isoMinute,
      ),
    [
      state.studySessions,
      state.assignments,
      state.subjects,
      state.profile.weeklyStudyGoalHours,
      state.profile.monthlyStudyGoalHours,
      nowInfo.isoMinute,
    ],
  );

  const timeAnalysis = useMemo(
    () => analyzeTimeAllocation(todayRoutines),
    [todayRoutines],
  );

  const timeChartData = useMemo(
    () =>
      timeAnalysis.byCategory.map((c) => ({
        name: ROUTINE_CAT_LABELS[c.category] ?? c.category,
        value: c.minutes,
      })),
    [timeAnalysis.byCategory],
  );

  const completionChartData = useMemo(() => {
    const routineDone = todayRoutines.filter((r) => r.completed).length;
    const studyDone = todayStudy.filter((s) => s.completed).length;
    const todoDone = state.todos.filter((t) => t.status === 'hoan_thanh').length;
    return [
      {
        name: 'Sinh hoạt hôm nay',
        hoanThanh: routineDone,
        conLai: Math.max(0, todayRoutines.length - routineDone),
      },
      {
        name: 'Buổi học hôm nay',
        hoanThanh: studyDone,
        conLai: Math.max(0, todayStudy.length - studyDone),
      },
      {
        name: 'Việc cần làm',
        hoanThanh: todoDone,
        conLai: Math.max(0, state.todos.length - todoDone),
      },
    ];
  }, [todayRoutines, todayStudy, state.todos]);

  const totalDailyItems = todayRoutines.length + state.todos.length;
  const completedDailyItems =
    todayRoutines.filter((r) => r.completed).length +
    state.todos.filter((t) => t.status === 'hoan_thanh').length;
  const dailyCompletionPercent =
    totalDailyItems > 0 ? Math.round((completedDailyItems / totalDailyItems) * 100) : 0;

  const subjectMap = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s.name])),
    [state.subjects],
  );

  const lumiBrief = useMemo(
    () => buildRealDataSummaryForAssistant(state, nowInfo),
    [state, nowInfo],
  );

  return (
    <div className="space-y-6">
      {/* Greeting & Live Clock Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 lg:p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {formatVNDate(nowInfo.dateStr)} · {nowInfo.timeStr} (Asia/Ho_Chi_Minh)
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {getGreeting(nowInfo.hour)}, {state.profile.name}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Tiến độ hoàn thành trong ngày: <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono tabular-nums">{dailyCompletionPercent}%</span> ({completedDailyItems}/{totalDailyItems} mục) · {alerts.length} lời nhắc cần chú ý
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenAssistant}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Hỏi nhanh LUMI AI
          </button>
          <button
            type="button"
            onClick={() => onNavigate('finance')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
          >
            Ghi thu chi
          </button>
        </div>
      </section>

      {/* 4 Key Financial KPIs */}
      <section aria-label="Tổng quan tài chính" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng số dư tài chính
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatVND(finance.totalBalance)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Thu − Chi toàn bộ lịch sử
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng thu nhập trong tháng
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {finance.periodIncome > 0 ? `+${formatVND(finance.periodIncome)}` : formatVND(0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tháng {nowInfo.monthStr.slice(5)}/{nowInfo.monthStr.slice(0, 4)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tổng chi tiêu trong tháng
          </p>
          <p className="mt-2 text-2xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {finance.periodExpense > 0 ? `-${formatVND(finance.periodExpense)}` : formatVND(0)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tiết kiệm kỳ: {formatVND(finance.periodSavings)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ngân sách còn lại
          </p>
          <p
            className={`mt-2 text-2xl font-bold font-mono tabular-nums ${
              remainingBudgetValue < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-slate-900 dark:text-slate-100'
            }`}
          >
            {formatVND(remainingBudgetValue)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {state.budgets.length} hạn mức đang theo dõi
          </p>
        </div>
      </section>

      {/* LUMI AI Spotlight Card */}
      <section
        aria-label="Tóm tắt từ LUMI AI"
        className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              LUMI AI — Phân tích nhanh từ dữ liệu thực tế
            </h3>
          </div>
          {lumiBrief.suggestions.length === 0 ? (
            <p className="text-sm text-slate-700 dark:text-slate-300">
              Các chỉ số thời gian, ngân sách và học tập hôm nay đang ở trạng thái cân bằng.
            </p>
          ) : (
            <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
              {lumiBrief.suggestions.slice(0, 3).map((sug, idx) => (
                <li key={idx}>• {sug}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('lumi')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
          >
            Mở không gian LUMI AI <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenAssistant}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            Chat nhanh
          </button>
        </div>
      </section>

      {/* Main Operational Columns: Today's Routine, Study, Todos, Reminders & Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Today's Routine Schedule */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Lịch sinh hoạt hôm nay
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('routine')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Chi tiết <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 flex-1">
            {todayRoutines.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Chưa có hoạt động nào trong hôm nay.
              </div>
            ) : (
              todayRoutines.map((item) => (
                <div key={item.id} className="py-2.5 flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={
                      item.completed
                        ? `Bỏ đánh dấu hoàn thành ${item.title}`
                        : `Đánh dấu hoàn thành ${item.title}`
                    }
                    onClick={() => onToggleRoutine(item.id)}
                    className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 transition-colors cursor-pointer ${
                      item.completed
                        ? 'bg-teal-700 border-teal-700 text-white'
                        : 'border-slate-300 dark:border-slate-600 text-transparent hover:border-teal-600'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-sm font-medium truncate ${
                        item.completed
                          ? 'line-through text-slate-400 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {item.startTime}–{item.endTime} · {ROUTINE_CAT_LABELS[item.category] ?? item.category}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Today's Study & Assignments */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Lịch học hôm nay
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('study')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Học tập <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-3 space-y-3 flex-1">
            {todayStudy.length === 0 ? (
              <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
                Hôm nay không có ca học cố định.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {todayStudy.map((ss) => (
                  <div key={ss.id} className="py-2.5">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {ss.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      <span className="font-mono tabular-nums">{ss.startTime}–{ss.endTime}</span>
                      {' · '}
                      {subjectMap.get(ss.subjectId) ?? 'Môn học'}
                      {ss.room ? ` · ${ss.room}` : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                Tiến độ mục tiêu tuần
              </p>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-slate-700 dark:text-slate-300">
                  {studyMetrics.weeklyHours} / {studyMetrics.weeklyGoalHours} giờ
                </span>
                <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                  {studyMetrics.weeklyProgressPercent}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-teal-700 rounded-full transition-all"
                  style={{ width: `${studyMetrics.weeklyProgressPercent}%` }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Tasks & Reminders */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Việc cần hoàn thành
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('todos')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              Xem tất cả <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 flex-1">
            {activeTodos.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                Đã hoàn thành tất cả công việc!
              </p>
            ) : (
              activeTodos.slice(0, 5).map((td) => (
                <div key={td.id} className="py-2.5 flex items-start gap-3">
                  <button
                    type="button"
                    aria-label={`Đánh dấu hoàn thành ${td.title}`}
                    onClick={() => onToggleTodo(td.id)}
                    className="mt-0.5 text-slate-400 hover:text-teal-700 dark:hover:text-teal-400 shrink-0 cursor-pointer"
                  >
                    <Circle className="w-4 h-4" />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {td.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {td.dueDate ? `Hạn ${formatVNDate(td.dueDate)}` : 'Chưa đặt hạn'}
                      {' · '}
                      Ưu tiên {td.importance === 'cao' ? 'Cao' : td.importance === 'trung_binh' ? 'Trung bình' : 'Thấp'}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Reminders & Active Goals Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Những lời nhắc sắp đến hạn
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {alerts.length} mục
            </span>
          </div>
          <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {alerts.length === 0 ? (
              <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
                Không có hạn chót gấp hoặc cảnh báo ngân sách nào.
              </p>
            ) : (
              alerts.slice(0, 4).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => onNavigate(al.targetTab)}
                  className="w-full text-left py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-md px-1 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {al.title}
                    </span>
                    <span
                      className={`text-xs font-medium shrink-0 ${
                        al.severity === 'danger'
                          ? 'text-red-600 dark:text-red-400'
                          : al.severity === 'warning'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      {al.severity === 'danger'
                        ? 'Khẩn'
                        : al.severity === 'warning'
                          ? 'Sắp hạn'
                          : 'Nhắc'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {al.message}
                  </p>
                </button>
              ))
            )}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Mục tiêu đang thực hiện
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('plans')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Kế hoạch & Tiết kiệm
            </button>
          </div>
          <div className="mt-3 space-y-4">
            {state.savingsGoals.length === 0 && state.plans.length === 0 && (
              <p className="py-4 text-sm text-slate-500 dark:text-slate-400">
                Chưa có mục tiêu tiết kiệm hoặc kế hoạch nào đang thực hiện.
              </p>
            )}
            {state.savingsGoals.slice(0, 2).map((sg) => {
              const forecast = calculateSavingsForecast(sg, nowInfo.dateStr);
              return (
                <div key={sg.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      Tiết kiệm: {sg.name}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400">
                      {forecast.percentComplete}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full"
                      style={{ width: `${forecast.percentComplete}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatVND(sg.currentAmount)} / {formatVND(sg.targetAmount)}
                  </p>
                </div>
              );
            })}

            {state.plans.slice(0, 2).map((pl) => {
              const prog = calculatePlanProgress(pl);
              return (
                <div key={pl.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      Dự định: {pl.title}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-blue-700 dark:text-blue-400">
                      {prog}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${prog}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* 4 Overview Charts */}
      <section aria-label="Biểu đồ tổng quan" className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart 1: Income vs Expense */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ thu nhập và chi tiêu (6 tháng)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Đơn vị: VNĐ
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={finance.monthlyComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis
                  tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}tr`}
                  tick={{ fontSize: 11 }}
                  width={46}
                />
                <Tooltip
                  formatter={(value) => formatVND(Number(value ?? 0))}
                  contentStyle={{ borderRadius: 8, fontSize: 12 }}
                />
                <Bar dataKey="thu" name="Thu nhập" fill="#0F766E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="chi" name="Chi tiêu" fill="#E11D48" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Time Allocation */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ phân bổ thời gian hôm nay
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tổng thời lượng đã lên lịch: {minutesToDurationLabel(timeAnalysis.totalMinutes)}
          </p>
          <div className="mt-4 h-64 w-full">
            {timeChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Chưa có hoạt động hôm nay để vẽ biểu đồ.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={timeChartData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={2}
                  >
                    {timeChartData.map((_, idx) => (
                      <Cell key={idx} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => minutesToDurationLabel(Number(val ?? 0))}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Study Progress by Subject */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ tiến độ học tập theo môn
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            So sánh số giờ đã học và kế hoạch (giờ)
          </p>
          <div className="mt-4 h-64 w-full">
            {studyMetrics.bySubject.length === 0 ? (
              <div className="h-full flex items-center justify-center text-sm text-slate-500">
                Chưa có dữ liệu môn học.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={studyMetrics.bySubject} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                  <XAxis type="number" tick={{ fontSize: 11 }} />
                  <YAxis
                    type="category"
                    dataKey="subjectName"
                    width={130}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                  <Bar dataKey="completedHours" name="Đã học (giờ)" fill="#0F766E" radius={[0, 4, 4, 0]} />
                  <Bar dataKey="plannedHours" name="Kế hoạch (giờ)" fill="#94A3B8" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 4: Task & Daily Completion */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Biểu đồ hoàn thành công việc & sinh hoạt
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Tỷ lệ hoàn thành thực tế các đầu việc
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={completionChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="hoanThanh" name="Đã hoàn thành" stackId="a" fill="#16A34A" />
                <Bar dataKey="conLai" name="Chưa xong" stackId="a" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>
    </div>
  );
};
