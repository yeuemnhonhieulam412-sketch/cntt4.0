import type {
  AutomationRule,
  FlashcardItem,
  HabitItem,
  LifeMasterState,
  NavTab,
  ReportTemplate,
  StudioReport,
  WorkspaceDocument,
} from '../types/lifemaster.ts';
import {
  addDays,
  calculateFinanceSummary,
  calculateStudyMetrics,
  formatVND,
  getVNNow,
} from './calculations.ts';
import { getProjectProgress } from './workspaceLogic.ts';

// ============================================================================
// 1. HABIT TRACKER (Streak & Weekly Completion)
// ============================================================================

export function calculateHabitStreak(completedDates: string[], todayStr: string): number {
  const set = new Set(completedDates);
  let cursor = set.has(todayStr) ? todayStr : addDays(todayStr, -1);
  let streak = 0;
  while (set.has(cursor) && streak < 3650) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

export function getHabitLast7Days(completedDates: string[], todayStr: string): Array<{ date: string; done: boolean }> {
  const set = new Set(completedDates);
  const days: Array<{ date: string; done: boolean }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = addDays(todayStr, -i);
    days.push({ date: d, done: set.has(d) });
  }
  return days;
}

export function getHabitWeeklyRate(habit: HabitItem, todayStr: string): number {
  const last7 = getHabitLast7Days(habit.completedDates, todayStr).filter((x) => x.done).length;
  const target = Math.max(1, habit.targetPerWeek || 7);
  return Math.min(100, Math.round((last7 / target) * 100));
}

// ============================================================================
// 2. SPACED REPETITION (SM-2 FLASHCARD ENGINE)
// ============================================================================

export function reviewFlashcardSM2(
  card: FlashcardItem,
  quality: 1 | 3 | 4 | 5, // 1=Quên, 3=Khó, 4=Tốt, 5=Rất dễ
  todayStr: string,
): FlashcardItem {
  let { repetitions, intervalDays, easeFactor } = card;
  if (quality < 3) {
    repetitions = 0;
    intervalDays = 1;
  } else {
    if (repetitions === 0) intervalDays = 1;
    else if (repetitions === 1) intervalDays = 6;
    else intervalDays = Math.round(intervalDays * easeFactor);
    repetitions += 1;
  }
  const nextEase = Math.max(
    1.3,
    Number((easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))).toFixed(2)),
  );
  return {
    ...card,
    repetitions,
    intervalDays,
    easeFactor: nextEase,
    nextReviewDate: addDays(todayStr, intervalDays),
  };
}

export function getDueFlashcards(cards: FlashcardItem[], todayStr: string): FlashcardItem[] {
  return cards.filter((c) => !c.nextReviewDate || c.nextReviewDate <= todayStr);
}

// ============================================================================
// 3. ANALYTICS & INSIGHTS (Real Facts vs Inference vs Forecast)
// ============================================================================

export interface InsightEntry {
  kind: 'thuc_te' | 'suy_luan' | 'du_bao';
  category: 'tai_chinh' | 'hoc_tap' | 'nang_suat' | 'sinh_hoat';
  title: string;
  detail: string;
}

export interface EcosystemAnalyticsSummary {
  life: {
    routineRateToday: number;
    routineDoneToday: number;
    routineTotalToday: number;
    avgHabitRate: number;
    activeHabits: number;
  };
  finance: {
    incomeMonth: number;
    expenseMonth: number;
    netSavingsMonth: number;
    savingsRatePercent: number;
    topCategories: Array<{ category: string; amount: number; percent: number }>;
    monthlyTrend: Array<{ label: string; thu: number; chi: number; tietKiem: number }>;
  };
  productivity: {
    projectsTotal: number;
    projectsCompleted: number;
    avgProjectProgress: number;
    todosCompleted: number;
    todosOpen: number;
    todosOverdue: number;
    studyHoursWeek: number;
    pomodoroMinutesTotal: number;
  };
  insights: InsightEntry[];
}

