import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Mail,
  Play,
  Plus,
  RefreshCw,
  Send,
  Settings,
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

type AutoTab = 'workflows' | 'logs' | 'email_studio' | 'channels';

interface ProviderDiag {
  inAppReady: boolean;
  smtpConfigured: boolean;
  emailProvider?: string;
  missingSmtpVars: string[];
  pushConfigured: boolean;
  missingPushVars: string[];
}

interface EmailTemplateItem {
  key: string;
  label: string;
  subject: string;
  heading: string;
  body: string;
  ctaLabel: string;
  sampleVars: Record<string, string>;
}

const FREQ_LABELS: Record<AutomationRule['frequency'], string> = {
  hang_ngay: 'Hằng ngày',
  hang_tuan: 'Hằng tuần',
  hang_thang: 'Hằng tháng',
};

const CHANNEL_LABELS: Record<AutomationChannel, string> = {
  in_app: 'Trong ứng dụng (sẵn sàng)',
  email_pending: 'Email (cần SMTP)',
  push_pending: 'Push (cần VAPID)',
};

export const AutomationView: React.FC<AutomationViewProps> = ({
  state,
  updateState,
  pushToast,
}) => {
  const { getIdToken } = useAuth();
  const rules = state.automationRules ?? [];
  const templates = getAutomationTemplates();

  const [tab, setTab] = useState<AutoTab>('workflows');
  const [logs, setLogs] = useState<AutomationRunLog[]>([]);
  const [providers, setProviders] = useState<ProviderDiag>({
    inAppReady: true,
    smtpConfigured: false,
    missingSmtpVars: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'],
    pushConfigured: false,
    missingPushVars: ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'],
  });
  const [syncing, setSyncing] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);

  // Custom workflow creation form
  const [newName, setNewName] = useState('');
  const [newMessage, setNewMessage] = useState('');
  const [newTime, setNewTime] = useState('08:00');
  const [newFreq, setNewFreq] = useState<AutomationRule['frequency']>('hang_ngay');
  const [newChannel, setNewChannel] = useState<AutomationChannel>('in_app');

  // Email Template Studio
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateItem[]>([]);
  const [selectedTplKey, setSelectedTplKey] = useState('welcome');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewSubject, setPreviewSubject] = useState('');
  const [testSendMsg, setTestSendMsg] = useState<string | null>(null);

  const fetchServerAutomations = useCallback(async () => {
    try {
      const token = await getIdToken();
      const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
      const [res, tplRes] = await Promise.all([
        fetch('/api/automations', { headers }),
        fetch('/api/automations/email-templates', { headers }),
      ]);
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json.logs)) setLogs(json.logs);
        if (json.providers) setProviders(json.providers);
      }
      if (tplRes.ok) {
        const tplJson = await tplRes.json();
        if (Array.isArray(tplJson.templates)) {
          setEmailTemplates(tplJson.templates);
        }
      }
    } catch {
      // silent fallback
    }
  }, [getIdToken]);

  useEffect(() => {
    void fetchServerAutomations();
  }, [fetchServerAutomations]);

  const loadTemplatePreview = useCallback(
    async (key: string) => {
      try {
        const token = await getIdToken();
        const res = await fetch('/api/automations/email-templates/preview', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ templateKey: key }),
        });
        if (res.ok) {
          const json = await res.json();
          setPreviewHtml(json.html || '');
          setPreviewSubject(json.subject || '');
        }
      } catch {
        // ignore
      }
    },
    [getIdToken],
  );

  useEffect(() => {
    if (tab === 'email_studio') {
      void loadTemplatePreview(selectedTplKey);
    }
  }, [tab, selectedTplKey, loadTemplatePreview]);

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

  const addCustomRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newMessage.trim()) {
      pushToast('error', 'Vui lòng nhập tên quy trình và nội dung thông báo.');
      return;
    }
    const nowIso = new Date().toISOString();
    const rule: AutomationRule = {
      id: `auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: newName.trim().slice(0, 120),
      templateKey: 'daily_summary',
      enabled: true,
      frequency: newFreq,
      runTime: newTime,
      channel: newChannel,
      messageTemplate: newMessage.trim().slice(0, 400),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    const nextRules = [rule, ...rules];
    updateState((prev) => ({ ...prev, automationRules: nextRules }), `Đã tạo quy trình "${rule.name}".`);
    void syncRulesToServer(nextRules, true);
    setNewName('');
    setNewMessage('');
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

  const handleTestSendEmail = async () => {
    setTestSendMsg(null);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/automations/email-templates/test-send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ templateKey: selectedTplKey }),
      });
      const json = await res.json();
      setTestSendMsg(json.message || 'Đã kiểm tra kênh gửi email.');
      pushToast('info', json.message || 'Chưa cấu hình máy chủ email.');
    } catch {
      pushToast('error', 'Không thể gọi API kiểm tra gửi email.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Automation Center Pro
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Quản lý quy trình tự động chạy lịch máy chủ (Asia/Ho_Chi_Minh), giờ yên lặng 22:00–07:00 và Email Template Studio.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void syncRulesToServer(rules)}
          disabled={syncing}
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          Đồng bộ máy chủ
        </button>
      </div>

      {/* Sub-navigation Tabs */}
      <div
        role="tablist"
        aria-label="Các mục Automation Center Pro"
        className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
      >
        {[
          { id: 'workflows' as AutoTab, label: 'Quy trình & 10 mẫu', icon: Zap },
          { id: 'logs' as AutoTab, label: `Lịch sử thực thi (${logs.length})`, icon: Clock },
          { id: 'email_studio' as AutoTab, label: 'Email Template Studio', icon: Mail },
          { id: 'channels' as AutoTab, label: 'Cấu hình kênh', icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Honest Provider Status Banner */}
      {tab === 'workflows' && (!providers.smtpConfigured || !providers.pushConfigured) && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-semibold">Trạng thái kênh thông báo:</p>
            <p>
              Trong ứng dụng: <strong>Sẵn sàng</strong> · Email SMTP:{' '}
              <strong>{providers.smtpConfigured ? 'Đã cấu hình' : `Thiếu ${providers.missingSmtpVars.join(', ')}`}</strong>{' '}
              · Web Push:{' '}
              <strong>{providers.pushConfigured ? 'Đã cấu hình' : `Thiếu ${providers.missingPushVars.join(', ')}`}</strong>.
              Hệ thống luôn ghi <code className="font-mono">skipped_no_provider</code> khi thiếu khóa bí mật.
            </p>
          </div>
        </div>
      )}

      {tab === 'workflows' && (
        <div className="space-y-6">
          {/* Create Custom Workflow */}
          <form
            onSubmit={addCustomRule}
            className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12"
          >
            <input
              aria-label="Tên quy trình mới"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên quy trình tự động mới..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs lg:col-span-3 dark:border-slate-700 dark:bg-slate-950"
            />
            <input
              aria-label="Nội dung thông báo"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              placeholder="Nội dung nhắc nhở / báo cáo..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs lg:col-span-4 dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              aria-label="Tần suất lặp lại"
              value={newFreq}
              onChange={(e) => setNewFreq(e.target.value as AutomationRule['frequency'])}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs lg:col-span-1 dark:border-slate-700 dark:bg-slate-950"
            >
              {(Object.keys(FREQ_LABELS) as AutomationRule['frequency'][]).map((k) => (
                <option key={k} value={k}>{FREQ_LABELS[k]}</option>
              ))}
            </select>
            <input
              type="time"
              aria-label="Giờ chạy"
              value={newTime}
              onChange={(e) => setNewTime(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs lg:col-span-1 dark:border-slate-700 dark:bg-slate-950"
            />
            <select
              aria-label="Kênh thông báo"
              value={newChannel}
              onChange={(e) => setNewChannel(e.target.value as AutomationChannel)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs lg:col-span-2 dark:border-slate-700 dark:bg-slate-950"
            >
              {(Object.keys(CHANNEL_LABELS) as AutomationChannel[]).map((k) => (
                <option key={k} value={k}>{CHANNEL_LABELS[k]}</option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800 lg:col-span-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Tạo
            </button>
          </form>

          {/* Active Rules */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Quy trình đang quản lý ({rules.length})
            </h2>
            {rules.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
                Chưa có quy trình tự động nào. Tạo mới ở trên hoặc chọn từ 10 mẫu bên dưới.
              </div>
            ) : (
              <div className="space-y-2.5">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 lg:flex-row lg:items-center lg:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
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
                      <p className="text-xs text-slate-500 dark:text-slate-400">{rule.messageTemplate}</p>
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
                        type="button"
                        onClick={() => void runRuleNow(rule)}
                        disabled={runningId === rule.id}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {runningId === rule.id ? 'Đang chạy...' : 'Chạy thử'}
                      </button>

                      <button
                        type="button"
                        onClick={() => removeRule(rule.id)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                        aria-label={`Xóa quy trình ${rule.name}`}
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
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Thư viện 10 mẫu tự động hóa sẵn có
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {templates.map((tpl, idx) => (
                <div
                  key={tpl.templateKey}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">{tpl.name}</p>
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-slate-400">{tpl.runTime}</span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {tpl.messageTemplate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addFromTemplate(idx)}
                    className="mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-slate-200 py-1.5 text-xs font-medium text-teal-700 hover:bg-teal-50 dark:border-slate-700 dark:text-teal-400 dark:hover:bg-teal-950/30"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm ({FREQ_LABELS[tpl.frequency]})
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'logs' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 text-sm font-semibold text-slate-900 dark:text-white">
            Lịch sử thực thi máy chủ ({logs.length})
          </h2>
          {logs.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              Chưa có lần chạy tự động hoặc thủ công nào được ghi nhận.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900 dark:text-slate-100">
                      {log.ruleName} <span className="font-mono text-[10px] font-normal text-slate-400">· {log.id}</span>
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{log.summary}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-[11px]">
                    <span className="font-mono font-medium">
                      {log.status === 'completed'
                        ? 'Hoàn tất'
                        : log.status === 'skipped_no_provider'
                          ? 'skipped_no_provider'
                          : log.status}
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">{log.executedAt}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'email_studio' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              7 Mẫu Email Hệ thống
            </h2>
            <div className="space-y-1">
              {emailTemplates.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setSelectedTplKey(t.key)}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                    selectedTplKey === t.key
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => void handleTestSendEmail()}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-teal-700 px-3 py-2 text-xs font-semibold text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950/40"
              >
                <Send className="h-3.5 w-3.5" />
                Kiểm tra gửi thử (SMTP)
              </button>
              {testSendMsg && (
                <p className="mt-2 text-[11px] text-amber-800 dark:text-amber-300">{testSendMsg}</p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            <p className="mb-2 text-xs text-slate-500">
              Tiêu đề: <strong className="text-slate-900 dark:text-white">{previewSubject || '—'}</strong>
            </p>
            {previewHtml ? (
              <iframe
                title="Xem trước mẫu email"
                sandbox=""
                srcDoc={previewHtml}
                className="h-[380px] w-full rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-700"
              />
            ) : (
              <p className="py-12 text-center text-xs text-slate-500">Đang tải bản xem trước mẫu email...</p>
            )}
          </div>
        </div>
      )}

      {tab === 'channels' && (
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">In-App Notification</h3>
            <p className="mt-1 text-emerald-700 dark:text-emerald-400">Trạng thái: Sẵn sàng</p>
            <p className="mt-2 text-slate-500">
              Kênh ưu tiên, lưu trữ lịch sử chạy và hiển thị cảnh báo trực tiếp trên thanh thông báo ứng dụng.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Email SMTP</h3>
            <p className="mt-1 font-medium text-amber-700 dark:text-amber-300">
              {providers.smtpConfigured ? 'Đã có đủ biến SMTP' : 'Chưa cấu hình đầy đủ'}
            </p>
            <p className="mt-2 text-slate-500">
              Biến thiếu:{' '}
              <span className="font-mono">
                {providers.missingSmtpVars.length > 0 ? providers.missingSmtpVars.join(', ') : 'Không'}
              </span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Web Push (VAPID)</h3>
            <p className="mt-1 font-medium text-amber-700 dark:text-amber-300">
              {providers.pushConfigured ? 'Đã có đủ biến VAPID' : 'Chưa cấu hình đầy đủ'}
            </p>
            <p className="mt-2 text-slate-500">
              Biến thiếu:{' '}
              <span className="font-mono">
                {providers.missingPushVars.length > 0 ? providers.missingPushVars.join(', ') : 'Không'}
              </span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
