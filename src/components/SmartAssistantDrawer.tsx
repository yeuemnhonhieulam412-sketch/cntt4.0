import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Check, Send, Sparkles, X } from 'lucide-react';
import {
  LifeMasterState,
  LumiChatMessage,
  LumiProposedAction,
  NavTab,
} from '../types/lifemaster';
import {
  buildRealDataSummaryForAssistant,
  getVNNow,
  minutesToDurationLabel,
} from '../utils/calculations';
import { buildPermittedLumiContext, runLocalLumiEngine } from '../utils/lumiEngine';

interface SmartAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  state: LifeMasterState;
  nowInfo: ReturnType<typeof getVNNow>;
  onNavigate: (tab: NavTab) => void;
  onSendMessageResult: (
    conversationId: string,
    userMsg: LumiChatMessage,
    assistantMsg: LumiChatMessage,
    newTitle?: string,
  ) => void;
  onConfirmAction: (convId: string, msgId: string, action: LumiProposedAction) => void;
  onCancelAction: (convId: string, msgId: string, action: LumiProposedAction) => void;
}

const QUICK_PROMPTS = [
  'Tháng này tôi đã tiêu bao nhiêu tiền?',
  'Khoản nào tốn nhiều nhất?',
  'Tuần này tôi đã học bao nhiêu giờ?',
  'Thêm khoản chi 50.000 đồng tiền ăn sáng hôm nay',
];

export const SmartAssistantDrawer: React.FC<SmartAssistantDrawerProps> = ({
  open,
  onClose,
  state,
  nowInfo,
  onNavigate,
  onSendMessageResult,
  onConfirmAction,
  onCancelAction,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);

  const localBrief = useMemo(
    () => buildRealDataSummaryForAssistant(state, nowInfo),
    [state, nowInfo],
  );

  const activeConv = state.lumi.conversations[0];

  if (!open) return null;

  const askLumi = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading || !activeConv) return;
    setQuestion('');
    setLoading(true);

    const userMsg: LumiChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: nowInfo.isoMinute,
    };

    const contextText = buildPermittedLumiContext(state, nowInfo);
    let assistantMsg: LumiChatMessage;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 15000);

    try {
      const res = await fetch('/api/lumi/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          question: clean,
          contextText,
          history: activeConv.messages.slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          allowToolProposals: state.lumi.permissions.allowToolProposals,
          currentDate: nowInfo.dateStr,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          answer?: string;
          proposedActions?: LumiProposedAction[];
        };
        assistantMsg = {
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          text: data.answer || 'Đã hoàn tất phân tích.',
          timestamp: nowInfo.isoMinute,
          sourceMode: 'gemini_api',
          proposedActions: data.proposedActions,
        };
      } else {
        const local = runLocalLumiEngine(state, clean, nowInfo);
        assistantMsg = {
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          text: local.text,
          timestamp: nowInfo.isoMinute,
          sourceMode: 'local_analytics',
          tableData: local.tableData,
          proposedActions: local.proposedActions,
        };
      }
    } catch {
      const local = runLocalLumiEngine(state, clean, nowInfo);
      assistantMsg = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        text: local.text,
        timestamp: nowInfo.isoMinute,
        sourceMode: 'local_analytics',
        tableData: local.tableData,
        proposedActions: local.proposedActions,
      };
    } finally {
      window.clearTimeout(timeoutId);
      setLoading(false);
    }

    onSendMessageResult(activeConv.id, userMsg, assistantMsg);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45">
      <div
        role="dialog"
        aria-label="LUMI AI truy cập nhanh"
        className="w-full max-w-lg bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col shadow-2xl"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              LUMI AI — Trợ lý nhanh
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigate('lumi');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Mở LUMI AI <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              aria-label="Đóng trợ lý"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Tình hình thực tế hôm nay
            </h3>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-3.5 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {localBrief.summaryText}
            </div>
          </section>

          {localBrief.freeSlotsToday.length > 0 && (
            <section className="space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Khung giờ trống hôm nay
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {localBrief.freeSlotsToday.slice(0, 4).map((slot, idx) => (
                  <div
                    key={idx}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs flex items-center justify-between"
                  >
                    <span className="font-mono font-medium">
                      {slot.startTime}–{slot.endTime}
                    </span>
                    <span className="text-slate-500">
                      {minutesToDurationLabel(slot.durationMinutes)}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Gợi ý nhanh
            </h3>
            <div className="flex flex-col gap-1.5">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => void askLumi(qp)}
                  className="text-left text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 transition-colors cursor-pointer"
                >
                  {qp}
                </button>
              ))}
            </div>
          </section>

          {/* Latest messages in active conversation */}
          <section className="space-y-3">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Hội thoại gần đây
            </h3>
            {(activeConv?.messages ?? []).slice(-6).map((msg) => (
              <div
                key={msg.id}
                className={`rounded-xl p-3 text-xs leading-relaxed space-y-2 ${
                  msg.role === 'user'
                    ? 'bg-teal-700 text-white ml-8'
                    : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 mr-4'
                }`}
              >
                <p className="whitespace-pre-line">
                  {msg.text
                    .replace(/\*\*/g, '')
                    .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')}
                </p>
                {msg.proposedActions?.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 text-slate-800 dark:text-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-teal-700 dark:text-teal-400">
                        {act.label}
                      </span>
                      <span className="text-[11px]">
                        {act.status === 'confirmed'
                          ? 'Đã lưu'
                          : act.status === 'cancelled'
                            ? 'Đã hủy'
                            : 'Chờ xác nhận'}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400">{act.summary}</p>
                    {act.status === 'pending' && activeConv && (
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => onConfirmAction(activeConv.id, msg.id, act)}
                          className="inline-flex items-center gap-1 rounded bg-teal-700 px-2.5 py-1 text-[11px] font-medium text-white cursor-pointer"
                        >
                          <Check className="w-3 h-3" /> Xác nhận lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => onCancelAction(activeConv.id, msg.id, act)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
            {loading && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 text-xs text-slate-500">
                LUMI AI đang suy nghĩ...
              </div>
            )}
          </section>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askLumi(question);
          }}
          className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
        >
          <input
            type="text"
            aria-label="Nhập câu hỏi cho LUMI AI"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Hỏi nhanh LUMI AI..."
            className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="h-10 px-4 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" /> Gửi
          </button>
        </form>
      </div>
    </div>
  );
};