export function computeEcosystemAnalytics(
  state: LifeMasterState,
  nowInfo: ReturnType<typeof getVNNow> = getVNNow(),
): EcosystemAnalyticsSummary {
  const fin = calculateFinanceSummary(state.transactions, nowInfo.monthStr);
  const study = calculateStudyMetrics(
    state.studySessions,
    state.assignments,
    state.subjects,
    state.profile.weeklyStudyGoalHours,
    state.profile.monthlyStudyGoalHours,
    nowInfo.isoMinute,
  );
  const todayRoutines = state.routines.filter((r) => r.date === nowInfo.dateStr);
  const routineDone = todayRoutines.filter((r) => r.completed).length;
  const routineRate = todayRoutines.length > 0 ? Math.round((routineDone / todayRoutines.length) * 100) : 0;

  const habits = state.habits ?? [];
  const avgHabitRate = habits.length > 0
    ? Math.round(habits.reduce((s, h) => s + getHabitWeeklyRate(h, nowInfo.dateStr), 0) / habits.length)
    : 0;

  const projects = state.projects ?? [];
  const projectsCompleted = projects.filter((p) => p.status === 'hoan_thanh').length;
  const avgProjectProgress = projects.length > 0
    ? Math.round(projects.reduce((s, p) => s + getProjectProgress(p, state.todos).percent, 0) / projects.length)
    : 0;

  const todosCompleted = state.todos.filter((t) => t.status === 'hoan_thanh').length;
  const todosOpen = state.todos.filter((t) => t.status !== 'hoan_thanh').length;
  const todosOverdue = state.todos.filter((t) => t.status !== 'hoan_thanh' && t.dueDate && t.dueDate < nowInfo.dateStr).length;

  const pomodoroMinutesTotal = (state.pomodoroSessions ?? []).reduce((s, p) => s + (p.durationMinutes || 0), 0);

  const savingsRatePercent = fin.periodIncome > 0
    ? Math.round(((fin.periodIncome - fin.periodExpense) / fin.periodIncome) * 100)
    : 0;

  const insights: InsightEntry[] = [];

  if (fin.periodIncome > 0 || fin.periodExpense > 0) {
    insights.push({
      kind: 'thuc_te',
      category: 'tai_chinh',
      title: `Dòng tiền tháng ${nowInfo.monthStr}`,
      detail: `Thu ${formatVND(fin.periodIncome)}, chi ${formatVND(fin.periodExpense)}, tiết kiệm ròng ${formatVND(fin.periodSavings)} (${savingsRatePercent}% thu nhập).`,
    });
    if (fin.topExpenseCategory) {
      insights.push({
        kind: 'suy_luan',
        category: 'tai_chinh',
        title: `Danh mục chi lớn nhất: ${fin.topExpenseCategory.category}`,
        detail: `Chiếm ${formatVND(fin.topExpenseCategory.amount)}. Nên rà soát các khoản phát sinh không thiết yếu nếu muốn nâng tỷ lệ tích lũy.`,
      });
    }
    const dayOfMonth = Math.max(1, Number(nowInfo.dateStr.slice(8, 10)));
    const projectedExpense = Math.round((fin.periodExpense / dayOfMonth) * 30);
    insights.push({
      kind: 'du_bao',
      category: 'tai_chinh',
      title: 'Ước tính chi tiêu cuối tháng',
      detail: `Nếu giữ nguyên tốc độ hiện tại (${dayOfMonth} ngày đầu tháng), tổng chi dự kiến đạt khoảng ${formatVND(projectedExpense)}.`,
    });
  }

  if (todosOverdue > 0) {
    insights.push({
      kind: 'thuc_te',
      category: 'nang_suat',
      title: `Có ${todosOverdue} công việc quá hạn`,
      detail: 'Cần ưu tiên xử lý hoặc dời hạn các tác vụ trễ để giữ tiến độ dự án ổn định.',
    });
  }

  if (study.weeklyHours < state.profile.weeklyStudyGoalHours && state.subjects.length > 0) {
    const missing = Math.max(0, state.profile.weeklyStudyGoalHours - study.weeklyHours);
    insights.push({
      kind: 'suy_luan',
      category: 'hoc_tap',
      title: `Còn thiếu ${missing.toFixed(1)} giờ học tuần này`,
      detail: `Mục tiêu tuần là ${state.profile.weeklyStudyGoalHours} giờ. Có thể bổ sung 1–2 phiên Pomodoro mỗi tối để đạt đích.`,
    });
  }

  if (routineRate >= 80 && todayRoutines.length > 0) {
    insights.push({
      kind: 'thuc_te',
      category: 'sinh_hoat',
      title: 'Nhịp sinh hoạt hôm nay rất tích cực',
      detail: `Bạn đã hoàn thành ${routineDone}/${todayRoutines.length} hoạt động (${routineRate}%).`,
    });
  }

  return {
    life: {
      routineRateToday: routineRate,
      routineDoneToday: routineDone,
      routineTotalToday: todayRoutines.length,
      avgHabitRate,
      activeHabits: habits.length,
    },
    finance: {
      incomeMonth: fin.periodIncome,
      expenseMonth: fin.periodExpense,
      netSavingsMonth: fin.periodSavings,
      savingsRatePercent,
      topCategories: fin.expenseByCategory.slice(0, 6),
      monthlyTrend: fin.monthlyComparison.map((m) => ({
        label: m.label,
        thu: m.thu,
        chi: m.chi,
        tietKiem: m.tietKiem,
      })),
    },
    productivity: {
      projectsTotal: projects.length,
      projectsCompleted,
      avgProjectProgress,
      todosCompleted,
      todosOpen,
      todosOverdue,
      studyHoursWeek: study.weeklyHours,
      pomodoroMinutesTotal,
    },
    insights,
  };
}

