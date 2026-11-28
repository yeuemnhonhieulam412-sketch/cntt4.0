export type NavTab =
  | 'dashboard'
  | 'routine'
  | 'finance'
  | 'study'
  | 'todos'
  | 'notes'
  | 'plans'
  | 'calendar'
  | 'lumi'
  | 'reports'
  | 'settings';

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
  | 'create_routine'
  | 'create_study_session'
  | 'create_assignment'
  | 'create_todo'
  | 'create_note'
  | 'create_plan'
  | 'create_savings_goal'
  | 'complete_todo';

export interface LumiProposedAction {
  id: string;
  actionType: LumiActionType;
  label: string;
  summary: string;
  payload: Record<string, unknown>;
  status: 'pending' | 'confirmed' | 'cancelled' | 'failed';
}

export interface LumiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  sourceMode?: 'gemini_api' | 'local_analytics';
  proposedActions?: LumiProposedAction[];
  tableData?: {
    headers: string[];
    rows: string[][];
  };
}

export interface LumiConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: LumiChatMessage[];
}

export interface LumiMemoryItem {
  id: string;
  memoryType: 'ngan_han' | 'dai_han';
  category: string;
  content: string;
  createdAt: string;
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
