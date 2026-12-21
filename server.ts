import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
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
  ALLOWED_TRACKED_EVENTS,
  classifyUserAgent,
  computeUserAnalytics,
  computeUserDetailProfile,
  maskEmailAddress,
  paginateList,
  type TrackedActivityEventType,
} from './server/activityAnalytics.ts';
import { getConfiguredRtdbUrl } from './server/presence.ts';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  getBootstrapLock,
  getSystemConfig,
  getTrackingSettings,
  listActivityLogs,
  listAiUsageLogs,
  listAllActivityLogs,
  listAllLoginHistory,
  listAllSessions,
  recordActivityLog,
  recordAiUsageLog,
  saveSystemConfig,
  saveTrackingSettings,
} from './server/founderStore.ts';
import {
  classifyAiError,
  selectActiveAiProvider,
  shouldFallbackToGemini,
  summarizeAiUsage,
} from './server/aiProvider.ts';
import {
  getGeminiConfigStatus,
  runGeminiLumiTurn,
  streamGeminiLumiTurn,
} from './server/geminiLumi.ts';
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
import {
  EMAIL_TEMPLATES,
  getNotificationProviderStatus,
  renderEmailTemplate,
  type EmailTemplateKey,
} from './server/automationPro.ts';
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
    const overview = getAiProvidersOverview();
    res.json({
      ok: true,
      version: '8.0',
      product: 'LIFEMASTER ULTRA 4.0 — Intelligent Professional Ecosystem',
      founder: 'Nguyễn Phạm Đức Huy',
      timezone: 'Asia/Ho_Chi_Minh',
      currency: 'VNĐ',
      aiConfigured: overview.activeProvider !== 'none',
      aiProvider: overview.activeProvider,
      aiModel: overview.activeModel,
    });
  });

  app.get('/api/system/ai-status', (_req, res) => {
    const overview = getAiProvidersOverview();
    const active = overview.activeProvider;
    res.json({
      configured: active !== 'none',
      provider: active,
      model: overview.activeModel,
      fastModel: active === 'openai_responses' ? overview.openai.fastModel : overview.geminiOptional.model,
      reasoningMode: active === 'openai_responses' ? overview.openai.reasoningMode : 'thinking_level',
      maxOutputTokens: overview.openai.maxOutputTokens,
      timeoutMs: overview.openai.timeoutMs,
      maxRetries: overview.openai.maxRetries,
      openaiConfigured: overview.openai.configured,
      geminiConfigured: overview.geminiOptional.configured,
      streamingSupported: active !== 'none',
    });
  });

  app.get('/api/system/ai-providers', (_req, res) => {
    res.json(getAiProvidersOverview());
  });

  app.get('/api/admin/ai-usage', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const limitParam = Math.max(1, Math.min(500, Number(req.query.limit) || 120));
    const logs = listAiUsageLogs(limitParam);
    const summary = summarizeAiUsage(listAiUsageLogs(500));
    res.json({
      ok: true,
      summary,
      logs,
      providers: getAiProvidersOverview(),
    });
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
        version: 'LIFEMASTER ULTRA 4.0',
        uptimeSeconds: Math.round(process.uptime()),
        timezone: 'Asia/Ho_Chi_Minh',
        currency: 'VNĐ',
        firebaseProjectConfigured: true,
        realtimeDatabaseConfigured: Boolean(
          getConfiguredRtdbUrl(firebaseConfig as Record<string, unknown>),
        ),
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
      version: 'LIFEMASTER ULTRA 4.0',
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

  // ============================================================================
  // USER & ACTIVITY CENTER (LIFEMASTER ULTRA 4.0) — Super Admin Only
  // ============================================================================
  app.get('/api/admin/activity-center/analytics', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const days = Number(req.query.days ?? 30);
    const sessions = listAllSessions();
    const analytics = computeUserAnalytics(
      listAllActivityLogs(),
      sessions,
      Number.isFinite(days) ? days : 30,
    );
    const rtdbConfigured = Boolean(
      getConfiguredRtdbUrl(firebaseConfig as Record<string, unknown>),
    );
    const activeSessionCount = sessions.filter((s) => s.status === 'active').length;
    res.json({
      ok: true,
      analytics,
      trackingSettings: getTrackingSettings(),
      presence: {
        rtdbConfigured,
        onlineCount: null,
        inactiveCount: null,
        offlineCount: null,
        activeSessionCount,
        status: rtdbConfigured ? 'LIVE' : 'UNKNOWN',
        note: rtdbConfigured
          ? 'Firebase Realtime Database đã được cấu hình. Đọc trạng thái online trực tiếp từ nhánh status/{uid}/connections.'
          : 'Firebase Realtime Database (databaseURL) chưa được kích hoạt nên không hiển thị số người online giả.',
      },
    });
  });

  app.get('/api/admin/activity-center/account-summaries', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const logins = listAllLoginHistory();
    const sessions = listAllSessions();
    const events = listAllActivityLogs();
    const map: Record<
      string,
      {
        uid: string;
        emailMasked: string;
        provider: string;
        lastLoginAt: string | null;
        lastActiveAt: string | null;
        recentModule: string | null;
        activeSessions: number;
        totalSessions: number;
        totalEvents: number;
      }
    > = {};

    const ensure = (uid: string, emailMasked: string, provider = 'google.com') => {
      if (!map[uid]) {
        map[uid] = {
          uid,
          emailMasked,
          provider,
          lastLoginAt: null,
          lastActiveAt: null,
          recentModule: null,
          activeSessions: 0,
          totalSessions: 0,
          totalEvents: 0,
        };
      }
      return map[uid];
    };

    for (const l of logins) {
      const entry = ensure(l.uid, l.emailMasked, l.provider || 'google.com');
      if (l.eventType === 'login' || l.eventType === 'session_start' || l.eventType === 'register') {
        if (!entry.lastLoginAt || l.timestamp > entry.lastLoginAt) {
          entry.lastLoginAt = l.timestamp;
        }
      }
      if (l.provider) entry.provider = l.provider;
    }
    for (const s of sessions) {
      const entry = ensure(s.uid, s.emailMasked, s.provider || 'google.com');
      entry.totalSessions += 1;
      if (s.status === 'active') entry.activeSessions += 1;
      if (!entry.lastActiveAt || s.lastSeenAt > entry.lastActiveAt) {
        entry.lastActiveAt = s.lastSeenAt;
      }
    }
    for (const e of events) {
      const entry = ensure(e.uid, e.emailMasked);
      entry.totalEvents += 1;
      if (!entry.lastActiveAt || e.timestamp > entry.lastActiveAt) {
        entry.lastActiveAt = e.timestamp;
        if (e.moduleName && e.moduleName !== 'auth') {
          entry.recentModule = e.moduleName;
        }
      } else if (!entry.recentModule && e.moduleName && e.moduleName !== 'auth') {
        entry.recentModule = e.moduleName;
      }
    }

    res.json({ ok: true, summaries: map });
  });

  app.get('/api/admin/activity-center/logins', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const dateQ = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const filtered = listAllLoginHistory().filter((item) => {
      if (q && !`${item.emailMasked} ${item.uid} ${item.sessionId}`.toLowerCase().includes(q)) {
        return false;
      }
      if (dateQ && !item.timestamp.startsWith(dateQ)) return false;
      return true;
    });
    const paged = paginateList(filtered, Number(req.query.page ?? 1), Number(req.query.limit ?? 25));
    res.json({ ok: true, ...paged });
  });

  app.get('/api/admin/activity-center/sessions', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const paged = paginateList(
      listAllSessions(),
      Number(req.query.page ?? 1),
      Number(req.query.limit ?? 25),
    );
    res.json({ ok: true, ...paged });
  });

  app.get('/api/admin/activity-center/presence', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const rtdbConfigured = Boolean(
      getConfiguredRtdbUrl(firebaseConfig as Record<string, unknown>),
    );
    const sessions = listAllSessions();
    res.json({
      ok: true,
      rtdbConfigured,
      onlineCount: null,
      inactiveCount: null,
      offlineCount: null,
      activeSessionCount: sessions.filter((s) => s.status === 'active').length,
      status: rtdbConfigured ? 'LIVE' : 'UNKNOWN',
      message: rtdbConfigured
        ? 'Firebase Realtime Database đã được cấu hình. Đọc trạng thái online trực tiếp từ Realtime Database.'
        : 'Chưa cấu hình Firebase Realtime Database (databaseURL) cho connectedRef + onDisconnect. Không hiển thị số người đang online giả.',
    });
  });

  app.get('/api/admin/activity-center/user-profile/:uid', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'UID không hợp lệ.' });
      return;
    }
    recordSecurityAudit({
      eventType: 'admin_data_viewed',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/activity-center/user-profile/${targetUid}`,
      targetUid,
      status: 'allowed',
      detail: 'Founder/Super Admin xem hồ sơ thống kê hoạt động tổng hợp (không đọc nội dung riêng tư).',
    });
    const profile = computeUserDetailProfile(
      targetUid,
      listAllActivityLogs(),
      listAllLoginHistory(),
      listAllSessions(),
    );
    res.json({ ok: true, profile });
  });

  // Exact REST aliases matching Admin User Management specification
  app.get('/api/admin/users/:uid', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'UID không hợp lệ.' });
      return;
    }
    recordSecurityAudit({
      eventType: 'admin_data_viewed',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/users/${targetUid}`,
      targetUid,
      status: 'allowed',
      detail: 'Founder/Super Admin xem metadata tài khoản qua /api/admin/users/:uid.',
    });
    const profile = computeUserDetailProfile(
      targetUid,
      listAllActivityLogs(),
      listAllLoginHistory(),
      listAllSessions(),
    );
    const rtdbConfigured = Boolean(
      getConfiguredRtdbUrl(firebaseConfig as Record<string, unknown>),
    );
    res.json({
      ok: true,
      uid: targetUid,
      presenceStatus: !rtdbConfigured
        ? 'UNKNOWN'
        : profile.activeSessions > 0
          ? 'ONLINE'
          : 'OFFLINE',
      metadataOnly: true,
      profile,
    });
  });

  app.get('/api/admin/users/:uid/activity', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const targetUid = String(req.params.uid || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
      res.status(400).json({ error: 'UID không hợp lệ.' });
      return;
    }
    const items = listAllActivityLogs().filter((e) => e.uid === targetUid);
    const paged = paginateList(items, Number(req.query.page ?? 1), Number(req.query.limit ?? 25));
    res.json({ ok: true, uid: targetUid, ...paged });
  });

  app.get('/api/admin/login-history', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const dateQ = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    const filtered = listAllLoginHistory().filter((item) => {
      if (q && !`${item.emailMasked} ${item.uid} ${item.sessionId}`.toLowerCase().includes(q)) {
        return false;
      }
      if (dateQ && !item.timestamp.startsWith(dateQ)) return false;
      return true;
    });
    const paged = paginateList(filtered, Number(req.query.page ?? 1), Number(req.query.limit ?? 25));
    res.json({ ok: true, ...paged });
  });

  app.get('/api/admin/online-users', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const rtdbConfigured = Boolean(
      getConfiguredRtdbUrl(firebaseConfig as Record<string, unknown>),
    );
    const activeSessions = listAllSessions().filter((s) => s.status === 'active');
    const paged = paginateList(
      activeSessions,
      Number(req.query.page ?? 1),
      Number(req.query.limit ?? 50),
    );
    res.json({
      ok: true,
      rtdbConfigured,
      status: rtdbConfigured ? 'LIVE' : 'UNKNOWN',
      onlineCount: rtdbConfigured ? null : null,
      activeSessionCount: activeSessions.length,
      message: rtdbConfigured
        ? 'Firebase Realtime Database đã cấu hình — đọc trạng thái trực tiếp từ nhánh status/{uid}/connections.'
        : 'Firebase Realtime Database (databaseURL) chưa được bật nên không trả danh sách Online giả.',
      ...paged,
    });
  });

  app.get('/api/admin/activity-center/tracking-settings', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    res.json({ ok: true, settings: getTrackingSettings() });
  });

  app.put('/api/admin/activity-center/tracking-settings', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const saved = saveTrackingSettings(req.body || {}, caller.uid);
    recordSecurityAudit({
      eventType: 'system_config_updated',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/activity-center/tracking-settings',
      status: 'allowed',
      reason: 'Cập nhật cấu hình theo dõi hoạt động người dùng',
      detail: `Theo dõi: ${saved.enabled ? 'bật' : 'tắt'}, lưu trữ: ${saved.retentionDays} ngày.`,
    });
    res.json({ ok: true, settings: saved });
  });

  app.get('/api/admin/activity-center/export', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const fmtRaw = typeof req.query.format === 'string' ? req.query.format.toLowerCase() : 'csv';
    if (!['csv', 'xlsx', 'pdf'].includes(fmtRaw)) {
      res.status(400).json({ error: 'Định dạng hỗ trợ: csv, xlsx, pdf.' });
      return;
    }
    const events = listAllActivityLogs();
    const sessions = listAllSessions();
    const analytics = computeUserAnalytics(events, sessions, 30);

    recordSecurityAudit({
      eventType: 'admin_backup_exported',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: `/api/admin/activity-center/export?format=${fmtRaw}`,
      status: 'allowed',
      detail: `Xuất báo cáo User & Activity Center (${fmtRaw.toUpperCase()}, email đã ẩn).`,
    });

    const report: StudioReport = {
      id: `rpt-ua-${Date.now()}`,
      title: 'Báo cáo Hoạt động & Người dùng — LIFE MASTER',
      reportType: 'tong_hop',
      authorName: caller.isFounder ? FOUNDER_FULL_NAME : 'Super Admin',
      summary: `Tổng hợp số liệu thực tế trong ${analytics.rangeDays} ngày gần nhất (không bao gồm mật khẩu, token hoặc nội dung riêng tư).`,
      headerText: 'LIFEMASTER ULTRA 4.0 — USER & ACTIVITY CENTER',
      footerText: 'Báo cáo quản trị (email đã ẩn bảo vệ quyền riêng tư)',
      includeToc: false,
      includeCoverPage: false,
      sections: [
        {
          id: 's1',
          title: 'Chỉ số người dùng thực tế (Distinct UID)',
          sectionType: 'metrics',
          content: 'DAU/WAU/MAU tính theo số UID riêng biệt; nhiều thiết bị cùng UID chỉ tính là 1 người dùng.',
          metrics: [
            { label: 'DAU (Hôm nay)', value: String(analytics.dau) },
            { label: 'WAU (7 ngày)', value: String(analytics.wau) },
            { label: 'MAU (30 ngày)', value: String(analytics.mau) },
            { label: 'Người dùng quay lại', value: String(analytics.returningUsers) },
            { label: 'Số phiên đăng nhập', value: String(analytics.loginSessions) },
            { label: 'Lượt dùng LUMI AI', value: String(analytics.aiUsageCount) },
          ],
        },
        {
          id: 's2',
          title: 'Nhật ký hoạt động gần đây (Email đã ẩn)',
          sectionType: 'table',
          content: `Tổng số bản ghi: ${events.length}.`,
          tableHeaders: ['Thời gian', 'UID', 'Email (ẩn)', 'Sự kiện', 'Phân hệ', 'Trạng thái'],
          tableRows: events.slice(0, 80).map((e) => [
            e.timestamp,
            e.uid,
            e.emailMasked,
            e.eventType,
            e.moduleName,
            e.status,
          ]),
        },
      ],
      versions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const name = getExportFileName('Bao-cao-Nguoi-dung-LifeMaster', fmtRaw as 'csv' | 'xlsx' | 'pdf');
    if (fmtRaw === 'pdf') {
      const buf = await exportReportToPdf(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(buf);
      return;
    }
    if (fmtRaw === 'xlsx') {
      const buf = exportReportToXlsx(report);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(buf);
      return;
    }
    const buf = exportReportToCsv(report);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(buf);
  });

  app.post('/api/admin/activity-center/accounts-export', async (req, res) => {
    const caller = await requireSuperAdmin(req, res);
    if (!caller) return;
    const fmtRaw = typeof req.body?.format === 'string' ? req.body.format.toLowerCase() : 'csv';
    if (!['csv', 'xlsx', 'pdf'].includes(fmtRaw)) {
      res.status(400).json({ error: 'Định dạng hỗ trợ: csv, xlsx, pdf.' });
      return;
    }
    const rawRows = Array.isArray(req.body?.accounts) ? req.body.accounts : [];
    const safeRows = rawRows.slice(0, 500).map((item: unknown) => {
      const r = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return [
        String(r.uid || '').slice(0, 128),
        maskEmailAddress(String(r.email || '')),
        String(r.displayName || '').slice(0, 80),
        String(r.role || 'user').slice(0, 30),
        String(r.provider || 'google.com').slice(0, 30),
        String(r.lastLoginAt || '—').slice(0, 40),
        String(r.dailyAiLimit ?? 60).slice(0, 10),
      ];
    });
    recordSecurityAudit({
      eventType: 'admin_backup_exported',
      actorUid: caller.uid,
      actorEmail: caller.email,
      targetPath: '/api/admin/activity-center/accounts-export',
      status: 'allowed',
      detail: `Xuất danh sách ${safeRows.length} tài khoản (${fmtRaw.toUpperCase()}, email đã ẩn).`,
    });
    const report: StudioReport = {
      id: `rpt-acc-${Date.now()}`,
      title: 'Danh sách Tài khoản — LIFEMASTER ULTRA 4.0',
      reportType: 'tong_hop',
      authorName: caller.isFounder ? FOUNDER_FULL_NAME : 'Super Admin',
      summary: 'Danh sách tổng hợp từ hồ sơ Cloud Firestore và lịch sử đăng nhập đã ghi nhận (email đã ẩn).',
      headerText: 'LIFEMASTER ULTRA 4.0 — FOUNDER CONTROL CENTER',
      footerText: 'Email đã được ẩn để bảo vệ quyền riêng tư',
      includeToc: false,
      includeCoverPage: false,
      sections: [
        {
          id: 'acc-1',
          title: 'Danh sách tài khoản',
          sectionType: 'table',
          content: `Tổng số tài khoản xuất: ${safeRows.length}.`,
          tableHeaders: ['UID', 'Email (ẩn)', 'Tên hiển thị', 'Vai trò', 'Provider', 'Đăng nhập cuối', 'Hạn mức AI'],
          tableRows: safeRows,
        },
      ],
      versions: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const name = getExportFileName('Danh-sach-Tai-khoan-LifeMaster', fmtRaw as 'csv' | 'xlsx' | 'pdf');
    if (fmtRaw === 'pdf') {
      const buf = await exportReportToPdf(report);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(buf);
      return;
    }
    if (fmtRaw === 'xlsx') {
      const buf = exportReportToXlsx(report);
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
      res.send(buf);
      return;
    }
    const buf = exportReportToCsv(report);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.send(buf);
  });

  // Safe authenticated user activity telemetry endpoint (strips all private payload)
  app.post('/api/activity/log', async (req, res) => {
    const caller = await requireVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Yêu cầu xác thực.' });
      return;
    }
    const rawType = typeof req.body?.eventType === 'string' ? req.body.eventType : '';
    if (!ALLOWED_TRACKED_EVENTS.has(rawType as TrackedActivityEventType)) {
      res.status(400).json({ error: 'Loại sự kiện hoạt động không hợp lệ.' });
      return;
    }
    const settings = getTrackingSettings();
    if (!settings.enabled && !['login', 'logout', 'register'].includes(rawType)) {
      res.json({ ok: true, skipped: true });
      return;
    }
    if (!settings.trackModuleOpens && rawType.startsWith('open_')) {
      res.json({ ok: true, skipped: true });
      return;
    }
    const rawSession = typeof req.body?.sessionId === 'string' ? req.body.sessionId.trim() : '';
    const safeSessionId = /^[a-zA-Z0-9_-]{6,80}$/.test(rawSession) ? rawSession : undefined;
    const rawProvider = typeof req.body?.provider === 'string' ? req.body.provider.trim() : '';
    const safeProvider = ['google.com', 'password', 'apple.com'].includes(rawProvider)
      ? rawProvider
      : 'google.com';
    const uaInfo = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
    const entry = recordActivityLog({
      uid: caller.uid,
      email: caller.email,
      eventType: rawType as TrackedActivityEventType,
      moduleName: typeof req.body?.moduleName === 'string' ? req.body.moduleName : 'workspace',
      sessionId: safeSessionId,
      provider: safeProvider,
      deviceCategory: uaInfo.deviceCategory,
      browserCategory: uaInfo.browserCategory,
      durationMs: typeof req.body?.durationMs === 'number' ? req.body.durationMs : undefined,
      status: req.body?.status === 'failed' ? 'failed' : 'success',
      meta: typeof req.body?.meta === 'string' ? req.body.meta : '',
      verifiedByServer: false,
    });
    res.json({ ok: true, id: entry.id });
  });

  // Protected OpenAI Responses API endpoint for LUMI AI
  app.post('/api/lumi/respond', async (req, res) => {
    // Allow auth check: require verified Firebase token when Authorization header is present,
    // or require auth in production mode.
    let lumiCaller: Awaited<ReturnType<typeof requireVerifiedCaller>> = null;
    const authHeader = req.headers.authorization;
    if (authHeader) {
      lumiCaller = await requireVerifiedCaller(req);
      if (!lumiCaller) {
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
    res.on('close', () => {
      if (!res.writableEnded) {
        controller.abort();
      }
    });

    const activeProvider = selectActiveAiProvider(process.env);
    const startedAt = Date.now();

    const mapToolCalls = (rawCalls: Array<{ name: string; args: Record<string, unknown> }>) => {
      const proposedActions: LumiProposedAction[] = [];
      const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
      for (let i = 0; i < rawCalls.length; i++) {
        const tc = rawCalls[i];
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
      return { proposedActions, readToolCalls };
    };

    if (activeProvider === 'none') {
      res.status(200).json({
        configured: false,
        sourceMode: 'local_analytics',
        errorCode: 'api_key_missing',
        answer: '',
        proposedActions: [],
        readToolCalls: [],
        message:
          'Máy chủ chưa cấu hình OPENAI_API_KEY hoặc GEMINI_API_KEY (Settings → Secrets). LUMI đang chạy chế độ phân tích dữ liệu cục bộ.',
      });
      return;
    }

    if (activeProvider === 'openai_responses') {
      const result = await runLumiResponsesTurn({
        question,
        mode,
        contextText,
        history,
        previousResponseId,
        allowTools,
        signal: controller.signal,
      });
      const latencyMs = Date.now() - startedAt;

      if (result.error) {
        const classified = classifyAiError(result.error, 'OpenAI Responses API');
        recordAiUsageLog({
          uid: lumiCaller?.uid || 'dev-anonymous',
          email: lumiCaller?.email || 'dev@local',
          provider: 'openai_responses',
          model: result.modelUsed || getOpenAIConfigStatus().model,
          mode,
          endpoint: 'respond',
          latencyMs,
          status: classified.code === 'aborted' ? 'aborted' : 'error',
          errorCode: classified.code,
        });

        if (shouldFallbackToGemini(classified.code, getGeminiConfigStatus().configured)) {
          const fallbackRes = await runGeminiLumiTurn({
            question,
            mode,
            contextText,
            history,
            allowTools,
            signal: controller.signal,
          });
          if (!fallbackRes.error) {
            const { proposedActions, readToolCalls } = mapToolCalls(fallbackRes.toolCalls);
            recordAiUsageLog({
              uid: lumiCaller?.uid || 'dev-anonymous',
              email: lumiCaller?.email || 'dev@local',
              provider: 'gemini_api',
              model: fallbackRes.modelUsed || getGeminiConfigStatus().model,
              mode,
              endpoint: 'respond',
              inputTokens: fallbackRes.usage?.inputTokens ?? null,
              outputTokens: fallbackRes.usage?.outputTokens ?? null,
              totalTokens: fallbackRes.usage?.totalTokens ?? null,
              latencyMs: fallbackRes.latencyMs,
              status: 'success',
            });
            res.json({
              configured: true,
              sourceMode: fallbackRes.sourceMode,
              modelUsed: fallbackRes.modelUsed,
              responseId: fallbackRes.responseId,
              answer: fallbackRes.answer,
              proposedActions,
              readToolCalls,
              usage: fallbackRes.usage,
              latencyMs: fallbackRes.latencyMs,
              fallbackFrom: 'openai_responses',
              fallbackReason: classified.userMessage,
            });
            return;
          }
          recordAiUsageLog({
            uid: lumiCaller?.uid || 'dev-anonymous',
            email: lumiCaller?.email || 'dev@local',
            provider: 'gemini_api',
            model: fallbackRes.modelUsed || getGeminiConfigStatus().model,
            mode,
            endpoint: 'respond',
            latencyMs: fallbackRes.latencyMs,
            status: fallbackRes.errorCode === 'aborted' ? 'aborted' : 'error',
            errorCode: fallbackRes.errorCode,
          });
        }

        res.status(classified.code === 'aborted' ? 499 : 502).json({
          configured: true,
          sourceMode: 'local_analytics',
          code: classified.code,
          errorCode: classified.code,
          retryable: classified.retryable,
          latencyMs,
          error: classified.userMessage,
        });
        return;
      }

      const { proposedActions, readToolCalls } = mapToolCalls(result.toolCalls);
      recordAiUsageLog({
        uid: lumiCaller?.uid || 'dev-anonymous',
        email: lumiCaller?.email || 'dev@local',
        provider: 'openai_responses',
        model: result.modelUsed || getOpenAIConfigStatus().model,
        mode,
        endpoint: 'respond',
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        totalTokens:
          result.usage
            ? (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0)
            : null,
        latencyMs,
        status: 'success',
      });

      if (lumiCaller) {
        const uaInfo = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
        recordActivityLog({
          uid: lumiCaller.uid,
          email: lumiCaller.email,
          eventType: 'use_lumi_ai',
          moduleName: 'lumi',
          deviceCategory: uaInfo.deviceCategory,
          browserCategory: uaInfo.browserCategory,
          durationMs: latencyMs,
          status: 'success',
          meta: `openai:${mode}`,
          verifiedByServer: true,
        });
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
        latencyMs,
      });
      return;
    }

    // Active provider: real Gemini Interactions API fallback
    const geminiResult = await runGeminiLumiTurn({
      question,
      mode,
      contextText,
      history,
      allowTools,
      signal: controller.signal,
    });

    if (geminiResult.error) {
      recordAiUsageLog({
        uid: lumiCaller?.uid || 'dev-anonymous',
        email: lumiCaller?.email || 'dev@local',
        provider: 'gemini_api',
        model: geminiResult.modelUsed || getGeminiConfigStatus().model,
        mode,
        endpoint: 'respond',
        latencyMs: geminiResult.latencyMs,
        status: geminiResult.errorCode === 'aborted' ? 'aborted' : 'error',
        errorCode: geminiResult.errorCode,
      });
      res.status(geminiResult.errorCode === 'aborted' ? 499 : 502).json({
        configured: true,
        sourceMode: 'local_analytics',
        code: geminiResult.errorCode || 'upstream_error',
        errorCode: geminiResult.errorCode || 'upstream_error',
        retryable: Boolean(geminiResult.retryable),
        latencyMs: geminiResult.latencyMs,
        error: geminiResult.error,
      });
      return;
    }

    const { proposedActions, readToolCalls } = mapToolCalls(geminiResult.toolCalls);
    recordAiUsageLog({
      uid: lumiCaller?.uid || 'dev-anonymous',
      email: lumiCaller?.email || 'dev@local',
      provider: 'gemini_api',
      model: geminiResult.modelUsed || getGeminiConfigStatus().model,
      mode,
      endpoint: 'respond',
      inputTokens: geminiResult.usage?.inputTokens ?? null,
      outputTokens: geminiResult.usage?.outputTokens ?? null,
      totalTokens: geminiResult.usage?.totalTokens ?? null,
      latencyMs: geminiResult.latencyMs,
      status: 'success',
    });

    if (lumiCaller) {
      const uaInfo = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
      recordActivityLog({
        uid: lumiCaller.uid,
        email: lumiCaller.email,
        eventType: 'use_lumi_ai',
        moduleName: 'lumi',
        deviceCategory: uaInfo.deviceCategory,
        browserCategory: uaInfo.browserCategory,
        durationMs: geminiResult.latencyMs,
        status: 'success',
        meta: `gemini:${mode}`,
        verifiedByServer: true,
      });
    }

    res.json({
      configured: true,
      sourceMode: geminiResult.sourceMode,
      modelUsed: geminiResult.modelUsed,
      responseId: geminiResult.responseId,
      answer: geminiResult.answer,
      proposedActions,
      readToolCalls,
      usage: geminiResult.usage,
      latencyMs: geminiResult.latencyMs,
    });
  });

  // Real-time SSE Streaming endpoint for LUMI AI chat
  app.post('/api/lumi/stream', async (req, res) => {
    let lumiCaller: Awaited<ReturnType<typeof requireVerifiedCaller>> = null;
    const authHeader = req.headers.authorization;
    if (authHeader) {
      lumiCaller = await requireVerifiedCaller(req);
      if (!lumiCaller) {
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
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const mapOneTool = (tc: { name: string; args: Record<string, unknown> }, index: number) => {
      if (READ_ONLY_TOOLS.has(tc.name)) {
        return { kind: 'read' as const, item: { toolName: tc.name, args: tc.args } };
      }
      const mapped = TOOL_ACTION_LABELS[tc.name];
      if (mapped) {
        return {
          kind: 'action' as const,
          item: {
            id: `act-${Date.now()}-${index}`,
            actionType: mapped.actionType,
            label: mapped.label,
            summary: summarizeProposedTool(tc.name, tc.args),
            payload: tc.args,
            status: 'pending' as const,
            requiresConfirm: mapped.requiresConfirm,
          },
        };
      }
      return null;
    };

    const activeProvider = selectActiveAiProvider(process.env);
    if (activeProvider === 'none') {
      sendEvent('done', {
        configured: false,
        sourceMode: 'local_analytics',
        errorCode: 'api_key_missing',
        answer: '',
        proposedActions: [],
        readToolCalls: [],
        message: 'Máy chủ chưa cấu hình OPENAI_API_KEY hoặc GEMINI_API_KEY (Settings → Secrets). LUMI đang chạy chế độ phân tích dữ liệu cục bộ.',
      });
      res.end();
      return;
    }

    const startedAt = Date.now();
    try {
      if (activeProvider === 'gemini_api') {
        const proposedActions: LumiProposedAction[] = [];
        const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
        let toolIdx = 0;

        const streamRes = await streamGeminiLumiTurn({
          question,
          mode,
          contextText,
          history,
          allowTools,
          signal: controller.signal,
          onMeta: (meta) => {
            sendEvent('meta', {
              configured: true,
              sourceMode: meta.provider,
              modelUsed: meta.modelUsed,
              mode,
            });
          },
          onDelta: (text) => {
            sendEvent('delta', { text });
          },
          onToolCall: (tc) => {
            const mapped = mapOneTool(tc, toolIdx++);
            if (!mapped) return;
            if (mapped.kind === 'read') {
              readToolCalls.push(mapped.item);
              sendEvent('tool', { kind: 'read', ...mapped.item });
            } else {
              proposedActions.push(mapped.item);
              sendEvent('tool', { kind: 'action', action: mapped.item });
            }
          },
        });

        recordAiUsageLog({
          uid: lumiCaller?.uid || 'dev-anonymous',
          email: lumiCaller?.email || 'dev@local',
          provider: 'gemini_api',
          model: streamRes.modelUsed || getGeminiConfigStatus().model,
          mode,
          endpoint: 'stream',
          inputTokens: streamRes.usage?.inputTokens ?? null,
          outputTokens: streamRes.usage?.outputTokens ?? null,
          totalTokens: streamRes.usage?.totalTokens ?? null,
          latencyMs: streamRes.latencyMs,
          status: streamRes.error
            ? streamRes.errorCode === 'aborted'
              ? 'aborted'
              : 'error'
            : 'success',
          errorCode: streamRes.errorCode,
        });

        if (streamRes.error && streamRes.errorCode !== 'aborted') {
          sendEvent('error', {
            errorCode: streamRes.errorCode || 'upstream_error',
            error: streamRes.error,
            retryable: Boolean(streamRes.retryable),
          });
          res.end();
          return;
        }

        if (lumiCaller && !streamRes.error) {
          const uaInfo = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
          recordActivityLog({
            uid: lumiCaller.uid,
            email: lumiCaller.email,
            eventType: 'use_lumi_ai',
            moduleName: 'lumi',
            deviceCategory: uaInfo.deviceCategory,
            browserCategory: uaInfo.browserCategory,
            durationMs: streamRes.latencyMs,
            status: 'success',
            meta: `gemini-stream:${mode}`,
            verifiedByServer: true,
          });
        }

        sendEvent('done', {
          configured: true,
          sourceMode: 'gemini_api',
          modelUsed: streamRes.modelUsed,
          responseId: streamRes.responseId,
          answer: streamRes.answer,
          proposedActions,
          readToolCalls,
          usage: streamRes.usage,
          latencyMs: streamRes.latencyMs,
          aborted: streamRes.errorCode === 'aborted',
        });
        res.end();
        return;
      }

      // OpenAI Responses API path (emit meta -> single delta -> done cleanly)
      const openaiModel = getOpenAIConfigStatus().model;
      sendEvent('meta', {
        configured: true,
        sourceMode: 'openai_responses',
        modelUsed: openaiModel,
        mode,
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
      const latencyMs = Date.now() - startedAt;

      if (result.error) {
        const classified = classifyAiError(result.error, 'OpenAI Responses API');
        recordAiUsageLog({
          uid: lumiCaller?.uid || 'dev-anonymous',
          email: lumiCaller?.email || 'dev@local',
          provider: 'openai_responses',
          model: result.modelUsed || openaiModel,
          mode,
          endpoint: 'stream',
          latencyMs,
          status: classified.code === 'aborted' ? 'aborted' : 'error',
          errorCode: classified.code,
        });

        if (shouldFallbackToGemini(classified.code, getGeminiConfigStatus().configured)) {
          const proposedActions: LumiProposedAction[] = [];
          const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
          let toolIdx = 0;

          const streamRes = await streamGeminiLumiTurn({
            question,
            mode,
            contextText,
            history,
            allowTools,
            signal: controller.signal,
            onMeta: (meta) => {
              sendEvent('meta', {
                configured: true,
                sourceMode: meta.provider,
                modelUsed: meta.modelUsed,
                mode,
                fallbackFrom: 'openai_responses',
                fallbackReason: classified.userMessage,
              });
            },
            onDelta: (text) => {
              sendEvent('delta', { text });
            },
            onToolCall: (tc) => {
              const mapped = mapOneTool(tc, toolIdx++);
              if (!mapped) return;
              if (mapped.kind === 'read') {
                readToolCalls.push(mapped.item);
                sendEvent('tool', { kind: 'read', ...mapped.item });
              } else {
                proposedActions.push(mapped.item);
                sendEvent('tool', { kind: 'action', action: mapped.item });
              }
            },
          });

          recordAiUsageLog({
            uid: lumiCaller?.uid || 'dev-anonymous',
            email: lumiCaller?.email || 'dev@local',
            provider: 'gemini_api',
            model: streamRes.modelUsed || getGeminiConfigStatus().model,
            mode,
            endpoint: 'stream',
            inputTokens: streamRes.usage?.inputTokens ?? null,
            outputTokens: streamRes.usage?.outputTokens ?? null,
            totalTokens: streamRes.usage?.totalTokens ?? null,
            latencyMs: streamRes.latencyMs,
            status: streamRes.error
              ? streamRes.errorCode === 'aborted'
                ? 'aborted'
                : 'error'
              : 'success',
            errorCode: streamRes.errorCode,
          });

          if (!streamRes.error || streamRes.errorCode === 'aborted') {
            sendEvent('done', {
              configured: true,
              sourceMode: 'gemini_api',
              modelUsed: streamRes.modelUsed,
              responseId: streamRes.responseId,
              answer: streamRes.answer,
              proposedActions,
              readToolCalls,
              usage: streamRes.usage,
              latencyMs: streamRes.latencyMs,
              fallbackFrom: 'openai_responses',
              fallbackReason: classified.userMessage,
              aborted: streamRes.errorCode === 'aborted',
            });
            res.end();
            return;
          }
        }

        sendEvent('error', {
          errorCode: classified.code,
          error: classified.userMessage,
          retryable: classified.retryable,
        });
        res.end();
        return;
      }

      const proposedActions: LumiProposedAction[] = [];
      const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
      result.toolCalls.forEach((tc, idx) => {
        const mapped = mapOneTool(tc, idx);
        if (!mapped) return;
        if (mapped.kind === 'read') {
          readToolCalls.push(mapped.item);
          sendEvent('tool', { kind: 'read', ...mapped.item });
        } else {
          proposedActions.push(mapped.item);
          sendEvent('tool', { kind: 'action', action: mapped.item });
        }
      });

      if (result.answer) {
        sendEvent('delta', { text: result.answer });
      }

      recordAiUsageLog({
        uid: lumiCaller?.uid || 'dev-anonymous',
        email: lumiCaller?.email || 'dev@local',
        provider: 'openai_responses',
        model: result.modelUsed || openaiModel,
        mode,
        endpoint: 'stream',
        inputTokens: result.usage?.inputTokens ?? null,
        outputTokens: result.usage?.outputTokens ?? null,
        totalTokens:
          result.usage
            ? (result.usage.inputTokens ?? 0) + (result.usage.outputTokens ?? 0)
            : null,
        latencyMs,
        status: 'success',
      });

      if (lumiCaller) {
        const uaInfo = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
        recordActivityLog({
          uid: lumiCaller.uid,
          email: lumiCaller.email,
          eventType: 'use_lumi_ai',
          moduleName: 'lumi',
          deviceCategory: uaInfo.deviceCategory,
          browserCategory: uaInfo.browserCategory,
          durationMs: latencyMs,
          status: 'success',
          meta: `openai-stream:${mode}`,
          verifiedByServer: true,
        });
      }

      sendEvent('done', {
        configured: true,
        sourceMode: result.sourceMode,
        modelUsed: result.modelUsed,
        responseId: result.responseId,
        answer: result.answer,
        proposedActions,
        readToolCalls,
        usage: result.usage,
        latencyMs,
      });
    } catch (err) {
      const classified = classifyAiError(err, 'LUMI AI');
      sendEvent('error', {
        errorCode: classified.code,
        error: classified.userMessage,
        retryable: classified.retryable,
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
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
    res.on('close', () => {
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
      const activeProvider = selectActiveAiProvider(process.env);
      if (activeProvider === 'none') {
        emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'skipped', 'Chưa cấu hình OPENAI_API_KEY hoặc GEMINI_API_KEY');
        emitStep('draft_output', 'Tổng hợp kết quả trung thực', 'done', 'Trả về trạng thái cấu hình và gợi ý bước tiếp theo');
        sendEvent('done', {
          configured: false,
          sourceMode: 'local_analytics',
          answer: '',
          proposedActions: [],
          readToolCalls: [],
          message:
            'Máy chủ chưa cấu hình OPENAI_API_KEY hoặc GEMINI_API_KEY (Settings → Secrets). LUMI Agent đang chuyển về phân tích dữ liệu cục bộ.',
        });
        res.end();
        return;
      }

      const agentStartedAt = Date.now();
      const result =
        activeProvider === 'openai_responses'
          ? await runLumiResponsesTurn({
              question: goal,
              mode,
              contextText,
              history: [],
              allowTools: req.body?.allowTools !== false,
              signal: controller.signal,
            })
          : await runGeminiLumiTurn({
              question: goal,
              mode,
              contextText,
              history: [],
              allowTools: req.body?.allowTools !== false,
              signal: controller.signal,
            });
      const agentLatencyMs = Date.now() - agentStartedAt;

      let usedProvider: 'openai_responses' | 'gemini_api' = activeProvider;
      let finalResult = result;
      let fallbackReason: string | undefined;

      if (finalResult.error) {
        const classified = classifyAiError(finalResult.error, activeProvider === 'openai_responses' ? 'OpenAI' : 'Gemini API');
        recordAiUsageLog({
          uid: 'agent-session',
          email: 'agent@local',
          provider: activeProvider,
          model: finalResult.modelUsed || (activeProvider === 'openai_responses' ? getOpenAIConfigStatus().model : getGeminiConfigStatus().model),
          mode,
          endpoint: 'agent',
          latencyMs: agentLatencyMs,
          status: classified.code === 'aborted' ? 'aborted' : 'error',
          errorCode: classified.code,
        });

        if (activeProvider === 'openai_responses' && shouldFallbackToGemini(classified.code, getGeminiConfigStatus().configured)) {
          fallbackReason = classified.userMessage;
          const fbRes = await runGeminiLumiTurn({
            question: goal,
            mode,
            contextText,
            history: [],
            allowTools: req.body?.allowTools !== false,
            signal: controller.signal,
          });
          if (!fbRes.error) {
            usedProvider = 'gemini_api';
            finalResult = fbRes;
          } else {
            recordAiUsageLog({
              uid: 'agent-session',
              email: 'agent@local',
              provider: 'gemini_api',
              model: fbRes.modelUsed || getGeminiConfigStatus().model,
              mode,
              endpoint: 'agent',
              latencyMs: fbRes.latencyMs,
              status: fbRes.errorCode === 'aborted' ? 'aborted' : 'error',
              errorCode: fbRes.errorCode,
            });
          }
        }

        if (finalResult.error) {
          emitStep('analyze', 'Lập kế hoạch & gọi công cụ phân tích', 'skipped', classified.userMessage);
          sendEvent('done', {
            configured: true,
            sourceMode: 'local_analytics',
            errorCode: classified.code,
            error: classified.userMessage,
            proposedActions: [],
            readToolCalls: [],
          });
          res.end();
          return;
        }
      }

      const proposedActions: LumiProposedAction[] = [];
      const readToolCalls: Array<{ toolName: string; args: Record<string, unknown> }> = [];
      for (let i = 0; i < finalResult.toolCalls.length; i++) {
        const tc = finalResult.toolCalls[i];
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

      const finalLatencyMs = Date.now() - agentStartedAt;
      recordAiUsageLog({
        uid: 'agent-session',
        email: 'agent@local',
        provider: usedProvider,
        model: finalResult.modelUsed || (usedProvider === 'openai_responses' ? getOpenAIConfigStatus().model : getGeminiConfigStatus().model),
        mode,
        endpoint: 'agent',
        inputTokens: finalResult.usage?.inputTokens ?? null,
        outputTokens: finalResult.usage?.outputTokens ?? null,
        totalTokens: finalResult.usage
          ? 'totalTokens' in finalResult.usage && typeof finalResult.usage.totalTokens === 'number'
            ? finalResult.usage.totalTokens
            : (finalResult.usage.inputTokens ?? 0) + (finalResult.usage.outputTokens ?? 0)
          : null,
        latencyMs: finalLatencyMs,
        status: 'success',
      });

      emitStep(
        'analyze',
        'Lập kế hoạch & gọi công cụ phân tích',
        'done',
        fallbackReason
          ? `OpenAI lỗi — đã chuyển sang ${finalResult.modelUsed || usedProvider}`
          : `Hoàn tất qua ${finalResult.modelUsed || usedProvider}`,
      );
      emitStep('draft_output', 'Soạn phản hồi & đề xuất xác nhận', 'done', `${proposedActions.length} đề xuất thao tác`);

      sendEvent('done', {
        configured: true,
        sourceMode: finalResult.sourceMode,
        modelUsed: finalResult.modelUsed,
        responseId: finalResult.responseId,
        answer: finalResult.answer,
        proposedActions,
        readToolCalls,
        usage: finalResult.usage,
        latencyMs: finalLatencyMs,
        ...(fallbackReason ? { fallbackFrom: 'openai_responses', fallbackReason } : {}),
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
    res.on('close', () => {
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
      providers: getNotificationProviderStatus(process.env),
    });
  });

  app.get('/api/automations/email-templates', async (req, res) => {
    const uid = await resolveAutomationUid(req, res);
    if (!uid) return;
    res.json({ ok: true, templates: EMAIL_TEMPLATES });
  });

  app.post('/api/automations/email-templates/preview', async (req, res) => {
    const uid = await resolveAutomationUid(req, res);
    if (!uid) return;
    const key = typeof req.body?.templateKey === 'string' ? req.body.templateKey : '';
    const vars = req.body?.vars && typeof req.body.vars === 'object' ? (req.body.vars as Record<string, string>) : {};
    const rendered = renderEmailTemplate(key as EmailTemplateKey, vars);
    if (!rendered) {
      res.status(404).json({ error: 'Không tìm thấy mẫu email.' });
      return;
    }
    res.json({ ok: true, ...rendered });
  });

  app.post('/api/automations/email-templates/test-send', async (req, res) => {
    const caller = await requireVerifiedCaller(req);
    if (!caller) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập hợp lệ để gửi email thử nghiệm.' });
      return;
    }
    const provider = getNotificationProviderStatus(process.env);
    if (!provider.smtpConfigured) {
      res.status(200).json({
        ok: false,
        status: 'skipped_no_provider',
        missingVars: provider.missingSmtpVars,
        message: `Chưa gửi email thử nghiệm vì thiếu biến máy chủ: ${provider.missingSmtpVars.join(', ')}. Hệ thống không báo sent giả.`,
      });
      return;
    }
    res.status(200).json({
      ok: false,
      status: 'queued',
      message: 'Cấu hình SMTP đã có mặt nhưng cần kết nối trình gửi SMTP (nodemailer/provider API) để phát hành thực tế.',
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
    let verifiedCaller: Awaited<ReturnType<typeof requireVerifiedCaller>> = null;
    if (authHeader) {
      verifiedCaller = await requireVerifiedCaller(req);
      if (!verifiedCaller) {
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
      if (verifiedCaller) {
        const ua = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
        recordActivityLog({
          uid: verifiedCaller.uid,
          email: verifiedCaller.email,
          eventType: 'upload_document',
          moduleName: 'documents',
          status: 'success',
          deviceCategory: ua.deviceCategory,
          browserCategory: ua.browserCategory,
          meta: `mime=${mimeType.slice(0, 40)}`,
          verifiedByServer: true,
        });
      }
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
    let verifiedCaller: Awaited<ReturnType<typeof requireVerifiedCaller>> = null;
    if (authHeader) {
      verifiedCaller = await requireVerifiedCaller(req);
      if (!verifiedCaller) {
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
      const logExport = (evt: TrackedActivityEventType) => {
        if (!verifiedCaller) return;
        const ua = classifyUserAgent(typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '');
        recordActivityLog({
          uid: verifiedCaller.uid,
          email: verifiedCaller.email,
          eventType: evt,
          moduleName: 'reports',
          status: 'success',
          deviceCategory: ua.deviceCategory,
          browserCategory: ua.browserCategory,
          verifiedByServer: true,
        });
      };
      if (format === 'pdf') {
        const buf = await exportReportToPdf(report);
        logExport('export_pdf');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      if (format === 'docx') {
        const buf = await exportReportToDocx(report);
        logExport('export_docx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      if (format === 'xlsx') {
        const buf = exportReportToXlsx(report);
        logExport('export_xlsx');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
        res.setHeader('Content-Length', String(buf.byteLength));
        res.send(buf);
        return;
      }
      const buf = exportReportToCsv(report);
      logExport('export_document');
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

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: { server: httpServer },
        ws: { server: httpServer },
      },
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

  httpServer.listen(PORT, '0.0.0.0', () => {
    const overview = getAiProvidersOverview();
    console.log(
      `LIFEMASTER ULTRA 4.0 server listening on http://localhost:${PORT} (AI: ${overview.activeProvider}${overview.activeModel ? ` / ${overview.activeModel}` : ''} | OpenAI: ${overview.openai.configured ? 'configured' : 'unset'} | Gemini: ${overview.geminiOptional.configured ? 'configured' : 'unset'})`,
    );
  });
}

startServer();
