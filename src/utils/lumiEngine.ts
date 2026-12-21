import type {
  LifeMasterState,
  LumiChatMessage,
  LumiProposedAction,
} from '../types/lifemaster.ts';
import {
  addDays,
  analyzeTimeAllocation,
  calculateBudgetUsage,
  calculateDebtSummary,
  calculateFinanceSummary,
  calculatePlanProgress,
  calculateStudyMetrics,
  detectTimeOverlaps,
  formatVNDate,
  formatVND,
  getVNNow,
  minutesToDurationLabel,
  suggestFreeSlots,
} from './calculations.ts';

// ============================================================================
// 1. CONTEXT MANAGER (Privacy & Permission-Controlled Context Serialization)
// ============================================================================

export function buildPermittedLumiContext(
  state: LifeMasterState,
  nowInfo: ReturnType<typeof getVNNow>,
): string {
  const p = state.lumi.permissions;
  const sections: string[] = [];

  sections.push(
    `[THỜI GIAN HIỆN TẠI]\nNgày: ${formatVNDate(nowInfo.dateStr)} (${nowInfo.dateStr}) · Giờ: ${nowInfo.timeStr} (Asia/Ho_Chi_Minh).`,
  );

  if (p.allowMemory) {
    const activeMemories = state.lumi.memories.filter((m) => m.enabled);
    if (activeMemories.length > 0) {
      sections.push(
        `[BỘ NHỚ CÁ NHÂN ĐƯỢC PHÉP]\n` +
          activeMemories
            .map((m) => `- (${m.memoryType === 'dai_han' ? 'Dài hạn' : 'Ngắn hạn'} · ${m.category}): ${m.content}`)
            .join('\n'),
      );
    }
  }

  if (p.routine) {
    const todayRt = state.routines.filter((r) => r.date === nowInfo.dateStr);
    const tomorrowStr = addDays(nowInfo.dateStr, 1);
    const tomorrowRt = state.routines.filter((r) => r.date === tomorrowStr);
    const analysis = analyzeTimeAllocation(todayRt);
    sections.push(
      `[SINH HOẠT]\n` +
        `- Hôm nay (${todayRt.length} hoạt động, hoàn thành ${analysis.completionRate}%): ` +
        (todayRt.length
          ? todayRt.map((r) => `${r.startTime}-${r.endTime} ${r.title} (${r.completed ? 'đã xong' : 'chưa xong'})`).join('; ')
          : 'trống') +
        `\n- Ngày mai (${tomorrowRt.length} hoạt động): ` +
        (tomorrowRt.length
          ? tomorrowRt.map((r) => `${r.startTime}-${r.endTime} ${r.title}`).join('; ')
          : 'trống'),
    );
  } else {
    sections.push('[SINH HOẠT]: Người dùng chưa cấp quyền truy cập phân hệ Sinh hoạt.');
  }

  if (p.finance) {
    const fin = calculateFinanceSummary(state.transactions, nowInfo.monthStr);
    const budgets = calculateBudgetUsage(state.budgets, state.transactions, nowInfo.dateStr);
    const debtSum = calculateDebtSummary(state.debts ?? []);
    const cats = fin.expenseByCategory
      .slice(0, 6)
      .map((c) => `${c.category}: ${formatVND(c.amount)} (${c.percent}%)`)
      .join('; ');
    sections.push(
      `[TÀI CHÍNH]\n` +
        `- Tổng số dư thực tế: ${formatVND(fin.totalBalance)}\n` +
        `- Thu nhập tháng ${nowInfo.monthStr}: ${formatVND(fin.periodIncome)}\n` +
        `- Chi tiêu tháng ${nowInfo.monthStr}: ${formatVND(fin.periodExpense)}\n` +
        `- Tiết kiệm ròng tháng này: ${formatVND(fin.periodSavings)}\n` +
        `- Cơ cấu chi tiêu tháng: ${cats || 'chưa có giao dịch chi'}\n` +
        `- Ngân sách: ${budgets.map((b) => `${b.budget.category} (${b.percentUsed}%, còn ${formatVND(b.remaining)})`).join('; ') || 'chưa đặt'}\n` +
        `- Nợ phải trả còn lại: ${formatVND(debtSum.totalPayableRemaining)} · Khoản được hoàn lại: ${formatVND(debtSum.totalReceivableRemaining)}`,
    );
  } else {
    sections.push('[TÀI CHÍNH]: Người dùng chưa cấp quyền truy cập phân hệ Tài chính.');
  }

  if (p.study) {
    const metrics = calculateStudyMetrics(
      state.studySessions,
      state.assignments,
      state.subjects,
      state.profile.weeklyStudyGoalHours,
      state.profile.monthlyStudyGoalHours,
      nowInfo.isoMinute,
    );
    const tomorrowStr = addDays(nowInfo.dateStr, 1);
    const todayStudy = state.studySessions.filter((s) => s.date === nowInfo.dateStr);
    const tomorrowStudy = state.studySessions.filter((s) => s.date === tomorrowStr);
    const openAssign = state.assignments.filter((a) => a.status !== 'da_hoan_thanh');
    sections.push(
      `[HỌC TẬP]\n` +
        `- Tuần này đã học: ${metrics.weeklyHours}/${metrics.weeklyGoalHours} giờ (${metrics.weeklyProgressPercent}%). Tháng này: ${metrics.monthlyHours}/${metrics.monthlyGoalHours} giờ.\n` +
        `- Môn học: ${state.subjects.map((s) => s.name).join(', ') || 'chưa có'}\n` +
        `- Lịch học hôm nay: ${todayStudy.map((s) => `${s.startTime}-${s.endTime} ${s.title}`).join('; ') || 'không có'}\n` +
        `- Lịch học ngày mai: ${tomorrowStudy.map((s) => `${s.startTime}-${s.endTime} ${s.title}`).join('; ') || 'không có'}\n` +
        `- Bài tập chưa hoàn thành (${openAssign.length}, quá hạn ${metrics.overdueAssignments}): ` +
        (openAssign.map((a) => `${a.title} (hạn ${a.dueDate.replace('T', ' ')})`).join('; ') || 'không có'),
    );
  } else {
    sections.push('[HỌC TẬP]: Người dùng chưa cấp quyền truy cập phân hệ Học tập.');
  }

  if (p.todos) {
    const openTodos = state.todos.filter((t) => t.status !== 'hoan_thanh');
    sections.push(
      `[CÔNG VIỆC]\n` +
        `- Chưa hoàn thành (${openTodos.length}): ` +
        (openTodos
          .slice(0, 10)
          .map((t) => `${t.title}${t.dueDate ? ` (hạn ${formatVNDate(t.dueDate)})` : ''}`)
          .join('; ') || 'không có'),
    );
  } else {
    sections.push('[CÔNG VIỆC]: Người dùng chưa cấp quyền truy cập Công việc.');
  }

  if (p.notes) {
    sections.push(
      `[GHI CHÚ]\n` +
        (state.notes.length
          ? state.notes
              .slice(0, 8)
              .map((n) => `- ${n.title} [${n.tags.join(', ')}]: ${n.content.slice(0, 140)}`)
              .join('\n')
          : 'Chưa có ghi chú.'),
    );
  }

  if (p.plans) {
    sections.push(
      `[KẾ HOẠCH TƯƠNG LAI]\n` +
        (state.plans.length
          ? state.plans
              .map((pl) => `- ${pl.title} (${calculatePlanProgress(pl)}%, hạn ${formatVNDate(pl.targetDate)})`)
              .join('\n')
          : 'Chưa có kế hoạch.'),
    );
  }

  return sections.join('\n\n');
}