// ============================================================================
// 4. REPORT STUDIO PRO — 8 PROFESSIONAL TEMPLATES
// ============================================================================

export function getBuiltInReportTemplates(): ReportTemplate[] {
  return [
    {
      id: 'tpl-hoc-tap',
      name: 'Báo cáo học tập',
      reportType: 'hoc_tap',
      description: 'Tổng hợp giờ học, điểm số, tiến độ bài tập và kế hoạch ôn tập.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Báo cáo Học tập',
      footerText: 'Tài liệu học tập cá nhân',
      sections: [
        { id: 't1', title: 'Tổng quan tiến độ học tập', sectionType: 'text', content: 'Ghi nhận thời lượng tự học, lịch kiểm tra và mức độ hoàn thành mục tiêu tuần.' },
        { id: 't2', title: 'Điểm mạnh & kiến thức cần củng cố', sectionType: 'bullets', content: '', bullets: ['Môn có kết quả cao nhất:', 'Nội dung cần ôn tập lại trước kỳ thi:'] },
        { id: 't3', title: 'Kế hoạch hành động tuần tới', sectionType: 'numbered', content: '', bullets: ['Phân bổ phiên Pomodoro cố định.', 'Ôn tập Flashcards đến hạn mỗi ngày.'] },
      ],
    },
    {
      id: 'tpl-tai-chinh',
      name: 'Báo cáo tài chính cá nhân',
      reportType: 'tai_chinh',
      description: 'Phân tích thu nhập, chi tiêu, ngân sách, tiết kiệm và dự báo cuối tháng.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Báo cáo Tài chính Cá nhân',
      footerText: 'Đơn vị tiền tệ: VNĐ • Bảo mật cá nhân',
      sections: [
        { id: 'f1', title: 'Tình hình thu chi & dòng tiền ròng', sectionType: 'text', content: 'Đối chiếu thực tế thu nhập, chi tiêu và tỷ lệ tiết kiệm.' },
        { id: 'f2', title: 'Cơ cấu chi tiêu theo danh mục', sectionType: 'table', content: '', tableHeaders: ['Danh mục', 'Số tiền (VNĐ)', 'Tỷ trọng'], tableRows: [['Ăn uống', '—', '—'], ['Học tập', '—', '—'], ['Sinh hoạt', '—', '—']] },
        { id: 'f3', title: 'Đề xuất tối ưu ngân sách', sectionType: 'bullets', content: '', bullets: ['Cắt giảm khoản phát sinh không cần thiết.', 'Duy trì trích quỹ dự phòng đều đặn.'] },
      ],
    },
    {
      id: 'tpl-du-an',
      name: 'Báo cáo dự án',
      reportType: 'du_an',
      description: 'Theo dõi milestone, công việc liên kết, rủi ro và kế hoạch giai đoạn tiếp theo.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Project Report Studio',
      footerText: 'Báo cáo tiến độ dự án',
      sections: [
        { id: 'p1', title: 'Tóm tắt trạng thái dự án', sectionType: 'text', content: 'Phạm vi công việc, mốc hoàn thành và mức độ đạt KPI.' },
        { id: 'p2', title: 'Bảng công việc trọng tâm', sectionType: 'table', content: '', tableHeaders: ['Đầu việc', 'Trạng thái', 'Ưu tiên', 'Hạn chót'], tableRows: [['—', '—', '—', '—']] },
        { id: 'p3', title: 'Rủi ro & giải pháp', sectionType: 'bullets', content: '', bullets: ['Rủi ro tiến độ và biện pháp xử lý.'] },
      ],
    },
    {
      id: 'tpl-tuan',
      name: 'Báo cáo tuần',
      reportType: 'tuan',
      description: 'Đánh giá nhanh kết quả làm việc, học tập và sinh hoạt trong 7 ngày.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Báo cáo Tuần',
      footerText: 'Weekly Review • Asia/Ho_Chi_Minh',
      sections: [
        { id: 'w1', title: 'Thành tựu nổi bật trong tuần', sectionType: 'bullets', content: '', bullets: ['Hoàn thành:', 'Điểm sáng:'] },
        { id: 'w2', title: 'Công việc tồn đọng cần chuyển sang tuần sau', sectionType: 'text', content: '' },
      ],
    },
    {
      id: 'tpl-thang',
      name: 'Báo cáo tháng',
      reportType: 'thang',
      description: 'Tổng kết toàn diện 4 trụ cột: Sinh hoạt, Tài chính, Học tập và Công việc.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Báo cáo Tháng',
      footerText: 'Monthly Executive Review',
      sections: [
        { id: 'm1', title: 'Tóm tắt điều hành tháng', sectionType: 'text', content: '' },
        { id: 'm2', title: 'Kết quả chính theo mục tiêu', sectionType: 'table', content: '', tableHeaders: ['Lĩnh vực', 'Mục tiêu', 'Thực tế', 'Đánh giá'], tableRows: [['Tài chính', '—', '—', '—'], ['Học tập', '—', '—', '—'], ['Dự án', '—', '—', '—']] },
      ],
    },
    {
      id: 'tpl-nam',
      name: 'Báo cáo năm',
      reportType: 'nam',
      description: 'Nhìn lại bức tranh tăng trưởng cá nhân và đặt định hướng năm tiếp theo.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Tổng kết Năm',
      footerText: 'Annual Personal Review',
      sections: [
        { id: 'y1', title: 'Các cột mốc đáng nhớ trong năm', sectionType: 'bullets', content: '', bullets: ['Cột mốc 1:', 'Cột mốc 2:'] },
        { id: 'y2', title: 'Mục tiêu chiến lược năm mới', sectionType: 'numbered', content: '', bullets: ['Tài chính:', 'Sự nghiệp / Học tập:', 'Sức khỏe:'] },
      ],
    },
    {
      id: 'tpl-tien-do',
      name: 'Báo cáo tiến độ',
      reportType: 'du_an',
      description: 'Bản cập nhật nhanh cho quản lý hoặc nhóm theo mốc % hoàn thành.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Cập nhật Tiến độ',
      footerText: 'Status Update Report',
      sections: [
        { id: 'pr1', title: 'Tỷ lệ hoàn thành hiện tại', sectionType: 'text', content: '' },
        { id: 'pr2', title: 'Điểm nghẽn cần hỗ trợ', sectionType: 'bullets', content: '', bullets: ['Vấn đề:', 'Đề xuất:'] },
      ],
    },
    {
      id: 'tpl-tong-ket',
      name: 'Báo cáo tổng kết',
      reportType: 'tong_hop',
      description: 'Mẫu trang trọng có trang bìa, mục lục, kết luận và chữ ký.',
      headerText: 'LIFEMASTER ULTRA 4.0 — Báo cáo Tổng kết',
      footerText: 'Founder: Nguyễn Phạm Đức Huy',
      sections: [
        { id: 'tk1', title: 'Bối cảnh & mục tiêu', sectionType: 'text', content: '' },
        { id: 'tk2', title: 'Kết quả thực hiện', sectionType: 'text', content: '' },
        { id: 'tk3', title: 'Kết luận & khuyến nghị', sectionType: 'bullets', content: '', bullets: ['Bài học kinh nghiệm:', 'Hướng triển khai kế tiếp:'] },
      ],
    },
  ];
}

