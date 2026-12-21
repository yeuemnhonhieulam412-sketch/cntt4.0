export type NavTab =
  | 'dashboard'
  | 'lumi'
  | 'projects'
  | 'todos'
  | 'calendar'
  | 'routine'
  | 'finance'
  | 'study'
  | 'notes'
  | 'documents'
  | 'knowledge'
  | 'reports'
  | 'automation'
  | 'analytics'
  | 'plans'
  | 'admin'
  | 'settings';

export type UserRole = 'super_admin' | 'admin' | 'moderator' | 'user';

export interface UserAccountRecord {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl?: string;
  role: UserRole;
  dailyAiLimit: number;
  dailyAiUsed: number;
  dailyAiDate: string; // YYYY-MM-DD
  timezone: 'Asia/Ho_Chi_Minh';
  currency: 'VNĐ';
  theme: 'light' | 'dark';
  createdAt?: string;
  updatedAt?: string;
}

export type LumiWorkMode = 'chat' | 'think' | 'work' | 'research' | 'report' | 'study';

export type MemoryType6 =
  | 'conversation'
  | 'profile'
  | 'task'
  | 'project'
  | 'knowledge'
  | 'short_term';

export type ProjectStatus =
  | 'ke_hoach'
  | 'dang_thuc_hien'
  | 'cho_duyet'
  | 'hoan_thanh'
  | 'tam_dung';

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  status: ProjectStatus;
  priority: PriorityLevel;
  startDate: string;
  dueDate: string;
  tags: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentCitation {
  label: string; // e.g., "Trang 2", "Slide 3", "Sheet: Doanh thu"
  excerpt: string;
}

export interface DocumentTablePreview {
  name: string;
  headers: string[];
  rows: string[][];
}

export interface WorkspaceDocument {
  id: string;
  fileName: string;
  mimeType: string;
  category: string;
  tags: string[];
  projectId?: string;
  summary: string;
  extractedText: string;
  version: number;
  pageCount: number;
  sizeBytes: number;
  citations?: DocumentCitation[];
  warnings?: string[];
  tables?: DocumentTablePreview[];
  createdAt: string;
  updatedAt: string;
}

export type ReportSectionType =
  | 'heading'
  | 'text'
  | 'bullets'
  | 'numbered'
  | 'table'
  | 'metrics'
  | 'chart'
  | 'page_break';

export interface ReportMetricItem {
  label: string;
  value: string;
  note?: string;
}

export interface ReportChartItem {
  label: string;
  value: number;
}

export interface ReportSection {
  id: string;
  title: string;
  sectionType: ReportSectionType;
  content: string;
  bullets?: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
  metrics?: ReportMetricItem[];
  chartTitle?: string;
  chartUnit?: string;
  chartData?: ReportChartItem[];
  footnote?: string;
}

export interface ReportVersion {
  versionNumber: number;
  savedAt: string;
  authorName: string;
  note: string;
  sections: ReportSection[];
}

export type ReportType =
  | 'tong_hop'
  | 'du_an'
  | 'tai_chinh'
  | 'hoc_tap'
  | 'sinh_hoat'
  | 'tai_lieu'
  | 'hoi_thoai'
  | 'tuan'
  | 'thang'
  | 'nam';

export interface ReportTemplate {
  id: string;
  name: string;
  reportType: ReportType;
  description: string;
  sections: ReportSection[];
  headerText: string;
  footerText: string;
  isCustom?: boolean;
}

