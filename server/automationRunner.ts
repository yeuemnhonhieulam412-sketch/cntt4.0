import fs from 'fs';
import path from 'path';
import type { AutomationRule, AutomationRunLog } from '../src/types/lifemaster.ts';
import {
  buildExecutionKey,
  getNotificationProviderStatus,
  isInQuietHours,
} from './automationPro.ts';

interface AutomationStore {
  rulesByUid: Record<string, AutomationRule[]>;
  logsByUid: Record<string, AutomationRunLog[]>;
  executedKeys?: string[];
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
    return { rulesByUid: {}, logsByUid: {}, executedKeys: [] };
  }
  try {
    const raw = JSON.parse(fs.readFileSync(AUTO_FILE, 'utf-8')) as Partial<AutomationStore>;
    return {
      rulesByUid: raw.rulesByUid ?? {},
      logsByUid: raw.logsByUid ?? {},
      executedKeys: Array.isArray(raw.executedKeys) ? raw.executedKeys : [],
    };
  } catch {
    return { rulesByUid: {}, logsByUid: {}, executedKeys: [] };
  }
}

function writeStore(store: AutomationStore) {
  ensureDir();
  if (Array.isArray(store.executedKeys) && store.executedKeys.length > 500) {
    store.executedKeys = store.executedKeys.slice(-500);
  }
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
    logs: (store.logsByUid[uid] ?? []).slice(0, 60),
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

export function executeAutomationRule(
  uid: string,
  rule: AutomationRule,
  trigger: 'scheduler' | 'manual',
): AutomationRunLog {
  const store = readStore();
  const clock = getVNClock();
  const execKey = buildExecutionKey(rule.id, clock.dateStr, clock.timeStr);
  const providerStatus = getNotificationProviderStatus(process.env);

  let status: AutomationRunLog['status'] = 'completed';
  let summary = `[${trigger === 'manual' ? 'Chạy thủ công' : 'Lịch tự động'} · ${execKey}] Đã ghi nhận thông báo trong ứng dụng: ${rule.messageTemplate}`;

  if (trigger === 'scheduler' && isInQuietHours(clock.timeStr, '22:00', '07:00')) {
    status = 'skipped_no_provider';
    summary = `[Giờ yên lặng 22:00–07:00] Tạm hoãn chạy tự động "${rule.name}".`;
  } else if (rule.channel === 'email_pending' && !providerStatus.smtpConfigured) {
    status = 'skipped_no_provider';
    summary = `Thiếu biến cấu hình email trên máy chủ (${providerStatus.missingSmtpVars.join(', ')}) — không gửi email giả, chỉ ghi nhật ký.`;
  } else if (rule.channel === 'push_pending' && !providerStatus.pushConfigured) {
    status = 'skipped_no_provider';
    summary = `Thiếu biến cấu hình Web Push (${providerStatus.missingPushVars.join(', ')}) — không gửi push giả, chỉ ghi nhật ký.`;
  } else if (rule.channel === 'email_pending') {
    summary = `[${execKey}] Đã sẵn sàng cấu hình ${providerStatus.emailProvider} cho quy trình "${rule.name}".`;
  } else if (rule.channel === 'push_pending') {
    summary = `[${execKey}] Đã sẵn sàng cấu hình VAPID Push cho quy trình "${rule.name}".`;
  }

  const log: AutomationRunLog = {
    id: `exec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    ruleId: rule.id,
    ruleName: rule.name,
    status,
    summary,
    executedAt: `${clock.dateStr} ${clock.timeStr}`,
  };

  store.executedKeys = [...(store.executedKeys ?? []), execKey];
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
      const keySet = new Set(store.executedKeys ?? []);
      for (const [uid, rules] of Object.entries(store.rulesByUid)) {
        for (const rule of rules) {
          if (!rule.enabled) continue;
          if (rule.runTime !== clock.timeStr) continue;
          const execKey = buildExecutionKey(rule.id, clock.dateStr, clock.timeStr);
          if (keySet.has(execKey)) continue; // Idempotency guard against duplicate runs
          executeAutomationRule(uid, rule, 'scheduler');
        }
      }
    } catch {
      // keep server alive
    }
  }, 60_000);
  schedulerTimer.unref?.();
}