export function createReportFromTemplate(
  tpl: ReportTemplate,
  authorName: string,
): StudioReport {
  const nowIso = new Date().toISOString();
  return {
    id: `rpt-tpl-${Date.now()}`,
    title: `${tpl.name} (${getVNNow().dateStr})`,
    reportType: tpl.reportType,
    authorName: authorName || 'Người dùng LIFE MASTER',
    summary: tpl.description,
    sections: tpl.sections.map((s, i) => ({
      ...s,
      id: `sec-${Date.now()}-${i}`,
      bullets: s.bullets ? [...s.bullets] : undefined,
      tableHeaders: s.tableHeaders ? [...s.tableHeaders] : undefined,
      tableRows: s.tableRows ? s.tableRows.map((r) => [...r]) : undefined,
    })),
    headerText: tpl.headerText,
    footerText: tpl.footerText,
    includeToc: true,
    includeCoverPage: tpl.id === 'tpl-tong-ket' || tpl.id === 'tpl-nam',
    signatureText: authorName || 'Người lập báo cáo',
    versions: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

// ============================================================================
// 5. AUTOMATION CENTER — 10 READY-TO-USE TEMPLATES
// ============================================================================

export function getAutomationTemplates(): Array<Omit<AutomationRule, 'id' | 'enabled' | 'createdAt' | 'updatedAt'>> {
  return [
    { name: 'Nhắc công việc trước deadline', templateKey: 'task_deadline', frequency: 'hang_ngay', runTime: '08:00', channel: 'in_app', messageTemplate: 'Kiểm tra danh sách công việc sắp đến hạn trong 24 giờ tới.' },
    { name: 'Tổng kết cuối ngày', templateKey: 'daily_summary', frequency: 'hang_ngay', runTime: '21:30', channel: 'in_app', messageTemplate: 'Tóm tắt tỷ lệ hoàn thành lịch sinh hoạt và đầu việc trong ngày.' },
    { name: 'Báo cáo tuần', templateKey: 'weekly_report', frequency: 'hang_tuan', runTime: '20:00', channel: 'in_app', messageTemplate: 'Tổng hợp năng suất học tập, dự án và chi tiêu 7 ngày qua.' },
    { name: 'Báo cáo tháng', templateKey: 'monthly_report', frequency: 'hang_thang', runTime: '09:00', channel: 'in_app', messageTemplate: 'Lập bản nháp báo cáo tài chính & dự án tổng kết tháng.' },
    { name: 'Cảnh báo ngân sách', templateKey: 'budget_alert', frequency: 'hang_ngay', runTime: '18:00', channel: 'in_app', messageTemplate: 'Kiểm tra các danh mục đạt trên 80% hạn mức ngân sách.' },
    { name: 'Nhắc lịch học', templateKey: 'study_reminder', frequency: 'hang_ngay', runTime: '07:15', channel: 'in_app', messageTemplate: 'Nhắc các buổi học, bài tập sắp hạn và thẻ Flashcard đến hạn ôn.' },
    { name: 'Nhắc mục tiêu', templateKey: 'goal_reminder', frequency: 'hang_tuan', runTime: '09:00', channel: 'in_app', messageTemplate: 'Cập nhật tiến độ mục tiêu tiết kiệm và thói quen tuần.' },
    { name: 'Nhắc việc chưa hoàn thành', templateKey: 'pending_tasks', frequency: 'hang_ngay', runTime: '16:00', channel: 'in_app', messageTemplate: 'Rà soát các đầu việc còn mở để kịp hoàn tất trước cuối ngày.' },
    { name: 'Tổng hợp tiến độ dự án', templateKey: 'project_progress', frequency: 'hang_tuan', runTime: '17:00', channel: 'in_app', messageTemplate: 'Tạo tóm tắt tiến độ các dự án đang triển khai.' },
    { name: 'Tạo kế hoạch mới theo chu kỳ', templateKey: 'periodic_plan', frequency: 'hang_tuan', runTime: '20:30', channel: 'in_app', messageTemplate: 'Gợi ý khung kế hoạch ưu tiên cho tuần tiếp theo.' },
  ];
}

// ============================================================================
// 6. NATURAL LANGUAGE COMMAND CENTER INTENT MATCHER
// ============================================================================

export interface NaturalIntentMatch {
  label: string;
  subtitle: string;
  targetTab?: NavTab;
  actionKey?: 'new_report' | 'new_project' | 'new_chat' | 'show_help' | 'focus_search';
}

export function resolveNaturalCommand(input: string): NaturalIntentMatch | null {
  const q = input.trim().toLowerCase();
  if (!q || q.length < 3) return null;
  if (/(lập|tạo|viết|xuất).*báo cáo|báo cáo tháng|report/.test(q)) {
    return { label: 'Mở Report Studio & tạo báo cáo ngay', subtitle: `Khớp yêu cầu: "${input}"`, actionKey: 'new_report' };
  }
  if (/(phân tích|xem).*ngân sách|chi tiêu|thu chi|tài chính|hóa đơn/.test(q)) {
    return { label: 'Mở Tài chính cá nhân & Phân tích', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'finance' };
  }
  if (/(lịch|sinh hoạt|ngày mai|hôm nay).*trùng|kiểm tra lịch/.test(q)) {
    return { label: 'Mở Lịch hợp nhất', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'calendar' };
  }
  if (/(thêm|tạo).*nhiệm vụ|công việc mới|deadline/.test(q)) {
    return { label: 'Mở Danh sách Công việc', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'todos' };
  }
  if (/(dự án|kanban|timeline|chia dự án)/.test(q)) {
    return { label: 'Mở Trung tâm Dự án', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'projects' };
  }
  if (/(tài liệu|tổng hợp|pdf|docx|kiến thức|knowledge)/.test(q)) {
    return { label: 'Mở Knowledge Center & Tài liệu', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'knowledge' };
  }
  if (/(học tập|ôn thi|flashcard|pomodoro|kế hoạch học)/.test(q)) {
    return { label: 'Mở Study Management Pro', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'study' };
  }
  if (/(tự động|nhắc nhở|automation|quy trình)/.test(q)) {
    return { label: 'Mở Trung tâm Tự động hóa', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'automation' };
  }
  if (/(thống kê|hiệu suất|phân tích|insight|analytics)/.test(q)) {
    return { label: 'Mở Analytics & Insights', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'analytics' };
  }
  if (/(ghi chú|tìm ghi chú|note)/.test(q)) {
    return { label: 'Mở Ghi chú & Tri thức', subtitle: `Khớp yêu cầu: "${input}"`, targetTab: 'notes' };
  }
  return null;
}

// ============================================================================
// 7. DOCUMENT COMPARISON HELPER (Knowledge Center)
// ============================================================================

export function compareTwoDocuments(docA: WorkspaceDocument, docB: WorkspaceDocument): {
  commonKeywords: string[];
  onlyInA: string[];
  onlyInB: string[];
  lengthDiffChars: number;
} {
  const stopWords = new Set(['của', 'và', 'là', 'các', 'cho', 'trong', 'với', 'được', 'này', 'không', 'một', 'những', 'đã', 'the', 'and', 'for', 'with', 'that']);
  const tokenize = (txt: string) =>
    new Set(
      txt
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stopWords.has(w)),
    );

  const setA = tokenize(docA.extractedText || docA.summary);
  const setB = tokenize(docB.extractedText || docB.summary);
  const commonKeywords: string[] = [];
  const onlyInA: string[] = [];
  const onlyInB: string[] = [];

  for (const w of setA) {
    if (setB.has(w)) commonKeywords.push(w);
    else onlyInA.push(w);
  }
  for (const w of setB) {
    if (!setA.has(w)) onlyInB.push(w);
  }

  return {
    commonKeywords: commonKeywords.slice(0, 12),
    onlyInA: onlyInA.slice(0, 10),
    onlyInB: onlyInB.slice(0, 10),
    lengthDiffChars: (docA.extractedText || '').length - (docB.extractedText || '').length,
  };
}
