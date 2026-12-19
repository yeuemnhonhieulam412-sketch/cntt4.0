import React, { useMemo, useRef, useState } from 'react';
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
import { ArrowRightLeft, Check, Download, Edit3, Landmark, PiggyBank, Plus, ScanLine, Trash2, X } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import {
  Budget,
  BudgetPeriod,
  DebtRecord,
  EXPENSE_CATEGORIES,
  FinancialAccount,
  INCOME_CATEGORIES,
  LifeMasterState,
  PAYMENT_METHODS,
  SavingsGoal,
  Transaction,
  TransactionType,
} from '../../types/lifemaster';
import {
  calculateAccountBalances,
  calculateBudgetUsage,
  calculateDebtSummary,
  calculateFinanceSummary,
  calculateSavingsForecast,
  exportTransactionsCSV,
  formatVNDate,
  formatVND,
} from '../../utils/calculations';

interface FinanceViewProps {
  state: LifeMasterState;
  todayStr: string;
  monthStr: string;
  onSaveTransaction: (tx: Transaction, isEdit: boolean) => void;
  onDeleteTransaction: (id: string) => void;
  onSaveBudget: (budget: Budget, isEdit: boolean) => void;
  onDeleteBudget: (id: string) => void;
  onSaveSavingsGoal: (goal: SavingsGoal, isEdit: boolean) => void;
  onDeleteSavingsGoal: (id: string) => void;
  onAddSavingsContribution: (goalId: string, amount: number, date: string, note: string) => void;
  onSaveAccount: (acc: FinancialAccount) => void;
  onDeleteAccount: (id: string) => void;
  onSaveDebt: (debt: DebtRecord, isEdit: boolean) => void;
  onDeleteDebt: (id: string) => void;
}

const CHART_COLORS = [
  '#0F766E',
  '#2563EB',
  '#D97706',
  '#E11D48',
  '#059669',
  '#4F46E5',
  '#64748B',
];

