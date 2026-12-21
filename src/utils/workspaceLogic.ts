import type {
  LifeMasterState,
  LumiChatMessage,
  LumiMemoryItem,
  LumiWorkMode,
  MemoryType6,
  NavTab,
  ProjectItem,
  ProjectStatus,
  ReportSection,
  ReportType,
  StudioReport,
  TodoItem,
  WorkspaceDocument,
} from '../types/lifemaster.ts';
import {
  calculateFinanceSummary,
  calculateStudyMetrics,
  formatVND,
  getVNNow,
} from './calculations.ts';

export const PROJECT_STATUS_META: Record<ProjectStatus, { label: string; color: string; order: number }> = {
  ke_hoach: { label: 'Kế hoạch', color: 'text-slate-600 dark:text-slate-300', order: 0 },
  dang_thuc_hien: { label: 'Đang thực hiện', color: 'text-teal-700 dark:text-teal-400', order: 1 },
  cho_duyet: { label: 'Chờ duyệt', color: 'text-amber-700 dark:text-amber-400', order: 2 },
  hoan_thanh: { label: 'Hoàn thành', color: 'text-emerald-700 dark:text-emerald-400', order: 3 },
  tam_dung: { label: 'Tạm dừng', color: 'text-rose-700 dark:text-rose-400', order: 4 },
};

export const LUMI_MODE_META: Record<
  LumiWorkMode,
  { label: string; shortDesc: string; hint: string }
> = {
  chat: {
    label: 'Trò chuyện',
    shortDesc: 'Hỏi đáp nhanh & tự nhiên',
    hint: 'Phù hợp câu hỏi hằng ngày, gợi ý nhanh và tóm tắt ngắn gọn.',
  },
  think: {
    label: 'Suy luận',
    shortDesc: 'Phân tích sâu đa chiều',
    hint: 'Tách nhỏ vấn đề phức tạp, đánh giá rủi ro và đề xuất tối ưu.',
  },
  work: {
    label: 'Công việc',
    shortDesc: 'Lập kế hoạch & dự án',
    hint: 'Chuyển yêu cầu thành tác vụ, mốc tiến độ và dự án cụ thể.',
  },
  research: {
    label: 'Nghiên cứu',
    shortDesc: 'Đối chiếu & trích dẫn tài liệu',
    hint: 'Phân tích tài liệu đính kèm kèm nguồn trang/slide/sheet rõ ràng.',
  },
  report: {
    label: 'Báo cáo',
    shortDesc: 'Soạn thảo chuẩn Report Studio',
    hint: 'Xuất nội dung cấu trúc để đưa thẳng vào trình xuất PDF/DOCX/XLSX.',
  },
  study: {
    label: 'Học tập',
    shortDesc: 'Giải thích & ôn thi thông minh',
    hint: 'Lập kế hoạch học, giải thích từng bước và kiểm tra kiến thức.',
  },
};

export const MEMORY_TYPE6_LABELS: Record<MemoryType6, string> = {
  conversation: 'Hội thoại',
  profile: 'Hồ sơ',
  task: 'Công việc',
  project: 'Dự án',
  knowledge: 'Kiến thức',
  short_term: 'Ngắn hạn',
};

// ============================================================================
// Project Progress & Kanban Grouping
// ============================================================================

export function getProjectProgress(
  project: ProjectItem,
  todos: TodoItem[],
): { totalTasks: number; doneTasks: number; inProgressTasks: number; percent: number } {
  const linked = todos.filter((t) => t.projectId === project.id);
  if (linked.length === 0) {
    return {
      totalTasks: 0,
      doneTasks: 0,
      inProgressTasks: 0,
      percent: project.status === 'hoan_thanh' ? 100 : project.status === 'cho_duyet' ? 80 : project.status === 'dang_thuc_hien' ? 35 : 0,
    };
  }
  const doneTasks = linked.filter((t) => t.status === 'hoan_thanh').length;
  const inProgressTasks = linked.filter((t) => t.status === 'dang_lam').length;
  return {
    totalTasks: linked.length,
    doneTasks,
    inProgressTasks,
    percent: Math.round((doneTasks / linked.length) * 100),
  };
}

