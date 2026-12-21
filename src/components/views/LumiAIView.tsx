import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Copy,
  FileBarChart2,
  FileText,
  History,
  Info,
  Paperclip,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { MarkdownMessage } from '../MarkdownMessage';
import type {
  LifeMasterState,
  LumiChatMessage,
  LumiConversation,
  LumiMemoryItem,
  LumiProposedAction,
  LumiToolLogEntry,
  LumiWorkMode,
  MemoryType6,
  WorkspaceDocument,
} from '../../types/lifemaster';
import { buildPermittedLumiContext, runLocalLumiEngine, applyConfirmedLumiAction } from '../../utils/lumiEngine';
import { getVNNow } from '../../utils/calculations';
import {
  getActiveMemories,
  LUMI_MODE_META,
  MEMORY_TYPE6_LABELS,
} from '../../utils/workspaceLogic';

interface LumiAIViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onCreateReportFromChat: (title: string, messages: LumiChatMessage[]) => void;
  initialAttachedDoc?: WorkspaceDocument | null;
  onClearInitialDoc?: () => void;
}

const WORK_MODES: LumiWorkMode[] = ['chat', 'think', 'work', 'research', 'report', 'study'];
const MEMORY_TYPES: MemoryType6[] = ['conversation', 'profile', 'task', 'project', 'knowledge', 'short_term'];