export const FinanceView: React.FC<FinanceViewProps> = ({
  state,
  todayStr,
  monthStr,
  onSaveTransaction,
  onDeleteTransaction,
  onSaveBudget,
  onDeleteBudget,
  onSaveSavingsGoal,
  onDeleteSavingsGoal,
  onAddSavingsContribution,
  onSaveAccount,
  onDeleteAccount,
  onSaveDebt,
  onDeleteDebt,
}) => {
  const { getIdToken } = useAuth();
  const receiptInputRef = useRef<HTMLInputElement>(null);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanNotice, setScanNotice] = useState('');
  const [scanMerchant, setScanMerchant] = useState('');
  const [scanAmount, setScanAmount] = useState('');
  const [scanDate, setScanDate] = useState(todayStr);
  const [scanCategory, setScanCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [scanNotes, setScanNotes] = useState('');

  const handleReceiptFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setScanNotice('Vui lòng chọn tệp hình ảnh (JPG, PNG, WEBP).');
      return;
    }
    setScanBusy(true);
    setScanNotice('');
    try {
      const base64Image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được ảnh hóa đơn.'));
        reader.readAsDataURL(file);
      });
      const token = await getIdToken();
      const res = await fetch('/api/finance/scan-receipt', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ base64Image, mimeType: file.type }),
      });
      const json = await res.json();
      if (!json.configured) {
        setScanNotice(json.error || 'OPENAI_API_KEY chưa được cấu hình trên máy chủ. Bạn có thể tự nhập thông tin hóa đơn bên dưới để lưu.');
        return;
      }
      if (json.error) {
        setScanNotice(json.error);
        return;
      }
      setScanMerchant(String(json.merchant || ''));
      setScanAmount(json.totalAmount ? String(json.totalAmount) : '');
      setScanDate(json.date && /^\d{4}-\d{2}-\d{2}$/.test(json.date) ? json.date : todayStr);
      setScanCategory(String(json.suggestedCategory || EXPENSE_CATEGORIES[0]));
      setScanNotes(String(json.notes || ''));
      setScanNotice('Đã trích xuất dữ liệu hóa đơn. Vui lòng kiểm tra kỹ trước khi xác nhận lưu.');
    } catch (err) {
      setScanNotice(err instanceof Error ? err.message : 'Lỗi khi quét hóa đơn.');
    } finally {
      setScanBusy(false);
    }
  };

  const [subTab, setSubTab] = useState<'giao_dich' | 'tai_khoan' | 'ngan_sach' | 'tiet_kiem' | 'thong_ke'>(
    'giao_dich',
  );
  const [filterMonth, setFilterMonth] = useState(monthStr);
  const [filterType, setFilterType] = useState<'all' | TransactionType>('all');
  const [filterCategory, setFilterCategory] = useState('all');
  const [searchTx, setSearchTx] = useState('');

  // Transaction Form
  const [txFormOpen, setTxFormOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txType, setTxType] = useState<TransactionType>('chi');
  const [txTitle, setTxTitle] = useState('');
  const [txAmount, setTxAmount] = useState('');
  const [txDateTime, setTxDateTime] = useState(`${todayStr}T12:00`);
  const [txCategory, setTxCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [txSource, setTxSource] = useState('');
  const [txPayment, setTxPayment] = useState<string>(PAYMENT_METHODS[0]);
  const [txAccountId, setTxAccountId] = useState<string>(state.accounts?.[0]?.id ?? '');
  const [txToAccountId, setTxToAccountId] = useState<string>(state.accounts?.[1]?.id ?? '');
  const [txNotes, setTxNotes] = useState('');
  const [txError, setTxError] = useState<string | null>(null);

  // Account Form
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinancialAccount['accountType']>('ngan_hang');
  const [accInitial, setAccInitial] = useState('0');
  const [accNotes, setAccNotes] = useState('');

  // Debt Form
  const [debtType, setDebtType] = useState<DebtRecord['debtType']>('no_phai_tra');
  const [debtPerson, setDebtPerson] = useState('');
  const [debtTitle, setDebtTitle] = useState('');
  const [debtAmount, setDebtAmount] = useState('');
  const [debtDueDate, setDebtDueDate] = useState(todayStr);

  // Budget Form
  const [bgFormOpen, setBgFormOpen] = useState(false);
  const [editingBgId, setEditingBgId] = useState<string | null>(null);
  const [bgPeriod, setBgPeriod] = useState<BudgetPeriod>('thang');
  const [bgCategory, setBgCategory] = useState<string>('Ăn uống');
  const [bgLimit, setBgLimit] = useState('');
  const [bgError, setBgError] = useState<string | null>(null);

  // Savings Form
  const [sgFormOpen, setSgFormOpen] = useState(false);
  const [sgName, setSgName] = useState('');
  const [sgTarget, setSgTarget] = useState('');
  const [sgCurrent, setSgCurrent] = useState('0');
  const [sgDate, setSgDate] = useState(todayStr);
  const [sgNotes, setSgNotes] = useState('');
  const [sgError, setSgError] = useState<string | null>(null);
  const [contribAmounts, setContribAmounts] = useState<Record<string, string>>({});

  const summary = useMemo(
    () => calculateFinanceSummary(state.transactions, filterMonth),
    [state.transactions, filterMonth],
  );

  const accountBalances = useMemo(
    () => calculateAccountBalances(state.accounts ?? [], state.transactions),
    [state.accounts, state.transactions],
  );

  const accountMap = useMemo(
    () => new Map((state.accounts ?? []).map((a) => [a.id, a])),
    [state.accounts],
  );

  const debtSummary = useMemo(
    () => calculateDebtSummary(state.debts ?? []),
    [state.debts],
  );

  const budgetStatuses = useMemo(
    () => calculateBudgetUsage(state.budgets, state.transactions, todayStr),
    [state.budgets, state.transactions, todayStr],
  );

  const filteredTransactions = useMemo(() => {
    const q = searchTx.trim().toLowerCase();
    return [...state.transactions]
      .filter((tx) => {
        if (filterMonth && !tx.dateTime.startsWith(filterMonth)) return false;
        if (filterType !== 'all' && tx.type !== filterType) return false;
        if (filterCategory !== 'all' && tx.category !== filterCategory) return false;
        if (
          q &&
          !tx.title.toLowerCase().includes(q) &&
          !tx.source.toLowerCase().includes(q) &&
          !tx.category.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.dateTime.localeCompare(a.dateTime));
  }, [state.transactions, filterMonth, filterType, filterCategory, searchTx]);

  const openNewTx = (presetType: TransactionType) => {
    setEditingTxId(null);
    setTxType(presetType);
    setTxTitle(presetType === 'chuyen_khoan' ? 'Chuyển tiền nội bộ' : '');
    setTxAmount('');
    setTxDateTime(`${todayStr}T12:00`);
    setTxCategory(
      presetType === 'thu'
        ? INCOME_CATEGORIES[0]
        : presetType === 'chuyen_khoan'
          ? 'Chuyển khoản nội bộ'
          : EXPENSE_CATEGORIES[0],
    );
    setTxSource('');
    setTxPayment(PAYMENT_METHODS[0]);
    setTxAccountId(state.accounts?.[0]?.id ?? '');
    setTxToAccountId(state.accounts?.[1]?.id ?? state.accounts?.[0]?.id ?? '');
    setTxNotes('');
    setTxError(null);
    setTxFormOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTxId(tx.id);
    setTxType(tx.type);
    setTxTitle(tx.title);
    setTxAmount(String(tx.amount));
    setTxDateTime(tx.dateTime.slice(0, 16));
    setTxCategory(tx.category);
    setTxSource(tx.source);
    setTxPayment(tx.paymentMethod);
    setTxAccountId(tx.accountId ?? state.accounts?.[0]?.id ?? '');
    setTxToAccountId(tx.toAccountId ?? state.accounts?.[1]?.id ?? '');
    setTxNotes(tx.notes);
    setTxError(null);
    setTxFormOpen(true);
  };

  const handleTxSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(txAmount);
    if (!txTitle.trim()) {
      setTxError('Vui lòng nhập tên giao dịch.');
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      setTxError('Số tiền phải lớn hơn 0 VNĐ.');
      return;
    }
    if (!txDateTime) {
      setTxError('Vui lòng chọn ngày và giờ giao dịch.');
      return;
    }
    if (txType === 'chuyen_khoan' && (!txAccountId || !txToAccountId || txAccountId === txToAccountId)) {
      setTxError('Vui lòng chọn hai tài khoản khác nhau để chuyển khoản nội bộ.');
      return;
    }

    onSaveTransaction(
      {
        id: editingTxId ?? `tx-${Date.now()}`,
        type: txType,
        title: txTitle.trim(),
        amount: Math.round(num),
        dateTime: txDateTime,
        category: txType === 'chuyen_khoan' ? 'Chuyển khoản nội bộ' : txCategory,
        source: txType === 'chuyen_khoan' ? 'Chuyển nội bộ' : txSource.trim(),
        paymentMethod: txPayment,
        accountId: txAccountId || undefined,
        toAccountId: txType === 'chuyen_khoan' ? txToAccountId : undefined,
        notes: txNotes.trim(),
        isSample: false,
      },
      Boolean(editingTxId),
    );
    setTxFormOpen(false);
  };

  const handleBudgetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const limit = Number(bgLimit);
    if (!Number.isFinite(limit) || limit <= 0) {
      setBgError('Hạn mức ngân sách phải lớn hơn 0 VNĐ.');
      return;
    }
    onSaveBudget(
      {
        id: editingBgId ?? `bg-${Date.now()}`,
        period: bgPeriod,
        category: bgCategory,
        limitAmount: Math.round(limit),
        isSample: false,
      },
      Boolean(editingBgId),
    );
    setBgFormOpen(false);
    setEditingBgId(null);
    setBgLimit('');
  };

  const handleSavingsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(sgTarget);
    const current = Math.max(0, Number(sgCurrent) || 0);
    if (!sgName.trim()) {
      setSgError('Vui lòng nhập tên mục tiêu tiết kiệm.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setSgError('Số tiền mục tiêu phải lớn hơn 0 VNĐ.');
      return;
    }
    onSaveSavingsGoal(
      {
        id: `sg-${Date.now()}`,
        name: sgName.trim(),
        targetAmount: Math.round(target),
        currentAmount: Math.round(current),
        targetDate: sgDate,
        notes: sgNotes.trim(),
        contributions:
          current > 0
            ? [{ id: `sc-${Date.now()}`, amount: Math.round(current), date: todayStr, note: 'Số dư khởi tạo' }]
            : [],
        isSample: false,
      },
      false,
    );
    setSgFormOpen(false);
    setSgName('');
    setSgTarget('');
    setSgCurrent('0');
    setSgNotes('');
  };

  const handleDownloadCSV = () => {
    const csv = exportTransactionsCSV(filteredTransactions);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifemaster-taichinh-${filterMonth || 'tat-ca'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Financial Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Số dư hiện tại</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
            {formatVND(summary.totalBalance)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Thu nhập ({filterMonth || 'tất cả'})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
            {summary.periodIncome > 0 ? `+${formatVND(summary.periodIncome)}` : formatVND(0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chi tiêu ({filterMonth || 'tất cả'})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
            {summary.periodExpense > 0 ? `-${formatVND(summary.periodExpense)}` : formatVND(0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Tiết kiệm trong kỳ</p>
          <p
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              summary.periodSavings >= 0
                ? 'text-teal-700 dark:text-teal-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {formatVND(summary.periodSavings)}
          </p>
        </div>
      </section>

      {/* Sub-navigation & Primary Actions */}
      <div className="flex flex-col gap-3">
        <div className="inline-flex self-start flex-wrap p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
          {[
            { id: 'giao_dich', label: 'Giao dịch Thu & Chi' },
            { id: 'tai_khoan', label: 'Tài khoản & Nợ' },
            { id: 'ngan_sach', label: 'Ngân sách' },
            { id: 'tiet_kiem', label: 'Tiết kiệm' },
            { id: 'thong_ke', label: 'Biểu đồ & Thống kê' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openNewTx('chi')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm khoản chi
          </button>
          <button
            type="button"
            onClick={() => openNewTx('thu')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Ghi nhận thu nhập
          </button>
          <button
            type="button"
            onClick={() => openNewTx('chuyen_khoan')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" /> Chuyển khoản nội bộ
          </button>
          <button
            type="button"
            onClick={() => {
              setScanNotice('');
              setScanOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/50 bg-teal-50/70 dark:bg-teal-950/30 px-3.5 py-2 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100/70 whitespace-nowrap cursor-pointer"
          >
            <ScanLine className="w-3.5 h-3.5" /> Quét hóa đơn (AI)
          </button>
          <button
            type="button"
            onClick={handleDownloadCSV}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Xuất CSV (Excel)
          </button>
        </div>
      </div>

      {/* Receipt Scanner Modal */}
      {scanOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScanLine className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Quét hóa đơn &amp; xác nhận trước khi lưu
                </h3>
              </div>
              <button type="button" onClick={() => setScanOpen(false)} className="rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <input
                ref={receiptInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleReceiptFile(f);
                  if (receiptInputRef.current) receiptInputRef.current.value = '';
                }}
              />
              <button
                type="button"
                disabled={scanBusy}
                onClick={() => receiptInputRef.current?.click()}
                className="w-full rounded-xl border border-dashed border-teal-600/60 bg-teal-50/40 py-4 text-xs font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60 dark:bg-teal-950/20 dark:text-teal-300 cursor-pointer"
              >
                {scanBusy ? 'Đang phân tích ảnh hóa đơn...' : 'Chọn ảnh hóa đơn (PNG, JPG, WEBP — tối đa 10MB)'}
              </button>
            </div>
            {scanNotice && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
                {scanNotice}
              </p>
            )}
            <div className="space-y-2.5 text-xs">
              <input
                value={scanMerchant}
                onChange={(e) => setScanMerchant(e.target.value)}
                placeholder="Tên cửa hàng / Nội dung chi..."
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-800"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  value={scanAmount}
                  onChange={(e) => setScanAmount(e.target.value)}
                  placeholder="Số tiền (VNĐ)"
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  type="date"
                  value={scanDate}
                  onChange={(e) => setScanDate(e.target.value)}
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 font-mono dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <select
                value={scanCategory}
                onChange={(e) => setScanCategory(e.target.value)}
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-2.5 dark:border-slate-700 dark:bg-slate-800"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                value={scanNotes}
                onChange={(e) => setScanNotes(e.target.value)}
                placeholder="Ghi chú thêm..."
                className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScanOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium dark:border-slate-700 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={!scanMerchant.trim() || !(Number(scanAmount) > 0)}
                onClick={() => {
                  onSaveTransaction(
                    {
                      id: `tx-ocr-${Date.now()}`,
                      type: 'chi',
                      title: scanMerchant.trim(),
                      amount: Math.round(Number(scanAmount)),
                      dateTime: `${scanDate}T12:00`,
                      category: scanCategory,
                      source: scanMerchant.trim(),
                      paymentMethod: PAYMENT_METHODS[0],
                      accountId: state.accounts?.[0]?.id,
                      notes: scanNotes.trim(),
                      isSample: false,
                    },
                    false,
                  );
                  setScanOpen(false);
                  setScanMerchant('');
                  setScanAmount('');
                  setScanNotes('');
                }}
                className="rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
              >
                Xác nhận lưu giao dịch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Form */}
      {txFormOpen && (
        <form
          onSubmit={handleTxSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">
              {editingTxId ? 'Chỉnh sửa giao dịch' : 'Ghi nhận giao dịch tài chính'}
            </h3>
            <div className="inline-flex p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
              {(['chi', 'thu', 'chuyen_khoan'] as const).map((tp) => (
                <button
                  key={tp}
                  type="button"
                  onClick={() => {
                    setTxType(tp);
                    setTxCategory(
                      tp === 'thu'
                        ? INCOME_CATEGORIES[0]
                        : tp === 'chuyen_khoan'
                          ? 'Chuyển khoản nội bộ'
                          : EXPENSE_CATEGORIES[0],
                    );
                  }}
                  className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    txType === tp
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  {tp === 'chi' ? 'Chi tiêu' : tp === 'thu' ? 'Thu nhập' : 'Chuyển khoản'}
                </button>
              ))}
            </div>
          </div>
          {txType === 'chuyen_khoan' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Giao dịch chuyển khoản nội bộ chỉ điều chuyển số dư giữa hai tài khoản và không cộng vào tổng thu nhập hay chi tiêu thực tế.
            </p>
          )}

          {txError && <p className="text-sm text-red-600 font-medium">{txError}</p>}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="tx-title" className="block text-xs text-slate-500 mb-1">
                Tên giao dịch / Khoản mục *
              </label>
              <input
                id="tx-title"
                type="text"
                required
                value={txTitle}
                onChange={(e) => setTxTitle(e.target.value)}
                placeholder={txType === 'thu' ? 'Ví dụ: Lương tháng 11' : 'Ví dụ: Cơm trưa'}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div>
              <label htmlFor="tx-amount" className="block text-xs text-slate-500 mb-1">
                Số tiền (VNĐ) *
              </label>
              <input
                id="tx-amount"
                type="number"
                required
                min={1}
                step={1}
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="50000"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="tx-dt" className="block text-xs text-slate-500 mb-1">
                Ngày và giờ *
              </label>
              <input
                id="tx-dt"
                type="datetime-local"
                required
                value={txDateTime}
                onChange={(e) => setTxDateTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            {txType === 'chuyen_khoan' ? (
              <>
                <div>
                  <label htmlFor="tx-acc-from" className="block text-xs text-slate-500 mb-1">
                    Từ tài khoản
                  </label>
                  <select
                    id="tx-acc-from"
                    value={txAccountId}
                    onChange={(e) => setTxAccountId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(state.accounts ?? []).map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="tx-acc-to" className="block text-xs text-slate-500 mb-1">
                    Đến tài khoản
                  </label>
                  <select
                    id="tx-acc-to"
                    value={txToAccountId}
                    onChange={(e) => setTxToAccountId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(state.accounts ?? []).map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label htmlFor="tx-cat" className="block text-xs text-slate-500 mb-1">
                    Danh mục
                  </label>
                  <select
                    id="tx-cat"
                    value={txCategory}
                    onChange={(e) => setTxCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(txType === 'thu' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-acc" className="block text-xs text-slate-500 mb-1">
                    Tài khoản / Ví
                  </label>
                  <select
                    id="tx-acc"
                    value={txAccountId}
                    onChange={(e) => setTxAccountId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(state.accounts ?? []).map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tx-src" className="block text-xs text-slate-500 mb-1">
                    {txType === 'thu' ? 'Nguồn thu' : 'Nơi chi / Đối tượng'}
                  </label>
                  <input
                    id="tx-src"
                    type="text"
                    value={txSource}
                    onChange={(e) => setTxSource(e.target.value)}
                    placeholder={txType === 'thu' ? 'Công ty / Gia đình...' : 'Siêu thị / Quán ăn...'}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </>
            )}

            <div>
              <label htmlFor="tx-pay" className="block text-xs text-slate-500 mb-1">
                Phương thức thanh toán
              </label>
              <select
                id="tx-pay"
                value={txPayment}
                onChange={(e) => setTxPayment(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="tx-note" className="block text-xs text-slate-500 mb-1">
              Ghi chú
            </label>
            <input
              id="tx-note"
              type="text"
              value={txNotes}
              onChange={(e) => setTxNotes(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTxFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
            >
              {editingTxId ? 'Cập nhật giao dịch' : 'Lưu giao dịch'}
            </button>
          </div>
        </form>
      )}

      {/* TAB 1: TRANSACTIONS */}
      {subTab === 'giao_dich' && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <input
              type="month"
              aria-label="Lọc theo tháng"
              value={filterMonth}
              onChange={(e) => setFilterMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
            <select
              aria-label="Lọc loại giao dịch"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as 'all' | TransactionType)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="all">Tất cả giao dịch</option>
              <option value="thu">Chỉ Thu nhập</option>
              <option value="chi">Chỉ Chi tiêu</option>
              <option value="chuyen_khoan">Chuyển khoản nội bộ</option>
            </select>
            <select
              aria-label="Lọc danh mục"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="all">Tất cả danh mục</option>
              {[...INCOME_CATEGORIES, ...EXPENSE_CATEGORIES, 'Chuyển khoản nội bộ'].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="search"
              aria-label="Tìm kiếm giao dịch"
              value={searchTx}
              onChange={(e) => setSearchTx(e.target.value)}
              placeholder="Tìm tên giao dịch, nguồn..."
              className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="overflow-x-auto">
            {filteredTransactions.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500">
                Không có giao dịch nào khớp với bộ lọc hiện tại.
              </div>
            ) : (
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-4 font-medium">Ngày giờ</th>
                    <th className="py-2.5 pr-4 font-medium">Giao dịch</th>
                    <th className="py-2.5 pr-4 font-medium">Danh mục · Tài khoản</th>
                    <th className="py-2.5 pr-4 font-medium text-right">Số tiền</th>
                    <th className="py-2.5 font-medium text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredTransactions.map((tx) => {
                    const fromAcc = tx.accountId ? accountMap.get(tx.accountId)?.name : undefined;
                    const toAcc = tx.toAccountId ? accountMap.get(tx.toAccountId)?.name : undefined;
                    return (
                    <tr key={tx.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 pr-4 font-mono tabular-nums text-xs text-slate-500 whitespace-nowrap">
                        {formatVNDate(tx.dateTime)} · {tx.dateTime.slice(11, 16)}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-medium text-slate-900 dark:text-slate-100">
                          {tx.title}
                        </p>
                        {(tx.source || tx.notes) && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {tx.source}
                            {tx.source && tx.notes ? ' · ' : ''}
                            {tx.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {tx.category}
                        {tx.type === 'chuyen_khoan' && fromAcc && toAcc
                          ? ` · ${fromAcc} → ${toAcc}`
                          : fromAcc
                            ? ` · ${fromAcc}`
                            : ` · ${tx.paymentMethod}`}
                      </td>
                      <td
                        className={`py-3 pr-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          tx.type === 'thu'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : tx.type === 'chuyen_khoan'
                              ? 'text-slate-600 dark:text-slate-300'
                              : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {tx.type === 'thu' ? '+' : tx.type === 'chuyen_khoan' ? '⇄ ' : '-'}
                        {formatVND(tx.amount)}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          aria-label={`Sửa giao dịch ${tx.title}`}
                          onClick={() => openEditTx(tx)}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa giao dịch ${tx.title}`}
                          onClick={() => onDeleteTransaction(tx.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}

      {/* TAB 1B: ACCOUNTS & DEBTS */}
      {subTab === 'tai_khoan' && (
        <div className="space-y-6">
          {/* Accounts Balance Cards */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold">Tài khoản Tiền mặt & Ngân hàng</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {accountBalances.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {acc.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {acc.accountType === 'tien_mat'
                          ? 'Tiền mặt'
                          : acc.accountType === 'ngan_hang'
                            ? 'Tài khoản ngân hàng'
                            : 'Ví điện tử'}
                      </p>
                    </div>
                    {accountBalances.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Xóa tài khoản ${acc.name}`}
                        onClick={() => onDeleteAccount(acc.id)}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatVND(acc.currentBalance)}
                  </p>
                  {acc.notes && <p className="text-xs text-slate-500">{acc.notes}</p>}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!accName.trim()) return;
                onSaveAccount({
                  id: `acc-${Date.now()}`,
                  name: accName.trim(),
                  accountType: accType,
                  initialBalance: Math.max(0, Math.round(Number(accInitial) || 0)),
                  notes: accNotes.trim(),
                  isSample: false,
                });
                setAccName('');
                setAccInitial('0');
                setAccNotes('');
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label htmlFor="acc-name" className="block text-xs text-slate-500 mb-1">
                  Tên tài khoản mới *
                </label>
                <input
                  id="acc-name"
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Ví dụ: Techcombank"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label htmlFor="acc-type" className="block text-xs text-slate-500 mb-1">
                  Loại tài khoản
                </label>
                <select
                  id="acc-type"
                  value={accType}
                  onChange={(e) => setAccType(e.target.value as FinancialAccount['accountType'])}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="ngan_hang">Ngân hàng</option>
                  <option value="tien_mat">Tiền mặt</option>
                  <option value="vi_dien_tu">Ví điện tử</option>
                </select>
              </div>
              <div>
                <label htmlFor="acc-init" className="block text-xs text-slate-500 mb-1">
                  Số dư ban đầu (VNĐ)
                </label>
                <input
                  id="acc-init"
                  type="number"
                  min={0}
                  step={1}
                  value={accInitial}
                  onChange={(e) => setAccInitial(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-teal-700 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
              >
                Thêm tài khoản
              </button>
            </form>
          </section>

          {/* Debts Payable & Receivable */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Khoản nợ phải trả & Khoản được hoàn lại</h3>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-rose-700 dark:text-rose-400">
                  Phải trả còn lại: {formatVND(debtSummary.totalPayableRemaining)}
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Được hoàn lại: {formatVND(debtSummary.totalReceivableRemaining)}
                </span>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(debtAmount);
                if (!debtPerson.trim() || !debtTitle.trim() || !Number.isFinite(amt) || amt <= 0) return;
                onSaveDebt(
                  {
                    id: `debt-${Date.now()}`,
                    debtType,
                    personName: debtPerson.trim(),
                    title: debtTitle.trim(),
                    amount: Math.round(amt),
                    paidAmount: 0,
                    dueDate: debtDueDate,
                    status: 'chua_xong',
                    notes: '',
                    isSample: false,
                  },
                  false,
                );
                setDebtPerson('');
                setDebtTitle('');
                setDebtAmount('');
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
            >
              <div>
                <label htmlFor="debt-type" className="block text-xs text-slate-500 mb-1">
                  Phân loại
                </label>
                <select
                  id="debt-type"
                  value={debtType}
                  onChange={(e) => setDebtType(e.target.value as DebtRecord['debtType'])}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                >
                  <option value="no_phai_tra">Nợ phải trả</option>
                  <option value="can_thu_hoi">Tiền cần thu hồi</option>
                </select>
              </div>
              <div>
                <label htmlFor="debt-person" className="block text-xs text-slate-500 mb-1">
                  Đối tượng *
                </label>
                <input
                  id="debt-person"
                  type="text"
                  required
                  value={debtPerson}
                  onChange={(e) => setDebtPerson(e.target.value)}
                  placeholder="Tên người / Ngân hàng"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label htmlFor="debt-title" className="block text-xs text-slate-500 mb-1">
                  Nội dung *
                </label>
                <input
                  id="debt-title"
                  type="text"
                  required
                  value={debtTitle}
                  onChange={(e) => setDebtTitle(e.target.value)}
                  placeholder="Khoản vay / Ứng tiền..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div>
                <label htmlFor="debt-amt" className="block text-xs text-slate-500 mb-1">
                  Số tiền (VNĐ) *
                </label>
                <input
                  id="debt-amt"
                  type="number"
                  min={1}
                  step={1}
                  required
                  value={debtAmount}
                  onChange={(e) => setDebtAmount(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-teal-700 text-white text-xs font-medium cursor-pointer"
              >
                Ghi khoản nợ
              </button>
            </form>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
              {(state.debts ?? []).length === 0 ? (
                <p className="p-6 text-center text-sm text-slate-500">Không có khoản nợ hay tiền hoàn lại nào.</p>
              ) : (
                (state.debts ?? []).map((d) => {
                  const rem = Math.max(0, d.amount - d.paidAmount);
                  return (
                    <div key={d.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-slate-900 dark:text-slate-100">
                          {d.title} · {d.personName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {d.debtType === 'no_phai_tra' ? 'Nợ phải trả' : 'Được hoàn lại'} · Hạn{' '}
                          <span className="font-mono">{formatVNDate(d.dueDate)}</span> · Đã xử lý{' '}
                          <span className="font-mono">{formatVND(d.paidAmount)}</span> /{' '}
                          <span className="font-mono">{formatVND(d.amount)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono tabular-nums text-sm font-semibold ${
                            d.status === 'da_hoan_tat'
                              ? 'text-slate-400 line-through'
                              : d.debtType === 'no_phai_tra'
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {formatVND(rem)}
                        </span>
                        {d.status !== 'da_hoan_tat' && (
                          <button
                            type="button"
                            onClick={() =>
                              onSaveDebt(
                                { ...d, paidAmount: d.amount, status: 'da_hoan_tat' },
                                true,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" /> Tất toán
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label={`Xóa khoản ${d.title}`}
                          onClick={() => onDeleteDebt(d.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: BUDGETS */}
      {subTab === 'ngan_sach' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">Ngân sách theo ngày / tuần / tháng</h3>
            <button
              type="button"
              onClick={() => {
                setEditingBgId(null);
                setBgPeriod('thang');
                setBgCategory('Ăn uống');
                setBgLimit('');
                setBgError(null);
                setBgFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Thiết lập ngân sách
            </button>
          </div>

          {bgFormOpen && (
            <form
              onSubmit={handleBudgetSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              {bgError && <p className="text-sm text-red-600">{bgError}</p>}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="bg-period" className="block text-xs text-slate-500 mb-1">
                    Chu kỳ
                  </label>
                  <select
                    id="bg-period"
                    value={bgPeriod}
                    onChange={(e) => setBgPeriod(e.target.value as BudgetPeriod)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="ngay">Theo ngày</option>
                    <option value="tuan">Theo tuần</option>
                    <option value="thang">Theo tháng</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="bg-cat" className="block text-xs text-slate-500 mb-1">
                    Danh mục áp dụng
                  </label>
                  <select
                    id="bg-cat"
                    value={bgCategory}
                    onChange={(e) => setBgCategory(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="Tất cả">Tất cả danh mục chi</option>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bg-limit" className="block text-xs text-slate-500 mb-1">
                    Giới hạn chi tiêu (VNĐ)
                  </label>
                  <input
                    id="bg-limit"
                    type="number"
                    min={1000}
                    required
                    value={bgLimit}
                    onChange={(e) => setBgLimit(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBgFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
                >
                  Lưu ngân sách
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {budgetStatuses.length === 0 ? (
              <div className="md:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
                Chưa có ngân sách nào được thiết lập.
              </div>
            ) : (
              budgetStatuses.map((bs) => {
                const barWidth = Math.min(100, bs.percentUsed);
                const barColor =
                  bs.alertLevel === 'vuot_muc'
                    ? 'bg-red-600'
                    : bs.alertLevel === 'nguy_co_cao'
                      ? 'bg-orange-600'
                      : bs.alertLevel === 'canh_bao'
                        ? 'bg-amber-500'
                        : 'bg-teal-700';
                return (
                  <div
                    key={bs.budget.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                          {bs.budget.category}
                        </h4>
                        <p className="text-xs text-slate-500">
                          Chu kỳ:{' '}
                          {bs.budget.period === 'ngay'
                            ? 'Hằng ngày'
                            : bs.budget.period === 'tuan'
                              ? 'Hằng tuần'
                              : 'Hằng tháng'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Điều chỉnh ngân sách ${bs.budget.category}`}
                          onClick={() => {
                            setEditingBgId(bs.budget.id);
                            setBgPeriod(bs.budget.period);
                            setBgCategory(bs.budget.category);
                            setBgLimit(String(bs.budget.limitAmount));
                            setBgFormOpen(true);
                          }}
                          className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Xóa ngân sách ${bs.budget.category}`}
                          onClick={() => onDeleteBudget(bs.budget.id)}
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full rounded-full ${barColor}`} style={{ width: `${barWidth}%` }} />
                    </div>

                    <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                      <span>Đã dùng: {formatVND(bs.spent)}</span>
                      <span>Giới hạn: {formatVND(bs.budget.limitAmount)}</span>
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 dark:border-slate-800">
                      <span
                        className={
                          bs.alertLevel === 'vuot_muc'
                            ? 'text-red-600 font-semibold'
                            : bs.alertLevel === 'an_toan'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-600 font-semibold'
                        }
                      >
                        {bs.alertMessage}
                      </span>
                      <span className="font-mono tabular-nums font-medium">
                        Còn lại: {formatVND(bs.remaining)}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* TAB 3: SAVINGS GOALS */}
      {subTab === 'tiet_kiem' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">Mục tiêu tiết kiệm & Đóng góp</h3>
            <button
              type="button"
              onClick={() => setSgFormOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <PiggyBank className="w-3.5 h-3.5" /> Tạo mục tiêu tiết kiệm
            </button>
          </div>

          {sgFormOpen && (
            <form
              onSubmit={handleSavingsSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              {sgError && <p className="text-sm text-red-600">{sgError}</p>}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="md:col-span-2">
                  <label htmlFor="sg-name" className="block text-xs text-slate-500 mb-1">
                    Tên mục tiêu *
                  </label>
                  <input
                    id="sg-name"
                    type="text"
                    required
                    value={sgName}
                    onChange={(e) => setSgName(e.target.value)}
                    placeholder="Ví dụ: Quỹ mua xe máy"
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="sg-target" className="block text-xs text-slate-500 mb-1">
                    Số tiền mục tiêu (VNĐ) *
                  </label>
                  <input
                    id="sg-target"
                    type="number"
                    min={10000}
                    required
                    value={sgTarget}
                    onChange={(e) => setSgTarget(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="sg-current" className="block text-xs text-slate-500 mb-1">
                    Đã có sẵn (VNĐ)
                  </label>
                  <input
                    id="sg-current"
                    type="number"
                    min={0}
                    value={sgCurrent}
                    onChange={(e) => setSgCurrent(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="sg-date" className="block text-xs text-slate-500 mb-1">
                    Ngày dự kiến đạt mục tiêu
                  </label>
                  <input
                    id="sg-date"
                    type="date"
                    value={sgDate}
                    onChange={(e) => setSgDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="sg-notes" className="block text-xs text-slate-500 mb-1">
                    Ghi chú
                  </label>
                  <input
                    id="sg-notes"
                    type="text"
                    value={sgNotes}
                    onChange={(e) => setSgNotes(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSgFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
                >
                  Tạo mục tiêu
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {state.savingsGoals.map((goal) => {
              const fc = calculateSavingsForecast(goal, todayStr);
              const contribVal = contribAmounts[goal.id] ?? '';
              return (
                <div
                  key={goal.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                        {goal.name}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Đích: {formatVNDate(goal.targetDate)} · Còn {fc.daysLeft} ngày
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Xóa mục tiêu ${goal.name}`}
                      onClick={() => onDeleteSavingsGoal(goal.id)}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="font-mono tabular-nums font-semibold">
                        {formatVND(goal.currentAmount)} / {formatVND(goal.targetAmount)}
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                        {fc.percentComplete}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-teal-700 rounded-full"
                        style={{ width: `${fc.percentComplete}%` }}
                      />
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Dự kiến cần tiết kiệm:{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatVND(fc.dailyNeeded)}/ngày
                    </span>{' '}
                    hoặc{' '}
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {formatVND(fc.monthlyNeeded)}/tháng
                    </span>
                    .
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const amt = Number(contribVal);
                      if (!Number.isFinite(amt) || amt <= 0) return;
                      onAddSavingsContribution(goal.id, Math.round(amt), todayStr, 'Đóng góp thêm');
                      setContribAmounts((prev) => ({ ...prev, [goal.id]: '' }));
                    }}
                    className="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800"
                  >
                    <input
                      type="number"
                      min={1}
                      step={1}
                      aria-label={`Số tiền đóng góp thêm cho ${goal.name}`}
                      value={contribVal}
                      onChange={(e) =>
                        setContribAmounts((prev) => ({ ...prev, [goal.id]: e.target.value }))
                      }
                      placeholder="Nhập số tiền nạp thêm (VNĐ)"
                      className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                    />
                    <button
                      type="submit"
                      className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-teal-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                    >
                      Đóng góp
                    </button>
                  </form>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: CHARTS & ANALYTICS */}
      {subTab === 'thong_ke' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-base font-semibold">Chi tiêu theo danh mục ({filterMonth})</h3>
            <div className="mt-4 h-72 w-full">
              {summary.expenseByCategory.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-slate-500">
                  Chưa có khoản chi trong tháng này.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={summary.expenseByCategory}
                      dataKey="amount"
                      nameKey="category"
                      cx="50%"
                      cy="50%"
                      innerRadius={56}
                      outerRadius={92}
                      paddingAngle={2}
                    >
                      {summary.expenseByCategory.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(val) => formatVND(Number(val ?? 0))} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {summary.expenseByCategory.map((item, idx) => (
                <div key={item.category} className="py-2 flex items-center justify-between">
                  <span className="text-slate-700 dark:text-slate-300">
                    {idx + 1}. {item.category} ({item.percent}%)
                  </span>
                  <span className="font-mono tabular-nums font-semibold">
                    {formatVND(item.amount)}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <div>
              <h3 className="text-base font-semibold">So sánh Thu & Chi 6 tháng</h3>
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={summary.monthlyComparison}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                    <YAxis
                      tickFormatter={(v) => `${Math.round(Number(v) / 1000000)}tr`}
                      tick={{ fontSize: 11 }}
                      width={46}
                    />
                    <Tooltip formatter={(val) => formatVND(Number(val ?? 0))} />
                    <Bar dataKey="thu" name="Thu nhập" fill="#0F766E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="chi" name="Chi tiêu" fill="#E11D48" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Danh mục chi nhiều nhất:</span>
                <span className="font-semibold">
                  {summary.topExpenseCategory
                    ? `${summary.topExpenseCategory.category} (${formatVND(summary.topExpenseCategory.amount)})`
                    : 'Chưa có'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Khoản chi lớn nhất:</span>
                <span className="font-semibold">
                  {summary.largestExpense
                    ? `${summary.largestExpense.title} (${formatVND(summary.largestExpense.amount)})`
                    : 'Chưa có'}
                </span>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
