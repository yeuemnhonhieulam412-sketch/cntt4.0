import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeTimeAllocation,
  buildUnifiedCalendarEvents,
  calculateAccountBalances,
  calculateBudgetUsage,
  calculateDebtSummary,
  calculateFinanceSummary,
  calculatePlanProgress,
  calculateSavingsForecast,
  calculateStudyMetrics,
  classifyTodoBucket,
  detectTimeOverlaps,
  exportTransactionsCSV,
  isWithinQuietHours,
  resolveAssignmentStatus,
  searchAllModules,
  suggestFreeSlots,
} from './calculations';
import { createInitialSeedState } from './seedData';

test('calculateFinanceSummary computes exact balance, ignores duplicate IDs and internal transfers (chuyen_khoan)', () => {
  const txs = [
    {
      id: '1',
      type: 'thu' as const,
      title: 'Lương',
      amount: 10000000,
      dateTime: '2026-11-05T09:00',
      category: 'Lương',
      source: 'Công ty',
      paymentMethod: 'Chuyển khoản',
      accountId: 'acc-bank',
      notes: '',
    },
    {
      id: '1', // Duplicate ID should never be double counted
      type: 'thu' as const,
      title: 'Lương',
      amount: 10000000,
      dateTime: '2026-11-05T09:00',
      category: 'Lương',
      source: 'Công ty',
      paymentMethod: 'Chuyển khoản',
      accountId: 'acc-bank',
      notes: '',
    },
    {
      id: 'tx-xfer',
      type: 'chuyen_khoan' as const,
      title: 'Rút tiền sang ví',
      amount: 2000000,
      dateTime: '2026-11-05T11:00',
      category: 'Chuyển khoản nội bộ',
      source: 'Nội bộ',
      paymentMethod: 'Chuyển khoản',
      accountId: 'acc-bank',
      toAccountId: 'acc-cash',
      notes: '',
    },
    {
      id: '2',
      type: 'chi' as const,
      title: 'Thuê nhà',
      amount: 3500000,
      dateTime: '2026-11-06T10:00',
      category: 'Tiền thuê nhà',
      source: 'Chủ nhà',
      paymentMethod: 'Chuyển khoản',
      accountId: 'acc-bank',
      notes: '',
    },
    {
      id: '3',
      type: 'chi' as const,
      title: 'Tháng trước',
      amount: 1000000,
      dateTime: '2026-10-20T10:00',
      category: 'Ăn uống',
      source: 'Quán ăn',
      paymentMethod: 'Tiền mặt',
      accountId: 'acc-cash',
      notes: '',
    },
  ];

  const summary = calculateFinanceSummary(txs, '2026-11');
  assert.equal(summary.totalIncomeAllTime, 10000000);
  assert.equal(summary.totalExpenseAllTime, 4500000);
  assert.equal(summary.totalBalance, 5500000);
  assert.equal(summary.periodIncome, 10000000);
  assert.equal(summary.periodExpense, 3500000);
  assert.equal(summary.periodSavings, 6500000);
  assert.equal(summary.topExpenseCategory?.category, 'Tiền thuê nhà');

  const accounts = [
    { id: 'acc-bank', name: 'Ngân hàng', accountType: 'ngan_hang' as const, initialBalance: 0, notes: '' },
    { id: 'acc-cash', name: 'Tiền mặt', accountType: 'tien_mat' as const, initialBalance: 0, notes: '' },
  ];
  const accBalances = calculateAccountBalances(accounts, txs);
  assert.equal(accBalances[0].currentBalance, 10000000 - 2000000 - 3500000); // 4,500,000
  assert.equal(accBalances[1].currentBalance, 2000000 - 1000000); // 1,000,000

  const debtSum = calculateDebtSummary([
    {
      id: 'd1',
      debtType: 'no_phai_tra',
      personName: 'A',
      title: 'Nợ A',
      amount: 1500000,
      paidAmount: 500000,
      dueDate: '2026-11-25',
      status: 'chua_xong',
      notes: '',
    },
    {
      id: 'd2',
      debtType: 'can_thu_hoi',
      personName: 'B',
      title: 'Cho B vay',
      amount: 600000,
      paidAmount: 0,
      dueDate: '2026-11-21',
      status: 'chua_xong',
      notes: '',
    },
  ]);
  assert.equal(debtSum.totalPayableRemaining, 1000000);
  assert.equal(debtSum.totalReceivableRemaining, 600000);
  assert.equal(isWithinQuietHours('23:00', '22:30', '06:30'), true);
  assert.equal(isWithinQuietHours('14:00', '22:30', '06:30'), false);
});