// ============================================================================
// 2. 4-PILLAR LIFE EVALUATION REPORT (Daily / Weekly / Monthly)
// ============================================================================

export interface LifeEvaluationReport {
  periodLabel: string;
  generatedAt: string;
  pillars: Array<{
    key: 'time' | 'finance' | 'study' | 'work';
    title: string;
    highlights: string[];
    recommendations: string[];
  }>;
}

export function generateLifeEvaluationReport(
  state: LifeMasterState,
  nowInfo: ReturnType<typeof getVNNow>,
  period: 'ngay' | 'tuan' | 'thang',
): LifeEvaluationReport {
  const fin = calculateFinanceSummary(state.transactions, nowInfo.monthStr);
  const budgets = calculateBudgetUsage(state.budgets, state.transactions, nowInfo.dateStr);
  const study = calculateStudyMetrics(
    state.studySessions,
    state.assignments,
    state.subjects,
    state.profile.weeklyStudyGoalHours,
    state.profile.monthlyStudyGoalHours,
    nowInfo.isoMinute,
  );

  const relevantRoutines =
    period === 'ngay'
      ? state.routines.filter((r) => r.date === nowInfo.dateStr)
      : state.routines;
  const timeSummary = analyzeTimeAllocation(relevantRoutines);
  const overlaps = detectTimeOverlaps(relevantRoutines);

  const openTodos = state.todos.filter((t) => t.status !== 'hoan_thanh');
  const overdueTodos = openTodos.filter((t) => t.dueDate && t.dueDate < nowInfo.dateStr);
  const avgPlanProgress =
    state.plans.length > 0
      ? Math.round(
          state.plans.reduce((acc, p) => acc + calculatePlanProgress(p), 0) /
            state.plans.length,
        )
      : 0;

  const periodLabel =
    period === 'ngay'
      ? `Báo cáo ngày ${formatVNDate(nowInfo.dateStr)}`
      : period === 'tuan'
        ? `Báo cáo tuần (tính đến ${formatVNDate(nowInfo.dateStr)})`
        : `Báo cáo tháng ${nowInfo.monthStr.slice(5)}/${nowInfo.monthStr.slice(0, 4)}`;

  const budgetWarnings = budgets.filter((b) => b.alertLevel !== 'an_toan');

  return {
    periodLabel,
    generatedAt: `${formatVNDate(nowInfo.dateStr)} ${nowInfo.timeStr}`,
    pillars: [
      {
        key: 'time',
        title: 'A. Thời gian & Nhịp sinh hoạt',
        highlights: [
          `Ghi nhận ${relevantRoutines.length} hoạt động, tỷ lệ hoàn thành ${timeSummary.completionRate}%.`,
          `Tổng thời lượng đã lập lịch: ${minutesToDurationLabel(timeSummary.totalMinutes)}.`,
          overlaps.length > 0
            ? `Có ${overlaps.length} khung giờ bị trùng lặp cần điều chỉnh.`
            : 'Không phát hiện trùng lặp thời gian.',
        ],
        recommendations: timeSummary.commentary,
      },
      {
        key: 'finance',
        title: 'B. Tài chính cá nhân',
        highlights: [
          `Số dư hiện tại: ${formatVND(fin.totalBalance)} · Thu tháng: ${formatVND(fin.periodIncome)} · Chi tháng: ${formatVND(fin.periodExpense)}.`,
          fin.topExpenseCategory
            ? `Danh mục chi cao nhất: ${fin.topExpenseCategory.category} (${formatVND(fin.topExpenseCategory.amount)}).`
            : 'Chưa có chi tiêu trong tháng.',
          budgetWarnings.length > 0
            ? `Ngân sách cần lưu ý: ${budgetWarnings.map((b) => `${b.budget.category} (${b.percentUsed}%)`).join(', ')}.`
            : 'Các hạn mức ngân sách đang trong vùng an toàn.',
        ],
        recommendations: [
          fin.periodSavings >= 0
            ? `Tháng này đang tiết kiệm ròng ${formatVND(fin.periodSavings)}.`
            : `Chi tiêu đang vượt thu nhập tháng ${formatVND(Math.abs(fin.periodSavings))}, nên rà soát lại các khoản không thiết yếu.`,
        ],
      },
      {
        key: 'study',
        title: 'C. Học tập & Nhiệm vụ môn học',
        highlights: [
          `Tuần này đã học ${study.weeklyHours}/${study.weeklyGoalHours} giờ (${study.weeklyProgressPercent}%).`,
          `Bài tập hoàn thành: ${study.completedAssignments}/${study.totalAssignments} (${study.assignmentCompletionRate}%).`,
          `Bài tập quá hạn: ${study.overdueAssignments}.`,
        ],
        recommendations: [
          study.overdueAssignments > 0
            ? `Ưu tiên giải quyết ${study.overdueAssignments} bài tập quá hạn trước khi thêm nội dung mới.`
            : 'Tiến độ bài tập ổn định, tiếp tục duy trì lịch tự học đều đặn.',
        ],
      },
      {
        key: 'work',
        title: 'D. Công việc & Dự định tương lai',
        highlights: [
          `Công việc chưa hoàn thành: ${openTodos.length} (trong đó quá hạn: ${overdueTodos.length}).`,
          `Đang theo dõi ${state.plans.length} kế hoạch tương lai, tiến độ trung bình ${avgPlanProgress}%.`,
        ],
        recommendations: [
          overdueTodos.length > 0
            ? `Nên dời hạn hợp lý hoặc chia nhỏ ${overdueTodos.length} việc đang quá hạn.`
            : 'Danh sách công việc đang được kiểm soát tốt.',
        ],
      },
    ],
  };
}

