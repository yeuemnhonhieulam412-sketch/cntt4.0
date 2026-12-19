import fs from 'fs';
import path from 'path';
import type { AutomationRule, AutomationRunLog } from '../src/types/lifemaster.ts';

interface AutomationStore {
  rulesByUid: Record<string, AutomationRule[]>;
  logsByUid: Record<string, AutomationRunLog[]>;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const AUTO_FILE = path.join(DATA_DIR, 'automations.json');

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readStore(): AutomationStore {
  ensureDir();
  if (!fs.existsSync(AUTO_FILE)) {
    return { rulesByUid: {}, logsByUid: {} };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(AUTO_FILE, 'utf-8')) as Partial<AutomationStore>;
    return {
      rulesByUid: raw.rulesByUid ?? {},
      logsByUid: raw.logsByUid ?? {},
    };
  } catch {
    return { rulesByUid: {}, logsByUid: {} };
  }
}

function writeStore(store: AutomationStore) {
  ensureDir();
  const tmp = `${AUTO_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf-8');
  fs.renameSync(tmp, AUTO_FILE);
}

function getVNClock() {
  const now = new Date();
  const dateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now);
  return { dateStr, timeStr, iso: now.toISOString() };
}

export function listAutomations(uid: string): { rules: AutomationRule[]; logs: AutomationRunLog[] } {
  const store = readStore();
  return {
    rules: store.rulesByUid[uid] ?? [],
    logs: (store.logsByUid[uid] ?? []).slice(0, 50),
  };
}

export function syncUserAutomations(uid: string, rules: AutomationRule[]): AutomationRule[] {
  const store = readStore();
  const existing = store.rulesByUid[uid] ?? [];
  const merged = rules.slice(0, 40).map((r) => {
    const prev = existing.find((e) => e.id === r.id);
    return {
      ...r,
      lastRunAt: prev?.lastRunAt ?? r.lastRunAt,
      lastStatus: prev?.lastStatus ?? r.lastStatus,
    };
  });
  store.rulesByUid[uid] = merged;
  writeStore(store);
  return merged;
}

export function executeAutomationRule(uid: string, rule: AutomationRule, trigger: 'scheduler' | 'manual'): AutomationRunLog {
  const store = readStore();
  const clock = getVNClock();

  const needsExternalProvider = rule.channel === 'email_pending' || rule.channel === 'push_pending';
  const hasSmtp = Boolean((process.env.SMTP_HOST ?? '').trim());
  const hasPush = Boolean((process.env.VAPID_PRIVATE_KEY ?? '').trim());

  let status: AutomationRunLog['status'] = 'completed';
  let summary = `[${trigger === 'manual' ? 'Chạy thủ công' : 'Lịch tự động'}] Đã tạo thông báo nội bộ: ${rule.messageTemplate}`;

  if (rule.channel === 'email_pending' && !hasSmtp) {
    status = 'skipped_no_provider';
    summary = 'Chưa cấu hình máy chủ gửi email (SMTP_HOST) trên server — bỏ qua gửi email ngoài, chỉ ghi nhận lịch sử.';
  } else if (rule.channel === 'push_pending' && !hasPush) {
    status = 'skipped_no_provider';
    summary = 'Chưa cấu hình khóa đẩy thông báo (VAPID_PRIVATE_KEY) — bỏ qua push ngoài, chỉ ghi nhận lịch sử.';
  } else if (needsExternalProvider) {
    summary = `Đã kích hoạt quy trình qua kênh ${rule.channel}.`;
  }

  const log: AutomationRunLog = {
    id: `autolog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ruleId: rule.id,
    ruleName: rule.name,
    status,
    summary,
    executedAt: `${clock.dateStr} ${clock.timeStr}`,
  };

  store.logsByUid[uid] = [log, ...(store.logsByUid[uid] ?? [])].slice(0, 60);
  store.rulesByUid[uid] = (store.rulesByUid[uid] ?? []).map((r) =>
    r.id === rule.id ? { ...r, lastRunAt: log.executedAt, lastStatus: status } : r,
  );
  writeStore(store);
  return log;
}

export function runManualAutomation(uid: string, ruleId: string): AutomationRunLog | null {
  const { rules } = listAutomations(uid);
  const found = rules.find((r) => r.id === ruleId);
  if (!found) return null;
  return executeAutomationRule(uid, found, 'manual');
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;

export function startAutomationScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    try {
      const store = readStore();
      const clock = getVNClock();
      const dayKey = `${clock.dateStr} ${clock.timeStr}`;
      for (const [uid, rules] of Object.entries(store.rulesByUid)) {
        for (const rule of rules) {
          if (!rule.enabled) continue;
          if (rule.runTime !== clock.timeStr) continue;
          if (rule.lastRunAt === dayKey) continue; // Deduplicate within same minute
          executeAutomationRule(uid, rule, 'scheduler');
        }
      }
    } catch {
      // keep server alive
    }
  }, 60_000);
  schedulerTimer.unref?.();
}