export function groupProjectsByStatus(projects: ProjectItem[]): Record<ProjectStatus, ProjectItem[]> {
  const groups: Record<ProjectStatus, ProjectItem[]> = {
    ke_hoach: [],
    dang_thuc_hien: [],
    cho_duyet: [],
    hoan_thanh: [],
    tam_dung: [],
  };
  for (const p of projects) {
    const bucket = groups[p.status] ?? groups.ke_hoach;
    bucket.push(p);
  }
  return groups;
}

// ============================================================================
// Document Search & Filtering
// ============================================================================

export function filterDocuments(
  docs: WorkspaceDocument[],
  query: string,
  category?: string,
  projectId?: string,
): WorkspaceDocument[] {
  const q = query.trim().toLowerCase();
  return docs.filter((doc) => {
    if (category && category !== 'all' && doc.category !== category) return false;
    if (projectId && projectId !== 'all' && doc.projectId !== projectId) return false;
    if (!q) return true;
    const haystack = [
      doc.fileName,
      doc.category,
      doc.summary,
      doc.extractedText.slice(0, 4000),
      ...(doc.tags ?? []),
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

// ============================================================================
// 6-Type Memory Engine Filtering & Expiry
// ============================================================================

export function isMemoryExpired(item: LumiMemoryItem, todayStr: string): boolean {
  if (!item.expiresAt) return false;
  return item.expiresAt.slice(0, 10) < todayStr;
}

export function getActiveMemories(
  memories: LumiMemoryItem[],
  todayStr: string = getVNNow().dateStr,
  query = '',
  filterType?: MemoryType6 | 'all',
): LumiMemoryItem[] {
  const q = query.trim().toLowerCase();
  return memories.filter((m) => {
    if (!m.enabled) return false;
    if (isMemoryExpired(m, todayStr)) return false;
    const resolvedType: MemoryType6 = m.memoryType6 ?? (m.memoryType === 'ngan_han' ? 'short_term' : 'knowledge');
    if (filterType && filterType !== 'all' && resolvedType !== filterType) return false;
    if (!q) return true;
    return `${m.category} ${m.content}`.toLowerCase().includes(q);
  });
}

// ============================================================================
// Report Studio Builders (Real Live-Data Reports)
// ============================================================================

export function reorderSections(
  sections: ReportSection[],
  index: number,
  direction: 'up' | 'down',
): ReportSection[] {
  const target = direction === 'up' ? index - 1 : index + 1;
  if (target < 0 || target >= sections.length) return sections;
  const copy = [...sections];
  const [item] = copy.splice(index, 1);
  copy.splice(target, 0, item);
  return copy;
}

export function buildReportFromConversation(params: {
  title: string;
  authorName: string;
  messages: LumiChatMessage[];
}): StudioReport {
  const nowIso = new Date().toISOString();
  const sections: ReportSection[] = params.messages
    .filter((m) => m.text.trim().length > 0)
    .slice(-16)
    .map((m, idx) => ({
      id: `sec-chat-${idx + 1}`,
      title: m.role === 'user' ? `Yêu cầu #${Math.floor(idx / 2) + 1}` : `Phân tích từ LUMI AI #${Math.floor(idx / 2) + 1}`,
      sectionType: 'text' as const,
      content: m.text.trim(),
    }));

  return {
    id: `rpt-${Date.now()}`,
    title: params.title.trim() || 'Báo cáo tổng hợp từ LUMI AI',
    reportType: 'hoi_thoai',
    authorName: params.authorName || 'Người dùng LIFE MASTER',
    summary: `Báo cáo được trích xuất tự động từ ${params.messages.length} lượt trao đổi với LUMI AI.`,
    sections: sections.length > 0 ? sections : [{ id: 'sec-1', title: 'Nội dung chính', sectionType: 'text', content: 'Chưa có nội dung.' }],
    headerText: 'LIFEMASTER ULTRA 4.0 — LUMI AI Report Studio',
    footerText: 'Xuất từ phiên làm việc LUMI AI',
    includeToc: true,
    versions: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildReportFromProject(params: {
  project: ProjectItem;
  todos: TodoItem[];
  documents: WorkspaceDocument[];
  authorName: string;
}): StudioReport {
  const nowIso = new Date().toISOString();
  const linkedTasks = params.todos.filter((t) => t.projectId === params.project.id);
  const linkedDocs = params.documents.filter((d) => d.projectId === params.project.id);
  const prog = getProjectProgress(params.project, params.todos);

  const sections: ReportSection[] = [
    {
      id: 'sec-overview',
      title: 'Tổng quan dự án',
      sectionType: 'metrics',
      content: params.project.description || 'Chưa có mô tả chi tiết cho dự án này.',
      metrics: [
        { label: 'Trạng thái', value: PROJECT_STATUS_META[params.project.status].label },
        { label: 'Tiến độ hoàn thành', value: `${prog.percent}%`, note: `${prog.doneTasks}/${prog.totalTasks} đầu việc` },
        { label: 'Hạn hoàn thành', value: params.project.dueDate || 'Chưa đặt' },
      ],
    },
    {
      id: 'sec-tasks',
      title: 'Danh sách công việc liên kết',
      sectionType: 'table',
      content: linkedTasks.length > 0 ? `Dự án có ${linkedTasks.length} công việc được theo dõi.` : 'Chưa có công việc nào gắn với dự án.',
      tableHeaders: ['Công việc', 'Trạng thái', 'Ưu tiên', 'Hạn chót'],
      tableRows: linkedTasks.map((t) => [
        t.title,
        t.status === 'hoan_thanh' ? 'Hoàn thành' : t.status === 'dang_lam' ? 'Đang làm' : 'Chưa xong',
        t.importance === 'cao' ? 'Cao' : t.importance === 'trung_binh' ? 'Trung bình' : 'Thấp',
        t.dueDate || '—',
      ]),
    },
  ];

  if (linkedDocs.length > 0) {
    sections.push({
      id: 'sec-docs',
      title: 'Tài liệu tham chiếu',
      sectionType: 'bullets',
      content: `Các tài liệu đã gắn vào dự án (${linkedDocs.length} tệp):`,
      bullets: linkedDocs.map((d) => `${d.fileName} (v${d.version}) — ${d.summary.slice(0, 140)}`),
    });
  }

  return {
    id: `rpt-proj-${Date.now()}`,
    title: `Báo cáo dự án: ${params.project.title}`,
    reportType: 'du_an',
    authorName: params.authorName || 'Người dùng LIFE MASTER',
    summary: `Cập nhật tiến độ (${prog.percent}%), ${linkedTasks.length} công việc liên kết và ${linkedDocs.length} tài liệu.`,
    sections,
    headerText: 'LIFEMASTER ULTRA 4.0 — Project Report Studio',
    footerText: `Dự án: ${params.project.title}`,
    includeToc: true,
    versions: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildSystemSnapshotReport(
  state: LifeMasterState,
  reportType: ReportType,
  authorName: string,
): StudioReport {
  const vn = getVNNow();
  const nowIso = new Date().toISOString();
  const fin = calculateFinanceSummary(state.transactions, vn.monthStr);
  const todayRoutines = state.routines.filter((r) => r.date === vn.dateStr);
  const routineDone = todayRoutines.filter((r) => r.completed).length;
  const routineRate = todayRoutines.length > 0 ? Math.round((routineDone / todayRoutines.length) * 100) : 0;
  const study = calculateStudyMetrics(
    state.studySessions,
    state.assignments,
    state.subjects,
    state.profile.weeklyStudyGoalHours,
    state.profile.monthlyStudyGoalHours,
    vn.isoMinute,
  );
  const projects = state.projects ?? [];
  const openTodos = state.todos.filter((t) => t.status !== 'hoan_thanh');

  const sections: ReportSection[] = [];

  if (reportType === 'tai_chinh' || reportType === 'tong_hop') {
    sections.push({
      id: 'sec-fin',
      title: `Tổng quan tài chính tháng ${vn.monthStr}`,
      sectionType: 'metrics',
      content: `Tổng số giao dịch ghi nhận: ${state.transactions.length}.`,
      metrics: [
        { label: 'Thu nhập tháng', value: formatVND(fin.periodIncome) },
        { label: 'Chi tiêu tháng', value: formatVND(fin.periodExpense) },
        { label: 'Chênh lệch ròng', value: formatVND(fin.periodSavings) },
      ],
      tableHeaders: ['Ngày', 'Nội dung', 'Loại', 'Danh mục', 'Số tiền'],
      tableRows: state.transactions
        .slice(0, 20)
        .map((tx) => [
          tx.dateTime.slice(0, 10),
          tx.title,
          tx.type === 'thu' ? 'Thu' : tx.type === 'chuyen_khoan' ? 'Chuyển khoản' : 'Chi',
          tx.category,
          formatVND(tx.amount),
        ]),
    });
  }

  if (reportType === 'sinh_hoat' || reportType === 'tong_hop') {
    sections.push({
      id: 'sec-routine',
      title: 'Hiệu suất sinh hoạt hằng ngày',
      sectionType: 'metrics',
      content: `Ngày báo cáo: ${vn.dateStr} (Asia/Ho_Chi_Minh).`,
      metrics: [
        { label: 'Tỷ lệ hoàn thành hôm nay', value: `${routineRate}%` },
        { label: 'Đã hoàn thành', value: `${routineDone}/${todayRoutines.length}` },
        { label: 'Việc cần làm mở', value: String(openTodos.length) },
      ],
    });
  }

  if (reportType === 'hoc_tap' || reportType === 'tong_hop') {
    sections.push({
      id: 'sec-study',
      title: 'Tiến độ học tập & bài tập',
      sectionType: 'metrics',
      content: `Tổng số môn học đang theo dõi: ${state.subjects.length}.`,
      metrics: [
        { label: 'Giờ học tuần này', value: `${study.weeklyHours.toFixed(1)} giờ` },
        { label: 'Bài tập đã hoàn thành', value: `${study.completedAssignments}/${study.totalAssignments}` },
        { label: 'Bài tập quá hạn', value: String(study.overdueAssignments) },
      ],
    });
  }

  if (reportType === 'du_an' || reportType === 'tong_hop') {
    sections.push({
      id: 'sec-projects',
      title: 'Tổng hợp dự án đang triển khai',
      sectionType: 'table',
      content: `Có ${projects.length} dự án trong Project Center.`,
      tableHeaders: ['Dự án', 'Trạng thái', 'Ưu tiên', 'Tiến độ', 'Hạn chót'],
      tableRows: projects.map((p) => [
        p.title,
        PROJECT_STATUS_META[p.status].label,
        p.priority,
        `${getProjectProgress(p, state.todos).percent}%`,
        p.dueDate || '—',
      ]),
    });
  }

  const labelMap: Record<ReportType, string> = {
    tong_hop: `Báo cáo tổng hợp LIFE MASTER (${vn.monthStr})`,
    du_an: `Báo cáo danh mục dự án (${vn.dateStr})`,
    tai_chinh: `Báo cáo tài chính cá nhân (${vn.monthStr})`,
    hoc_tap: `Báo cáo học tập & ôn thi (${vn.monthStr})`,
    sinh_hoat: `Báo cáo sinh hoạt & năng suất (${vn.dateStr})`,
    tai_lieu: `Báo cáo tổng hợp tài liệu (${vn.dateStr})`,
    hoi_thoai: `Báo cáo phiên làm việc LUMI AI (${vn.dateStr})`,
    tuan: `Báo cáo tuần (${vn.dateStr})`,
    thang: `Báo cáo tháng (${vn.monthStr})`,
    nam: `Báo cáo năm (${vn.dateStr.slice(0, 4)})`,
  };

  return {
    id: `rpt-sys-${Date.now()}`,
    title: labelMap[reportType],
    reportType,
    authorName: authorName || state.profile.name || 'Người dùng LIFE MASTER',
    summary: `Báo cáo được tạo tự động từ dữ liệu thực tế trong LIFEMASTER ULTRA 4.0 lúc ${vn.timeStr} ngày ${vn.dateStr}.`,
    sections: sections.length > 0 ? sections : [{ id: 'sec-empty', title: 'Tổng quan', sectionType: 'text', content: 'Chưa có dữ liệu cho phân hệ này.' }],
    headerText: 'LIFEMASTER ULTRA 4.0 — Report Studio Pro',
    footerText: 'Báo cáo cá nhân bảo mật • Asia/Ho_Chi_Minh',
    includeToc: true,
    versions: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

// ============================================================================
// Command Palette Matcher (⌘K / Ctrl+K + /help, /search, /report)
// ============================================================================

export interface CommandPaletteItem {
  id: string;
  label: string;
  subtitle: string;
  group: 'Điều hướng' | 'Hành động nhanh' | 'Lệnh hệ thống';
  targetTab?: NavTab;
  actionKey?: 'new_project' | 'new_report' | 'new_chat' | 'toggle_theme' | 'show_help' | 'focus_search';
}

export function getCommandPaletteItems(isAdmin: boolean): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [
    { id: 'nav-dash', label: 'Bảng điều khiển', subtitle: 'Tổng quan dự án, công việc, tài chính và AI', group: 'Điều hướng', targetTab: 'dashboard' },
    { id: 'nav-lumi', label: 'LUMI AI Workspace', subtitle: 'Trò chuyện đa chế độ, bộ nhớ & công cụ', group: 'Điều hướng', targetTab: 'lumi' },
    { id: 'nav-proj', label: 'Trung tâm Dự án', subtitle: 'Kanban, danh sách, lịch và tiến độ', group: 'Điều hướng', targetTab: 'projects' },
    { id: 'nav-todo', label: 'Công việc cần làm', subtitle: 'Nhiệm vụ, nhắc nhở & gắn dự án', group: 'Điều hướng', targetTab: 'todos' },
    { id: 'nav-cal', label: 'Lịch hợp nhất', subtitle: 'Sinh hoạt, học tập & hạn nộp', group: 'Điều hướng', targetTab: 'calendar' },
    { id: 'nav-rt', label: 'Sinh hoạt hằng ngày', subtitle: 'Nhịp sinh học & kiểm tra trùng lịch', group: 'Điều hướng', targetTab: 'routine' },
    { id: 'nav-fin', label: 'Tài chính cá nhân', subtitle: 'Thu chi, ngân sách, ví & công nợ', group: 'Điều hướng', targetTab: 'finance' },
    { id: 'nav-study', label: 'Học tập & Ôn thi', subtitle: 'Môn học, lịch học, điểm & tài liệu', group: 'Điều hướng', targetTab: 'study' },
    { id: 'nav-notes', label: 'Ghi chú cá nhân', subtitle: 'Ý tưởng, ghim ghi chú & thẻ phân loại', group: 'Điều hướng', targetTab: 'notes' },
    { id: 'nav-docs', label: 'Document Center', subtitle: 'Tải lên & phân tích PDF/DOCX/XLSX/PPTX', group: 'Điều hướng', targetTab: 'documents' },
    { id: 'nav-rpt', label: 'Report Studio', subtitle: 'Soạn thảo & xuất PDF/DOCX/XLSX/CSV', group: 'Điều hướng', targetTab: 'reports' },
    { id: 'nav-set', label: 'Cài đặt & Quyền riêng tư', subtitle: 'Hồ sơ, sao lưu, xóa tài khoản', group: 'Điều hướng', targetTab: 'settings' },
    { id: 'act-chat', label: 'Tạo hội thoại LUMI AI mới', subtitle: 'Mở phiên làm việc mới', group: 'Hành động nhanh', actionKey: 'new_chat' },
    { id: 'act-proj', label: 'Tạo dự án mới', subtitle: 'Mở Project Center', group: 'Hành động nhanh', actionKey: 'new_project' },
    { id: 'act-rpt', label: '/report — Tạo báo cáo tổng hợp', subtitle: 'Mở Report Studio với dữ liệu thật', group: 'Lệnh hệ thống', actionKey: 'new_report' },
    { id: 'act-search', label: '/search — Tìm kiếm toàn hệ thống', subtitle: 'Chuyển nhanh tới ô tìm kiếm', group: 'Lệnh hệ thống', actionKey: 'focus_search' },
    { id: 'act-help', label: '/help — Trung tâm hướng dẫn', subtitle: 'Xem phím tắt & hướng dẫn sử dụng', group: 'Lệnh hệ thống', actionKey: 'show_help' },
    { id: 'act-theme', label: 'Chuyển giao diện Sáng / Tối', subtitle: 'Đổi chế độ hiển thị ngay lập tức', group: 'Hành động nhanh', actionKey: 'toggle_theme' },
  ];
  if (isAdmin) {
    items.push({
      id: 'nav-admin',
      label: 'QUẢN TRỊ — Founder Control Center',
      subtitle: 'Chỉ dành cho Founder (super_admin) đã xác minh',
      group: 'Điều hướng',
      targetTab: 'admin',
    });
  }
  return items;
}

export function filterCommandPaletteItems(
  items: CommandPaletteItem[],
  query: string,
): CommandPaletteItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  if (q.startsWith('/help')) return items.filter((i) => i.actionKey === 'show_help');
  if (q.startsWith('/report')) return items.filter((i) => i.actionKey === 'new_report' || i.targetTab === 'reports');
  if (q.startsWith('/search')) return items.filter((i) => i.actionKey === 'focus_search');
  return items.filter((i) =>
    `${i.label} ${i.subtitle} ${i.group}`.toLowerCase().includes(q),
  );
}