// ============================================================================
// 3. DATA-GROUNDED LOCAL ANALYTICS & TOOL PROPOSAL PARSER (Fallback + Fast Path)
// ============================================================================

function parseVietnameseAmount(text: string): number | null {
  // Matches e.g. "50.000 đồng", "50000 đ", "2 triệu", "150k"
  const lower = text.toLowerCase();
  const trieuMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:triệu|tr)\b/);
  if (trieuMatch) {
    const val = Number(trieuMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000_000);
  }
  const kMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*k\b/);
  if (kMatch) {
    const val = Number(kMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000);
  }
  const numMatch = lower.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,})\s*(?:đồng|vnd|vnđ|đ)?/);
  if (numMatch) {
    const clean = numMatch[1].replace(/[.,]/g, '');
    const val = Number(clean);
    if (Number.isFinite(val) && val > 0) return val;
  }
  return null;
}

function resolveRelativeDate(text: string, todayStr: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('ngày mai')) return addDays(todayStr, 1);
  if (lower.includes('ngày kia')) return addDays(todayStr, 2);
  if (lower.includes('hôm qua')) return addDays(todayStr, -1);
  if (lower.includes('tuần sau') || lower.includes('thứ sáu')) {
    // Find next Friday if "thứ sáu", else +7 days
    if (lower.includes('thứ sáu')) {
      const base = new Date(`${todayStr}T00:00:00Z`);
      const day = base.getUTCDay(); // 0=Sun..5=Fri
      let delta = (5 - day + 7) % 7;
      if (lower.includes('tuần sau') || delta === 0) delta += delta === 0 ? 7 : 0;
      if (lower.includes('tuần sau') && delta < 7) delta += 7;
      return addDays(todayStr, delta);
    }
    return addDays(todayStr, 7);
  }
  return todayStr;
}

