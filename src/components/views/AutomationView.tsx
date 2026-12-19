import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import type {
  AutomationChannel,
  AutomationRule,
  AutomationRunLog,
  LifeMasterState,
} from '../../types/lifemaster';
import { getAutomationTemplates } from '../../utils/ecosystemLogic';

interface AutomationViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
}

const FREQ_LABELS: Record<AutomationRule['frequency'], string> = {
  hang_ngay: 'Hằng ngày',
  hang_tuan: 'Hằng tuần',
  hang_thang: 'Hằng tháng',
};

const CHANNEL_LABELS: Record<AutomationChannel, string> = {
  in_app: 'Trong ứng dụng (sẵn sàng)',
  email_pending: 'Email (cần SMTP_HOST)',
  push_pending: 'Push (cần VAPID_PRIVATE_KEY)',
};

export const AutomationView: React.FC<AutomationViewProps> = ({
  state,
  updateState,
  pushToast,
}) => {
  const { getIdToken } = useAuth();
  const rules = state.automationRules ?? [];
  const templates = getAutomationTemplates();

  const [logs, setLogs] = useState<AutomationRunLog[]>([]);
  const [providers, setProviders] = useState({ smtpConfigured: false, pushConfigured: false });
  const [syncing, setSyncing] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);

  const fetchServerAutomations = useCallback(async () => {
    try {
      const token = await getIdToken();
      const res = await fetch('/api/automations', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const json = await res.json();
      if (Array.isArray(json.logs)) setLogs(json.logs);
      if (json.providers) setProviders(json.providers);
    } catch {
      // silent fallback
    }
  }, [getIdToken]);

  useEffect(() => {
    void fetchServerAutomations();
  }, [fetchServerAutomations]);

  const syncRulesToServer = async (nextRules: AutomationRule[], silent = false) => {
    setSyncing(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/automations', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ rules: nextRules }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Không thể đồng bộ quy tắc lên máy chủ.');
      if (Array.isArray(json.logs)) setLogs(json.logs);
      if (!silent) pushToast('success', 'Đã đồng bộ lịch tự động hóa lên máy chủ.');
    } catch (err) {
      if (!silent) pushToast('error', err instanceof Error ? err.message : 'Lỗi đồng bộ tự động hóa.');
    } finally {
      setSyncing(false);
    }
  };

  const addFromTemplate = (tplIndex: number) => {
    const tpl = templates[tplIndex];
    if (!tpl) return;
    const nowIso = new Date().toISOString();
    const newRule: AutomationRule = {
      ...tpl,
      id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      enabled: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextRules = [newRule, ...rules];
    updateState((prev) => ({ ...prev, automationRules: nextRules }), `Đã thêm "${tpl.name}".`);
    void syncRulesToServer(nextRules, true);
  };

  const updateRule = (id: string, patch: Partial<AutomationRule>) => {
    const nextRules = rules.map((r) =>
      r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r,
    );
    updateState((prev) => ({ ...prev, automationRules: nextRules }));
    void syncRulesToServer(nextRules, true);
  };

  const removeRule = (id: string) => {
    const nextRules = rules.filter((r) => r.id !== id);
    updateState((prev) => ({ ...prev, automationRules: nextRules }), 'Đã xóa quy tắc tự động.');
    void syncRulesToServer(nextRules, true);
  };

  const runRuleNow = async (rule: AutomationRule) => {
    setRunningId(rule.id);
    try {
      await syncRulesToServer(rules, true);
      const token = await getIdToken();
      const res = await fetch(`/api/automations/${encodeURIComponent(rule.id)}/run`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Không thể chạy quy tắc.');
      if (Array.isArray(json.logs)) setLogs(json.logs);
      const status: AutomationRunLog['status'] = json.log?.status || 'completed';
      pushToast(
        status === 'skipped_no_provider' ? 'info' : 'success',
        json.log?.summary || `Đã chạy "${rule.name}".`,
      );
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi thực thi quy tắc.');
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Automation Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Quản lý quy trình nhắc nhở &amp; báo cáo tự động chạy theo lịch nền máy chủ (múi giờ Asia/Ho_Chi_Minh).
          </p>
        </div>
        <button
          onClick={() => void syncRulesToServer(rules)}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          Đồng bộ máy chủ
        </button>
      </div>

      {/* Honest Provider Status Notice */}
      {(!providers.smtpConfigured || !providers.pushConfigured) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">Trạng thái kênh gửi thông báo ngoài:</p>
            <p>
              • Trong ứng dụng: <strong>Sẵn sàng</strong> (lưu lịch sử chạy thật trên server).<br />
              • Email (SMTP): <strong>{providers.smtpConfigured ? 'Đã cấu hình' : 'Chưa cấu hình SMTP_HOST'}</strong> — Push: <strong>{providers.pushConfigured ? 'Đã cấu hình' : 'Chưa cấu hình VAPID_PRIVATE_KEY'}</strong>. Khi chọn kênh chưa cấu hình, hệ thống sẽ ghi nhận <code>skipped_no_provider</code> trung thực thay vì báo đã gửi.
            </p>
          </div>
        </div>
      )}

      {/* Active Rules */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
          Quy trình đang quản lý ({rules.length})
        </h2>
        {rules.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            Chưa có quy trình tự động nào. Chọn một mẫu bên dưới để kích hoạt ngay.
          </div>
        ) : (
          <div className="space-y-2.5">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) => updateRule(rule.id, { enabled: e.target.checked })}
                        className="h-4 w-4 accent-teal-700"
                      />
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {rule.name}
                      </span>
                    </label>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {rule.messageTemplate}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={rule.frequency}
                    onChange={(e) => updateRule(rule.id, { frequency: e.target.value as AutomationRule['frequency'] })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {(Object.keys(FREQ_LABELS) as AutomationRule['frequency'][]).map((k) => (
                      <option key={k} value={k}>{FREQ_LABELS[k]}</option>
                    ))}
                  </select>

                  <input
                    type="time"
                    value={rule.runTime}
                    onChange={(e) => updateRule(rule.id, { runTime: e.target.value })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  />

                  <select
                    value={rule.channel}
                    onChange={(e) => updateRule(rule.id, { channel: e.target.value as AutomationChannel })}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                  >
                    {(Object.keys(CHANNEL_LABELS) as AutomationChannel[]).map((k) => (
                      <option key={k} value={k}>{CHANNEL_LABELS[k]}</option>
                    ))}
                  </select>

                  <button
                    onClick={() => void runRuleNow(rule)}
                    disabled={runningId === rule.id}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {runningId === rule.id ? 'Đang chạy...' : 'Chạy ngay'}
                  </button>

                  <button
                    onClick={() => removeRule(rule.id)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                    title="Xóa quy tắc"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 10 Templates Library */}
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-teal-700 dark:text-teal-400" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Thư viện 10 mẫu tự động hóa sẵn có
          </h2>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {templates.map((tpl, idx) => (
            <div
              key={tpl.templateKey}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">{tpl.name}</p>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">{tpl.runTime}</span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {tpl.messageTemplate}
                </p>
              </div>
              <button
                onClick={() => addFromTemplate(idx)}
                className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-slate-700 dark:text-teal-400 dark:hover:bg-teal-950/30"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm quy trình ({FREQ_LABELS[tpl.frequency]})
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Server Run Logs */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center gap-2">
          <Clock className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Lịch sử thực thi máy chủ ({logs.length})
          </h2>
        </div>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-500">Chưa có lần chạy tự động hoặc thủ công nào được ghi nhận.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {logs.slice(0, 15).map((log) => (
              <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{log.ruleName}</p>
                  <p className="text-slate-500 dark:text-slate-400">{log.summary}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      log.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : log.status === 'skipped_no_provider'
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                    }`}
                  >
                    {log.status === 'completed'
                      ? 'Hoàn tất'
                      : log.status === 'skipped_no_provider'
                        ? 'Bỏ qua (thiếu provider)'
                        : 'Lỗi'}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{log.executedAt}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
