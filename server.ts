import express from 'express';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import type {
  AutomationChannel,
  AutomationRule,
  LifeMasterState,
  LumiActionType,
  LumiProposedAction,
  LumiWorkMode,
  ReportSection,
  StudioReport,
} from './src/types/lifemaster.ts';
import {
  createInitialSeedState,
  normalizeLifeMasterState,
} from './src/utils/seedData.ts';
import { requireSuperAdmin, requireVerifiedCaller } from './server/authVerify.ts';
import {
  FOUNDER_FULL_NAME,
  FOUNDER_TRANSFER_PHRASE,
  getConfiguredFounderEmail,
  validateFounderTransferRequest,
  validateRoleChangeRequest,
} from './server/rbac.ts';
import {
  ALLOWED_ACTIVITY_TYPES,
  canActorManageTargetAccount,
  sanitizeSystemConfigPatch,
  validateActionReason,
  validateResetEmailInput,
  type ActivityEventType,
} from './server/founderControl.ts';
import {
  getBootstrapLock,
  getSystemConfig,
  listActivityLogs,
  recordActivityLog,
  saveSystemConfig,
} from './server/founderStore.ts';
import { listSecurityAuditLogs, recordSecurityAudit } from './server/securityAudit.ts';
import {
  getAiProvidersOverview,
  getOpenAIConfigStatus,
  runLumiResponsesTurn,
  runReportAiEdit,
  scanReceiptWithOpenAI,
} from './server/openaiLumi.ts';
import {
  listAutomations,
  runManualAutomation,
  startAutomationScheduler,
  syncUserAutomations,
} from './server/automationRunner.ts';
import { parseUploadedDocument, sanitizeFileName } from './server/docParser.ts';
import {
  exportReportToCsv,
  exportReportToDocx,
  exportReportToPdf,
  exportReportToXlsx,
  getExportFileName,
} from './server/reportExporter.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'lifemaster-db.json');

function ensureDbDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readDb(): LifeMasterState {
  ensureDbDir();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialSeedState();
    writeDb(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<LifeMasterState>;
    if (!parsed || !parsed.profile || !Array.isArray(parsed.transactions)) {
      throw new Error('Invalid DB structure');
    }
    return normalizeLifeMasterState(parsed);
  } catch {
    const initial = createInitialSeedState();
    writeDb(initial);
    return initial;
  }
}

function writeDb(state: LifeMasterState): LifeMasterState {
  ensureDbDir();
  const normalized = normalizeLifeMasterState(state);
  const next: LifeMasterState = {
    ...normalized,
    lastUpdated: new Date().toISOString(),
  };
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(next, null, 2), 'utf-8');
  fs.renameSync(tmpFile, DB_FILE);
  return next;
}

const VALID_MODES: LumiWorkMode[] = ['chat', 'think', 'work', 'research', 'report', 'study'];

const TOOL_ACTION_LABELS: Record<string, { actionType: LumiActionType; label: string; requiresConfirm: boolean }> = {
  create_transaction: { actionType: 'create_transaction', label: 'Tạo giao dịch tài chính', requiresConfirm: true },
  update_transaction: { actionType: 'update_transaction', label: 'Cập nhật giao dịch', requiresConfirm: true },
  create_saving_goal: { actionType: 'create_savings_goal', label: 'Tạo mục tiêu tiết kiệm', requiresConfirm: true },
  create_activity: { actionType: 'create_routine', label: 'Thêm hoạt động sinh hoạt', requiresConfirm: true },
  update_activity: { actionType: 'update_activity', label: 'Cập nhật hoạt động sinh hoạt', requiresConfirm: true },
  create_assignment: { actionType: 'create_assignment', label: 'Thêm bài tập mới', requiresConfirm: true },
  update_assignment: { actionType: 'update_assignment', label: 'Cập nhật trạng thái bài tập', requiresConfirm: true },
  create_task: { actionType: 'create_todo', label: 'Tạo công việc mới', requiresConfirm: true },
  update_task: { actionType: 'update_task', label: 'Cập nhật công việc', requiresConfirm: true },
  create_project: { actionType: 'create_project', label: 'Tạo dự án mới', requiresConfirm: true },
  update_project: { actionType: 'update_project', label: 'Cập nhật dự án', requiresConfirm: true },
  create_note: { actionType: 'create_note', label: 'Tạo ghi chú cá nhân', requiresConfirm: true },
  update_note: { actionType: 'update_note', label: 'Cập nhật ghi chú', requiresConfirm: true },
  create_reminder: { actionType: 'create_reminder', label: 'Tạo nhắc nhở', requiresConfirm: true },
  generate_report: { actionType: 'generate_report', label: 'Tạo báo cáo trong Report Studio', requiresConfirm: true },
  update_report: { actionType: 'update_report', label: 'Cập nhật báo cáo', requiresConfirm: true },
  export_report_pdf: { actionType: 'export_report_pdf', label: 'Xuất báo cáo PDF', requiresConfirm: true },
  export_report_docx: { actionType: 'export_report_docx', label: 'Xuất báo cáo Word', requiresConfirm: true },
  export_report_xlsx: { actionType: 'export_report_xlsx', label: 'Xuất báo cáo Excel', requiresConfirm: true },
};

const READ_ONLY_TOOLS = new Set([
  'get_user_profile',
  'get_dashboard_summary',
  'search_user_data',
  'get_user_preferences',
  'get_transactions',
  'get_budget',
  'get_financial_report',
  'get_daily_schedule',
  'detect_schedule_conflicts',
  'get_subjects',
  'get_study_schedule',
  'get_study_statistics',
  'get_tasks',
  'get_project_progress',
  'search_notes',
  'get_report_status',
  'list_uploaded_files',
  'search_documents',
  'extract_document_content',
  'summarize_document',
]);