test('calculateBudgetUsage triggers 80%, 90%, and 100% alert thresholds accurately', () => {
  const budgets = [
    { id: 'b1', period: 'thang' as const, category: 'Ăn uống', limitAmount: 1000000 },
    { id: 'b2', period: 'thang' as const, category: 'Đi lại', limitAmount: 1000000 },
    { id: 'b3', period: 'ngay' as const, category: 'Tất cả', limitAmount: 200000 },
  ];
  const txs = [
    {
      id: 't1',
      type: 'chi' as const,
      title: 'Ăn',
      amount: 850000,
      dateTime: '2026-11-18T12:00',
      category: 'Ăn uống',
      source: '',
      paymentMethod: 'Tiền mặt',
      notes: '',
    },
    {
      id: 't2',
      type: 'chi' as const,
      title: 'Grab',
      amount: 920000,
      dateTime: '2026-11-10T08:00',
      category: 'Đi lại',
      source: '',
      paymentMethod: 'Ví điện tử',
      notes: '',
    },
  ];

  const res = calculateBudgetUsage(budgets, txs, '2026-11-18');
  assert.equal(res[0].alertLevel, 'canh_bao'); // 85%
  assert.equal(res[1].alertLevel, 'nguy_co_cao'); // 92%
  assert.equal(res[2].alertLevel, 'vuot_muc'); // 850k / 200k on 2026-11-18
});

test('detectTimeOverlaps and suggestFreeSlots find real overlaps and open time gaps', () => {
  const blocks = [
    { id: 'a', title: 'Họp sáng', date: '2026-11-19', startTime: '08:00', endTime: '09:30' },
    { id: 'b', title: 'Học nhóm', date: '2026-11-19', startTime: '09:00', endTime: '10:30' },
    { id: 'c', title: 'Ăn trưa', date: '2026-11-19', startTime: '12:00', endTime: '13:00' },
  ];

  const overlaps = detectTimeOverlaps(blocks);
  assert.equal(overlaps.length, 1);
  assert.equal(overlaps[0].overlapWindow, '09:00–09:30');

  const free = suggestFreeSlots(blocks, '06:30', '22:00', 45);
  assert.equal(free[0].startTime, '06:30');
  assert.equal(free[0].endTime, '08:00');
  assert.equal(free[1].startTime, '10:30');
  assert.equal(free[1].endTime, '12:00');
});

test('resolveAssignmentStatus and calculateStudyMetrics track overdue and hours correctly', () => {
  const asg = {
    id: 'a1',
    title: 'Bài tập 1',
    subjectId: 's1',
    description: '',
    assignedDate: '2026-11-10',
    dueDate: '2026-11-15T23:59',
    priority: 'cao' as const,
    status: 'dang_thuc_hien' as const,
    referenceLink: '',
    notes: '',
  };
  assert.equal(resolveAssignmentStatus(asg, '2026-11-19T10:00'), 'qua_han');

  const metrics = calculateStudyMetrics(
    [
      {
        id: 'ss1',
        subjectId: 's1',
        title: 'Học chiều',
        sessionType: 'tu_hoc',
        date: '2026-11-19',
        startTime: '14:00',
        endTime: '16:00',
        room: 'Nhà',
        completed: true,
        remindBeforeMinutes: 15,
        notes: '',
      },
    ],
    [asg],
    [{ id: 's1', name: 'Toán' }],
    10,
    40,
    '2026-11-19T10:00',
  );
  assert.equal(metrics.dailyHours, 2);
  assert.equal(metrics.weeklyHours, 2);
  assert.equal(metrics.overdueAssignments, 1);
});

test('classifyTodoBucket, calculatePlanProgress, savingsForecast, and CSV export work cleanly', () => {
  assert.equal(
    classifyTodoBucket(
      {
        id: 't1',
        title: 'Việc',
        details: '',
        createdAt: '2026-11-18T08:00',
        dueDate: '2026-11-19',
        reminderTime: '',
        repeat: 'khong',
        importance: 'cao',
        status: 'chua_xong',
        notes: '',
      },
      '2026-11-18',
    ),
    'ngay_mai',
  );

  assert.equal(
    calculatePlanProgress({
      id: 'p1',
      title: 'Kế hoạch',
      category: 'hoc_tap',
      description: '',
      startDate: '2026-11-01',
      targetDate: '2026-12-01',
      steps: [
        { id: '1', title: 'Bước 1', done: true },
        { id: '2', title: 'Bước 2', done: false },
      ],
      priority: 'cao',
      status: 'dang_thuc_hien',
    }),
    50,
  );

  const forecast = calculateSavingsForecast(
    {
      id: 'sg',
      name: 'Mua xe',
      targetAmount: 10000000,
      currentAmount: 4000000,
      targetDate: '2026-11-28',
      notes: '',
      contributions: [],
    },
    '2026-11-18',
  );
  assert.equal(forecast.percentComplete, 40);
  assert.equal(forecast.remainingAmount, 6000000);
  assert.equal(forecast.dailyNeeded, 600000);

  const seed = createInitialSeedState(new Date('2026-11-18T10:00:00+07:00'));
  const csv = exportTransactionsCSV(seed.transactions);
  assert.ok(csv.startsWith('\uFEFFMã giao dịch,Loại'));
  assert.ok(searchAllModules(seed, 'IELTS').length > 0);
  assert.ok(
    buildUnifiedCalendarEvents(seed, {
      routine: true,
      study: true,
      assignment: true,
      todo: true,
      plan: true,
    }).length > 0,
  );
  assert.ok(analyzeTimeAllocation(seed.routines).totalMinutes > 0);
});
