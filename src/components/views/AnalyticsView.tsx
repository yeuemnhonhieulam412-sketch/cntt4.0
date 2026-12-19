import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Lightbulb,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { LifeMasterState, NavTab } from '../../types/lifemaster';
import { formatVND } from '../../utils/calculations';
import { computeEcosystemAnalytics, type InsightEntry } from '../../utils/ecosystemLogic';

interface AnalyticsViewProps {
  state: LifeMasterState;
  onNavigate: (tab: NavTab) => void;
}

const INSIGHT_META: Record<InsightEntry['kind'], { label: string; badgeClass: string }> = {
  thuc_te: {
    label: 'Số liệu thực tế',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60',
  },
  suy_luan: {
    label: 'Suy luận',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60',
  },
  du_bao: {
    label: 'Dự báo',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/60',
  },
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ state, onNavigate }) => {
  const analytics = useMemo(() => computeEcosystemAnalytics(state), [state]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Analytics &amp; Insights
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Phân tích liên thông cuộc sống, tài chính, học tập và hiệu suất. Mọi nhận định đều tách bạch số liệu thực tế, suy luận và dự báo.
          </p>
        </div>
        <button
          onClick={() => onNavigate('reports')}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <BarChart3 className="h-4 w-4" />
          Đưa sang Report Studio
        </button>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Nhịp sinh hoạt hôm nay</span>
            <Activity className="h-4 w-4 text-teal-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {analytics.life.routineRateToday}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.life.routineDoneToday}/{analytics.life.routineTotalToday} hoạt động • Thói quen {analytics.life.avgHabitRate}%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tiết kiệm ròng tháng</span>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </div>
          <p className={`mt-2 font-mono text-2xl font-bold tabular-nums ${analytics.finance.netSavingsMonth >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatVND(analytics.finance.netSavingsMonth)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tỷ lệ tích lũy: {analytics.finance.savingsRatePercent}% thu nhập
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tiến độ dự án trung bình</span>
            <Briefcase className="h-4 w-4 text-sky-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {analytics.productivity.avgProjectProgress}%
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {analytics.productivity.projectsCompleted}/{analytics.productivity.projectsTotal} hoàn thành • {analytics.productivity.todosOverdue} quá hạn
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Học tập &amp; Tập trung</span>
            <TrendingUp className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {analytics.productivity.studyHoursWeek.toFixed(1)}h
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tuần này • Pomodoro: {analytics.productivity.pomodoroMinutesTotal} phút
          </p>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Xu hướng thu – chi – tiết kiệm
              </h2>
              <p className="text-xs text-slate-500">Tổng hợp theo các tháng có dữ liệu giao dịch thực tế (VNĐ)</p>
            </div>
          </div>
          {analytics.finance.monthlyTrend.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={analytics.finance.monthlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                  <Tooltip formatter={(val) => formatVND(Number(val))} />
                  <Line type="monotone" dataKey="thu" name="Thu nhập" stroke="#0f766e" strokeWidth={2} />
                  <Line type="monotone" dataKey="chi" name="Chi tiêu" stroke="#e11d48" strokeWidth={2} />
                  <Line type="monotone" dataKey="tietKiem" name="Tiết kiệm" stroke="#0284c7" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-12 text-center text-xs text-slate-500">
              Chưa có đủ dữ liệu giao dịch để vẽ biểu đồ xu hướng.
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Cơ cấu chi tiêu tháng này
            </h2>
            <p className="text-xs text-slate-500">Top danh mục chi tiêu cao nhất</p>
          </div>
          {analytics.finance.topCategories.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.finance.topCategories} layout="vertical" margin={{ left: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 11 }} tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`} />
                  <YAxis type="category" dataKey="category" width={95} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => formatVND(Number(val))} />
                  <Bar dataKey="amount" name="Chi tiêu" fill="#0f766e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-12 text-center text-xs text-slate-500">
              Chưa ghi nhận khoản chi nào trong tháng hiện tại.
            </p>
          )}
        </div>
      </div>

      {/* Honest Insights Section */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center gap-2">
          <Lightbulb className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Phân tích &amp; Khuyến nghị (Phân loại minh bạch)
          </h2>
        </div>

        {analytics.insights.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-4 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
            <CheckCircle2 className="h-4 w-4 text-teal-600" />
            Hãy bổ sung thêm giao dịch, công việc hoặc lịch sinh hoạt để hệ thống tạo phân tích chuyên sâu.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {analytics.insights.map((ins, idx) => {
              const meta = INSIGHT_META[ins.kind];
              return (
                <div
                  key={`${ins.category}-${idx}`}
                  className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">
                      {ins.title}
                    </span>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {ins.detail}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