function summarizeProposedTool(name: string, args: Record<string, unknown>): string {
  switch (name) {
    case 'create_transaction': {
      const amt = Number(args.amount || 0).toLocaleString('vi-VN');
      const kind = args.type === 'thu' ? 'Thu' : args.type === 'chuyen_khoan' ? 'Chuyển khoản' : 'Chi';
      return `${kind} ${amt} ₫ • ${String(args.title || '')}`;
    }
    case 'create_activity':
      return `${String(args.title || '')} • ${String(args.date || '')} (${String(args.startTime || '')}–${String(args.endTime || '')})`;
    case 'create_task':
      return `${String(args.title || '')}${args.dueDate ? ` • Hạn ${String(args.dueDate)}` : ''}`;
    case 'create_project':
      return `${String(args.title || '')}${args.dueDate ? ` • Đích ${String(args.dueDate)}` : ''}`;
    case 'create_saving_goal':
      return `${String(args.name || '')} • ${Number(args.targetAmount || 0).toLocaleString('vi-VN')} ₫`;
    case 'generate_report':
      return `${String(args.title || 'Báo cáo mới')} (${String(args.reportType || 'tong_hop')})`;
    default:
      return String(args.title || args.name || args.id || name).slice(0, 140);
  }
}

function isValidReportPayload(body: unknown): body is StudioReport {
  if (!body || typeof body !== 'object') return false;
  const r = body as Record<string, unknown>;
  return (
    typeof r.title === 'string' &&
    r.title.trim().length > 0 &&
    Array.isArray(r.sections)
  );
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  // Lightweight security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  readDb();

  // Public health & AI status (no secrets exposed!)
  app.get('/api/health', (_req, res) => {
    const ai = getOpenAIConfigStatus();
    res.json({
      ok: true,
      version: '8.0',
      product: 'LIFE MASTER 8.0 — Intelligent Professional Ecosystem',
      founder: 'Nguyễn Phạm Đức Huy',
      timezone: 'Asia/Ho_Chi_Minh',
      currency: 'VNĐ',
      aiConfigured: ai.configured,
      aiProvider: ai.provider,
    });
  });

  app.get('/api/system/ai-status', (_req, res) => {
    const status = getOpenAIConfigStatus();
    res.json({
      configured: status.configured,
      provider: status.provider,
      model: status.model,
      fastModel: status.fastModel,
      reasoningMode: status.reasoningMode,
      maxOutputTokens: status.maxOutputTokens,
      timeoutMs: status.timeoutMs,
      maxRetries: status.maxRetries,
    });
  });

  app.get('/api/system/ai-providers', (_req, res) => {
    res.json(getAiProvidersOverview());
  });

  // ============================================================================
  // Founder Super Admin Lock & Admin Security Endpoints
  // Strictly verified via Firebase ID token Custom Claims + FOUNDER_ADMIN_EMAIL.
  // Never trusts displayName, localStorage, body UID, or Firestore role field.
  // ============================================================================
  app.get('/api/admin/me', async (req, res) => {
    const caller = await requireVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({
        error: 'Chưa xác thực hoặc email chưa được xác minh.',
      });
      return;
    }
    const founderEmail = getConfiguredFounderEmail(process.env);
    res.json({
      uid: caller.uid,
      emailVerified: caller.emailVerified,
      role: caller.role,
      claimRole: caller.claimRole,
      claimSource: caller.claimSource,
      isFounder: caller.isFounder,
      isSuperAdmin: caller.isSuperAdmin,
      isAdmin: caller.isAdmin,
      founderDisplayName: caller.isFounder ? FOUNDER_FULL_NAME : null,
      founderEnvConfigured: Boolean(founderEmail),
      customClaimActive: caller.claimRole === 'super_admin',
      adminSdkClaimProvisioning: 'awaiting_project_ownership_confirmation',
    });
  });

  app.post('/api/admin/security/verify-founder', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;

    const founderEmail = getConfiguredFounderEmail(process.env);
    const hasSuperClaim = caller.claimRole === 'super_admin';
    recordSecurityAudit({
      eventType: 'founder_verify_check',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/security/verify-founder',
      status: hasSuperClaim ? 'allowed' : 'blocked_missing_iam',
      detail: hasSuperClaim
        ? 'Đã xác minh Custom Claim role="super_admin" hợp lệ trên token.'
        : 'Khớp FOUNDER_ADMIN_EMAIL nhưng token chưa có Custom Claim role="super_admin" (chờ xác nhận quyền IAM để chạy setCustomUserClaims).',
    });

    res.json({
      ok: true,
      role: caller.role,
      claimRole: caller.claimRole,
      claimSource: caller.claimSource,
      isFounder: caller.isFounder,
      founderDisplayName: caller.isFounder ? FOUNDER_FULL_NAME : null,
      founderEnvConfigured: Boolean(founderEmail),
      customClaimActive: hasSuperClaim,
      message: hasSuperClaim
        ? 'Tài khoản đã được khóa bảo vệ bằng Firebase Custom Claim role="super_admin".'
        : 'Tài khoản khớp biến môi trường FOUNDER_ADMIN_EMAIL và đã xác minh email. Để gắn Custom Claim role="super_admin" bằng Firebase Admin SDK, cần xác nhận quyền sở hữu dự án Firebase và cấp quyền IAM roles/firebaseauth.admin cho máy chủ.',
    });
  });

  app.get('/api/admin/users', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;

    recordSecurityAudit({
      eventType: 'admin_users_list_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/users',
      status: 'blocked_missing_iam',
      detail: 'Yêu cầu liệt kê Firebase Auth users bị tạm khóa cho tới khi xác nhận quyền sở hữu dự án và IAM.',
    });

    res.status(501).json({
      error:
        'Chức năng liệt kê toàn bộ tài khoản Firebase Authentication qua Firebase Admin SDK chưa thể thực thi khi chưa xác nhận quyền sở hữu dự án Firebase và cấp quyền IAM (roles/firebaseauth.viewer). Không trả về dữ liệu giả lập.',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.post('/api/admin/roles/update', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;

    const validation = validateRoleChangeRequest({
      caller,
      targetUid: req.body?.targetUid,
      targetRole: req.body?.targetRole,
    });
    if (!validation.ok) {
      recordSecurityAudit({
        eventType: 'role_change_attempt',
        actorUid: caller.uid,
        actorEmail: caller.email,
        targetPath: '/api/admin/roles/update',
        status: 'invalid_request',
        detail: validation.error || 'Yêu cầu thay đổi vai trò không hợp lệ.',
      });
      res.status(400).json({ error: validation.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'role_change_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/roles/update',
      status: 'blocked_missing_iam',
      detail: `Đã xác thực yêu cầu đổi vai trò cho ${validation.targetUid} -> ${validation.targetRole}, chờ quyền IAM roles/firebaseauth.admin để gọi setCustomUserClaims.`,
    });

    res.status(501).json({
      error:
        'Yêu cầu hợp lệ nhưng máy chủ chưa được kích hoạt ghi Custom Claims (setCustomUserClaims) vì cần xác nhận quyền sở hữu dự án Firebase và cấp IAM roles/firebaseauth.admin.',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.post('/api/admin/founder/transfer', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;

    const founderEmail = getConfiguredFounderEmail(process.env);
    const validation = validateFounderTransferRequest({
      caller,
      configuredFounderEmail: founderEmail,
      currentEmailConfirmation: req.body?.currentEmailConfirmation,
      newEmail: req.body?.newEmail,
      confirmPhrase: req.body?.confirmPhrase,
    });
    if (!validation.ok) {
      recordSecurityAudit({
        eventType: 'founder_transfer_request',
        actorUid: caller.uid,
        actorEmail: caller.email,
        targetPath: '/api/admin/founder/transfer',
        status: 'invalid_request',
        detail: validation.error || 'Xác nhận chuyển đổi email chủ sở hữu không hợp lệ.',
      });
      res.status(400).json({ error: validation.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'founder_transfer_request',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/founder/transfer',
      status: 'blocked_missing_iam',
      detail: `Yêu cầu chuyển giao Founder đã qua kiểm tra xác nhận "${FOUNDER_TRANSFER_PHRASE}". Chờ cập nhật biến môi trường FOUNDER_ADMIN_EMAIL và quyền IAM.`,
    });

    res.status(501).json({
      error:
        'Đã xác nhận đầy đủ thông tin chuyển đổi. Để hoàn tất an toàn: (1) Cập nhật biến môi trường FOUNDER_ADMIN_EMAIL trên máy chủ sang Gmail mới, (2) Thu hồi Custom Claim cũ và cấp claim role="super_admin" cho tài khoản mới qua Admin SDK sau khi xác nhận IAM.',
      code: 'FOUNDER_TRANSFER_REQUIRES_ENV_AND_IAM',
    });
  });

  app.get('/api/admin/audit-logs', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const rawLimit = Number(req.query.limit ?? 80);
    const limitCount = Number.isFinite(rawLimit) ? Math.max(1, Math.min(200, Math.round(rawLimit))) : 80;
    res.json({
      ok: true,
      logs: listSecurityAuditLogs({
        eventType: typeof req.query.eventType === 'string' ? req.query.eventType : '',
        status: typeof req.query.status === 'string' ? req.query.status : '',
        query: typeof req.query.q === 'string' ? req.query.q : '',
        limit: limitCount,
      }),
    });
  });

  app.get('/api/admin/overview', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const founderEmail = getConfiguredFounderEmail(process.env);
    const aiProviders = getAiProvidersOverview();
    const auditLogs = listSecurityAuditLogs({ limit: 200 });
    const activityLogs = listActivityLogs({ limit: 200 });
    const deniedCount = auditLogs.filter((l) => l.status === 'denied').length;
    const blockedIamCount = auditLogs.filter((l) => l.status === 'blocked_missing_iam').length;

    res.json({
      ok: true,
      founder: {
        verified: caller.isFounder,
        displayName: caller.isFounder ? FOUNDER_FULL_NAME : null,
        claimRole: caller.claimRole,
        claimFounder: caller.claimFounder,
        claimSource: caller.claimSource,
        founderEnvConfigured: Boolean(founderEmail),
        bootstrapLock: getBootstrapLock(),
      },
      system: {
        version: 'LIFE MASTER 8.0',
        uptimeSeconds: Math.round(process.uptime()),
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VNĐ',
        firebaseProjectConfigured: true,
        realtimeDatabaseConfigured: false,
        adminSdkIamStatus: 'awaiting_project_ownership_confirmation',
        aiProviders,
      },
      counters: {
        securityDeniedCount: deniedCount,
        blockedIamCount,
        activityEventCount: activityLogs.length,
        auditEventCount: auditLogs.length,
      },
      config: getSystemConfig(),
    });
  });

  app.post('/api/admin/bootstrap-founder', async (req, res) => {
    const caller = await requireVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập bằng tài khoản đã xác minh email.' });
      return;
    }
    const founderEmail = getConfiguredFounderEmail(process.env);
    if (!founderEmail) {
      recordSecurityAudit({
        eventType: 'founder_bootstrap_attempt',
        actorUid: caller.uid,
        actorEmail: caller.email,
        targetPath: '/api/admin/bootstrap-founder',
        status: 'invalid_request',
        detail: 'Biến môi trường FOUNDER_ADMIN_EMAIL chưa được cấu hình.',
      });
      res.status(503).json({
        error: 'FOUNDER_ADMIN_EMAIL chưa được cấu hình trên máy chủ. Không thể bootstrap.',
      });
      return;
    }
    if (!caller.isFounder) {
      recordSecurityAudit({
        eventType: 'founder_bootstrap_attempt',
        actorUid: caller.uid,
        actorEmail: caller.email,
        targetPath: '/api/admin/bootstrap-founder',
        status: 'denied',
        detail: 'Tài khoản không khớp FOUNDER_ADMIN_EMAIL cố gọi bootstrap Founder (HTTP 403).',
      });
      res.status(403).json({
        error: 'Truy cập bị từ chối (HTTP 403). Chỉ Gmail chủ sở hữu đã xác minh mới được phép bootstrap.',
      });
      return;
    }
    const lock = getBootstrapLock();
    if (lock.locked) {
      res.status(409).json({
        error: 'Quá trình bootstrap Founder đã được khóa trước đó.',
        lock,
      });
      return;
    }

    recordSecurityAudit({
      eventType: 'founder_bootstrap_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/bootstrap-founder',
      targetUid: caller.uid,
      status: 'blocked_missing_iam',
      detail: 'Email Founder khớp & đã xác minh. Chờ xác nhận quyền sở hữu dự án Firebase và IAM roles/firebaseauth.admin để gán Custom Claims { role: "super_admin", founder: true }.',
    });

    res.status(501).json({
      error:
        'Đã xác minh chính xác tài khoản Founder nhưng chưa thể gán Custom Claims { role: "super_admin", founder: true } vì cần xác nhận quyền sở hữu dự án Firebase và cấp IAM roles/firebaseauth.admin cho backend.',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
      founderUid: caller.uid,
      founderDisplayName: FOUNDER_FULL_NAME,
    });
  });

  app.get('/api/admin/config', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    res.json({ ok: true, config: getSystemConfig() });
  });

  app.put('/api/admin/config', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const result = sanitizeSystemConfigPatch(req.body, getSystemConfig(), caller.uid);
    if (!result.ok || !result.config) {
      res.status(400).json({ error: result.error || 'Cấu hình không hợp lệ.' });
      return;
    }
    const saved = saveSystemConfig(result.config);
    recordSecurityAudit({
      eventType: 'system_config_updated',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/config',
      status: 'allowed',
      reason: 'Cập nhật cấu hình vận hành không chứa khóa bí mật',
      detail: `Hạn mức AI mặc định: ${saved.defaultDailyAiLimit}, bảo trì: ${saved.maintenanceMode ? 'bật' : 'tắt'}, đăng ký mới: ${saved.allowNewSignups ? 'mở' : 'khóa'}.`,
    });
    res.json({ ok: true, config: saved });
  });

  app.get('/api/admin/backup', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const backup = {
      exportedAt: new Date().toISOString(),
      version: 'LIFE MASTER 8.0',
      note: 'Bản sao lưu quản trị không chứa mật khẩu, token, khóa API hoặc nội dung tài chính/ghi chú riêng tư của người dùng.',
      config: getSystemConfig(),
      bootstrapLock: getBootstrapLock(),
      auditLogs: listSecurityAuditLogs({ limit: 200 }),
      activityLogs: listActivityLogs({ limit: 200 }),
    };
    recordSecurityAudit({
      eventType: 'admin_backup_exported',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/backup',
      status: 'allowed',
      detail: `Xuất sao lưu quản trị (${backup.auditLogs.length} audit logs, ${backup.activityLogs.length} activity logs).`,
    });
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="lifemaster-founder-backup-${new Date().toISOString().slice(0, 10)}.json"`,
    );
    res.send(JSON.stringify(backup, null, 2));
  });

  app.post('/api/admin/password/send-reset', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const emailCheck = validateResetEmailInput(req.body?.email);
    const reasonCheck = validateActionReason(req.body?.reason);
    if (!emailCheck.ok || !emailCheck.email) {
      res.status(400).json({ error: emailCheck.error });
      return;
    }
    if (!reasonCheck.ok || !reasonCheck.reason) {
      res.status(400).json({ error: reasonCheck.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'password_reset_request',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/password/send-reset',
      reason: reasonCheck.reason,
      status: 'blocked_missing_iam',
      detail: 'Yêu cầu tạo/gửi liên kết đặt lại mật khẩu hợp lệ (chờ Admin SDK IAM & provider Email/Password nếu có). Không gửi mật khẩu văn bản thuần.',
    });

    res.status(501).json({
      error:
        'Chức năng tạo liên kết đặt lại mật khẩu từ backend (generatePasswordResetLink) cần xác nhận quyền sở hữu dự án Firebase và IAM roles/firebaseauth.admin. Lưu ý: tài khoản Google Sign-In không dùng mật khẩu cục bộ nên cần đổi trực tiếp tại tài khoản Google.',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.post('/api/admin/accounts/:uid/lock', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    const targetCheck = canActorManageTargetAccount({
      actor: caller,
      targetUid,
      targetIsFounder: req.body?.targetIsFounder === true,
    });
    const reasonCheck = validateActionReason(req.body?.reason);
    if (!targetCheck.ok) {
      res.status(400).json({ error: targetCheck.error });
      return;
    }
    if (!reasonCheck.ok || !reasonCheck.reason) {
      res.status(400).json({ error: reasonCheck.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'account_lock_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/accounts/${targetUid}/lock`,
      targetUid,
      reason: reasonCheck.reason,
      status: 'blocked_missing_iam',
      detail: 'Đã kiểm tra điều kiện khóa tài khoản an toàn (chờ Admin SDK IAM roles/firebaseauth.admin để vô hiệu hóa tài khoản).',
    });

    res.status(501).json({
      error:
        'Đã xác thực yêu cầu khóa tài khoản, nhưng cần xác nhận quyền sở hữu dự án Firebase và cấp IAM roles/firebaseauth.admin để thực thi updateUser({ disabled: true }).',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.post('/api/admin/accounts/:uid/unlock', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    const targetCheck = canActorManageTargetAccount({
      actor: caller,
      targetUid,
      targetIsFounder: false,
    });
    const reasonCheck = validateActionReason(req.body?.reason);
    if (!targetCheck.ok) {
      res.status(400).json({ error: targetCheck.error });
      return;
    }
    if (!reasonCheck.ok || !reasonCheck.reason) {
      res.status(400).json({ error: reasonCheck.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'account_unlock_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/accounts/${targetUid}/unlock`,
      targetUid,
      reason: reasonCheck.reason,
      status: 'blocked_missing_iam',
      detail: 'Đã kiểm tra điều kiện mở khóa tài khoản (chờ Admin SDK IAM roles/firebaseauth.admin).',
    });

    res.status(501).json({
      error:
        'Đã xác thực yêu cầu mở khóa tài khoản, nhưng cần xác nhận quyền sở hữu dự án Firebase và cấp IAM roles/firebaseauth.admin để thực thi updateUser({ disabled: false }).',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.post('/api/admin/sessions/:uid/revoke', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    const targetCheck = canActorManageTargetAccount({
      actor: caller,
      targetUid,
      targetIsFounder: req.body?.targetIsFounder === true,
    });
    const reasonCheck = validateActionReason(req.body?.reason);
    if (!targetCheck.ok) {
      res.status(400).json({ error: targetCheck.error });
      return;
    }
    if (!reasonCheck.ok || !reasonCheck.reason) {
      res.status(400).json({ error: reasonCheck.error });
      return;
    }

    recordSecurityAudit({
      eventType: 'session_revoke_attempt',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/sessions/${targetUid}/revoke`,
      targetUid,
      reason: reasonCheck.reason,
      status: 'blocked_missing_iam',
      detail: 'Đã kiểm tra điều kiện thu hồi phiên (chờ Admin SDK IAM để gọi revokeRefreshTokens(uid) và verifyIdToken(token, true)).',
    });

    res.status(501).json({
      error:
        'Chức năng thu hồi phiên đăng nhập (revokeRefreshTokens) và kiểm tra token thu hồi cần xác nhận quyền sở hữu dự án Firebase và IAM roles/firebaseauth.admin.',
      code: 'ADMIN_SDK_IAM_CONFIRMATION_REQUIRED',
    });
  });

  app.get('/api/admin/activity-logs', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const logs = listActivityLogs({
      email: typeof req.query.email === 'string' ? req.query.email : '',
      uid: typeof req.query.uid === 'string' ? req.query.uid : '',
      eventType: typeof req.query.eventType === 'string' ? req.query.eventType : '',
      status: typeof req.query.status === 'string' ? req.query.status : '',
      date: typeof req.query.date === 'string' ? req.query.date : '',
      limit: Number(req.query.limit ?? 100),
    });
    res.json({ ok: true, logs });
  });

  // Safe authenticated user activity telemetry endpoint (strips all private payload)
  app.post('/api/activity/log', async (req, res) => {
    const caller = await requireVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Yêu cầu xác thực.' });
      return;
    }
    const rawType = typeof req.body?.eventType === 'string' ? req.body.eventType : '';
    if (!ALLOWED_ACTIVITY_TYPES.has(rawType as ActivityEventType)) {
      res.status(400).json({ error: 'Loại sự kiện hoạt động không hợp lệ.' });
      return;
    }
    const entry = recordActivityLog({
      uid: caller.uid,
      email: caller.email,
      eventType: rawType as ActivityEventType,
      moduleName: typeof req.body?.moduleName === 'string' ? req.body.moduleName : 'workspace',
      status: req.body?.status === 'failed' ? 'failed' : 'success',
      meta: typeof req.body?.meta === 'string' ? req.body.meta : '',
    });
    res.json({ ok: true, id: entry.id });
  });

  // Protected OpenAI Responses API endpoint for LUMI AI
  app.post('/api/lumi/respond', async (req, res) => {
    // Allow auth check: require verified Firebase token when Authorization header is present,
    // or require auth in production mode.
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc email chưa được xác minh.' });
        return;
      }
    } else if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Yêu cầu đăng nhập để sử dụng LUMI AI.' });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const contextText = typeof req.body?.contextText === 'string' ? req.body.contextText : '';
    const rawMode = typeof req.body?.mode === 'string' ? req.body.mode : 'chat';
    const mode: LumiWorkMode = VALID_MODES.includes(rawMode as LumiWorkMode) ? (rawMode as LumiWorkMode) : 'chat';
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .filter((m: unknown): m is { role: 'user' | 'assistant'; text: string } => {
            if (!m || typeof m !== 'object') return false;
            const item = m as Record<string, unknown>;
            return (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string';
          })
          .slice(-12)
      : [];
    const previousResponseId = typeof req.body?.previousResponseId === 'string' ? req.body.previousResponseId : undefined;
    const allowTools = req.body?.allowTools !== false;

    if (!question) {
      res.status(400).json({ error: 'Vui lòng nhập nội dung câu hỏi hoặc yêu cầu cho LUMI AI.' });
      return;
    }

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    const result = await runLumiResponsesTurn({
      question,
      mode,
      contextText,
      history,
      previousResponseId,
      allowTools,
      signal: controller.signal,
    });

    if (!result.configured) {
      res.status(200).json({
        configured: false,
        sourceMode: 'local_analytics',
        answer: '',
        proposedActions: [],
        readToolCalls: [],
        message: 'OPENAI_API_KEY chưa được cấu hình trong biến môi trường máy chủ (Settings → Secrets). LUMI đang chạy chế độ phân tích dữ liệu cục bộ.',
      });
      return;
    }

    if (result.error) {
      res.status(502).json({
        configured: true,
        sourceMode: 'local_analytics',
        code: 'OPENAI_UPSTREAM_ERROR',
        error: `Không thể gọi OpenAI Responses API: ${result.error}`,
      });
      return;
    }

    const proposedActions: LumiProposedAction[] = [];
    const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];

    for (let i = 0; i < result.toolCalls.length; i++) {
      const tc = result.toolCalls[i];
      if (READ_ONLY_TOOLS.has(tc.name)) {
        readToolCalls.push({ toolName: tc.name, args: tc.args });
        continue;
      }
      const mapped = TOOL_ACTION_LABELS[tc.name];
      if (mapped) {
        proposedActions.push({
          id: `act-${Date.now()}-${i}`,
          actionType: mapped.actionType,
          label: mapped.label,
          summary: summarizeProposedTool(tc.name, tc.args),
          payload: tc.args,
          status: 'pending',
          requiresConfirm: mapped.requiresConfirm,
        });
      }
    }

    res.json({
      configured: true,
      sourceMode: result.sourceMode,
      modelUsed: result.modelUsed,
      responseId: result.responseId,
      answer: result.answer,
      proposedActions,
      readToolCalls,
      usage: result.usage,
    });
  });

  // Compatibility alias
  app.post('/api/lumi/chat', (req, res, next) => {
    req.url = '/api/lumi/respond';
    next();
  });

  // LUMI AI Multi-Step Agent (SSE text/event-stream)
  app.post('/api/lumi/agent', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc email chưa được xác minh.' });
        return;
      }
    } else if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Yêu cầu đăng nhập để sử dụng LUMI AI Agent.' });
      return;
    }

    const goal = typeof req.body?.goal === 'string' ? req.body.goal.trim() : '';
    const contextText = typeof req.body?.contextText === 'string' ? req.body.contextText : '';
    const rawMode = typeof req.body?.mode === 'string' ? req.body.mode : 'work';
    const mode: LumiWorkMode = VALID_MODES.includes(rawMode as LumiWorkMode) ? (rawMode as LumiWorkMode) : 'work';
    if (!goal) {
      res.status(400).json({ error: 'Vui lòng nhập mục tiêu cần LUMI Agent thực hiện.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: Record<string, unknown>) => {
      if (res.writableEnded) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const emitStep = (step: string, label: string, status: 'running' | 'done' | 'skipped', detail?: string) => {
      sendEvent('step', { step, label, status, detail });
    };

    try {
      emitStep('parse_goal', 'Phân tích mục tiêu & ý định', 'running');
      emitStep('parse_goal', 'Phân tích mục tiêu & ý định', 'done', `Chế độ: ${mode.toUpperCase()}`);

      emitStep('gather_data', 'Thu thập ngữ cảnh được cấp quyền', 'running');
      const contextSize = contextText.length;
      emitStep('gather_data', 'Thu thập ngữ cảnh được cấp quyền', 'done', contextSize > 0 ? `Đã đọc ${contextSize.toLocaleString('vi-VN')} ký tự dữ liệu` : 'Không có dữ liệu đính kèm');

      emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'running');
      const aiStatus = getOpenAIConfigStatus();
      if (!aiStatus.configured) {
        emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'skipped', 'OPENAI_API_KEY chưa được cấu hình trên máy chủ');
        emitStep('draft_output', 'Tổng hợp kết quả trung thực', 'done', 'Trả về trạng thái cấu hình và gợi ý bước tiếp theo');
        sendEvent('done', {
          configured: false,
          sourceMode: 'local_analytics',
          answer: '',
          proposedActions: [],
          readToolCalls: [],
          message: 'OPENAI_API_KEY chưa được cấu hình trong biến môi trường máy chủ (Settings → Secrets). LUMI Agent chưa thể gọi mô hình AI thực tế — đang chuyển về phân tích dữ liệu cục bộ.',
        });
        res.end();
        return;
      }

      const result = await runLumiResponsesTurn({
        question: goal,
        mode,
        contextText,
        history: [],
        allowTools: req.body?.allowTools !== false,
        signal: controller.signal,
      });

      if (result.error) {
        emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'skipped', result.error);
        sendEvent('done', {
          configured: true,
          sourceMode: 'local_analytics',
          error: `Không thể gọi OpenAI Responses API: ${result.error}`,
          proposedActions: [],
          readToolCalls: [],
        });
        res.end();
        return;
      }

      const proposedActions: LumiProposedAction[] = [];
      const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
      for (let i = 0; i < result.toolCalls.length; i++) {
        const tc = result.toolCalls[i];
        if (READ_ONLY_TOOLS.has(tc.name)) {
          readToolCalls.push({ toolName: tc.name, args: tc.args });
          continue;
        }
        const mapped = TOOL_ACTION_LABELS[tc.name];
        if (mapped) {
          proposedActions.push({
            id: `agent-act-${Date.now()}-${i}`,
            actionType: mapped.actionType,
            label: mapped.label,
            summary: summarizeProposedTool(tc.name, tc.args),
            payload: tc.args,
            status: 'pending',
            requiresConfirm: mapped.requiresConfirm,
          });
        }
      }

      emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'done', `Hoàn tất qua ${result.modelUsed || aiStatus.model}`);
      emitStep('draft_output', 'Soạn phản hồi & đề xuất xác nhận', 'done', `${proposedActions.length} đề xuất thao tác`);

      sendEvent('done', {
        configured: true,
        sourceMode: result.sourceMode,
        modelUsed: result.modelUsed,
        responseId: result.responseId,
        answer: result.answer,
        proposedActions,
        readToolCalls,
        usage: result.usage,
      });
    } catch (err) {
      sendEvent('error', {
        error: err instanceof Error ? err.message : 'Lỗi không xác định trong LUMI Agent.',
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  });

  // Finance Receipt OCR Endpoint (OpenAI Vision, honest unconfigured fallback)
  app.post('/api/finance/scan-receipt', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }
    } else if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Yêu cầu đăng nhập để quét hóa đơn.' });
      return;
    }

    const base64Image = typeof req.body?.base64Image === 'string' ? req.body.base64Image : '';
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'image/jpeg';
    if (!base64Image) {
      res.status(400).json({ error: 'Vui lòng chọn ảnh hóa đơn hợp lệ.' });
      return;
    }
    if (!mimeType.startsWith('image/')) {
      res.status(400).json({ error: 'Chỉ hỗ trợ tệp hình ảnh (PNG, JPG, WEBP).' });
      return;
    }
    const rawB64 = base64Image.includes(',') ? base64Image.split(',')[1] : base64Image;
    const approxBytes = Math.ceil((rawB64.length * 3) / 4);
    if (approxBytes > 10 * 1024 * 1024) {
      res.status(413).json({ error: 'Ảnh hóa đơn vượt quá giới hạn 10MB.' });
      return;
    }

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const scanResult = await scanReceiptWithOpenAI({
      base64Image,
      mimeType,
      signal: controller.signal,
    });
    res.status(200).json(scanResult);
  });

  // Automation Center Endpoints (persistent scheduler + honest provider checks)
  const resolveAutomationUid = async (req: express.Request, res: express.Response): Promise<string | null> => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return null;
      }
      return caller.uid;
    }
    if (process.env.NODE_ENV === 'production') {
      res.status(401).json({ error: 'Yêu cầu đăng nhập để quản lý tự động hóa.' });
      return null;
    }
    return 'local-preview';
  };

  const VALID_FREQUENCIES = new Set(['hang_ngay', 'hang_tuan', 'hang_thang']);
  const VALID_CHANNELS = new Set<AutomationChannel>(['in_app', 'email_pending', 'push_pending']);
  const VALID_TEMPLATE_KEYS = new Set<AutomationRule['templateKey']>([
    'task_deadline',
    'daily_summary',
    'weekly_report',
    'monthly_report',
    'budget_alert',
    'study_reminder',
    'goal_reminder',
    'pending_tasks',
    'project_progress',
    'periodic_plan',
  ]);

  app.get('/api/automations', async (req, res) => {
    const uid = await resolveAutomationUid(req, res);
    if (!uid) return;
    const data = listAutomations(uid);
    res.json({
      ...data,
      providers: {
        smtpConfigured: Boolean((process.env.SMTP_HOST ?? '').trim()),
        pushConfigured: Boolean((process.env.VAPID_PRIVATE_KEY ?? '').trim()),
      },
    });
  });

  app.put('/api/automations', async (req, res) => {
    const uid = await resolveAutomationUid(req, res);
    if (!uid) return;
    const rawRules = Array.isArray(req.body?.rules) ? req.body.rules : null;
    if (!rawRules) {
      res.status(400).json({ error: 'Danh sách quy tắc tự động hóa không hợp lệ.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const cleanRules: AutomationRule[] = rawRules
      .filter((r: unknown): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
      .slice(0, 40)
      .map((r: Record<string, unknown>, idx: number) => {
        const freq = typeof r.frequency === 'string' && VALID_FREQUENCIES.has(r.frequency)
          ? (r.frequency as AutomationRule['frequency'])
          : 'hang_ngay';
        const channel = typeof r.channel === 'string' && VALID_CHANNELS.has(r.channel as AutomationChannel)
          ? (r.channel as AutomationChannel)
          : 'in_app';
        const templateKey = typeof r.templateKey === 'string' && VALID_TEMPLATE_KEYS.has(r.templateKey as AutomationRule['templateKey'])
          ? (r.templateKey as AutomationRule['templateKey'])
          : 'daily_summary';
        const runTimeRaw = typeof r.runTime === 'string' && /^\d{2}:\d{2}$/.test(r.runTime) ? r.runTime : '08:00';
        return {
          id: typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 80) : `auto-${Date.now()}-${idx}`,
          name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 120) : 'Quy trình tự động',
          templateKey,
          enabled: Boolean(r.enabled),
          frequency: freq,
          runTime: runTimeRaw,
          channel,
          messageTemplate: typeof r.messageTemplate === 'string' ? r.messageTemplate.slice(0, 400) : '',
          createdAt: typeof r.createdAt === 'string' ? r.createdAt : nowIso,
          updatedAt: nowIso,
        };
      });

    const saved = syncUserAutomations(uid, cleanRules);
    res.json({ ok: true, rules: saved, logs: listAutomations(uid).logs });
  });

  app.post('/api/automations/:id/run', async (req, res) => {
    const uid = await resolveAutomationUid(req, res);
    if (!uid) return;
    const ruleId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    if (!ruleId) {
      res.status(400).json({ error: 'Thiếu mã quy tắc tự động hóa.' });
      return;
    }
    const log = runManualAutomation(uid, ruleId);
    if (!log) {
      res.status(404).json({ error: 'Không tìm thấy quy tắc tự động hóa trên máy chủ. Hãy lưu/đồng bộ quy tắc trước khi chạy.' });
      return;
    }
    res.json({ ok: true, log, ...listAutomations(uid) });
  });

  // Document Parser Endpoint (PDF, DOCX, XLSX, CSV, PPTX, TXT, MD, JSON, Image metadata)
  app.post('/api/documents/parse', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }
    }

    const fileName = sanitizeFileName(typeof req.body?.fileName === 'string' ? req.body.fileName : 'tai-lieu.txt');
    const mimeType = typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'application/octet-stream';
    const base64Data = typeof req.body?.base64Data === 'string' ? req.body.base64Data : '';
    const textContent = typeof req.body?.textContent === 'string' ? req.body.textContent : '';

    if (!base64Data && !textContent) {
      res.status(400).json({ error: 'Thiếu dữ liệu tệp để phân tích.' });
      return;
    }

    let buffer: Buffer;
    if (base64Data) {
      const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
      buffer = Buffer.from(cleanBase64, 'base64');
    } else {
      buffer = Buffer.from(textContent, 'utf-8');
    }

    const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15MB
    if (buffer.byteLength > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'Tệp vượt quá giới hạn 15MB cho phép.' });
      return;
    }

    try {
      const parsed = await parseUploadedDocument({ fileName, mimeType, buffer });
      res.json({ ok: true, document: parsed });
    } catch (err) {
      res.status(500).json({
        error: `Lỗi xử lý tài liệu: ${err instanceof Error ? err.message : 'không xác định'}`,
      });
    }
  });

  // Real Binary Report Export (PDF, DOCX, XLSX, CSV)
  app.post('/api/reports/export', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }
    }

    const formatRaw = typeof req.body?.format === 'string' ? req.body.format.toLowerCase() : 'pdf';
    if (!['pdf', 'docx', 'xlsx', 'csv'].includes(formatRaw)) {
      res.status(400).json({ error: 'Định dạng xuất không hợp lệ. Hỗ trợ: pdf, docx, xlsx, csv.' });
      return;
    }
    const format = formatRaw as 'pdf' | 'docx' | 'xlsx' | 'csv';

    if (!isValidReportPayload(req.body?.report)) {
      res.status(400).json({ error: 'Cấu trúc báo cáo không hợp lệ (thiếu tiêu đề hoặc danh sách mục).' });
      return;
    }
    const report = req.body.report as StudioReport;
    const downloadName = getExportFileName(report.title, format);

    try {
      if (format === 'pdf') {
        const buf = await exportReportToPdf(report);
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      if (format === 'docx') {
        const buf = await exportReportToDocx(report);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      if (format === 'xlsx') {
        const buf = exportReportToXlsx(report);
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      const buf = exportReportToCsv(report);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Content-Length', String(buf.byteLength));
      res.send(buf);
    } catch (err) {
      res.status(500).json({
        error: `Lỗi xuất báo cáo (${format.toUpperCase()}): ${err instanceof Error ? err.message : 'không xác định'}`,
      });
    }
  });

  // AI Edit Report Section (keeps old versions on client/Firestore)
  app.post('/api/reports/ai-edit', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (authHeader) {
      const caller = await requireVerifiedCaller(req);
      if (!caller) {
        res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ.' });
        return;
      }
    }

    const title = typeof req.body?.title === 'string' ? req.body.title : 'Báo cáo';
    const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    const sections = Array.isArray(req.body?.sections) ? (req.body.sections as ReportSection[]) : [];

    if (!instruction) {
      res.status(400).json({ error: 'Vui lòng nhập yêu cầu chỉnh sửa cho LUMI AI.' });
      return;
    }

    const result = await runReportAiEdit({ title, sections, instruction });
    res.json(result);
  });

  // Legacy local fallback endpoints (kept safe & non-destructive)
  app.get('/api/data', (_req, res) => {
    try {
      res.json(readDb());
    } catch {
      res.status(500).json({ error: 'Không thể đọc cơ sở dữ liệu cục bộ.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  startAutomationScheduler();

  app.listen(PORT, '0.0.0.0', () => {
    const ai = getOpenAIConfigStatus();
    console.log(
      `LIFE MASTER 8.0 server listening on http://localhost:${PORT} (OpenAI Responses: ${ai.configured ? 'configured' : 'not configured'})`,
    );
  });
}

startServer();
