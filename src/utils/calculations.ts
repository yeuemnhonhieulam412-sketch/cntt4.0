import type {
  Assignment,
  AssignmentStatus,
  Budget,
  DebtRecord,
  FinancialAccount,
  FuturePlan,
  LifeMasterState,
  RoutineActivity,
  SavingsGoal,
  SearchResultItem,
  SmartAlert,
  StudySession,
  TodoItem,
  Transaction,
} from '../types/lifemaster.ts';

export function getVNNow(nowDate: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  isoMinute: string;
  monthStr: string;
  hour: number;
  minute: number;
  dayOfWeek: number;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(nowDate);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  let hourStr = get('hour');
  if (hourStr === '24') hourStr = '00';
  const minuteStr = get('minute');
  const dateStr = `${year}-${month}-${day}`;
  const timeStr = `${hourStr}:${minuteStr}`;
  const localObj = new Date(`${dateStr}T${timeStr}:00`);
  return {
    dateStr,
    timeStr,
    isoMinute: `${dateStr}T${timeStr}`,
    monthStr: `${year}-${month}`,
    hour: Number(hourStr),
    minute: Number(minuteStr),
    dayOfWeek: localObj.getDay(),
  };
}

export function addDays(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function diffDays(fromDate: string, toDate: string): number {
  const a = new Date(`${fromDate.slice(0, 10)}T00:00:00Z`).getTime();
  const b = new Date(`${toDate.slice(0, 10)}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86400000);
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToDurationLabel(minutes: number): string {
  if (minutes <= 0) return '0 phút';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} phút`;
  if (m === 0) return `${h} giờ`;
  return `${h}g ${m}p`;
}

export function formatVND(amount: number): string {
  const rounded = Math.round(amount);
  return `${new Intl.NumberFormat('vi-VN').format(rounded)} ₫`;
}

export function formatVNDate(dateStr: string): string {
  if (!dateStr) return 'Chưa đặt';
  const clean = dateStr.slice(0, 10);
  const [y, m, d] = clean.split('-');
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

export function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 11) return 'Chào buổi sáng';
  if (hour >= 11 && hour < 13) return 'Chào buổi trưa';
  if (hour >= 13 && hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

// ============================================================================
// 1. ROUTINE & SCHEDULE LOGIC
// ============================================================================

export interface TimeOverlap {
  firstId: string;
  secondId: string;
  firstTitle: string;
  secondTitle: string;
  date: string;
  overlapWindow: string;
}

export function detectTimeOverlaps(
  blocks: Array<{ id: string; title: string; date: string; startTime: string; endTime: string }>,
): TimeOverlap[] {
  const byDate = new Map<string, typeof blocks>();
  for (const b of blocks) {
    const arr = byDate.get(b.date) ?? [];
    arr.push(b);
    byDate.set(b.date, arr);
  }
  const overlaps: TimeOverlap[] = [];
  for (const [date, items] of byDate.entries()) {
    const sorted = [...items].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i];
      const aStart = timeToMinutes(a.startTime);
      const aEnd = timeToMinutes(a.endTime);
      if (aEnd <= aStart) continue;
      for (let j = i + 1; j < sorted.length; j++) {
        const b = sorted[j];
        const bStart = timeToMinutes(b.startTime);
        const bEnd = timeToMinutes(b.endTime);
        if (bEnd <= bStart) continue;
        if (bStart < aEnd && aStart < bEnd) {
          const overlapStart = Math.max(aStart, bStart);
          const overlapEnd = Math.min(aEnd, bEnd);
          const fmt = (mins: number) =>
            `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
          overlaps.push({
            firstId: a.id,
            secondId: b.id,
            firstTitle: a.title,
            secondTitle: b.title,
            date,
            overlapWindow: `${fmt(overlapStart)}–${fmt(overlapEnd)}`,
          });
        }
      }
    }
  }
  return overlaps;
}

export interface TimeAllocationSummary {
  totalMinutes: number;
  completedCount: number;
  totalCount: number;
  completionRate: number;
  byCategory: Array<{ category: string; minutes: number }>;
  commentary: string[];
}

export function analyzeTimeAllocation(routines: RoutineActivity[]): TimeAllocationSummary {
  const catMap = new Map<string, number>();
  let totalMinutes = 0;
  let completedCount = 0;

  for (const r of routines) {
    const dur = Math.max(0, timeToMinutes(r.endTime) - timeToMinutes(r.startTime));
    totalMinutes += dur;
    if (r.completed) completedCount += 1;
    catMap.set(r.category, (catMap.get(r.category) ?? 0) + dur);
  }

  const byCategory = Array.from(catMap.entries()).map(([category, minutes]) => ({
    category,
    minutes,
  }));
  const completionRate =
    routines.length > 0 ? Math.round((completedCount / routines.length) * 100) : 0;

  const commentary: string[] = [];
  if (routines.length === 0) {
    commentary.push('Chưa có hoạt động sinh hoạt nào được ghi nhận để phân tích.');
  } else {
    const exerciseMins = catMap.get('the_duc') ?? 0;
    const restMins = (catMap.get('nghi_ngoi') ?? 0) + (catMap.get('di_ngu') ?? 0);
    const workMins = catMap.get('lam_viec') ?? 0;

    if (exerciseMins === 0) {
      commentary.push('Chưa có lịch tập thể dục. Nên bổ sung tối thiểu 30 phút vận động mỗi ngày.');
    } else {
      commentary.push(`Đã dành ${minutesToDurationLabel(exerciseMins)} cho vận động thể chất.`);
    }

    if (workMins > 0 && restMins < workMins * 0.25) {
      commentary.push('Thời gian nghỉ ngơi đang thấp hơn 25% thời lượng làm việc, cần chèn thêm quãng nghỉ ngắn.');
    }

    if (completionRate >= 80) {
      commentary.push(`Tỷ lệ hoàn thành lịch sinh hoạt đạt ${completionRate}%, giữ nhịp độ rất ổn định.`);
    } else if (completionRate >= 50) {
      commentary.push(`Tỷ lệ hoàn thành đạt ${completionRate}%. Nên ưu tiên xử lý các khung giờ mức độ cao trước.`);
    } else {
      commentary.push(`Tỷ lệ hoàn thành mới đạt ${completionRate}%. Hãy chia nhỏ hoạt động hoặc giảm mật độ khung giờ.`);
    }
  }

  return {
    totalMinutes,
    completedCount,
    totalCount: routines.length,
    completionRate,
    byCategory,
    commentary,
  };
}

export function suggestFreeSlots(
  blocks: Array<{ startTime: string; endTime: string }>,
  wakeTime: string,
  sleepTime: string,
  minDurationMinutes = 30,
): Array<{ startTime: string; endTime: string; durationMinutes: number }> {
  const startDay = timeToMinutes(wakeTime);
  const endDay = timeToMinutes(sleepTime);
  if (endDay <= startDay) return [];

  const intervals = blocks
    .map((b) => ({ s: Math.max(startDay, timeToMinutes(b.startTime)), e: Math.min(endDay, timeToMinutes(b.endTime)) }))
    .filter((b) => b.e > b.s)
    .sort((a, b) => a.s - b.s);

  const merged: Array<{ s: number; e: number }> = [];
  for (const iv of intervals) {
    if (merged.length === 0 || iv.s > merged[merged.length - 1].e) {
      merged.push({ ...iv });
    } else {
      merged[merged.length - 1].e = Math.max(merged[merged.length - 1].e, iv.e);
    }
  }

  const slots: Array<{ startTime: string; endTime: string; durationMinutes: number }> = [];
  let cursor = startDay;
  const fmt = (mins: number) =>
    `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;

  for (const m of merged) {
    if (m.s - cursor >= minDurationMinutes) {
      slots.push({
        startTime: fmt(cursor),
        endTime: fmt(m.s),
        durationMinutes: m.s - cursor,
      });
    }
    cursor = Math.max(cursor, m.e);
  }
  if (endDay - cursor >= minDurationMinutes) {
    slots.push({
      startTime: fmt(cursor),
      endTime: fmt(endDay),
      durationMinutes: endDay - cursor,
    });
  }
  return slots;
}

// ============================================================================
// 2. PERSONAL FINANCE LOGIC
// ============================================================================

export interface FinanceSummary {
  totalIncomeAllTime: number;
  totalExpenseAllTime: number;
  totalBalance: number;
  periodIncome: number;
  periodExpense: number;
  periodSavings: number;
  expenseByCategory: Array<{ category: string; amount: number; percent: number }>;
  topExpenseCategory: { category: string; amount: number } | null;
  largestExpense: Transaction | null;
  monthlyComparison: Array<{ month: string; label: string; thu: number; chi: number; tietKiem: number }>;
}

export function calculateFinanceSummary(
  transactions: Transaction[],
  targetMonth: string, // YYYY-MM
): FinanceSummary {
  const seenIds = new Set<string>();
  let totalIncomeAllTime = 0;
  let totalExpenseAllTime = 0;
  let periodIncome = 0;
  let periodExpense = 0;

  const catTotals = new Map<string, number>();
  const monthMap = new Map<string, { thu: number; chi: number }>();
  let largestExpense: Transaction | null = null;

  for (const tx of transactions) {
    // Deduplicate strictly by ID and ignore internal account transfers ('chuyen_khoan')
    if (seenIds.has(tx.id)) continue;
    seenIds.add(tx.id);
    if (tx.type === 'chuyen_khoan') continue;

    const amt = Math.max(0, Number(tx.amount) || 0);
    const txMonth = tx.dateTime.slice(0, 7);

    if (tx.type === 'thu') {
      totalIncomeAllTime += amt;
      if (txMonth === targetMonth) {
        periodIncome += amt;
      }
      const mEntry = monthMap.get(txMonth) ?? { thu: 0, chi: 0 };
      mEntry.thu += amt;
      monthMap.set(txMonth, mEntry);
    } else if (tx.type === 'chi') {
      totalExpenseAllTime += amt;
      if (txMonth === targetMonth) {
        periodExpense += amt;
        catTotals.set(tx.category, (catTotals.get(tx.category) ?? 0) + amt);
        if (!largestExpense || amt > largestExpense.amount) {
          largestExpense = tx;
        }
      }
      const mEntry = monthMap.get(txMonth) ?? { thu: 0, chi: 0 };
      mEntry.chi += amt;
      monthMap.set(txMonth, mEntry);
    }
  }

  const totalBalance = totalIncomeAllTime - totalExpenseAllTime;
  const periodSavings = periodIncome - periodExpense;

  const expenseByCategory = Array.from(catTotals.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      percent: periodExpense > 0 ? Math.round((amount / periodExpense) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  const topExpenseCategory =
    expenseByCategory.length > 0
      ? { category: expenseByCategory[0].category, amount: expenseByCategory[0].amount }
      : null;

  const [ty, tm] = targetMonth.split('-').map(Number);
  const monthlyComparison: FinanceSummary['monthlyComparison'] = [];
  for (let offset = -5; offset <= 0; offset++) {
    const dt = new Date(Date.UTC(ty, tm - 1 + offset, 1));
    const mKey = dt.toISOString().slice(0, 7);
    const mLabel = `T${dt.getUTCMonth() + 1}/${String(dt.getUTCFullYear()).slice(2)}`;
    const entry = monthMap.get(mKey) ?? { thu: 0, chi: 0 };
    monthlyComparison.push({
      month: mKey,
      label: mLabel,
      thu: entry.thu,
      chi: entry.chi,
      tietKiem: entry.thu - entry.chi,
    });
  }

  return {
    totalIncomeAllTime,
    totalExpenseAllTime,
    totalBalance,
    periodIncome,
    periodExpense,
    periodSavings,
    expenseByCategory,
    topExpenseCategory,
    largestExpense,
    monthlyComparison,
  };
}

export function calculateAccountBalances(
  accounts: FinancialAccount[],
  transactions: Transaction[],
): Array<FinancialAccount & { currentBalance: number }> {
  const balances = new Map<string, number>();
  for (const acc of accounts) {
    balances.set(acc.id, Number(acc.initialBalance) || 0);
  }
  const seen = new Set<string>();
  for (const tx of transactions) {
    if (seen.has(tx.id)) continue;
    seen.add(tx.id);
    const amt = Math.max(0, Number(tx.amount) || 0);
    if (tx.type === 'thu' && tx.accountId && balances.has(tx.accountId)) {
      balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) + amt);
    } else if (tx.type === 'chi' && tx.accountId && balances.has(tx.accountId)) {
      balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) - amt);
    } else if (tx.type === 'chuyen_khoan') {
      if (tx.accountId && balances.has(tx.accountId)) {
        balances.set(tx.accountId, (balances.get(tx.accountId) ?? 0) - amt);
      }
      if (tx.toAccountId && balances.has(tx.toAccountId)) {
        balances.set(tx.toAccountId, (balances.get(tx.toAccountId) ?? 0) + amt);
      }
    }
  }
  return accounts.map((acc) => ({
    ...acc,
    currentBalance: balances.get(acc.id) ?? acc.initialBalance,
  }));
}

export function calculateDebtSummary(debts: DebtRecord[]): {
  totalPayableRemaining: number;
  totalReceivableRemaining: number;
} {
  let totalPayableRemaining = 0;
  let totalReceivableRemaining = 0;
  for (const d of debts) {
    if (d.status === 'da_hoan_tat') continue;
    const rem = Math.max(0, (Number(d.amount) || 0) - (Number(d.paidAmount) || 0));
    if (d.debtType === 'no_phai_tra') totalPayableRemaining += rem;
    else totalReceivableRemaining += rem;
  }
  return { totalPayableRemaining, totalReceivableRemaining };
}

export interface BudgetStatus {
  budget: Budget;
  spent: number;
  remaining: number;
  percentUsed: number;
  alertLevel: 'an_toan' | 'canh_bao' | 'nguy_co_cao' | 'vuot_muc';
  alertMessage: string;
}

export function getWeekBounds(dateStr: string): { start: string; end: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  const start = addDays(dateStr, diffToMon);
  const end = addDays(start, 6);
  return { start, end };
}

export function calculateBudgetUsage(
  budgets: Budget[],
  transactions: Transaction[],
  referenceDate: string, // YYYY-MM-DD
): BudgetStatus[] {
  const seenTx = new Set<string>();
  const uniqueExpenses = transactions.filter((t) => {
    if (t.type !== 'chi' || seenTx.has(t.id)) return false;
    seenTx.add(t.id);
    return true;
  });

  const weekBounds = getWeekBounds(referenceDate);
  const monthPrefix = referenceDate.slice(0, 7);

  return budgets.map((budget) => {
    let spent = 0;
    for (const tx of uniqueExpenses) {
      if (budget.category !== 'Tất cả' && tx.category !== budget.category) continue;
      const txDate = tx.dateTime.slice(0, 10);
      if (budget.period === 'ngay' && txDate === referenceDate) {
        spent += tx.amount;
      } else if (
        budget.period === 'tuan' &&
        txDate >= weekBounds.start &&
        txDate <= weekBounds.end
      ) {
        spent += tx.amount;
      } else if (budget.period === 'thang' && txDate.slice(0, 7) === monthPrefix) {
        spent += tx.amount;
      }
    }

    const limit = Math.max(1, budget.limitAmount);
    const remaining = budget.limitAmount - spent;
    const percentUsed = Math.round((spent / limit) * 1000) / 10;

    let alertLevel: BudgetStatus['alertLevel'] = 'an_toan';
    let alertMessage = 'Trong ngưỡng an toàn';
    if (percentUsed >= 100) {
      alertLevel = 'vuot_muc';
      alertMessage = `Đã đạt/vượt 100% ngân sách (${percentUsed}%)`;
    } else if (percentUsed >= 90) {
      alertLevel = 'nguy_co_cao';
      alertMessage = `Cảnh báo cao: đã dùng ${percentUsed}% ngân sách`;
    } else if (percentUsed >= 80) {
      alertLevel = 'canh_bao';
      alertMessage = `Lưu ý: đã dùng ${percentUsed}% ngân sách`;
    }

    return {
      budget,
      spent,
      remaining,
      percentUsed,
      alertLevel,
      alertMessage,
    };
  });
}

export interface SavingsForecast {
  percentComplete: number;
  remainingAmount: number;
  daysLeft: number;
  dailyNeeded: number;
  monthlyNeeded: number;
}

export function calculateSavingsForecast(
  goal: SavingsGoal,
  referenceDate: string,
): SavingsForecast {
  const target = Math.max(1, goal.targetAmount);
  const percentComplete = Math.min(100, Math.round((goal.currentAmount / target) * 1000) / 10);
  const remainingAmount = Math.max(0, goal.targetAmount - goal.currentAmount);
  const daysLeft = Math.max(1, diffDays(referenceDate, goal.targetDate));
  const dailyNeeded = remainingAmount > 0 ? Math.ceil(remainingAmount / daysLeft) : 0;
  const monthsLeft = Math.max(1, daysLeft / 30);
  const monthlyNeeded = remainingAmount > 0 ? Math.ceil(remainingAmount / monthsLeft) : 0;

  return {
    percentComplete,
    remainingAmount,
    daysLeft,
    dailyNeeded,
    monthlyNeeded,
  };
}

export function exportTransactionsCSV(transactions: Transaction[]): string {
  const headers = [
    'Mã giao dịch',
    'Loại',
    'Tên giao dịch',
    'Số tiền (VNĐ)',
    'Ngày giờ',
    'Danh mục',
    'Nguồn / Đối tượng',
    'Phương thức thanh toán',
    'Ghi chú',
  ];
  const escape = (val: string | number) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const rows = transactions.map((tx) =>
    [
      tx.id,
      tx.type === 'thu' ? 'Thu nhập' : tx.type === 'chuyen_khoan' ? 'Chuyển khoản nội bộ' : 'Chi tiêu',
      tx.title,
      tx.amount,
      tx.dateTime.replace('T', ' '),
      tx.category,
      tx.source,
      tx.paymentMethod,
      tx.notes,
    ]
      .map(escape)
      .join(','),
  );
  return '\uFEFF' + [headers.map(escape).join(','), ...rows].join('\n');
}

// ============================================================================
// 3. STUDY & LEARNING LOGIC
// ============================================================================

export function resolveAssignmentStatus(
  assignment: Assignment,
  referenceDateTime: string, // YYYY-MM-DDTHH:mm
): AssignmentStatus {
  if (assignment.status === 'da_hoan_thanh') return 'da_hoan_thanh';
  if (assignment.dueDate && assignment.dueDate < referenceDateTime) {
    return 'qua_han';
  }
  return assignment.status === 'qua_han' ? 'chua_bat_dau' : assignment.status;
}

export interface StudyMetrics {
  dailyHours: number;
  weeklyHours: number;
  monthlyHours: number;
  weeklyGoalHours: number;
  monthlyGoalHours: number;
  weeklyProgressPercent: number;
  monthlyProgressPercent: number;
  assignmentCompletionRate: number;
  completedAssignments: number;
  totalAssignments: number;
  overdueAssignments: number;
  bySubject: Array<{
    subjectId: string;
    subjectName: string;
    completedHours: number;
    plannedHours: number;
    assignmentsDone: number;
    assignmentsTotal: number;
  }>;
}

export function calculateStudyMetrics(
  sessions: StudySession[],
  assignments: Assignment[],
  subjects: Array<{ id: string; name: string }>,
  weeklyGoalHours: number,
  monthlyGoalHours: number,
  referenceDateTime: string,
): StudyMetrics {
  const refDate = referenceDateTime.slice(0, 10);
  const refMonth = refDate.slice(0, 7);
  const { start: weekStart, end: weekEnd } = getWeekBounds(refDate);

  let dailyMins = 0;
  let weeklyMins = 0;
  let monthlyMins = 0;

  const subjectHours = new Map<string, { completed: number; planned: number }>();

  for (const s of sessions) {
    const mins = Math.max(0, timeToMinutes(s.endTime) - timeToMinutes(s.startTime));
    const entry = subjectHours.get(s.subjectId) ?? { completed: 0, planned: 0 };
    entry.planned += mins / 60;
    if (s.completed) {
      entry.completed += mins / 60;
      if (s.date === refDate) dailyMins += mins;
      if (s.date >= weekStart && s.date <= weekEnd) weeklyMins += mins;
      if (s.date.slice(0, 7) === refMonth) monthlyMins += mins;
    }
    subjectHours.set(s.subjectId, entry);
  }

  let completedAssignments = 0;
  let overdueAssignments = 0;
  const subjAssign = new Map<string, { done: number; total: number }>();

  for (const a of assignments) {
    const resolved = resolveAssignmentStatus(a, referenceDateTime);
    const entry = subjAssign.get(a.subjectId) ?? { done: 0, total: 0 };
    entry.total += 1;
    if (resolved === 'da_hoan_thanh') {
      completedAssignments += 1;
      entry.done += 1;
    } else if (resolved === 'qua_han') {
      overdueAssignments += 1;
    }
    subjAssign.set(a.subjectId, entry);
  }

  const dailyHours = Math.round((dailyMins / 60) * 10) / 10;
  const weeklyHours = Math.round((weeklyMins / 60) * 10) / 10;
  const monthlyHours = Math.round((monthlyMins / 60) * 10) / 10;

  const bySubject = subjects.map((subj) => {
    const hrs = subjectHours.get(subj.id) ?? { completed: 0, planned: 0 };
    const ass = subjAssign.get(subj.id) ?? { done: 0, total: 0 };
    return {
      subjectId: subj.id,
      subjectName: subj.name,
      completedHours: Math.round(hrs.completed * 10) / 10,
      plannedHours: Math.round(hrs.planned * 10) / 10,
      assignmentsDone: ass.done,
      assignmentsTotal: ass.total,
    };
  });

  return {
    dailyHours,
    weeklyHours,
    monthlyHours,
    weeklyGoalHours,
    monthlyGoalHours,
    weeklyProgressPercent:
      weeklyGoalHours > 0 ? Math.min(100, Math.round((weeklyHours / weeklyGoalHours) * 100)) : 0,
    monthlyProgressPercent:
      monthlyGoalHours > 0 ? Math.min(100, Math.round((monthlyHours / monthlyGoalHours) * 100)) : 0,
    assignmentCompletionRate:
      assignments.length > 0
        ? Math.round((completedAssignments / assignments.length) * 100)
        : 0,
    completedAssignments,
    totalAssignments: assignments.length,
    overdueAssignments,
    bySubject,
  };
}

// ============================================================================
// 4. TODOS & FUTURE PLANS LOGIC
// ============================================================================

export type TodoBucket =
  | 'hom_nay'
  | 'ngay_mai'
  | 'trong_tuan'
  | 'trong_thang'
  | 'chua_co_han';

export function classifyTodoBucket(todo: TodoItem, referenceDate: string): TodoBucket {
  if (!todo.dueDate) return 'chua_co_han';
  const d = todo.dueDate.slice(0, 10);
  if (d <= referenceDate) return 'hom_nay';
  if (d === addDays(referenceDate, 1)) return 'ngay_mai';
  const { end: weekEnd } = getWeekBounds(referenceDate);
  if (d <= weekEnd) return 'trong_tuan';
  if (d.slice(0, 7) === referenceDate.slice(0, 7)) return 'trong_thang';
  return 'chua_co_han';
}

export function calculatePlanProgress(plan: FuturePlan): number {
  if (plan.status === 'hoan_thanh') return 100;
  if (plan.steps.length === 0) return 0;
  const doneCount = plan.steps.filter((s) => s.done).length;
  return Math.round((doneCount / plan.steps.length) * 100);
}

// ============================================================================
// 5. SMART ALERTS, HABIT INSIGHTS, UNIFIED CALENDAR & GLOBAL SEARCH
// ============================================================================

export function isWithinQuietHours(timeStr: string, start: string, end: string): boolean {
  if (!start || !end || start === end) return false;
  const nowM = timeToMinutes(timeStr);
  const startM = timeToMinutes(start);
  const endM = timeToMinutes(end);
  if (startM < endM) {
    return nowM >= startM && nowM < endM;
  }
  return nowM >= startM || nowM < endM;
}

export function generateSmartAlerts(
  state: LifeMasterState,
  nowInfo: ReturnType<typeof getVNNow>,
): SmartAlert[] {
  const alerts: SmartAlert[] = [];
  const nowMinutes = nowInfo.hour * 60 + nowInfo.minute;
  const perms = state.lumi?.permissions;
  const quiet = perms
    ? isWithinQuietHours(nowInfo.timeStr, perms.quietHoursStart, perms.quietHoursEnd)
    : false;
  if (quiet) return [];

  const allowSchedule = perms ? perms.proactiveScheduleAlerts : true;
  const allowBudget = perms ? perms.proactiveBudgetAlerts : true;
  const allowStudy = perms ? perms.proactiveStudyAlerts : true;

  // 1. Overlap warnings (routine + study today)
  if (allowSchedule) {
    const todayBlocks = [
      ...state.routines
        .filter((r) => r.date === nowInfo.dateStr)
        .map((r) => ({ id: r.id, title: r.title, date: r.date, startTime: r.startTime, endTime: r.endTime })),
      ...state.studySessions
        .filter((s) => s.date === nowInfo.dateStr)
        .map((s) => ({ id: s.id, title: s.title, date: s.date, startTime: s.startTime, endTime: s.endTime })),
    ];
    const overlaps = detectTimeOverlaps(todayBlocks);
    for (const ov of overlaps) {
      alerts.push({
        id: `overlap-${ov.firstId}-${ov.secondId}`,
        severity: 'warning',
        source: 'routine',
        title: 'Phát hiện trùng lịch hôm nay',
        message: `"${ov.firstTitle}" và "${ov.secondTitle}" trùng khung giờ ${ov.overlapWindow}.`,
        targetTab: 'calendar',
        timestamp: nowInfo.isoMinute,
      });
    }

    // 2. Upcoming routine reminders
    for (const r of state.routines) {
      if (r.date !== nowInfo.dateStr || r.completed) continue;
      const startMins = timeToMinutes(r.startTime);
      const diff = startMins - nowMinutes;
      if (diff >= 0 && diff <= Math.max(15, r.remindBeforeMinutes)) {
        alerts.push({
          id: `routine-rem-${r.id}`,
          severity: 'info',
          source: 'routine',
          title: `Sắp tới giờ: ${r.title}`,
          message: `Bắt đầu lúc ${r.startTime} (còn ${diff} phút).`,
          targetTab: 'routine',
          timestamp: `${r.date}T${r.startTime}`,
        });
      }
    }
  }

  // 3. Budget thresholds (80%, 90%, 100%)
  if (allowBudget) {
    const budgetStatuses = calculateBudgetUsage(
      state.budgets,
      state.transactions,
      nowInfo.dateStr,
    );
    for (const bs of budgetStatuses) {
      if (bs.alertLevel !== 'an_toan') {
        alerts.push({
          id: `budget-${bs.budget.id}`,
          severity: bs.alertLevel === 'vuot_muc' ? 'danger' : 'warning',
          source: 'finance',
          title: `Ngân sách "${bs.budget.category}"`,
          message: `${bs.alertMessage}. Đã chi ${formatVND(bs.spent)} / ${formatVND(bs.budget.limitAmount)}.`,
          targetTab: 'finance',
          timestamp: nowInfo.isoMinute,
        });
      }
    }
  }

  // 4. Upcoming & overdue assignments
  if (allowStudy) {
    for (const a of state.assignments) {
      const resolved = resolveAssignmentStatus(a, nowInfo.isoMinute);
      if (resolved === 'da_hoan_thanh') continue;
      const days = diffDays(nowInfo.dateStr, a.dueDate.slice(0, 10));
      if (resolved === 'qua_han') {
        alerts.push({
          id: `assign-overdue-${a.id}`,
          severity: 'danger',
          source: 'study',
          title: `Bài tập quá hạn: ${a.title}`,
          message: `Hạn nộp ${formatVNDate(a.dueDate)} (${a.dueDate.slice(11, 16)}).`,
          targetTab: 'study',
          timestamp: a.dueDate,
        });
      } else if (days <= 2) {
        alerts.push({
          id: `assign-soon-${a.id}`,
          severity: 'warning',
          source: 'study',
          title: `Bài tập sắp đến hạn: ${a.title}`,
          message: `Còn ${days === 0 ? 'hôm nay' : `${days} ngày`} (${formatVNDate(a.dueDate)}).`,
          targetTab: 'study',
          timestamp: a.dueDate,
        });
      }
    }

    // 5. Upcoming exams/tests & study sessions today
    for (const s of state.studySessions) {
      if (s.completed) continue;
      if (s.sessionType === 'kiem_tra' || s.sessionType === 'thi') {
        const days = diffDays(nowInfo.dateStr, s.date);
        if (days >= 0 && days <= 3) {
          alerts.push({
            id: `exam-${s.id}`,
            severity: days === 0 ? 'danger' : 'warning',
            source: 'study',
            title: `${s.sessionType === 'thi' ? 'Lịch thi' : 'Kiểm tra'}: ${s.title}`,
            message: `${formatVNDate(s.date)} lúc ${s.startTime} tại ${s.room || 'chưa rõ phòng'}.`,
            targetTab: 'study',
            timestamp: `${s.date}T${s.startTime}`,
          });
        }
      }
    }
  }

  // 6. Important Todos due today or reminder time reached
  for (const t of state.todos) {
    if (t.status === 'hoan_thanh') continue;
    if (t.dueDate && t.dueDate <= nowInfo.dateStr) {
      alerts.push({
        id: `todo-due-${t.id}`,
        severity: t.dueDate < nowInfo.dateStr ? 'danger' : 'warning',
        source: 'todo',
        title: `Việc cần làm: ${t.title}`,
        message:
          t.dueDate < nowInfo.dateStr
            ? `Quá hạn từ ${formatVNDate(t.dueDate)}.`
            : `Cần hoàn thành trong hôm nay (${formatVNDate(t.dueDate)}).`,
        targetTab: 'todos',
        timestamp: t.dueDate,
      });
    }
  }

  return alerts;
}

export function searchAllModules(
  state: LifeMasterState,
  rawQuery: string,
): SearchResultItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const results: SearchResultItem[] = [];

  for (const r of state.routines) {
    if (
      r.title.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q) ||
      r.notes.toLowerCase().includes(q)
    ) {
      results.push({
        id: `r-${r.id}`,
        module: 'routine',
        moduleLabel: 'Sinh hoạt',
        title: r.title,
        subtitle: `${formatVNDate(r.date)} · ${r.startTime}–${r.endTime}`,
      });
    }
  }

  for (const tx of state.transactions) {
    if (
      tx.title.toLowerCase().includes(q) ||
      tx.category.toLowerCase().includes(q) ||
      tx.source.toLowerCase().includes(q) ||
      tx.notes.toLowerCase().includes(q)
    ) {
      results.push({
        id: `tx-${tx.id}`,
        module: 'finance',
        moduleLabel: 'Chi tiêu',
        title: tx.title,
        subtitle: `${tx.type === 'thu' ? '+' : '-'}${formatVND(tx.amount)} · ${tx.category} · ${formatVNDate(tx.dateTime)}`,
      });
    }
  }

  for (const s of state.subjects) {
    if (
      s.name.toLowerCase().includes(q) ||
      s.code.toLowerCase().includes(q) ||
      s.instructor.toLowerCase().includes(q)
    ) {
      results.push({
        id: `sub-${s.id}`,
        module: 'study',
        moduleLabel: 'Học tập',
        title: `${s.name}${s.code ? ` (${s.code})` : ''}`,
        subtitle: `Giảng viên: ${s.instructor || 'Chưa cập nhật'} · ${s.location}`,
      });
    }
  }

  for (const a of state.assignments) {
    if (a.title.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)) {
      results.push({
        id: `asg-${a.id}`,
        module: 'study',
        moduleLabel: 'Bài tập',
        title: a.title,
        subtitle: `Hạn: ${formatVNDate(a.dueDate)} · ${a.dueDate.slice(11, 16)}`,
      });
    }
  }

  for (const t of state.todos) {
    if (t.title.toLowerCase().includes(q) || t.details.toLowerCase().includes(q)) {
      results.push({
        id: `td-${t.id}`,
        module: 'todos',
        moduleLabel: 'Việc cần làm',
        title: t.title,
        subtitle: t.dueDate ? `Hạn: ${formatVNDate(t.dueDate)}` : 'Chưa có thời hạn',
      });
    }
  }

  for (const n of state.notes) {
    if (
      n.title.toLowerCase().includes(q) ||
      n.content.toLowerCase().includes(q) ||
      n.tags.some((tg) => tg.toLowerCase().includes(q))
    ) {
      results.push({
        id: `nt-${n.id}`,
        module: 'notes',
        moduleLabel: 'Ghi chú',
        title: n.title,
        subtitle: n.tags.length > 0 ? n.tags.join(', ') : 'Ghi chú cá nhân',
      });
    }
  }

  for (const p of state.plans) {
    if (p.title.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)) {
      results.push({
        id: `pl-${p.id}`,
        module: 'plans',
        moduleLabel: 'Kế hoạch',
        title: p.title,
        subtitle: `Tiến độ ${calculatePlanProgress(p)}% · Dự kiến ${formatVNDate(p.targetDate)}`,
      });
    }
  }

  return results.slice(0, 20);
}