export function runLocalLumiEngine(
  state: LifeMasterState,
  question: string,
  nowInfo: ReturnType<typeof getVNNow>,
): Omit<LumiChatMessage, 'id' | 'role' | 'timestamp'> {
  const q = question.trim();
  const lower = q.toLowerCase();
  const p = state.lumi.permissions;

  // A. Check natural action creation intents (requiring user confirmation!)
  if (
    p.allowToolProposals &&
    (lower.includes('thêm khoản chi') ||
      lower.includes('chi tiêu') && parseVietnameseAmount(q) !== null ||
      lower.includes('thêm khoản thu'))
  ) {
    const amount = parseVietnameseAmount(q);
    if (amount && amount > 0) {
      const isIncome = lower.includes('khoản thu') || lower.includes('nhận lương');
      const targetDate = resolveRelativeDate(q, nowInfo.dateStr);
      let category = isIncome ? 'Thu nhập khác' : 'Các khoản phát sinh';
      if (!isIncome) {
        if (lower.includes('ăn') || lower.includes('cơm') || lower.includes('cà phê')) {
          category = 'Ăn uống';
        } else if (lower.includes('sách') || lower.includes('học')) {
          category = 'Học tập';
        } else if (lower.includes('xe') || lower.includes('xăng')) {
          category = 'Đi lại';
        }
      }
      const cleanTitle =
        q
          .replace(/^(thêm|tạo|ghi)\s+(khoản\s+(chi|thu)|giao dịch)\s*/i, '')
          .trim() || (isIncome ? 'Khoản thu mới' : 'Khoản chi mới');

      const action: LumiProposedAction = {
        id: `act-${Date.now()}`,
        actionType: 'create_transaction',
        label: isIncome ? 'Tạo khoản thu mới' : 'Tạo khoản chi mới',
        summary: `${isIncome ? 'Thu' : 'Chi'} ${formatVND(amount)} · Danh mục ${category} · Ngày ${formatVNDate(targetDate)}`,
        status: 'pending',
        payload: {
          type: isIncome ? 'thu' : 'chi',
          title: cleanTitle.slice(0, 80),
          amount,
          dateTime: `${targetDate}T${nowInfo.timeStr}`,
          category,
          paymentMethod: 'Tiền mặt',
          source: '',
          notes: 'Tạo qua đề xuất LUMI AI',
        },
      };
      return {
        sourceMode: 'local_analytics',
        text:
          'Tôi đã trích xuất thông tin giao dịch từ yêu cầu của bạn. Vui lòng kiểm tra lại và nhấn **Xác nhận lưu** để ghi vào hệ thống (chưa tự động lưu).',
        proposedActions: [action],
      };
    }
  }

  // B. Reminder / Todo natural command ("Nhắc tôi vào thứ sáu tuần sau mua sách")
  if (
    p.allowToolProposals &&
    (lower.startsWith('nhắc tôi') || lower.includes('tạo việc') || lower.includes('thêm công việc'))
  ) {
    const dueDate = resolveRelativeDate(q, nowInfo.dateStr);
    const cleaned = q
      .replace(/nhắc tôi/gi, '')
      .replace(/vào\s+thứ\s+\w+(\s+tuần\s+sau)?/gi, '')
      .replace(/ngày\s+mai|hôm\s+nay|tuần\s+sau/gi, '')
      .trim();

    const action: LumiProposedAction = {
      id: `act-${Date.now()}`,
      actionType: 'create_todo',
      label: 'Tạo công việc & nhắc nhở',
      summary: `${cleaned || q} · Ngày ${formatVNDate(dueDate)}`,
      status: 'pending',
      payload: {
        title: cleaned || q,
        dueDate,
        reminderTime: `${dueDate}T09:00`,
        importance: 'cao',
        details: `Tạo từ yêu cầu: "${q}"`,
      },
    };
    return {
      sourceMode: 'local_analytics',
      text: `Tôi đã chuẩn bị nhắc nhở cho ngày ${formatVNDate(dueDate)}. Bạn có thể chỉnh sửa hoặc xác nhận lưu bên dưới:`,
      proposedActions: [action],
    };
  }

  // C. Schedule suggestion for tomorrow ("Ngày mai hãy giúp tôi sắp xếp lịch học, tập thể dục và làm bài tập")
  if (
    p.allowToolProposals &&
    (lower.includes('sắp xếp lịch') || lower.includes('kế hoạch ôn tập') || lower.includes('lập lịch'))
  ) {
    const targetDate = resolveRelativeDate(q, nowInfo.dateStr);
    const existingBlocks = [
      ...state.routines.filter((r) => r.date === targetDate),
      ...state.studySessions.filter((s) => s.date === targetDate),
    ];
    const freeSlots = suggestFreeSlots(
      existingBlocks,
      state.profile.wakeTime,
      state.profile.sleepTime,
      45,
    );
    const slot1 = freeSlots[0] ?? { startTime: '08:00', endTime: '09:00', durationMinutes: 60 };
    const slot2 = freeSlots[1] ?? { startTime: '15:00', endTime: '16:30', durationMinutes: 90 };

    const proposals: LumiProposedAction[] = [
      {
        id: `act-${Date.now()}-1`,
        actionType: 'create_routine',
        label: 'Đề xuất lịch tập thể dục',
        summary: `Tập thể dục · ${formatVNDate(targetDate)} · ${slot1.startTime}–${slot1.endTime}`,
        status: 'pending',
        payload: {
          title: 'Tập thể dục rèn luyện sức khỏe',
          date: targetDate,
          startTime: slot1.startTime,
          endTime: slot1.endTime,
          category: 'the_duc',
          priority: 'cao',
        },
      },
      {
        id: `act-${Date.now()}-2`,
        actionType: 'create_study_session',
        label: 'Đề xuất ca tự học & làm bài tập',
        summary: `Tự học & hoàn thành bài tập · ${formatVNDate(targetDate)} · ${slot2.startTime}–${slot2.endTime}`,
        status: 'pending',
        payload: {
          title: 'Tự học & làm bài tập ưu tiên',
          subjectId: state.subjects[0]?.id ?? '',
          sessionType: 'tu_hoc',
          date: targetDate,
          startTime: slot2.startTime,
          endTime: slot2.endTime,
          room: 'Bàn học cá nhân',
        },
      },
    ];

    return {
      sourceMode: 'local_analytics',
      text: `Dựa trên các khung giờ còn trống ngày ${formatVNDate(targetDate)}, tôi đề xuất bảng lịch trình bên dưới. Bạn có thể xác nhận từng mục để lưu vào lịch:`,
      tableData: {
        headers: ['Khung giờ trống', 'Thời lượng', 'Đề xuất hoạt động'],
        rows: [
          [
            `${slot1.startTime}–${slot1.endTime}`,
            minutesToDurationLabel(slot1.durationMinutes),
            'Tập thể dục',
          ],
          [
            `${slot2.startTime}–${slot2.endTime}`,
            minutesToDurationLabel(slot2.durationMinutes),
            'Tự học & giải quyết bài tập sắp hạn',
          ],
        ],
      },
      proposedActions: proposals,
    };
  }

  // D. Financial Queries
  if (
    lower.includes('tiêu bao nhiêu') ||
    lower.includes('chi tiêu') ||
    lower.includes('khoản nào') ||
    lower.includes('tốn nhiều') ||
    lower.includes('tiết kiệm') ||
    lower.includes('số dư') ||
    lower.includes('tài chính')
  ) {
    if (!p.finance) {
      return {
        sourceMode: 'local_analytics',
        text: 'Bạn đang tắt quyền truy cập phân hệ Tài chính đối với LUMI AI. Hãy bật quyền trong mục "Quyền & Cài đặt AI" để tôi phân tích số liệu thực tế.',
      };
    }

    const fin = calculateFinanceSummary(state.transactions, nowInfo.monthStr);

    // 1. Top spending categories table
    if (lower.includes('nhiều nhất') || lower.includes('khoản nào')) {
      return {
        sourceMode: 'local_analytics',
        text: `Trong tháng ${nowInfo.monthStr.slice(5)}/${nowInfo.monthStr.slice(0, 4)}, tổng chi tiêu thực tế của bạn là **${formatVND(fin.periodExpense)}**. Dưới đây là bảng phân tích chi tiết theo danh mục:`,
        tableData: {
          headers: ['Danh mục', 'Tổng số tiền', 'Tỷ trọng'],
          rows: fin.expenseByCategory.map((c) => [
            c.category,
            formatVND(c.amount),
            `${c.percent}%`,
          ]),
        },
      };
    }

    // 2. Savings feasibility check ("tiết kiệm X trong Y tháng")
    const goalAmt = parseVietnameseAmount(q);
    if (lower.includes('tiết kiệm') && goalAmt) {
      const monthMatch = lower.match(/(\d+)\s*tháng/);
      const months = monthMatch ? Math.max(1, Number(monthMatch[1])) : 3;
      const neededPerMonth = Math.ceil(goalAmt / months);
      const feasible = fin.periodSavings >= neededPerMonth;
      const targetDate = addDays(nowInfo.dateStr, months * 30);

      return {
        sourceMode: 'local_analytics',
        text:
          `Phân tích khả thi từ dữ liệu tháng này (Thu: ${formatVND(fin.periodIncome)}, Chi: ${formatVND(fin.periodExpense)}, Dư tiết kiệm tháng: ${formatVND(fin.periodSavings)}):\n` +
          `• Để đạt **${formatVND(goalAmt)}** trong **${months} tháng**, bạn cần tích lũy **${formatVND(neededPerMonth)}/tháng**.\n` +
          `• Đánh giá: ${
            feasible
              ? 'Hoàn toàn khả thi với tốc độ tiết kiệm hiện tại.'
              : `Cần tối ưu thêm khoảng ${formatVND(neededPerMonth - Math.max(0, fin.periodSavings))}/tháng từ danh mục chi lớn nhất (${fin.topExpenseCategory?.category ?? 'sinh hoạt'}).`
          }`,
        proposedActions: p.allowToolProposals
          ? [
              {
                id: `act-${Date.now()}`,
                actionType: 'create_savings_goal',
                label: 'Tạo mục tiêu tiết kiệm này',
                summary: `${formatVND(goalAmt)} · Đích ${formatVNDate(targetDate)}`,
                status: 'pending',
                payload: {
                  name: `Mục tiêu tiết kiệm ${formatVND(goalAmt)}`,
                  targetAmount: goalAmt,
                  targetDate,
                },
              },
            ]
          : undefined,
      };
    }

    return {
      sourceMode: 'local_analytics',
      text:
        `Theo dữ liệu thực tế tháng ${nowInfo.monthStr.slice(5)}/${nowInfo.monthStr.slice(0, 4)}:\n` +
        `• Tổng thu nhập: **${formatVND(fin.periodIncome)}**\n` +
        `• Tổng chi tiêu: **${formatVND(fin.periodExpense)}**\n` +
        `• Tiết kiệm ròng trong kỳ: **${formatVND(fin.periodSavings)}**\n` +
        `• Số dư hiện tại (toàn lịch sử): **${formatVND(fin.totalBalance)}**` +
        (fin.topExpenseCategory
          ? `\n• Khoản chi lớn nhất theo danh mục: **${fin.topExpenseCategory.category}** (${formatVND(fin.topExpenseCategory.amount)}).`
          : ''),
    };
  }

  // E. Study hours query
  if (lower.includes('học') && (lower.includes('bao nhiêu giờ') || lower.includes('tiến độ'))) {
    if (!p.study) {
      return {
        sourceMode: 'local_analytics',
        text: 'Bạn chưa cấp quyền truy cập phân hệ Học tập cho LUMI AI.',
      };
    }
    const study = calculateStudyMetrics(
      state.studySessions,
      state.assignments,
      state.subjects,
      state.profile.weeklyStudyGoalHours,
      state.profile.monthlyStudyGoalHours,
      nowInfo.isoMinute,
    );
    return {
      sourceMode: 'local_analytics',
      text:
        `Thống kê học tập thực tế của bạn:\n` +
        `• Hôm nay: **${study.dailyHours} giờ**\n` +
        `• Tuần này: **${study.weeklyHours} / ${study.weeklyGoalHours} giờ** (${study.weeklyProgressPercent}% mục tiêu)\n` +
        `• Bài tập hoàn thành: **${study.completedAssignments}/${study.totalAssignments}** (${study.overdueAssignments} quá hạn).`,
    };
  }

  // F. Incomplete tasks today / Tomorrow's schedule
  if (lower.includes('chưa hoàn thành') || lower.includes('việc gì')) {
    const openTodos = p.todos
      ? state.todos.filter((t) => t.status !== 'hoan_thanh')
      : [];
    const openRoutines = p.routine
      ? state.routines.filter((r) => r.date === nowInfo.dateStr && !r.completed)
      : [];
    return {
      sourceMode: 'local_analytics',
      text:
        `Các mục chưa hoàn thành tính đến hiện tại:\n` +
        `• Công việc (${openTodos.length}): ${openTodos.map((t) => t.title).join(', ') || 'Không có'}\n` +
        `• Hoạt động sinh hoạt hôm nay (${openRoutines.length}): ${openRoutines.map((r) => `${r.startTime} ${r.title}`).join(', ') || 'Không có'}`,
    };
  }

  if (lower.includes('ngày mai') && lower.includes('lịch')) {
    const tomorrow = addDays(nowInfo.dateStr, 1);
    const rt = p.routine ? state.routines.filter((r) => r.date === tomorrow) : [];
    const st = p.study ? state.studySessions.filter((s) => s.date === tomorrow) : [];
    const td = p.todos ? state.todos.filter((t) => t.dueDate === tomorrow) : [];
    return {
      sourceMode: 'local_analytics',
      text:
        `Tổng hợp lịch ngày mai (${formatVNDate(tomorrow)}):\n` +
        `• Sinh hoạt (${rt.length}): ${rt.map((r) => `${r.startTime}-${r.endTime} ${r.title}`).join('; ') || 'Trống'}\n` +
        `• Lịch học (${st.length}): ${st.map((s) => `${s.startTime}-${s.endTime} ${s.title}`).join('; ') || 'Trống'}\n` +
        `• Công việc đến hạn (${td.length}): ${td.map((t) => t.title).join('; ') || 'Không có'}`,
    };
  }

  // Default helpful grounded overview
  const fin = p.finance
    ? calculateFinanceSummary(state.transactions, nowInfo.monthStr)
    : null;
  const openTodosCount = p.todos
    ? state.todos.filter((t) => t.status !== 'hoan_thanh').length
    : 0;
  return {
    sourceMode: 'local_analytics',
    text:
      `Tôi đã kiểm tra dữ liệu thực tế hiện được cấp quyền:\n` +
      (fin
        ? `• Số dư hiện tại: **${formatVND(fin.totalBalance)}** (Chi tháng này: ${formatVND(fin.periodExpense)})\n`
        : '') +
      `• Công việc đang mở: **${openTodosCount}** mục.\n` +
      `Bạn có thể hỏi cụ thể về chi tiêu, giờ học, lịch ngày mai, hoặc ra lệnh như *"Thêm khoản chi 50.000 đồng tiền ăn sáng hôm nay"* để tôi tạo bản nháp xác nhận.`,
  };
}