export interface StudioReport {
  id: string;
  title: string;
  reportType: ReportType;
  authorName: string;
  summary: string;
  sections: ReportSection[];
  headerText: string;
  footerText: string;
  includeToc: boolean;
  includeCoverPage?: boolean;
  signatureText?: string;
  versions: ReportVersion[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// LIFE MASTER 8.0 ECOSYSTEM TYPES (Habits, Flashcards SM-2, Automation, Knowledge)
// ============================================================================

export interface HabitItem {
  id: string;
  title: string;
  category: 'suc_khoe' | 'hoc_tap' | 'tai_chinh' | 'nang_suat' | 'tinh_than';
  targetPerWeek: number;
  completedDates: string[]; // YYYY-MM-DD
  notes: string;
  createdAt: string;
}

export interface FlashcardItem {
  id: string;
  subjectId?: string;
  deck: string;
  front: string;
  back: string;
  // SM-2 spaced repetition state
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewDate: string; // YYYY-MM-DD
  createdAt: string;
}

export interface PomodoroRecord {
  id: string;
  subjectId?: string;
  label: string;
  durationMinutes: number;
  completedAt: string; // YYYY-MM-DDTHH:mm
}

export type AutomationChannel = 'in_app' | 'email_pending' | 'push_pending';

export interface AutomationRule {
  id: string;
  name: string;
  templateKey:
    | 'task_deadline'
    | 'daily_summary'
    | 'weekly_report'
    | 'monthly_report'
    | 'budget_alert'
    | 'study_reminder'
    | 'goal_reminder'
    | 'pending_tasks'
    | 'project_progress'
    | 'periodic_plan';
  enabled: boolean;
  frequency: 'hang_ngay' | 'hang_tuan' | 'hang_thang';
  runTime: string; // HH:mm
  channel: AutomationChannel;
  messageTemplate: string;
  lastRunAt?: string;
  lastStatus?: 'completed' | 'skipped_no_provider' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface AutomationRunLog {
  id: string;
  ruleId: string;
  ruleName: string;
  status: 'completed' | 'skipped_no_provider' | 'failed';
  summary: string;
  executedAt: string;
}

export interface KnowledgeBookmark {
  id: string;
  title: string;
  url: string;
  category: string;
  tags: string[];
  projectId?: string;
  notes: string;
  createdAt: string;
}

export interface ProjectMilestone {
  id: string;
  title: string;
  dueDate: string;
  done: boolean;
}

export interface ProjectComment {
  id: string;
  authorName: string;
  text: string;
  createdAt: string;
}

export type PriorityLevel = 'cao' | 'trung_binh' | 'thap';

export type RoutineCategory =
  | 'thuc_day'
  | 'di_ngu'
  | 'an_uong'
  | 'the_duc'
  | 'nghi_ngoi'
  | 'giai_tri'
  | 'lam_viec'
  | 'khac';

export interface RoutineActivity {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD in Asia/Ho_Chi_Minh
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  category: RoutineCategory;
  description: string;
  priority: PriorityLevel;
  completed: boolean;
  notes: string;
  repeat: 'khong' | 'hang_ngay' | 'hang_tuan';
  weekdays?: number[];
  remindBeforeMinutes: number;
  isSample?: boolean;
}

export interface DailyDeviceLog {
  date: string;
  phoneMinutes: number;
  computerMinutes: number;
  wakeTime: string;
  sleepTime: string;
  notes: string;
}

export type TransactionType = 'thu' | 'chi' | 'chuyen_khoan';

export const INCOME_CATEGORIES = [
  'Gia đình chu cấp',
  'Lương',
  'Thưởng',
  'Làm thêm',
  'Kinh doanh',
  'Thu nhập khác',
] as const;

export const EXPENSE_CATEGORIES = [
  'Ăn uống',
  'Học tập',
  'Đi lại',
  'Mua sắm',
  'Giải trí',
  'Sức khỏe',
  'Sinh hoạt',
  'Internet và điện thoại',
  'Tiền thuê nhà',
  'Các khoản phát sinh',
] as const;

export const PAYMENT_METHODS = [
  'Tiền mặt',
  'Chuyển khoản',
  'Ví điện tử',
  'Thẻ ngân hàng',
] as const;

export interface FinancialAccount {
  id: string;
  name: string;
  accountType: 'tien_mat' | 'ngan_hang' | 'vi_dien_tu';
  initialBalance: number;
  notes: string;
  isSample?: boolean;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  title: string;
  amount: number;
  dateTime: string; // YYYY-MM-DDTHH:mm
  category: string;
  source: string;
  paymentMethod: string;
  accountId?: string;
  toAccountId?: string; // Used only when type === 'chuyen_khoan'
  notes: string;
  isSample?: boolean;
}

export interface DebtRecord {
  id: string;
  debtType: 'no_phai_tra' | 'can_thu_hoi';
  personName: string;
  title: string;
  amount: number;
  paidAmount: number;
  dueDate: string;
  status: 'chua_xong' | 'da_hoan_tat';
  notes: string;
  isSample?: boolean;
}

export type BudgetPeriod = 'ngay' | 'tuan' | 'thang';

export interface Budget {
  id: string;
  period: BudgetPeriod;
  category: string;
  limitAmount: number;
  isSample?: boolean;
}

export interface SavingsContribution {
  id: string;
  amount: number;
  date: string;
  note: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  notes: string;
  contributions: SavingsContribution[];
  isSample?: boolean;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  instructor: string;
  location: string;
  durationMinutes: number;
  goal: string;
  notes: string;
  color: string;
  isSample?: boolean;
}

export type StudySessionType =
  | 'tren_lop'
  | 'hoc_them'
  | 'tu_hoc'
  | 'kiem_tra'
  | 'thi';

export interface StudySession {
  id: string;
  subjectId: string;
  title: string;
  sessionType: StudySessionType;
  date: string;
  startTime: string;
  endTime: string;
  room: string;
  completed: boolean;
  remindBeforeMinutes: number;
  notes: string;
  isSample?: boolean;
}

export type AssignmentStatus =
  | 'chua_bat_dau'
  | 'dang_thuc_hien'
  | 'da_hoan_thanh'
  | 'qua_han';

export interface Assignment {
  id: string;
  title: string;
  subjectId: string;
  description: string;
  assignedDate: string;
  dueDate: string;
  priority: PriorityLevel;
  status: AssignmentStatus;
  referenceLink: string;
  notes: string;
  isSample?: boolean;
}

export interface StudyGrade {
  id: string;
  subjectId: string;
  assessmentName: string;
  score: number;
  maxScore: number;
  date: string;
  notes: string;
  isSample?: boolean;
}

export interface StudyMaterial {
  id: string;
  subjectId: string;
  title: string;
  materialType: 'lien_ket' | 'ghi_chu' | 'tep';
  contentOrUrl: string;
  createdAt: string;
  isSample?: boolean;
}

export type TodoStatus = 'chua_xong' | 'dang_lam' | 'hoan_thanh';

export interface TodoItem {
  id: string;
  title: string;
  details: string;
  createdAt: string;
  dueDate: string;
  reminderTime: string;
  repeat: 'khong' | 'hang_ngay' | 'hang_tuan' | 'hang_thang';
  importance: PriorityLevel;
  status: TodoStatus;
  projectId?: string;
  notes: string;
  isSample?: boolean;
}

export type NoteCategory =
  | 'ghi_chu_nhanh'
  | 'y_tuong'
  | 'quan_trong'
  | 'can_nho';

export interface PersonalNote {
  id: string;
  title: string;
  content: string;
  category: NoteCategory;
  tags: string[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
  isSample?: boolean;
}

export type PlanCategory =
  | 'hoc_tap'
  | 'mua_sam'
  | 'tiet_kiem'
  | 'du_lich'
  | 'phat_trien'
  | 'muc_tieu'
  | 'khac';

export type PlanStatus =
  | 'du_kien'
  | 'dang_thuc_hien'
  | 'hoan_thanh'
  | 'tam_dung';

export interface PlanStep {
  id: string;
  title: string;
  done: boolean;
}

export interface FuturePlan {
  id: string;
  title: string;
  category: PlanCategory;
  description: string;
  startDate: string;
  targetDate: string;
  steps: PlanStep[];
  priority: PriorityLevel;
  status: PlanStatus;
  isSample?: boolean;
}

// ============================================================================
// LUMI AI TYPES
// ============================================================================

export type LumiActionType =
  | 'create_transaction'
  | 'update_transaction'
  | 'create_routine'
  | 'update_activity'
  | 'create_study_session'
  | 'create_assignment'
  | 'update_assignment'
  | 'create_todo'
  | 'update_task'
  | 'create_project'
  | 'update_project'
  | 'create_note'
  | 'update_note'
  | 'create_reminder'
  | 'create_plan'
  | 'create_savings_goal'
  | 'generate_report'
  | 'update_report'
  | 'export_report_pdf'
  | 'export_report_docx'
  | 'export_report_xlsx'
  | 'complete_todo';

export interface LumiProposedAction {
  id: string;
  actionType: LumiActionType;
  label: string;
  summary: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'confirmed' | 'cancelled' | 'failed';
  requiresConfirm?: boolean;
}

export interface LumiToolLogEntry {
  toolName: string;
  status: 'executed' | 'pending_confirm' | 'failed';
  summary: string;
  timestamp: string;
}

export interface LumiChartPayload {
  title: string;
  type: 'bar' | 'line' | 'pie';
  labels: string[];
  values: number[];
  unit?: string;
}

export interface LumiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  mode?: LumiWorkMode;
  sourceMode?: 'openai_responses' | 'gemini_api' | 'local_analytics';
  modelUsed?: string;
  responseId?: string;
  latencyMs?: number;
  totalTokens?: number;
  error?: boolean;
  fallbackFrom?: string;
  proposedActions?: LumiProposedAction[];
  toolLogs?: LumiToolLogEntry[];
  attachments?: Array<{ id: string; fileName: string; mimeType: string; summary?: string }>;
  chartData?: LumiChartPayload;
  tableData?: {
    headers: string[];
    rows: string[][];
  };
}

export interface LumiConversation {
  id: string;
  title: string;
  mode?: LumiWorkMode;
  lastResponseId?: string;
  pinned?: boolean;
  createdAt: string;
  updatedAt: string;
  messages: LumiChatMessage[];
}

export interface LumiMemoryItem {
  id: string;
  memoryType: 'ngan_han' | 'dai_han';
  memoryType6?: MemoryType6;
  category: string;
  content: string;
  createdAt: string;
  updatedAt?: string;
  expiresAt?: string;
  enabled: boolean;
}

export interface LumiPermissions {
  routine: boolean;
  finance: boolean;
  study: boolean;
  todos: boolean;
  notes: boolean;
  plans: boolean;
  allowMemory: boolean;
  allowToolProposals: boolean;
  voiceReplyEnabled: boolean;
  proactiveBudgetAlerts: boolean;
  proactiveStudyAlerts: boolean;
  proactiveScheduleAlerts: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  dailyAiLimit: number;
}

export interface LumiActionLog {
  id: string;
  actionType: string;
  description: string;
  status: 'confirmed' | 'cancelled' | 'failed';
  timestamp: string;
}

export interface LumiDocumentRecord {
  id: string;
  fileName: string;
  mimeType: string;
  uploadedAt: string;
  summary: string;
  extractedTodos: Array<{ title: string; dueDate: string }>;
  extractedNotes: Array<{ title: string; content: string }>;
}

export interface LumiConfigState {
  permissions: LumiPermissions;
  memories: LumiMemoryItem[];
  conversations: LumiConversation[];
  actionLogs: LumiActionLog[];
  documents: LumiDocumentRecord[];
  dailyUsageCount: number;
  dailyUsageDate: string;
}

export interface UserProfile {
  name: string;
  email: string;
  avatarUrl: string;
  timezone: 'Asia/Ho_Chi_Minh';
  currency: 'VNĐ';
  wakeTime: string;
  sleepTime: string;
  weeklyStudyGoalHours: number;
  monthlyStudyGoalHours: number;
  theme: 'light' | 'dark';
  browserNotifications: boolean;
}

export interface LifeMasterState {
  profile: UserProfile;
  routines: RoutineActivity[];
  deviceLogs: DailyDeviceLog[];
  accounts: FinancialAccount[];
  transactions: Transaction[];
  debts: DebtRecord[];
  budgets: Budget[];
  savingsGoals: SavingsGoal[];
  subjects: Subject[];
  studySessions: StudySession[];
  assignments: Assignment[];
  studyGrades: StudyGrade[];
  studyMaterials: StudyMaterial[];
  todos: TodoItem[];
  notes: PersonalNote[];
  plans: FuturePlan[];
  projects?: ProjectItem[];
  workspaceDocuments?: WorkspaceDocument[];
  studioReports?: StudioReport[];
  reportTemplates?: ReportTemplate[];
  habits?: HabitItem[];
  flashcards?: FlashcardItem[];
  pomodoroSessions?: PomodoroRecord[];
  automationRules?: AutomationRule[];
  knowledgeBookmarks?: KnowledgeBookmark[];
  lumi: LumiConfigState;
  lastUpdated: string;
}

export interface SmartAlert {
  id: string;
  severity: 'info' | 'warning' | 'danger';
  source: 'routine' | 'finance' | 'study' | 'todo' | 'plan';
  title: string;
  message: string;
  targetTab: NavTab;
  timestamp: string;
}

export interface SearchResultItem {
  id: string;
  module: NavTab;
  moduleLabel: string;
  title: string;
  subtitle: string;
}
