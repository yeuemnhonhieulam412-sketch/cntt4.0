export type EmailTemplateKey =
  | 'welcome'
  | 'verify_email'
  | 'password_reset'
  | 'task_reminder'
  | 'report_summary'
  | 'security_alert'
  | 'system_notice';

export interface EmailTemplateDef {
  key: EmailTemplateKey;
  label: string;
  subject: string;
  heading: string;
  body: string;
  ctaLabel: string;
  sampleVars: Record<string, string>;
}

export const EMAIL_TEMPLATES: EmailTemplateDef[] = [
  {
    key: 'welcome',
    label: 'Email chào mừng',
    subject: 'Chào mừng đến với LIFEMASTER ULTRA 4.0',
    heading: 'Xin chào {{name}},',
    body: 'Tài khoản LIFEMASTER ULTRA 4.0 của bạn đã sẵn sàng. Hãy bắt đầu quản lý công việc, học tập, tài chính, tài liệu và báo cáo cùng trợ lý LUMI AI.',
    ctaLabel: 'Mở Workspace',
    sampleVars: { name: 'Nguyễn Văn A' },
  },
  {
    key: 'verify_email',
    label: 'Email xác minh tài khoản',
    subject: '[LIFEMASTER ULTRA 4.0] Xác minh địa chỉ email',
    heading: 'Xác minh email của bạn',
    body: 'Vui lòng xác nhận địa chỉ email {{email}} để kích hoạt đầy đủ tính năng đồng bộ đám mây và bảo mật tài khoản.',
    ctaLabel: 'Xác minh email',
    sampleVars: { email: 'user@example.com' },
  },
  {
    key: 'password_reset',
    label: 'Email đặt lại mật khẩu',
    subject: '[LIFEMASTER ULTRA 4.0] Yêu cầu đặt lại mật khẩu',
    heading: 'Đặt lại mật khẩu an toàn',
    body: 'Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho {{email}}. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email.',
    ctaLabel: 'Đặt lại mật khẩu',
    sampleVars: { email: 'user@example.com' },
  },
  {
    key: 'task_reminder',
    label: 'Email nhắc công việc',
    subject: '[Nhắc việc] {{taskTitle}} — LIFEMASTER ULTRA 4.0',
    heading: 'Công việc sắp đến hạn',
    body: 'Công việc "{{taskTitle}}" dự kiến hoàn thành lúc {{dueTime}}. Hãy mở bảng công việc để cập nhật tiến độ.',
    ctaLabel: 'Xem công việc',
    sampleVars: { taskTitle: 'Hoàn thiện báo cáo tuần', dueTime: '17:00 hôm nay' },
  },
  {
    key: 'report_summary',
    label: 'Email tổng hợp báo cáo',
    subject: '[Báo cáo] {{reportTitle}} — LIFEMASTER ULTRA 4.0',
    heading: 'Báo cáo tổng hợp đã sẵn sàng',
    body: 'Báo cáo "{{reportTitle}}" đã được tạo từ dữ liệu thực tế trong kỳ {{period}}. {{summary}}',
    ctaLabel: 'Mở Report Studio',
    sampleVars: { reportTitle: 'Tổng kết tuần', period: 'Tuần này', summary: 'Không có số liệu giả lập.' },
  },
  {
    key: 'security_alert',
    label: 'Email cảnh báo bảo mật',
    subject: '[Cảnh báo bảo mật] {{alertTitle}}',
    heading: 'Phát hiện sự kiện bảo mật cần lưu ý',
    body: 'Hệ thống ghi nhận: {{alertTitle}} lúc {{occurredAt}}. Vui lòng kiểm tra lịch sử đăng nhập và thiết bị đang hoạt động.',
    ctaLabel: 'Kiểm tra bảo mật',
    sampleVars: { alertTitle: 'Đăng nhập từ thiết bị mới', occurredAt: '20:15 (GMT+7)' },
  },
  {
    key: 'system_notice',
    label: 'Email thông báo hệ thống',
    subject: '[Thông báo] {{title}} — LIFEMASTER ULTRA 4.0',
    heading: '{{title}}',
    body: '{{content}}',
    ctaLabel: 'Xem chi tiết',
    sampleVars: { title: 'Cập nhật phiên bản mới', content: 'LIFEMASTER ULTRA 4.0 đã hoàn tất nâng cấp bảo mật và giao diện.' },
  },
];

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function interpolateSafe(template: string, vars: Record<string, string>, htmlEscape: boolean): string {
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_m, key: string) => {
    const val = String(vars[key] ?? '').slice(0, 400);
    return htmlEscape ? escapeHtml(val) : val;
  });
}