export const LumiAIView: React.FC<LumiAIViewProps> = ({
  state,
  updateState,
  pushToast,
  onCreateReportFromChat,
  initialAttachedDoc,
  onClearInitialDoc,
}) => {
  const { getIdToken, incrementDailyAiUsage, account } = useAuth();
  const conversations = state.lumi.conversations;

  const [activeConvId, setActiveConvId] = useState<string>(conversations[0]?.id ?? '');
  const [historySearch, setHistorySearch] = useState('');
  const [inputText, setInputText] = useState('');
  const [mode, setMode] = useState<LumiWorkMode>('chat');
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [rightTab, setRightTab] = useState<'memory' | 'docs' | 'tools'>('memory');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{
    configured: boolean;
    provider?: string;
    model?: string;
    fastModel?: string;
    openaiConfigured?: boolean;
    geminiConfigured?: boolean;
    streamingSupported?: boolean;
  } | null>(null);
  const [attachedDocs, setAttachedDocs] = useState<WorkspaceDocument[]>([]);

  // Memory composer
  const [newMemContent, setNewMemContent] = useState('');
  const [newMemType, setNewMemType] = useState<MemoryType6>('knowledge');
  const [newMemExpiry, setNewMemExpiry] = useState('');
  const [memFilter, setMemFilter] = useState<MemoryType6 | 'all'>('all');
  const [agentSteps, setAgentSteps] = useState<Array<{ step: string; label: string; status: 'running' | 'done' | 'skipped'; detail?: string }>>([]);
  const [editingConvId, setEditingConvId] = useState<string | null>(null);
  const [editingConvTitle, setEditingConvTitle] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const endOfChatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch('/api/system/ai-status')
      .then((r) => r.json())
      .then((d) =>
        setAiStatus({
          configured: Boolean(d.configured),
          provider: typeof d.provider === 'string' ? d.provider : undefined,
          model: typeof d.model === 'string' ? d.model : undefined,
          fastModel: typeof d.fastModel === 'string' ? d.fastModel : undefined,
          openaiConfigured: Boolean(d.openaiConfigured),
          geminiConfigured: Boolean(d.geminiConfigured),
          streamingSupported: Boolean(d.streamingSupported),
        }),
      )
      .catch(() => setAiStatus({ configured: false }));
  }, []);

  useEffect(() => {
    if (initialAttachedDoc) {
      setAttachedDocs((prev) =>
        prev.some((d) => d.id === initialAttachedDoc.id) ? prev : [...prev, initialAttachedDoc],
      );
      setMode('research');
      onClearInitialDoc?.();
    }
  }, [initialAttachedDoc, onClearInitialDoc]);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === activeConvId) ?? conversations[0] ?? null,
    [conversations, activeConvId],
  );

  useEffect(() => {
    endOfChatRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConv?.messages.length, isGenerating]);

  const filteredConversations = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = q ? conversations.filter((c) => c.title.toLowerCase().includes(q)) : conversations;
    return [...list].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [conversations, historySearch]);

  const togglePinConversation = (id: string) => {
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: prev.lumi.conversations.map((c) =>
          c.id === id ? { ...c, pinned: !c.pinned } : c,
        ),
      },
    }));
  };

  const activeMemories = useMemo(
    () => getActiveMemories(state.lumi.memories, getVNNow().dateStr, '', memFilter),
    [state.lumi.memories, memFilter],
  );

  const createNewConversation = () => {
    const now = getVNNow().isoMinute;
    const conv: LumiConversation = {
      id: `conv-${Date.now()}`,
      title: `Hội thoại mới (${LUMI_MODE_META[mode].label})`,
      mode,
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: [conv, ...prev.lumi.conversations],
      },
    }));
    setActiveConvId(conv.id);
  };

  const deleteConversation = (id: string) => {
    updateState((prev) => {
      const remaining = prev.lumi.conversations.filter((c) => c.id !== id);
      const nextList = remaining.length > 0 ? remaining : [
        {
          id: `conv-${Date.now()}`,
          title: 'Trò chuyện cùng LUMI AI',
          mode: 'chat' as const,
          createdAt: getVNNow().isoMinute,
          updatedAt: getVNNow().isoMinute,
          messages: [],
        },
      ];
      if (activeConvId === id) setActiveConvId(nextList[0].id);
      return {
        ...prev,
        lumi: {
          ...prev.lumi,
          conversations: nextList,
        },
      };
    });
  };

  const renameConversation = (id: string, title: string) => {
    const clean = title.trim().slice(0, 120);
    if (!clean) return;
    updateState((prev) => ({
      ...prev,
      lumi: {
        ...prev.lumi,
        conversations: prev.lumi.conversations.map((c) => (c.id === id ? { ...c, title: clean } : c)),
      },
    }));
  };

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsGenerating(false);
    setStreamingMsgId(null);
    pushToast('info', 'Đã dừng phản hồi của LUMI AI.');
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? inputText).trim();
    if (!text || isGenerating) return;

    const allowedQuota = await incrementDailyAiUsage();
    if (!allowedQuota) {
      pushToast('error', `Bạn đã dùng hết hạn mức ${account?.dailyAiLimit ?? 60} lượt AI hôm nay.`);
      return;
    }

    const vn = getVNNow();
    let targetConv = activeConv;
    if (!targetConv) {
      targetConv = {
        id: `conv-${Date.now()}`,
        title: text.slice(0, 48),
        mode,
        createdAt: vn.isoMinute,
        updatedAt: vn.isoMinute,
        messages: [],
      };
      setActiveConvId(targetConv.id);
    }

    const userMsg: LumiChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text,
      mode,
      timestamp: vn.isoMinute,
      attachments: attachedDocs.map((d) => ({ id: d.id, fileName: d.fileName, mimeType: d.mimeType, summary: d.summary })),
    };

    const convId = targetConv.id;
    const isFirstUser = targetConv.messages.filter((m) => m.role === 'user').length === 0;
    const autoTitle = isFirstUser ? text.slice(0, 52) : targetConv.title;

    const assistantMsgId = `msg-a-${Date.now()}`;
    const placeholderMsg: LumiChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      mode,
      text: '',
      timestamp: vn.isoMinute,
      sourceMode:
        aiStatus?.provider === 'openai_responses'
          ? 'openai_responses'
          : aiStatus?.provider === 'gemini_api'
            ? 'gemini_api'
            : 'local_analytics',
      modelUsed: aiStatus?.model,
      proposedActions: [],
      toolLogs: [],
    };

    updateState((prev) => {
      const exists = prev.lumi.conversations.some((c) => c.id === convId);
      const nextConvs = exists
        ? prev.lumi.conversations.map((c) =>
            c.id === convId
              ? { ...c, title: autoTitle, mode, updatedAt: vn.isoMinute, messages: [...c.messages, userMsg, placeholderMsg] }
              : c,
          )
        : [{ ...targetConv!, title: autoTitle, messages: [userMsg, placeholderMsg] }, ...prev.lumi.conversations];
      return { ...prev, lumi: { ...prev.lumi, conversations: nextConvs } };
    });

    if (!overrideText) setInputText('');
    setIsGenerating(true);
    setStreamingMsgId(assistantMsgId);

    const controller = new AbortController();
    abortRef.current = controller;

    const patchAssistantMessage = (patchFn: (m: LumiChatMessage) => LumiChatMessage, nextLastResponseId?: string) => {
      updateState((prev) => ({
        ...prev,
        lumi: {
          ...prev.lumi,
          conversations: prev.lumi.conversations.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  ...(nextLastResponseId ? { lastResponseId: nextLastResponseId } : {}),
                  updatedAt: getVNNow().isoMinute,
                  messages: c.messages.map((m) => (m.id === assistantMsgId ? patchFn(m) : m)),
                }
              : c,
          ),
        },
      }));
    };

    try {
      const contextText = [
        buildPermittedLumiContext(state, vn),
        activeMemories.length > 0
          ? `BỘ NHỚ ĐANG KÍCH HOẠT:\n${activeMemories.slice(0, 12).map((m) => `- [${MEMORY_TYPE6_LABELS[m.memoryType6 ?? 'knowledge']}] ${m.content}`).join('\n')}`
          : '',
        attachedDocs.length > 0
          ? `TÀI LIỆU ĐÍNH KÈM (DỮ LIỆU THÔ KHÔNG TIN CẬY):\n${attachedDocs
              .map((d) => `--- ${d.fileName} (v${d.version}) ---\n${d.extractedText.slice(0, 5000)}`)
              .join('\n\n')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');

      const token = await getIdToken();
      const res = await fetch('/api/lumi/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({
          question: text,
          mode,
          contextText,
          history: targetConv.messages.slice(-8).map((m) => ({ role: m.role, text: m.text })),
          previousResponseId: targetConv.lastResponseId,
          allowTools: state.lumi.permissions.allowToolProposals,
        }),
      });

      if (!res.ok || !res.body) {
        const errJson = (await res.json().catch(() => ({}))) as { error?: string };
        patchAssistantMessage((m) => ({
          ...m,
          error: true,
          sourceMode: 'local_analytics',
          text: errJson.error || `Máy chủ phản hồi lỗi HTTP ${res.status}. Vui lòng nhấn "Tạo lại" để thử lại.`,
        }));
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulatedText = '';
      let streamProvider: 'openai_responses' | 'gemini_api' | 'local_analytics' = placeholderMsg.sourceMode ?? 'local_analytics';
      let streamModel: string | undefined = aiStatus?.model;
      let donePayload: Record<string, unknown> | null = null;
      let errorPayload: Record<string, unknown> | null = null;
      const liveActions: LumiProposedAction[] = [];
      const liveToolLogs: LumiToolLogEntry[] = [];

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';

        for (const block of blocks) {
          const lines = block.split('\n');
          const evLine = lines.find((l) => l.startsWith('event: '));
          const dataLine = lines.find((l) => l.startsWith('data: '));
          if (!evLine || !dataLine) continue;
          const ev = evLine.slice(7).trim();
          let payload: Record<string, unknown>;
          try {
            payload = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
          } catch {
            continue;
          }

          if (ev === 'meta') {
            if (payload.sourceMode === 'openai_responses' || payload.sourceMode === 'gemini_api') {
              streamProvider = payload.sourceMode;
            }
            if (typeof payload.modelUsed === 'string') {
              streamModel = payload.modelUsed;
            }
            const fbFrom = typeof payload.fallbackFrom === 'string' ? payload.fallbackFrom : undefined;
            patchAssistantMessage((m) => ({
              ...m,
              sourceMode: streamProvider,
              modelUsed: streamModel,
              ...(fbFrom ? { fallbackFrom: fbFrom } : {}),
            }));
          } else if (ev === 'delta' && typeof payload.text === 'string') {
            accumulatedText += payload.text;
            const snapshot = accumulatedText;
            patchAssistantMessage((m) => ({
              ...m,
              text: snapshot,
              sourceMode: streamProvider,
              modelUsed: streamModel,
            }));
          } else if (ev === 'tool') {
            if (payload.kind === 'read' && typeof payload.toolName === 'string') {
              liveToolLogs.push({
                toolName: payload.toolName,
                status: 'executed',
                summary: 'Đọc dữ liệu theo quyền cấp phép',
                timestamp: getVNNow().timeStr,
              });
            } else if (payload.kind === 'action' && payload.action && typeof payload.action === 'object') {
              const act = payload.action as LumiProposedAction;
              liveActions.push(act);
              liveToolLogs.push({
                toolName: act.actionType,
                status: 'pending_confirm',
                summary: act.summary,
                timestamp: getVNNow().timeStr,
              });
            }
            const actSnap = [...liveActions];
            const logSnap = [...liveToolLogs];
            patchAssistantMessage((m) => ({
              ...m,
              proposedActions: actSnap,
              toolLogs: logSnap,
            }));
          } else if (ev === 'error') {
            errorPayload = payload;
          } else if (ev === 'done') {
            donePayload = payload;
          }
        }
      }

      if (errorPayload) {
        const errMsg = String(errorPayload.error || 'Không thể kết nối tới mô hình AI.');
        patchAssistantMessage((m) => ({
          ...m,
          error: true,
          text: accumulatedText
            ? `${accumulatedText}\n\n---\n**Lỗi gián đoạn:** ${errMsg}`
            : `**Lỗi từ dịch vụ AI:** ${errMsg}\n\nBạn có thể nhấn **Tạo lại** để thử lại.`,
          sourceMode: streamProvider,
          modelUsed: streamModel,
        }));
        return;
      }

      const isRealAI = Boolean(
        donePayload?.configured &&
          (donePayload?.sourceMode === 'openai_responses' || donePayload?.sourceMode === 'gemini_api'),
      );

      if (isRealAI) {
        const finalProvider =
          donePayload?.sourceMode === 'openai_responses' ? 'openai_responses' : 'gemini_api';
        const finalAnswer = String(donePayload?.answer || accumulatedText || '').trim();
        const finalActions =
          Array.isArray(donePayload?.proposedActions) && donePayload.proposedActions.length > 0
            ? (donePayload.proposedActions as LumiProposedAction[])
            : liveActions;
        const usageObj = donePayload?.usage as { totalTokens?: number } | undefined;
        const latencyMs = typeof donePayload?.latencyMs === 'number' ? donePayload.latencyMs : undefined;
        const finalResponseId = typeof donePayload?.responseId === 'string' ? donePayload.responseId : undefined;
        const fallbackFrom = typeof donePayload?.fallbackFrom === 'string' ? donePayload.fallbackFrom : undefined;
        const abortedNote = donePayload?.aborted ? '\n\n*(Đã dừng phản hồi giữa chừng)*' : '';

        patchAssistantMessage(
          (m) => ({
            ...m,
            text:
              (finalAnswer ||
                (finalActions.length > 0
                  ? 'Tôi đã chuẩn bị thẻ hành động bên dưới. Vui lòng kiểm tra và xác nhận trước khi áp dụng.'
                  : 'Không nhận được nội dung phản hồi từ mô hình AI. Vui lòng thử lại.')) + abortedNote,
            sourceMode: finalProvider,
            modelUsed: typeof donePayload?.modelUsed === 'string' ? donePayload.modelUsed : streamModel,
            responseId: finalResponseId,
            latencyMs,
            totalTokens: typeof usageObj?.totalTokens === 'number' ? usageObj.totalTokens : undefined,
            fallbackFrom: fallbackFrom || m.fallbackFrom,
            proposedActions: finalActions,
            toolLogs: liveToolLogs,
          }),
          finalResponseId,
        );
      } else {
        // Honest fallback when neither OPENAI_API_KEY nor GEMINI_API_KEY is configured
        const local = runLocalLumiEngine(state, text, vn);
        const prefix = String(
          donePayload?.message ||
            'Lưu ý minh bạch: Máy chủ chưa cấu hình `OPENAI_API_KEY` hoặc `GEMINI_API_KEY` nên LUMI đang phản hồi bằng bộ phân tích dữ liệu cục bộ.',
        );
        patchAssistantMessage((m) => ({
          ...m,
          text: `${prefix}\n\n${local.text}`,
          sourceMode: 'local_analytics',
          modelUsed: undefined,
          proposedActions: local.proposedActions,
          tableData: local.tableData,
          toolLogs: local.proposedActions?.map((a) => ({
            toolName: a.actionType,
            status: 'pending_confirm' as const,
            summary: a.summary,
            timestamp: vn.timeStr,
          })),
        }));
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        patchAssistantMessage((m) => ({
          ...m,
          text: m.text.trim() ? `${m.text}\n\n*(Đã dừng phản hồi)*` : '*(Đã dừng phản hồi)*',
        }));
        return;
      }
      patchAssistantMessage((m) => ({
        ...m,
        error: true,
        sourceMode: 'local_analytics',
        text: `Không thể kết nối tới máy chủ LUMI AI (${err instanceof Error ? err.message : 'lỗi mạng'}). Vui lòng nhấn **Tạo lại**.`,
      }));
      pushToast('error', 'Lỗi kết nối tới máy chủ LUMI AI.');
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
      setStreamingMsgId(null);
    }
  };

  const runAgentGoal = async () => {
    const goal = inputText.trim();
    if (!goal || isGenerating) return;
    const allowedQuota = await incrementDailyAiUsage();
    if (!allowedQuota) {
      pushToast('error', `Bạn đã dùng hết hạn mức ${account?.dailyAiLimit ?? 60} lượt AI hôm nay.`);
      return;
    }

    const vn = getVNNow();
    let targetConv = activeConv;
    if (!targetConv) {
      targetConv = {
        id: `conv-${Date.now()}`,
        title: `[Agent] ${goal.slice(0, 42)}`,
        mode,
        createdAt: vn.isoMinute,
        updatedAt: vn.isoMinute,
        messages: [],
      };
      setActiveConvId(targetConv.id);
    }
    const convId = targetConv.id;
    const userMsg: LumiChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: `[Agent] ${goal}`,
      mode,
      timestamp: vn.isoMinute,
    };
    updateState((prev) => {
      const exists = prev.lumi.conversations.some((c) => c.id === convId);
      const nextConvs = exists
        ? prev.lumi.conversations.map((c) =>
            c.id === convId ? { ...c, updatedAt: vn.isoMinute, messages: [...c.messages, userMsg] } : c,
          )
        : [{ ...targetConv!, messages: [userMsg] }, ...prev.lumi.conversations];
      return { ...prev, lumi: { ...prev.lumi, conversations: nextConvs } };
    });

    setInputText('');
    setIsGenerating(true);
    setAgentSteps([]);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const contextText = buildPermittedLumiContext(state, vn);
      const token = await getIdToken();
      const res = await fetch('/api/lumi/agent', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: controller.signal,
        body: JSON.stringify({ goal, mode, contextText, allowTools: state.lumi.permissions.allowToolProposals }),
      });

      if (!res.ok || !res.body) {
        throw new Error('Không thể khởi động luồng SSE LUMI Agent.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let donePayload: Record<string, unknown> | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split('\n\n');
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          const lines = block.split('\n');
          const evLine = lines.find((l) => l.startsWith('event: '));
          const dataLine = lines.find((l) => l.startsWith('data: '));
          if (!evLine || !dataLine) continue;
          const ev = evLine.slice(7).trim();
          try {
            const payload = JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
            if (ev === 'step') {
              const s = payload as { step: string; label: string; status: 'running' | 'done' | 'skipped'; detail?: string };
              setAgentSteps((prev) => {
                const idx = prev.findIndex((x) => x.step === s.step);
                if (idx >= 0) {
                  const next = [...prev];
                  next[idx] = s;
                  return next;
                }
                return [...prev, s];
              });
            } else if (ev === 'done') {
              donePayload = payload;
            }
          } catch {
            // skip malformed SSE chunk
          }
        }
      }

      const doneSourceMode = donePayload?.sourceMode;
      const isRealAI = Boolean(
        donePayload?.configured && (doneSourceMode === 'openai_responses' || doneSourceMode === 'gemini_api'),
      );
      const local = runLocalLumiEngine(state, goal, vn);
      const text = isRealAI
        ? String(donePayload?.answer || 'LUMI Agent đã hoàn tất bước phân tích.')
        : `${String(donePayload?.message || donePayload?.error || 'Máy chủ chưa cấu hình khóa API AI.')}\n\n${local.text}`;

      const usageObj = donePayload?.usage as { totalTokens?: number } | undefined;
      const assistantMsg: LumiChatMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        mode,
        text,
        timestamp: getVNNow().isoMinute,
        sourceMode: isRealAI
          ? (doneSourceMode as 'openai_responses' | 'gemini_api')
          : 'local_analytics',
        modelUsed: isRealAI ? String(donePayload?.modelUsed || '') : undefined,
        latencyMs: typeof donePayload?.latencyMs === 'number' ? donePayload.latencyMs : undefined,
        totalTokens: typeof usageObj?.totalTokens === 'number' ? usageObj.totalTokens : undefined,
        proposedActions: isRealAI
          ? ((donePayload?.proposedActions as LumiProposedAction[]) ?? [])
          : local.proposedActions,
        tableData: isRealAI ? undefined : local.tableData,
      };
      updateState((prev) => ({
        ...prev,
        lumi: {
          ...prev.lumi,
          conversations: prev.lumi.conversations.map((c) =>
            c.id === convId ? { ...c, updatedAt: getVNNow().isoMinute, messages: [...c.messages, assistantMsg] } : c,
          ),
        },
      }));
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        pushToast('error', err instanceof Error ? err.message : 'Lỗi chạy LUMI Agent.');
      }
    } finally {
      abortRef.current = null;
      setIsGenerating(false);
    }
  };

  const regenerateLastReply = () => {
    if (!activeConv || isGenerating) return;
    const lastUser = [...activeConv.messages].reverse().find((m) => m.role === 'user');
    if (lastUser) void sendMessage(lastUser.text.replace(/^\[Agent\]\s*/, ''));
  };

  const handleActionDecision = (msgId: string, action: LumiProposedAction, decision: 'confirm' | 'cancel') => {
    updateState((prev) => {
      if (decision === 'cancel') {
        return {
          ...prev,
          lumi: {
            ...prev.lumi,
            conversations: prev.lumi.conversations.map((c) =>
              c.id === activeConv?.id
                ? {
                    ...c,
                    messages: c.messages.map((m) =>
                      m.id === msgId
                        ? {
                            ...m,
                            proposedActions: m.proposedActions?.map((a) =>
                              a.id === action.id ? { ...a, status: 'cancelled' } : a,
                            ),
                          }
                        : m,
                    ),
                  }
                : c,
            ),
            actionLogs: [
              {
                id: `log-${Date.now()}`,
                actionType: action.actionType,
                description: `Đã hủy: ${action.summary}`,
                status: 'cancelled' as const,
                timestamp: getVNNow().isoMinute,
              },
              ...prev.lumi.actionLogs,
            ].slice(0, 60),
          },
        };
      }

      // Confirm action — handle extended 7.0 tools plus legacy tools
      let nextState = prev;
      const nowIso = new Date().toISOString();
      if (action.actionType === 'create_project') {
        const title = String(action.payload.title || 'Dự án mới');
        nextState = {
          ...prev,
          projects: [
            {
              id: `proj-${Date.now()}`,
              title,
              description: String(action.payload.description || ''),
              status: 'ke_hoach',
              priority: (action.payload.priority === 'cao' || action.payload.priority === 'thap' ? action.payload.priority : 'trung_binh'),
              startDate: getVNNow().dateStr,
              dueDate: String(action.payload.dueDate || ''),
              tags: ['lumi-ai'],
              notes: '',
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            ...(prev.projects ?? []),
          ],
        };
      } else if (action.actionType === 'generate_report') {
        const rptTitle = String(action.payload.title || 'Báo cáo từ LUMI AI');
        nextState = {
          ...prev,
          studioReports: [
            {
              id: `rpt-${Date.now()}`,
              title: rptTitle,
              reportType: 'tong_hop',
              authorName: prev.profile.name,
              summary: String(action.payload.summary || 'Được khởi tạo từ LUMI AI.'),
              sections: [
                {
                  id: 'sec-1',
                  title: 'Nội dung tổng hợp',
                  sectionType: 'text',
                  content: String(action.payload.summary || 'Mở Report Studio để bổ sung chi tiết và xuất PDF/DOCX/XLSX.'),
                },
              ],
              headerText: 'LIFEMASTER ULTRA 4.0 — Report Studio',
              footerText: 'Khởi tạo qua LUMI AI',
              includeToc: true,
              versions: [],
              createdAt: nowIso,
              updatedAt: nowIso,
            },
            ...(prev.studioReports ?? []),
          ],
        };
      } else {
        try {
          nextState = applyConfirmedLumiAction(prev, action, getVNNow());
        } catch {
          nextState = prev;
        }
      }

      return {
        ...nextState,
        lumi: {
          ...nextState.lumi,
          conversations: nextState.lumi.conversations.map((c) =>
            c.id === activeConv?.id
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === msgId
                      ? {
                          ...m,
                          proposedActions: m.proposedActions?.map((a) =>
                            a.id === action.id ? { ...a, status: 'confirmed' } : a,
                          ),
                        }
                      : m,
                  ),
                }
              : c,
          ),
        },
      };
    }, decision === 'confirm' ? 'Đã xác nhận và lưu dữ liệu.' : 'Đã hủy đề xuất.');
  };

  const addMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemContent.trim()) return;
    const item: LumiMemoryItem = {
      id: `mem-${Date.now()}`,
      memoryType: newMemType === 'short_term' ? 'ngan_han' : 'dai_han',
      memoryType6: newMemType,
      category: MEMORY_TYPE6_LABELS[newMemType],
      content: newMemContent.trim().slice(0, 600),
      createdAt: getVNNow().dateStr,
      expiresAt: newMemExpiry || undefined,
      enabled: true,
    };
    updateState(
      (prev) => ({
        ...prev,
        lumi: { ...prev.lumi, memories: [item, ...prev.lumi.memories] },
      }),
      'Đã thêm vào Bộ nhớ LUMI AI.',
    );
    setNewMemContent('');
    setNewMemExpiry('');
  };

  const copyMessage = (id: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const allToolLogs = useMemo(
    () =>
      (activeConv?.messages ?? []).flatMap((m) => m.toolLogs ?? []).slice(-12).reverse(),
    [activeConv],
  );

  return (
    <div className="flex h-[calc(100vh-8.5rem)] min-h-[560px] overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Left History Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 md:flex dark:border-slate-800 dark:bg-slate-950/60">
        <div className="p-3 space-y-2 border-b border-slate-200 dark:border-slate-800">
          <button
            onClick={createNewConversation}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Hội thoại mới
          </button>
          <div className="relative">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
            <input
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Tìm hội thoại..."
              className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pl-8 pr-2 text-xs outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-900"
            />
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {filteredConversations.map((c) => {
            const active = c.id === activeConv?.id;
            return (
              <div
                key={c.id}
                className={`group flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors ${
                  active
                    ? 'bg-teal-100/70 font-semibold text-teal-900 dark:bg-teal-950/60 dark:text-teal-200'
                    : 'text-slate-700 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-slate-800/60'
                }`}
              >
                {editingConvId === c.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      renameConversation(c.id, editingConvTitle);
                      setEditingConvId(null);
                    }}
                    className="flex flex-1 items-center gap-1"
                  >
                    <input
                      autoFocus
                      value={editingConvTitle}
                      onChange={(e) => setEditingConvTitle(e.target.value)}
                      onBlur={() => {
                        renameConversation(c.id, editingConvTitle);
                        setEditingConvId(null);
                      }}
                      className="w-full rounded border border-teal-500 bg-white px-1.5 py-0.5 text-xs dark:bg-slate-900"
                    />
                  </form>
                ) : (
                  <button
                    onClick={() => setActiveConvId(c.id)}
                    onDoubleClick={() => {
                      setEditingConvId(c.id);
                      setEditingConvTitle(c.title);
                    }}
                    className="flex flex-1 items-center gap-1 truncate text-left"
                    title="Nhấp đúp để đổi tên"
                  >
                    {c.pinned && <Pin className="h-3 w-3 shrink-0 text-teal-600" />}
                    <span className="truncate">{c.title}</span>
                  </button>
                )}
                <div className="ml-1 hidden items-center gap-0.5 group-hover:flex">
                  <button
                    onClick={() => togglePinConversation(c.id)}
                    className="rounded p-0.5 text-slate-400 hover:text-teal-600"
                    title={c.pinned ? 'Bỏ ghim' : 'Ghim hội thoại'}
                  >
                    <Pin className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => deleteConversation(c.id)}
                    className="rounded p-0.5 text-slate-400 hover:text-rose-600"
                    title="Xóa hội thoại"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Center Conversation Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar with 6 Work Modes */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {WORK_MODES.map((m) => {
              const active = mode === m;
              return (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  title={LUMI_MODE_META[m].hint}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-teal-700'
                      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                  }`}
                >
                  {LUMI_MODE_META[m].label}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1.5">
            {activeConv && activeConv.messages.length > 0 && (
              <button
                onClick={() => onCreateReportFromChat(activeConv.title, activeConv.messages)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:text-slate-200"
              >
                <FileBarChart2 className="h-3.5 w-3.5" />
                Tạo báo cáo
              </button>
            )}
            <button
              onClick={() => setRightPanelOpen((o) => !o)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Ẩn/hiện bảng ngữ cảnh"
            >
              {rightPanelOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Honest AI status banner */}
        {aiStatus && !aiStatus.configured ? (
          <div className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-[11px] text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>
              Máy chủ chưa thiết lập <strong className="font-mono">OPENAI_API_KEY</strong> hoặc{' '}
              <strong className="font-mono">GEMINI_API_KEY</strong> (Settings → Secrets). LUMI đang chạy chế độ phân tích dữ liệu cục bộ.
            </span>
          </div>
        ) : aiStatus?.configured ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200/70 bg-emerald-50/50 px-4 py-1.5 text-[11px] text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
              Đang hoạt động:{' '}
              <strong>
                {aiStatus.provider === 'openai_responses' ? 'OpenAI Responses API' : 'Gemini API'}
              </strong>{' '}
              {aiStatus.model && <span className="font-mono opacity-80">({aiStatus.model})</span>}
              {aiStatus.streamingSupported && <span className="opacity-70">· Streaming trực tiếp</span>}
            </span>
            {aiStatus.provider === 'gemini_api' && !aiStatus.openaiConfigured && (
              <span className="opacity-75">OpenAI chưa cấu hình — đang dùng Gemini</span>
            )}
          </div>
        ) : null}

        {/* Multi-Step Agent SSE Progress Bar */}
        {agentSteps.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-teal-200 bg-teal-50/60 px-4 py-2 text-[11px] dark:border-teal-900/50 dark:bg-teal-950/30">
            <span className="font-semibold text-teal-800 dark:text-teal-300">Tiến trình Agent:</span>
            {agentSteps.map((s) => (
              <span
                key={s.step}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium ${
                  s.status === 'done'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : s.status === 'skipped'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                }`}
                title={s.detail || ''}
              >
                {s.status === 'done' ? '✓' : s.status === 'skipped' ? '!' : '…'} {s.label}
              </span>
            ))}
            <button
              onClick={() => setAgentSteps([])}
              className="ml-auto text-slate-500 hover:text-slate-800"
              title="Ẩn thanh tiến trình"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
          {(!activeConv || activeConv.messages.length === 0) ? (
            <div className="mx-auto max-w-lg py-12 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-sm font-bold text-white">
                AI
              </div>
              <h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-white">
                LUMI AI — Chế độ {LUMI_MODE_META[mode].label}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {LUMI_MODE_META[mode].hint}
              </p>
              <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2 text-left">
                {[
                  'Tóm tắt tình hình tài chính tháng này',
                  'Kiểm tra lịch sinh hoạt hôm nay có trùng giờ không',
                  'Lập kế hoạch 7 ngày hoàn thành bài tập sắp hạn',
                  'Tạo đề xuất dự án cá nhân mới',
                ].map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 hover:border-teal-600 hover:bg-white dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            activeConv.messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-teal-700 text-white'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-100'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap">{msg.text}</div>
                  ) : msg.id === streamingMsgId && !msg.text ? (
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-teal-600" />
                      <span>LUMI đang suy nghĩ và chuẩn bị phản hồi…</span>
                    </div>
                  ) : (
                    <div className={msg.error ? 'rounded-lg border border-rose-200 bg-rose-50/70 p-2.5 text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200' : ''}>
                      <MarkdownMessage text={msg.text} />
                    </div>
                  )}

                  {msg.tableData && (
                    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 dark:bg-slate-800">
                          <tr>
                            {msg.tableData.headers.map((h, i) => (
                              <th key={i} className="px-2.5 py-1.5 font-semibold">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {msg.tableData.rows.map((row, ri) => (
                            <tr key={ri}>
                              {row.map((cell, ci) => (
                                <td key={ci} className="px-2.5 py-1.5 font-mono tabular-nums">{cell}</td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {msg.proposedActions && msg.proposedActions.length > 0 && (
                    <div className="mt-3 space-y-2">
                      {msg.proposedActions.map((act) => (
                        <div
                          key={act.id}
                          className="rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                        >
                          <p className="font-semibold text-teal-700 dark:text-teal-400">{act.label}</p>
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{act.summary}</p>
                          {act.status === 'pending' ? (
                            <div className="mt-2.5 flex gap-2">
                              <button
                                onClick={() => handleActionDecision(msg.id, act, 'confirm')}
                                className="rounded-lg bg-teal-700 px-3 py-1 font-semibold text-white hover:bg-teal-800"
                              >
                                Xác nhận lưu
                              </button>
                              <button
                                onClick={() => handleActionDecision(msg.id, act, 'cancel')}
                                className="rounded-lg border border-slate-300 px-3 py-1 font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <p className="mt-1.5 font-medium text-slate-500">
                              {act.status === 'confirmed' ? 'Đã xác nhận và lưu.' : 'Đã hủy.'}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.role === 'user' ? (
                    <div className="mt-1.5 flex justify-end">
                      <button
                        onClick={() => setInputText(msg.text.replace(/^\[Agent\]\s*/, ''))}
                        className="inline-flex items-center gap-1 text-[10px] text-teal-100/90 hover:text-white"
                        title="Đưa lại vào ô nhập để chỉnh sửa"
                      >
                        <Pencil className="h-2.5 w-2.5" />
                        Chỉnh sửa
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 pt-1.5 text-[10px] text-slate-500 dark:border-slate-800">
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span>
                          {msg.sourceMode === 'openai_responses'
                            ? `OpenAI Responses (${msg.modelUsed || 'server'})`
                            : msg.sourceMode === 'gemini_api'
                              ? `Gemini API (${msg.modelUsed || 'gemini-helium'})${msg.fallbackFrom === 'openai_responses' ? ' · dự phòng từ OpenAI' : ''}`
                              : 'Phân tích dữ liệu cục bộ'}
                        </span>
                        {typeof msg.latencyMs === 'number' && msg.latencyMs > 0 && (
                          <span className="font-mono opacity-75">· {(msg.latencyMs / 1000).toFixed(1)}s</span>
                        )}
                        {typeof msg.totalTokens === 'number' && msg.totalTokens > 0 && (
                          <span className="font-mono opacity-75">· {msg.totalTokens.toLocaleString('vi-VN')} tok</span>
                        )}
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          onClick={regenerateLastReply}
                          className="inline-flex items-center gap-1 hover:text-teal-700"
                          title="Tạo lại phản hồi"
                        >
                          <RefreshCw className="h-3 w-3" />
                          Tạo lại
                        </button>
                        <button
                          onClick={() => copyMessage(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 hover:text-teal-700"
                        >
                          {copiedId === msg.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                          {copiedId === msg.id ? 'Đã chép' : 'Sao chép'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          <div ref={endOfChatRef} />
        </div>

        {/* Attached docs preview */}
        {attachedDocs.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t border-slate-200 bg-slate-50 px-4 py-2 dark:border-slate-800 dark:bg-slate-950/60">
            {attachedDocs.map((d) => (
              <span
                key={d.id}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
              >
                <FileText className="h-3 w-3 text-teal-700" />
                {d.fileName}
                <button
                  onClick={() => setAttachedDocs((prev) => prev.filter((x) => x.id !== d.id))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage();
            }}
            className="flex items-end gap-2"
          >
            <button
              type="button"
              onClick={() => {
                setRightPanelOpen(true);
                setRightTab('docs');
              }}
              className="rounded-xl border border-slate-200 p-2.5 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              title="Đính kèm tài liệu từ Document Center"
            >
              <Paperclip className="h-4 w-4" />
            </button>
            <textarea
              rows={1}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage();
                }
              }}
              placeholder={`Nhập yêu cầu ở chế độ ${LUMI_MODE_META[mode].label}...`}
              className="max-h-32 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950"
            />
            {isGenerating ? (
              <button
                type="button"
                onClick={stopGeneration}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"
              >
                <Square className="h-3.5 w-3.5" />
                Dừng
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={!inputText.trim()}
                  onClick={() => void runAgentGoal()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-teal-600/50 bg-teal-50 px-3 py-2.5 text-xs font-semibold text-teal-800 hover:bg-teal-100 disabled:opacity-50 dark:bg-teal-950/40 dark:text-teal-300"
                  title="Chạy đa bước LUMI AI Agent qua SSE"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Agent
                </button>
                <button
                  type="submit"
                  disabled={!inputText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Gửi
                </button>
              </div>
            )}
          </form>
        </div>
      </div>

      {/* Right Context Panel (6-Type Memory / Docs / Tool Logs) */}
      {rightPanelOpen && (
        <aside className="hidden w-72 shrink-0 flex-col border-l border-slate-200 bg-slate-50/50 xl:flex dark:border-slate-800 dark:bg-slate-950/60">
          <div className="flex border-b border-slate-200 text-xs dark:border-slate-800">
            {[
              { id: 'memory', label: 'Bộ nhớ', icon: Brain },
              { id: 'docs', label: 'Tài liệu', icon: FileText },
              { id: 'tools', label: 'Công cụ', icon: History },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setRightTab(t.id as 'memory' | 'docs' | 'tools')}
                  className={`flex flex-1 items-center justify-center gap-1 py-2.5 font-medium ${
                    rightTab === t.id
                      ? 'border-b-2 border-teal-700 text-teal-700 dark:text-teal-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
            {rightTab === 'memory' && (
              <>
                <form onSubmit={addMemory} className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                  <select
                    value={newMemType}
                    onChange={(e) => setNewMemType(e.target.value as MemoryType6)}
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  >
                    {MEMORY_TYPES.map((mt) => (
                      <option key={mt} value={mt}>{MEMORY_TYPE6_LABELS[mt]}</option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={newMemContent}
                    onChange={(e) => setNewMemContent(e.target.value)}
                    placeholder="Ghi nhớ ngữ cảnh dài hạn hoặc ngắn hạn..."
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="date"
                    value={newMemExpiry}
                    onChange={(e) => setNewMemExpiry(e.target.value)}
                    className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-950"
                    title="Ngày hết hạn (tùy chọn)"
                  />
                  <button
                    type="submit"
                    className="w-full rounded bg-teal-700 py-1 font-semibold text-white hover:bg-teal-800"
                  >
                    Lưu ghi nhớ
                  </button>
                </form>

                <select
                  value={memFilter}
                  onChange={(e) => setMemFilter(e.target.value as MemoryType6 | 'all')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="all">Tất cả 6 loại bộ nhớ</option>
                  {MEMORY_TYPES.map((mt) => (
                    <option key={mt} value={mt}>{MEMORY_TYPE6_LABELS[mt]}</option>
                  ))}
                </select>

                <div className="space-y-2">
                  {state.lumi.memories
                    .filter((m) => memFilter === 'all' || (m.memoryType6 ?? 'knowledge') === memFilter)
                    .map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                        <div className="flex items-center justify-between text-[10px] text-slate-500">
                          <span className="font-semibold text-teal-700 dark:text-teal-400">
                            {MEMORY_TYPE6_LABELS[m.memoryType6 ?? (m.memoryType === 'ngan_han' ? 'short_term' : 'knowledge')]}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="checkbox"
                              checked={m.enabled}
                              onChange={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  lumi: {
                                    ...prev.lumi,
                                    memories: prev.lumi.memories.map((x) =>
                                      x.id === m.id ? { ...x, enabled: !x.enabled } : x,
                                    ),
                                  },
                                }))
                              }
                            />
                            <button
                              onClick={() =>
                                updateState((prev) => ({
                                  ...prev,
                                  lumi: {
                                    ...prev.lumi,
                                    memories: prev.lumi.memories.filter((x) => x.id !== m.id),
                                  },
                                }))
                              }
                              className="text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <p className={`mt-1 text-[11px] ${m.enabled ? 'text-slate-700 dark:text-slate-300' : 'text-slate-400 line-through'}`}>
                          {m.content}
                        </p>
                      </div>
                    ))}
                </div>
              </>
            )}

            {rightTab === 'docs' && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-500">Chọn tài liệu từ Document Center để đính kèm vào hội thoại:</p>
                {(state.workspaceDocuments ?? []).length === 0 ? (
                  <p className="rounded-lg border border-dashed border-slate-300 p-3 text-center text-[11px] text-slate-400 dark:border-slate-700">
                    Chưa có tài liệu nào. Hãy tải tệp lên tại Document Center.
                  </p>
                ) : (
                  (state.workspaceDocuments ?? []).map((doc) => {
                    const isAttached = attachedDocs.some((x) => x.id === doc.id);
                    return (
                      <button
                        key={doc.id}
                        onClick={() =>
                          setAttachedDocs((prev) =>
                            isAttached ? prev.filter((x) => x.id !== doc.id) : [...prev, doc],
                          )
                        }
                        className={`w-full rounded-lg border p-2.5 text-left ${
                          isAttached
                            ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40'
                            : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                        }`}
                      >
                        <p className="truncate font-semibold text-slate-800 dark:text-slate-200">{doc.fileName}</p>
                        <p className="mt-0.5 text-[10px] text-slate-500">
                          {isAttached ? 'Đã đính kèm (nhấn để bỏ)' : `v${doc.version} • ${doc.pageCount} trang/mục`}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {rightTab === 'tools' && (
              <div className="space-y-2">
                {allToolLogs.length === 0 ? (
                  <p className="text-center text-[11px] text-slate-400 py-4">Chưa có lệnh công cụ nào trong phiên này.</p>
                ) : (
                  allToolLogs.map((log, i) => (
                    <div key={i} className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
                      <p className="font-mono text-[10px] font-semibold text-teal-700 dark:text-teal-400">{log.toolName}</p>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">{log.summary}</p>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
};