export interface UnifiedCalendarEvent {
  id: string;
  layer: 'routine' | 'study' | 'assignment' | 'todo' | 'plan';
  layerLabel: string;
  title: string;
  date: string;
  startTime?: string;
  endTime?: string;
  completed: boolean;
  meta: string;
}

export function buildUnifiedCalendarEvents(
  state: LifeMasterState,
  layers: Record<'routine' | 'study' | 'assignment' | 'todo' | 'plan', boolean>,
): UnifiedCalendarEvent[] {
  const events: UnifiedCalendarEvent[] = [];

  if (layers.routine) {
    for (const r of state.routines) {
      events.push({
        id: `cal-r-${r.id}`,
        layer: 'routine',
        layerLabel: 'Sinh hoạt',
        title: r.title,
        date: r.date,
        startTime: r.startTime,
        endTime: r.endTime,
        completed: r.completed,
        meta: `${r.startTime}–${r.endTime}`,
      });
    }
  }

  if (layers.study) {
    const subjMap = new Map(state.subjects.map((s) => [s.id, s.name]));
    for (const s of state.studySessions) {
      events.push({
        id: `cal-s-${s.id}`,
        layer: 'study',
        layerLabel: 'Lịch học',
        title: s.title,
        date: s.date,
        startTime: s.startTime,
        endTime: s.endTime,
        completed: s.completed,
        meta: `${s.startTime}–${s.endTime} · ${subjMap.get(s.subjectId) ?? 'Học tập'}`,
      });
    }
  }

  if (layers.assignment) {
    for (const a of state.assignments) {
      events.push({
        id: `cal-a-${a.id}`,
        layer: 'assignment',
        layerLabel: 'Hạn nộp bài',
        title: a.title,
        date: a.dueDate.slice(0, 10),
        startTime: a.dueDate.slice(11, 16),
        completed: a.status === 'da_hoan_thanh',
        meta: `Hạn ${a.dueDate.slice(11, 16)}`,
      });
    }
  }

  if (layers.todo) {
    for (const t of state.todos) {
      if (!t.dueDate) continue;
      events.push({
        id: `cal-t-${t.id}`,
        layer: 'todo',
        layerLabel: 'Công việc',
        title: t.title,
        date: t.dueDate.slice(0, 10),
        startTime: t.reminderTime ? t.reminderTime.slice(11, 16) : undefined,
        completed: t.status === 'hoan_thanh',
        meta: t.reminderTime ? `Nhắc ${t.reminderTime.slice(11, 16)}` : 'Trong ngày',
      });
    }
  }

  if (layers.plan) {
    for (const p of state.plans) {
      if (!p.targetDate) continue;
      events.push({
        id: `cal-p-${p.id}`,
        layer: 'plan',
        layerLabel: 'Dự định',
        title: p.title,
        date: p.targetDate.slice(0, 10),
        completed: p.status === 'hoan_thanh',
        meta: `Mục tiêu · ${calculatePlanProgress(p)}%`,
      });
    }
  }

  return events.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.startTime ?? '23:59').localeCompare(b.startTime ?? '23:59');
  });
}