export function renderEmailTemplate(
  key: EmailTemplateKey,
  vars?: Record<string, string>,
): { subject: string; text: string; html: string } | null {
  const tpl = EMAIL_TEMPLATES.find((t) => t.key === key);
  if (!tpl) return null;
  const merged = { ...tpl.sampleVars, ...(vars || {}) };
  const subject = interpolateSafe(tpl.subject, merged, false);
  const headingText = interpolateSafe(tpl.heading, merged, false);
  const bodyText = interpolateSafe(tpl.body, merged, false);
  const headingHtml = interpolateSafe(tpl.heading, merged, true);
  const bodyHtml = interpolateSafe(tpl.body, merged, true);

  const text = `${headingText}\n\n${bodyText}\n\n—\nLIFEMASTER ULTRA 4.0\nManage Your Life. Master Your Future.\nFounder: Nguyễn Phạm Đức Huy`;
  const html = `<!doctype html>
<html lang="vi">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <div style="background:#0b1f2e;color:#f8fafc;padding:18px 24px;">
      <strong style="font-size:15px;letter-spacing:0.3px;">LIFEMASTER ULTRA 4.0</strong>
      <div style="font-size:11px;color:#5eead4;margin-top:2px;">Manage Your Life. Master Your Future.</div>
    </div>
    <div style="padding:24px;">
      <h2 style="margin:0 0 12px;font-size:18px;color:#0f172a;">${headingHtml}</h2>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#334155;">${bodyHtml}</p>
      <div style="display:inline-block;background:#0f766e;color:#ffffff;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;">${escapeHtml(tpl.ctaLabel)}</div>
    </div>
    <div style="padding:14px 24px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
      Founder: Nguyễn Phạm Đức Huy · Tiếng Việt · Asia/Ho_Chi_Minh
    </div>
  </div>
</body>
</html>`;
  return { subject, text, html };
}

/**
 * Checks whether HH:mm falls within quiet hours [start, end), supporting overnight spans (e.g. 22:00 -> 07:00).
 */
export function isInQuietHours(timeStr: string, startStr: string, endStr: string): boolean {
  const toMin = (s: string) => {
    const m = /^(\d{2}):(\d{2})$/.exec(s);
    if (!m) return -1;
    const hh = Number(m[1]);
    const mm = Number(m[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
    return hh * 60 + mm;
  };
  const now = toMin(timeStr);
  const start = toMin(startStr);
  const end = toMin(endStr);
  if (now < 0 || start < 0 || end < 0 || start === end) return false;
  if (start < end) return now >= start && now < end;
  return now >= start || now < end;
}

export function buildExecutionKey(ruleId: string, dateStr: string, timeStr: string): string {
  const safeId = String(ruleId || 'rule').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return `${safeId}:${dateStr}:${timeStr}`;
}

export function getNotificationProviderStatus(env: NodeJS.ProcessEnv = process.env) {
  const missingSmtp = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'].filter(
    (k) => !(env[k] || '').trim(),
  );
  const missingPush = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'].filter(
    (k) => !(env[k] || '').trim(),
  );
  return {
    inAppReady: true,
    smtpConfigured: missingSmtp.length === 0,
    emailProvider: (env.EMAIL_PROVIDER || 'smtp').trim() || 'smtp',
    missingSmtpVars: missingSmtp,
    pushConfigured: missingPush.length === 0,
    missingPushVars: missingPush,
  };
}