// ============================================================================
// 4. APPLY USER-CONFIRMED ACTION TO STATE + AI ACTION LOGGER
// ============================================================================

export function applyConfirmedLumiAction(
  state: LifeMasterState,
  action: LumiProposedAction,
  nowInfo: ReturnType<typeof getVNNow>,
): LifeMasterState {
  const payload = action.payload;
  let nextState = { ...state };
  const logEntry = {
    id: `log-${Date.now()}`,
    actionType: action.actionType,
    description: `${action.label}: ${action.summary}`,
    status: 'confirmed' as const,
    timestamp: nowInfo.isoMinute,
  };

  switch (action.actionType) {
    case 'create_transaction': {
      const amount = Math.max(1, Number(payload.amount) || 0);
      const txType =
        payload.type === 'thu'
          ? 'thu'
          : payload.type === 'chuyen_khoan'
            ? 'chuyen_khoan'
            : 'chi';
      nextState = {
        ...nextState,
        transactions: [
          {
            id: `tx-${Date.now()}`,
            type: txType,
            title: String(payload.title || 'Giao dịch từ LUMI AI'),
            amount,
            dateTime: String(payload.dateTime || nowInfo.isoMinute),
            category: String(
              payload.category || (txType === 'thu' ? 'Thu nhập khác' : 'Các khoản phát sinh'),
            ),
            source: String(payload.source || ''),
            paymentMethod: String(payload.paymentMethod || 'Tiền mặt'),
            accountId: nextState.accounts[0]?.id,
            notes: String(payload.notes || 'Đã xác nhận qua LUMI AI'),
            isSample: false,
          },
          ...nextState.transactions,
        ],
      };
      break;
    }

    case 'create_routine': {
      nextState = {
        ...nextState,
        routines: [
          ...nextState.routines,
          {
            id: `rt-${Date.now()}`,
            title: String(payload.title || 'Hoạt động mới'),
            date: String(payload.date || nowInfo.dateStr),
            startTime: String(payload.startTime || '08:00'),
            endTime: String(payload.endTime || '09:00'),
            category: (payload.category as LifeMasterState['routines'][number]['category']) || 'khac',
            description: String(payload.description || ''),
            priority: (payload.priority as 'cao' | 'trung_binh' | 'thap') || 'trung_binh',
            completed: false,
            notes: 'Tạo qua LUMI AI',
            repeat: 'khong',
            remindBeforeMinutes: 15,
            isSample: false,
          },
        ],
      };
      break;
    }

    case 'create_study_session': {
      nextState = {
        ...nextState,
        studySessions: [
          ...nextState.studySessions,
          {
            id: `ss-${Date.now()}`,
            subjectId: String(payload.subjectId || nextState.subjects[0]?.id || ''),
            title: String(payload.title || 'Buổi tự học'),
            sessionType: (payload.sessionType as LifeMasterState['studySessions'][number]['sessionType']) || 'tu_hoc',
            date: String(payload.date || nowInfo.dateStr),
            startTime: String(payload.startTime || '19:00'),
            endTime: String(payload.endTime || '20:30'),
            room: String(payload.room || 'Tại nhà'),
            completed: false,
            remindBeforeMinutes: 15,
            notes: 'Tạo qua LUMI AI',
            isSample: false,
          },
        ],
      };
      break;
    }

    case 'create_assignment': {
      nextState = {
        ...nextState,
        assignments: [
          ...nextState.assignments,
          {
            id: `asg-${Date.now()}`,
            title: String(payload.title || 'Bài tập mới'),
            subjectId: String(payload.subjectId || nextState.subjects[0]?.id || ''),
            description: String(payload.description || ''),
            assignedDate: nowInfo.dateStr,
            dueDate: String(payload.dueDate || `${nowInfo.dateStr}T23:59`),
            priority: (payload.priority as 'cao' | 'trung_binh' | 'thap') || 'cao',
            status: 'chua_bat_dau',
            referenceLink: '',
            notes: 'Tạo qua LUMI AI',
            isSample: false,
          },
        ],
      };
      break;
    }

    case 'create_todo': {
      nextState = {
        ...nextState,
        todos: [
          {
            id: `td-${Date.now()}`,
            title: String(payload.title || 'Công việc mới'),
            details: String(payload.details || ''),
            createdAt: nowInfo.isoMinute,
            dueDate: String(payload.dueDate || nowInfo.dateStr),
            reminderTime: String(payload.reminderTime || ''),
            repeat: 'khong',
            importance: (payload.importance as 'cao' | 'trung_binh' | 'thap') || 'trung_binh',
            status: 'chua_xong',
            notes: 'Tạo qua LUMI AI',
            isSample: false,
          },
          ...nextState.todos,
        ],
      };
      break;
    }

    case 'create_note': {
      nextState = {
        ...nextState,
        notes: [
          {
            id: `nt-${Date.now()}`,
            title: String(payload.title || 'Ghi chú từ LUMI AI'),
            content: String(payload.content || ''),
            category: 'ghi_chu_nhanh',
            tags: Array.isArray(payload.tags) ? payload.tags.map(String) : ['lumi'],
            pinned: false,
            createdAt: nowInfo.isoMinute,
            updatedAt: nowInfo.isoMinute,
            isSample: false,
          },
          ...nextState.notes,
        ],
      };
      break;
    }

    case 'create_plan': {
      const stepsRaw = Array.isArray(payload.steps) ? payload.steps : [];
      nextState = {
        ...nextState,
        plans: [
          {
            id: `pl-${Date.now()}`,
            title: String(payload.title || 'Kế hoạch mới'),
            category: 'muc_tieu',
            description: String(payload.description || ''),
            startDate: nowInfo.dateStr,
            targetDate: String(payload.targetDate || addDays(nowInfo.dateStr, 30)),
            steps: stepsRaw.map((s, idx) => ({
              id: `ps-${Date.now()}-${idx}`,
              title: String(s),
              done: false,
            })),
            priority: 'cao',
            status: 'du_kien',
            isSample: false,
          },
          ...nextState.plans,
        ],
      };
      break;
    }

    case 'create_savings_goal': {
      nextState = {
        ...nextState,
        savingsGoals: [
          ...nextState.savingsGoals,
          {
            id: `sg-${Date.now()}`,
            name: String(payload.name || 'Mục tiêu tiết kiệm mới'),
            targetAmount: Math.max(1000, Number(payload.targetAmount) || 2000000),
            currentAmount: 0,
            targetDate: String(payload.targetDate || addDays(nowInfo.dateStr, 90)),
            notes: 'Tạo qua phân tích LUMI AI',
            contributions: [],
            isSample: false,
          },
        ],
      };
      break;
    }

    case 'complete_todo': {
      const targetTitle = String(payload.title || '').toLowerCase();
      nextState = {
        ...nextState,
        todos: nextState.todos.map((t) =>
          t.title.toLowerCase().includes(targetTitle)
            ? { ...t, status: 'hoan_thanh' }
            : t,
        ),
      };
      break;
    }
  }

  return {
    ...nextState,
    lumi: {
      ...nextState.lumi,
      actionLogs: [logEntry, ...nextState.lumi.actionLogs],
    },
  };
}