export function buildRealDataSummaryForAssistant(
  state: LifeMasterState,
  nowInfo: ReturnType<typeof getVNNow>,
): {
  summaryText: string;
  suggestions: string[];
  freeSlotsToday: Array<{ startTime: string; endTime: string; durationMinutes: number }>;
} {
  const finance = calculateFinanceSummary(state.transactions, nowInfo.monthStr);
  const study = calculateStudyMetrics(
    state.studySessions,
    state.assignments,
    state.subjects,
    state.profile.weeklyStudyGoalHours,
    state.profile.monthlyStudyGoalHours,
    nowInfo.isoMinute,
  );
  const todayRoutines = state.routines.filter((r) => r.date === nowInfo.dateStr);
  const todayStudy = state.studySessions.filter((s) => s.date === nowInfo.dateStr);
  const todayTodos = state.todos.filter(
    (t) => t.status !== 'hoan_thanh' && (!t.dueDate || t.dueDate <= nowInfo.dateStr),
  );
  const budgetStatuses = calculateBudgetUsage(
    state.budgets,
    state.transactions,
    nowInfo.dateStr,
  );

  const todayBlocks = [
    ...todayRoutines.map((r) => ({ id: r.id, title: r.title, date: r.date, startTime: r.startTime, endTime: r.endTime })),
    ...todayStudy.map((s) => ({ id: s.id, title: s.title, date: s.date, startTime: s.startTime, endTime: s.endTime })),
  ];
  const overlaps = detectTimeOverlaps(todayBlocks);
  const freeSlotsToday = suggestFreeSlots(
    todayBlocks,
    state.profile.wakeTime,
    state.profile.sleepTime,
    45,
  );

  const suggestions: string[] = [];
  if (overlaps.length > 0) {
    suggestions.push(
      `Có ${overlaps.length} cặp lịch bị trùng hôm nay (${overlaps.map((o) => o.overlapWindow).join(', ')}). Hãy điều chỉnh khung giờ.`,
    );
  }
  const highBudgets = budgetStatuses.filter((b) => b.alertLevel !== 'an_toan');
  if (highBudgets.length > 0) {
    suggestions.push(
      `Ngân sách đang chạm ngưỡng cao ở: ${highBudgets.map((b) => `${b.budget.category} (${b.percentUsed}%)`).join(', ')}.`,
    );
  }
  if (finance.topExpenseCategory) {
    suggestions.push(
      `Danh mục chi nhiều nhất tháng này là "${finance.topExpenseCategory.category}" với ${formatVND(finance.topExpenseCategory.amount)}.`,
    );
  }
  if (study.overdueAssignments > 0) {
    suggestions.push(`Hiện có ${study.overdueAssignments} bài tập quá hạn cần ưu tiên xử lý ngay.`);
  }
  if (freeSlotsToday.length > 0) {
    const slot = freeSlotsToday[0];
    suggestions.push(
      `Khung giờ trống khả dụng hôm nay: ${slot.startTime}–${slot.endTime} (${minutesToDurationLabel(slot.durationMinutes)}), phù hợp để tự học hoặc hoàn thành ${todayTodos.length} việc cần làm.`,
    );
  }

  const summaryText = [
    `Ngày hiện tại (Asia/Ho_Chi_Minh): ${formatVNDate(nowInfo.dateStr)} ${nowInfo.timeStr}.`,
    `Tài chính: Số dư hiện tại ${formatVND(finance.totalBalance)}. Thu nhập tháng ${nowInfo.monthStr}: ${formatVND(finance.periodIncome)}, Chi tiêu tháng: ${formatVND(finance.periodExpense)}, Tiết kiệm trong tháng: ${formatVND(finance.periodSavings)}.`,
    `Sinh hoạt hôm nay: ${todayRoutines.length} hoạt động (${todayRoutines.filter((r) => r.completed).length} đã xong).`,
    `Học tập: ${todayStudy.length} buổi học hôm nay. Tuần này đã học ${study.weeklyHours}/${study.weeklyGoalHours} giờ. Bài tập hoàn thành ${study.completedAssignments}/${study.totalAssignments}, quá hạn ${study.overdueAssignments}.`,
    `Công việc cần làm chưa xong đến hạn hôm nay: ${todayTodos.length}.`,
    `Kế hoạch tương lai đang theo dõi: ${state.plans.length}.`,
  ].join('\n');

  return {
    summaryText,
    suggestions,
    freeSlotsToday,
  };
}
