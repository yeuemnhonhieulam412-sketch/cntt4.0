import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  LifeMasterState,
  TransactionType,
} from '../../types/lifemaster';
import {
  analyzeTimeAllocation,
  calculateFinanceSummary,
  calculatePlanProgress,
  calculateStudyMetrics,
  exportTransactionsCSV,
  formatVNDate,
  formatVND,
} from '../../utils/calculations';

interface ReportsViewProps {
  state: LifeMasterState;
  todayStr: string;
  monthStr: string;
  isoMinute: string;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  state,
  todayStr,
  monthStr,
  isoMinute,
}) => {
  const [periodType, setPeriodType] = useState<'ngay' | 'tuan' | 'thang' | 'nam'>('thang');
  const [refDate, setRefDate] = useState(todayStr);
  const [txTypeFilter, setTxTypeFilter] = useState<'all' | TransactionType>('all');
  const [catFilter, setCatFilter] = useState('all');

  const filteredTx = useMemo(() => {
    return state.transactions.filter((tx) => {
      const txDate = tx.dateTime.slice(0, 10);
      if (periodType === 'ngay' && txDate !== refDate) return false;
      if (periodType === 'thang' && txDate.slice(0, 7) !== refDate.slice(0, 7)) return false;
      if (periodType === 'nam' && txDate.slice(0, 4) !== refDate.slice(0, 4)) return false;
      if (periodType === 'tuan') {
        const diff = Math.abs(
          (new Date(`${txDate}T00:00:00Z`).getTime() -
            new Date(`${refDate}T00:00:00Z`).getTime()) /
            86400000,
        );
        if (diff > 6) return false;
      }
      if (txTypeFilter !== 'all' && tx.type !== txTypeFilter) return false;
      if (catFilter !== 'all' && tx.category !== catFilter) return false;
      return true;
    });
  }, [state.transactions, periodType, refDate, txTypeFilter, catFilter]);

  const periodTotals = useMemo(() => {
    let thu = 0;
    let chi = 0;
    for (const tx of filteredTx) {
      if (tx.type === 'thu') thu += tx.amount;
      else if (tx.type === 'chi') chi += tx.amount;
    }
    return { thu, chi, net: thu - chi };
  }, [filteredTx]);

  const financeSummary = useMemo(
    () => calculateFinanceSummary(state.transactions, monthStr),
    [state.transactions, monthStr],
  );
  const timeAnalysis = useMemo(() => analyzeTimeAllocation(state.routines), [state.routines]);
  const studyMetrics = useMemo(
    () =>
      calculateStudyMetrics(
        state.studySessions,
        state.assignments,
        state.subjects,
        state.profile.weeklyStudyGoalHours,
        state.profile.monthlyStudyGoalHours,
        isoMinute,
      ),
    [state, isoMinute],
  );

  const avgPlanProgress = useMemo(() => {
    if (state.plans.length === 0) return 0;
    const sum = state.plans.reduce((acc, p) => acc + calculatePlanProgress(p), 0);
    return Math.round(sum / state.plans.length);
  }, [state.plans]);

  const handleExportCSV = () => {
    const csv = exportTransactionsCSV(filteredTx);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-lifemaster-${periodType}-${refDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Báo cáo Tài chính & Thói quen cá nhân</h2>
            <p className="text-xs text-slate-500">
              Lọc theo ngày, tuần, tháng, năm và xuất tệp CSV tương thích Excel
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" /> Xuất báo cáo CSV / Excel
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <select
            aria-label="Kỳ báo cáo"
            value={periodType}
            onChange={(e) => setPeriodType(e.target.value as typeof periodType)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="ngay">Báo cáo theo ngày</option>
            <option value="tuan">Báo cáo theo tuần</option>
            <option value="thang">Báo cáo theo tháng</option>
            <option value="nam">Báo cáo theo năm</option>
          </select>

          <input
            type="date"
            aria-label="Ngày mốc báo cáo"
            value={refDate}
            onChange={(e) => setRefDate(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
          />

          <select
            aria-label="Lọc loại giao dịch"
            value={txTypeFilter}
            onChange={(e) => setTxTypeFilter(e.target.value as 'all' | TransactionType)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="all">Tất cả giao dịch</option>
            <option value="thu">Chỉ Thu nhập</option>
            <option value="chi">Chỉ Chi tiêu</option>
            <option value="chuyen_khoan">Chuyển khoản nội bộ</option>
          </select>

          <select
            aria-label="Lọc danh mục"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            <option value="all">Tất cả danh mục</option>
            {[...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500">Tổng thu trong kỳ lọc</p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
              +{formatVND(periodTotals.thu)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Tổng chi trong kỳ lọc</p>
            <p className="text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
              -{formatVND(periodTotals.chi)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Chênh lệch tiết kiệm kỳ</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {formatVND(periodTotals.net)}
            </p>
          </div>
        </div>
      </section>

      {/* Habit Analysis Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-semibold">Phân tích thói quen & Hiệu suất</h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Tỷ lệ hoàn thành lịch sinh hoạt:</span>
              <span className="font-mono tabular-nums font-semibold">
                {timeAnalysis.completionRate}%
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Số giờ học tháng này / Mục tiêu:</span>
              <span className="font-mono tabular-nums font-semibold">
                {studyMetrics.monthlyHours} / {studyMetrics.monthlyGoalHours} giờ
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Tỷ lệ hoàn thành bài tập:</span>
              <span className="font-mono tabular-nums font-semibold">
                {studyMetrics.assignmentCompletionRate}%
              </span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Tiến độ trung bình kế hoạch tương lai:</span>
              <span className="font-mono tabular-nums font-semibold">{avgPlanProgress}%</span>
            </div>
            <div className="py-2.5 flex justify-between">
              <span className="text-slate-500">Danh mục chi tiêu lớn nhất tháng:</span>
              <span className="font-semibold">
                {financeSummary.topExpenseCategory?.category ?? 'Chưa có'}
              </span>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="text-base font-semibold">
            Chi tiết giao dịch thuộc kỳ báo cáo ({filteredTx.length})
          </h3>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-sm">
            {filteredTx.length === 0 ? (
              <p className="py-6 text-center text-slate-500">Không có giao dịch nào.</p>
            ) : (
              filteredTx.map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium truncate">{tx.title}</p>
                    <p className="text-xs text-slate-500">
                      {formatVNDate(tx.dateTime)} · {tx.category}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums font-semibold shrink-0 ${
                      tx.type === 'thu'
                        ? 'text-emerald-700'
                        : tx.type === 'chuyen_khoan'
                          ? 'text-slate-600 dark:text-slate-300'
                          : 'text-rose-700'
                    }`}
                  >
                    {tx.type === 'thu' ? '+' : tx.type === 'chuyen_khoan' ? '⇄ ' : '-'}
                    {formatVND(tx.amount)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
