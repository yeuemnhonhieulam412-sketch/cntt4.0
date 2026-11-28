import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FileText,
  History,
  MessageSquarePlus,
  Mic,
  MicOff,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  LifeMasterState,
  LumiChatMessage,
  LumiConversation,
  LumiDocumentRecord,
  LumiMemoryItem,
  LumiPermissions,
  LumiProposedAction,
  NavTab,
} from '../../types/lifemaster';
import { formatVNDate, getVNNow } from '../../utils/calculations';
import {
  buildPermittedLumiContext,
  generateLifeEvaluationReport,
  runLocalLumiEngine,
} from '../../utils/lumiEngine';

interface LumiAIViewProps {
  state: LifeMasterState;
  nowInfo: ReturnType<typeof getVNNow>;
  onSendMessageResult: (
    conversationId: string,
    userMsg: LumiChatMessage,
    assistantMsg: LumiChatMessage,
    newTitle?: string,
  ) => void;
  onCreateConversation: () => string;
  onDeleteConversation: (convId: string) => void;
  onConfirmAction: (convId: string, msgId: string, action: LumiProposedAction) => void;
  onCancelAction: (convId: string, msgId: string, action: LumiProposedAction) => void;
  onUpdateActionPayload: (
    convId: string,
    msgId: string,
    actionId: string,
    nextPayload: Record<string, unknown>,
  ) => void;
  onUpdatePermissions: (perms: LumiPermissions) => void;
  onSaveMemory: (mem: LumiMemoryItem, isEdit: boolean) => void;
  onDeleteMemory: (id: string) => void;
  onSaveDocumentRecord: (doc: LumiDocumentRecord) => void;
  onQuickSaveExtractedTodo: (title: string, dueDate: string) => void;
  onQuickSaveExtractedNote: (title: string, content: string) => void;
  onNavigate: (tab: NavTab) => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const SUGGESTED_PROMPTS = [
  'Tháng này tôi đã tiêu bao nhiêu tiền?',
  'Khoản nào tốn nhiều nhất?',
  'Nếu muốn tiết kiệm 2 triệu trong 3 tháng tới thì có khả thi không?',
  'Tuần này tôi đã học bao nhiêu giờ?',
  'Thêm khoản chi 50.000 đồng tiền ăn sáng hôm nay',
  'Ngày mai tôi có những lịch gì?',
  'Ngày mai hãy giúp tôi sắp xếp lịch học, tập thể dục và làm bài tập',
];

export const LumiAIView: React.FC<LumiAIViewProps> = ({
  state,
  nowInfo,
  onSendMessageResult,
  onCreateConversation,
  onDeleteConversation,
  onConfirmAction,
  onCancelAction,
  onUpdateActionPayload,
  onUpdatePermissions,
  onSaveMemory,
  onDeleteMemory,
  onSaveDocumentRecord,
  onQuickSaveExtractedTodo,
  onQuickSaveExtractedNote,
  onNavigate,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<
    'chat' | 'evaluation' | 'documents' | 'memory' | 'permissions'
  >('chat');

  const conversations = state.lumi.conversations;
  const [activeConvId, setActiveConvId] = useState<string>(
    conversations[0]?.id ?? 'conv-welcome',
  );
  const activeConversation: LumiConversation | undefined =
    conversations.find((c) => c.id === activeConvId) ?? conversations[0];

  const [inputText, setInputText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [listening, setListening] = useState(false);
  const [evalPeriod, setEvalPeriod] = useState<'ngay' | 'tuan' | 'thang'>('thang');

  // Memory form
  const [memType, setMemType] = useState<'ngan_han' | 'dai_han'>('dai_han');
  const [memCategory, setMemCategory] = useState('Thói quen cá nhân');
  const [memContent, setMemContent] = useState('');

  // Document analyzer
  const [docLoading, setDocLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = chatContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [activeConversation?.messages.length, thinking]);

  const report = useMemo(
    () => generateLifeEvaluationReport(state, nowInfo, evalPeriod),
    [state, nowInfo, evalPeriod],
  );

  const speakVietnamese = (text: string) => {
    if (!state.lumi.permissions.voiceReplyEnabled) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ''));
      utter.lang = 'vi-VN';
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  };

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify('info', 'Trình duyệt hiện tại chưa hỗ trợ nhận diện giọng nói.');
      return;
    }
    try {
      const recognition = new SpeechRec();
      recognition.lang = 'vi-VN';
      recognition.interimResults = false;
      setListening(true);
      recognition.onresult = (event) => {
        const transcript = event.results[0]?.[0]?.transcript ?? '';
        if (transcript) setInputText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      };
      recognition.onerror = () => {
        setListening(false);
        onNotify('info', 'Không thu được giọng nói, bạn có thể nhập văn bản trực tiếp.');
      };
      recognition.onend = () => setListening(false);
      recognition.start();
    } catch {
      setListening(false);
    }
  };

  const sendPrompt = async (rawPrompt: string) => {
    const clean = rawPrompt.trim();
    if (!clean || thinking || !activeConversation) return;

    const perms = state.lumi.permissions;
    const todayCount =
      state.lumi.dailyUsageDate === nowInfo.dateStr ? state.lumi.dailyUsageCount : 0;
    if (todayCount >= perms.dailyAiLimit) {
      onNotify('error', `Đã đạt giới hạn ${perms.dailyAiLimit} lượt hỏi LUMI AI trong ngày.`);
      return;
    }

    const userMsg: LumiChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: clean,
      timestamp: nowInfo.isoMinute,
    };

    setInputText('');
    setThinking(true);

    const contextText = buildPermittedLumiContext(state, nowInfo);
    const historyPayload = activeConversation.messages.slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    let assistantReply: LumiChatMessage;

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
          history: historyPayload,
          allowToolProposals: perms.allowToolProposals,
          currentDate: nowInfo.dateStr,
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          answer?: string;
          proposedActions?: LumiProposedAction[];
        };
        assistantReply = {
          id: `msg-a-${Date.now()}`,
          role: 'assistant',
          text: data.answer || 'Đã hoàn tất phân tích.',
          timestamp: nowInfo.isoMinute,
          sourceMode: 'gemini_api',
          proposedActions: data.proposedActions,
        };
      } else {
        const local = runLocalLumiEngine(state, clean, nowInfo);
        assistantReply = {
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
      assistantReply = {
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
      setThinking(false);
    }

    const nextTitle =
      activeConversation.messages.length <= 1 ? clean.slice(0, 42) : undefined;
    onSendMessageResult(activeConversation.id, userMsg, assistantReply, nextTitle);
    speakVietnamese(assistantReply.text);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocLoading(true);

    try {
      const isText =
        file.type.startsWith('text/') ||
        /\.(txt|md|csv|json|log)$/i.test(file.name);

      let textContent = '';
      let base64Data = '';

      if (isText) {
        textContent = await file.text();
      } else {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i++) {
          binary += String.fromCharCode(bytes[i]);
        }
        base64Data = btoa(binary);
      }

      const res = await fetch('/api/lumi/analyze-document', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'text/plain',
          textContent,
          base64Data,
        }),
      });
      const data = (await res.json()) as {
        summary?: string;
        extractedTodos?: Array<{ title: string; dueDate: string }>;
        extractedNotes?: Array<{ title: string; content: string }>;
        error?: string;
      };
      if (!res.ok) {
        onNotify('error', data.error || 'Không thể phân tích tài liệu.');
        return;
      }

      onSaveDocumentRecord({
        id: `doc-${Date.now()}`,
        fileName: file.name,
        mimeType: file.type || 'text/plain',
        uploadedAt: nowInfo.isoMinute,
        summary: data.summary || 'Đã phân tích nội dung tài liệu.',
        extractedTodos: data.extractedTodos ?? [],
        extractedNotes: data.extractedNotes ?? [],
      });
      onNotify('success', `LUMI AI đã trích xuất xong tài liệu "${file.name}".`);
    } catch {
      onNotify('error', 'Lỗi đọc hoặc gửi tệp lên máy chủ.');
    } finally {
      setDocLoading(false);
      e.target.value = '';
    }
  };

  const perms = state.lumi.permissions;
  const activePermCount = [
    perms.routine,
    perms.finance,
    perms.study,
    perms.todos,
    perms.notes,
    perms.plans,
  ].filter(Boolean).length;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              LUMI AI — Trợ lý Trí tuệ Nhân tạo Cá nhân
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Đang được cấp quyền đọc {activePermCount}/6 phân hệ · Mọi đề xuất thay đổi dữ liệu đều yêu cầu bạn xác nhận trước khi lưu ·{' '}
            <span className="font-mono tabular-nums">
              Hôm nay: {state.lumi.dailyUsageDate === nowInfo.dateStr ? state.lumi.dailyUsageCount : 0}/{perms.dailyAiLimit} lượt
            </span>
          </p>
        </div>

        <div className="inline-flex self-start flex-wrap p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
          {[
            { id: 'chat', label: 'Trò chuyện & Công cụ' },
            { id: 'evaluation', label: 'Đánh giá 4 khía cạnh' },
            { id: 'documents', label: 'Tài liệu' },
            { id: 'memory', label: 'Bộ nhớ AI' },
            { id: 'permissions', label: 'Quyền & Nhật ký' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </section>

      {/* SUBTAB 1: CHAT & TOOL PROPOSALS */}
      {subTab === 'chat' && (
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
          {/* Conversations Sidebar */}
          <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3">
            <button
              type="button"
              onClick={() => {
                const newId = onCreateConversation();
                setActiveConvId(newId);
              }}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" /> Cuộc trò chuyện mới
            </button>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
              {conversations.map((conv) => {
                const isSelected = conv.id === activeConversation?.id;
                return (
                  <div
                    key={conv.id}
                    className={`py-2.5 px-2 rounded-lg flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-teal-50 dark:bg-teal-950/40' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveConvId(conv.id)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {conv.title}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {conv.messages.length} tin nhắn
                      </p>
                    </button>
                    {conversations.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Xóa hội thoại ${conv.title}`}
                        onClick={() => {
                          onDeleteConversation(conv.id);
                          if (isSelected) {
                            const next = conversations.find((c) => c.id !== conv.id);
                            if (next) setActiveConvId(next.id);
                          }
                        }}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-500">Gợi ý nhanh</p>
              {SUGGESTED_PROMPTS.slice(0, 5).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  onClick={() => void sendPrompt(sp)}
                  className="w-full text-left text-xs px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  {sp}
                </button>
              ))}
            </div>
          </aside>

          {/* Main Chat Stream */}
          <section className="lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[560px] max-h-[720px]">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeConversation?.title ?? 'Trò chuyện cùng LUMI AI'}
              </span>
              <span className="text-xs text-slate-500 font-mono">
                {formatVNDate(nowInfo.dateStr)}
              </span>
            </div>

            <div ref={chatContainerRef} className="flex-1 overflow-y-auto p-5 space-y-4">
              {(activeConversation?.messages ?? []).map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                      msg.role === 'user'
                        ? 'bg-teal-700 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="whitespace-pre-line">
                      {msg.text
                        .replace(/\*\*/g, '')
                        .replace(/(^|\s)\*([^*\n]+)\*/g, '$1$2')}
                    </div>

                    {/* Structured Table inside AI Message */}
                    {msg.tableData && msg.tableData.rows.length > 0 && (
                      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        <table className="w-full text-xs text-left">
                          <thead className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            <tr>
                              {msg.tableData.headers.map((h) => (
                                <th key={h} className="py-2 px-3 font-semibold">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {msg.tableData.rows.map((row, rIdx) => (
                              <tr key={rIdx}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="py-2 px-3 font-mono tabular-nums text-slate-800 dark:text-slate-200"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Action Confirmation Cards */}
                    {msg.proposedActions && msg.proposedActions.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {msg.proposedActions.map((act) => (
                          <div
                            key={act.id}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                                  {act.label}
                                </p>
                                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                                  {act.summary}
                                </p>
                              </div>
                              <span
                                className={`text-[11px] font-semibold shrink-0 ${
                                  act.status === 'confirmed'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : act.status === 'cancelled'
                                      ? 'text-slate-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {act.status === 'confirmed'
                                  ? 'Đã xác nhận lưu'
                                  : act.status === 'cancelled'
                                    ? 'Đã hủy'
                                    : 'Chờ xác nhận'}
                              </span>
                            </div>

                            {/* Editable Fields before confirming */}
                            {act.status === 'pending' &&
                              act.actionType === 'create_transaction' && (
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                                  <input
                                    type="text"
                                    aria-label="Tên giao dịch đề xuất"
                                    value={String(act.payload.title ?? '')}
                                    onChange={(e) =>
                                      onUpdateActionPayload(
                                        activeConversation!.id,
                                        msg.id,
                                        act.id,
                                        { ...act.payload, title: e.target.value },
                                      )
                                    }
                                    className="h-8 px-2.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                                  />
                                  <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    aria-label="Số tiền đề xuất"
                                    value={Number(act.payload.amount ?? 0)}
                                    onChange={(e) =>
                                      onUpdateActionPayload(
                                        activeConversation!.id,
                                        msg.id,
                                        act.id,
                                        { ...act.payload, amount: Number(e.target.value) },
                                      )
                                    }
                                    className="h-8 px-2.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                                  />
                                  <input
                                    type="text"
                                    aria-label="Danh mục đề xuất"
                                    value={String(act.payload.category ?? '')}
                                    onChange={(e) =>
                                      onUpdateActionPayload(
                                        activeConversation!.id,
                                        msg.id,
                                        act.id,
                                        { ...act.payload, category: e.target.value },
                                      )
                                    }
                                    className="h-8 px-2.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                                  />
                                </div>
                              )}

                            {act.status === 'pending' && (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onConfirmAction(activeConversation!.id, msg.id, act)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" /> Xác nhận lưu
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onCancelAction(activeConversation!.id, msg.id, act)
                                  }
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" /> Hủy
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11px] opacity-75">
                      <span className="font-mono">{msg.timestamp.slice(11, 16)}</span>
                      {msg.role === 'assistant' && msg.sourceMode && (
                        <span>
                          {msg.sourceMode === 'gemini_api'
                            ? 'LUMI Gemini AI'
                            : 'Phân tích dữ liệu nội bộ'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {thinking && (
                <div className="flex items-start">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-4 py-3 text-xs text-slate-500">
                    LUMI AI đang phân tích dữ liệu được cấp quyền...
                  </div>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt(inputText);
              }}
              className="p-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2"
            >
              <button
                type="button"
                aria-label="Nhập bằng giọng nói"
                onClick={handleVoiceInput}
                className={`h-10 w-10 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer ${
                  listening
                    ? 'border-red-500 bg-red-50 text-red-600 dark:bg-red-950/40'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                aria-label="Nhập câu hỏi hoặc lệnh cho LUMI AI"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder="Hỏi về chi tiêu, học tập, lịch ngày mai hoặc ra lệnh (ví dụ: Thêm khoản chi 50.000đ ăn sáng)..."
                className="flex-1 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="submit"
                disabled={thinking || !inputText.trim()}
                className="h-10 px-4 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Gửi
              </button>
            </form>
          </section>
        </div>
      )}

      {/* SUBTAB 2: 4-PILLAR LIFE EVALUATION REPORT */}
      {subTab === 'evaluation' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {report.periodLabel}
              </h3>
              <p className="text-xs text-slate-500">
                Đánh giá toàn diện 4 khía cạnh dựa trên dữ liệu thực tế · Tạo lúc {report.generatedAt}
              </p>
            </div>
            <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
              {(
                [
                  { id: 'ngay', label: 'Hôm nay' },
                  { id: 'tuan', label: 'Trong tuần' },
                  { id: 'thang', label: 'Trong tháng' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setEvalPeriod(p.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                    evalPeriod === p.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {report.pillars.map((pillar) => (
              <div
                key={pillar.key}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
              >
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 pb-2 border-b border-slate-100 dark:border-slate-800">
                  {pillar.title}
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                  {pillar.highlights.map((h, i) => (
                    <li key={i}>• {h}</li>
                  ))}
                </ul>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                  <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                    Nhận xét & Đề xuất điều chỉnh
                  </p>
                  {pillar.recommendations.map((rec, i) => (
                    <p key={i} className="text-xs text-slate-600 dark:text-slate-400">
                      {rec}
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* SUBTAB 3: DOCUMENT UPLOAD & EXTRACTION */}
      {subTab === 'documents' && (
        <section className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold">Phân tích tài liệu, ghi chú & đề cương</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hỗ trợ tệp văn bản (.txt, .md, .csv), PDF hoặc ảnh. Xem trước kết quả trước khi lưu thành công việc/ghi chú.
              </p>
            </div>
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.csv,.pdf,image/*"
                aria-label="Chọn tệp tài liệu để LUMI AI phân tích"
                onChange={(e) => void handleFileUpload(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={docLoading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {docLoading ? 'Đang trích xuất...' : 'Tải tài liệu lên'}
              </button>
            </div>
          </div>

          {state.lumi.documents.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500">
              Chưa có tài liệu nào được phân tích. Hãy tải tệp TXT, MD, CSV, PDF hoặc ảnh lên để LUMI AI tóm tắt và trích xuất đầu việc.
            </div>
          ) : (
            <div className="space-y-4">
              {state.lumi.documents.map((doc) => (
                <div
                  key={doc.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                      <h4 className="font-semibold text-sm">{doc.fileName}</h4>
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {formatVNDate(doc.uploadedAt)}
                    </span>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300">{doc.summary}</p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-500">
                        Việc cần làm gợi ý ({doc.extractedTodos.length})
                      </p>
                      {doc.extractedTodos.length === 0 ? (
                        <p className="text-xs text-slate-400">Không phát hiện hạn nộp/đầu việc.</p>
                      ) : (
                        doc.extractedTodos.map((td, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{td.title}</p>
                              <p className="text-[11px] font-mono text-slate-500">
                                Hạn: {formatVNDate(td.dueDate)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onQuickSaveExtractedTodo(td.title, td.dueDate)}
                              className="px-2.5 py-1 rounded bg-teal-700 text-white text-[11px] font-medium shrink-0 cursor-pointer"
                            >
                              Lưu việc
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold text-slate-500">
                        Ghi chú trích xuất ({doc.extractedNotes.length})
                      </p>
                      {doc.extractedNotes.length === 0 ? (
                        <p className="text-xs text-slate-400">Chưa có ghi chú trích xuất.</p>
                      ) : (
                        doc.extractedNotes.map((nt, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate">{nt.title}</p>
                              <p className="text-[11px] text-slate-500 truncate">{nt.content}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onQuickSaveExtractedNote(nt.title, nt.content)}
                              className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] font-medium shrink-0 cursor-pointer"
                            >
                              Lưu ghi chú
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* SUBTAB 4: PERSONAL AI MEMORY */}
      {subTab === 'memory' && (
        <section className="space-y-4">
          {!perms.allowMemory && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-800 dark:text-amber-300">
              Bộ nhớ cá nhân hiện đang tắt trong phần Quyền AI. LUMI sẽ không đọc các mục dưới đây cho đến khi bạn bật lại.
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!memContent.trim()) return;
              onSaveMemory(
                {
                  id: `mem-${Date.now()}`,
                  memoryType: memType,
                  category: memCategory.trim() || 'Thói quen cá nhân',
                  content: memContent.trim(),
                  createdAt: nowInfo.dateStr,
                  enabled: true,
                },
                false,
              );
              setMemContent('');
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <h3 className="text-base font-semibold">Thêm mục ghi nhớ cho LUMI AI</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                aria-label="Loại bộ nhớ"
                value={memType}
                onChange={(e) => setMemType(e.target.value as 'ngan_han' | 'dai_han')}
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="dai_han">Bộ nhớ dài hạn</option>
                <option value="ngan_han">Bộ nhớ ngắn hạn</option>
              </select>
              <input
                type="text"
                aria-label="Danh mục bộ nhớ"
                value={memCategory}
                onChange={(e) => setMemCategory(e.target.value)}
                placeholder="Nhóm thông tin..."
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
              <input
                type="text"
                required
                aria-label="Nội dung bộ nhớ"
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                placeholder="Ví dụ: Luôn ưu tiên học tiếng Anh sau 20:00..."
                className="md:col-span-2 h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Lưu vào bộ nhớ
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
            {state.lumi.memories.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">Chưa có mục ghi nhớ nào.</p>
            ) : (
              state.lumi.memories.map((m) => (
                <div key={m.id} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
                      {m.memoryType === 'dai_han' ? 'Dài hạn' : 'Ngắn hạn'} · {m.category}
                    </p>
                    <p
                      className={`text-sm mt-0.5 ${
                        m.enabled ? 'text-slate-900 dark:text-slate-100' : 'line-through text-slate-400'
                      }`}
                    >
                      {m.content}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSaveMemory({ ...m, enabled: !m.enabled }, true)}
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      {m.enabled ? 'Đang bật' : 'Đã tắt'}
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa bộ nhớ ${m.content}`}
                      onClick={() => onDeleteMemory(m.id)}
                      className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* SUBTAB 5: PERMISSIONS & ACTION LOGS */}
      {subTab === 'permissions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold">Quyền truy cập dữ liệu & Bảo mật AI</h3>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-slate-500">Phân hệ LUMI được phép đọc</p>
              {(
                [
                  ['routine', 'Quản lý giờ giấc sinh hoạt'],
                  ['finance', 'Quản lý chi tiêu & tài chính'],
                  ['study', 'Quản lý lịch học & bài tập'],
                  ['todos', 'Công việc cần làm'],
                  ['notes', 'Ghi chú cá nhân'],
                  ['plans', 'Kế hoạch tương lai'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between py-1.5 text-sm cursor-pointer"
                >
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={perms[key]}
                    onChange={(e) =>
                      onUpdatePermissions({ ...perms, [key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-teal-700"
                  />
                </label>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <p className="text-xs font-semibold text-slate-500">Hành vi & Cảnh báo thông minh</p>
              {(
                [
                  ['allowMemory', 'Sử dụng Bộ nhớ AI khi trả lời'],
                  ['allowToolProposals', 'Cho phép đề xuất tạo/cập nhật dữ liệu (chờ xác nhận)'],
                  ['voiceReplyEnabled', 'Đọc câu trả lời bằng giọng nói (Text-to-Speech)'],
                  ['proactiveBudgetAlerts', 'Cảnh báo vượt ngưỡng ngân sách chủ động'],
                  ['proactiveStudyAlerts', 'Cảnh báo bài tập & lịch thi sắp hạn'],
                  ['proactiveScheduleAlerts', 'Nhắc lịch sinh hoạt & phát hiện trùng giờ'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center justify-between py-1.5 text-sm cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    {key === 'voiceReplyEnabled' && <Volume2 className="w-3.5 h-3.5 text-slate-400" />}
                    {label}
                  </span>
                  <input
                    type="checkbox"
                    checked={perms[key]}
                    onChange={(e) =>
                      onUpdatePermissions({ ...perms, [key]: e.target.checked })
                    }
                    className="w-4 h-4 accent-teal-700"
                  />
                </label>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="qh-start" className="block text-xs text-slate-500 mb-1">
                  Bắt đầu giờ yên tĩnh
                </label>
                <input
                  id="qh-start"
                  type="time"
                  value={perms.quietHoursStart}
                  onChange={(e) =>
                    onUpdatePermissions({ ...perms, quietHoursStart: e.target.value })
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="qh-end" className="block text-xs text-slate-500 mb-1">
                  Kết thúc giờ yên tĩnh
                </label>
                <input
                  id="qh-end"
                  type="time"
                  value={perms.quietHoursEnd}
                  onChange={(e) =>
                    onUpdatePermissions({ ...perms, quietHoursEnd: e.target.value })
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
              <div>
                <label htmlFor="ai-limit" className="block text-xs text-slate-500 mb-1">
                  Giới hạn lượt hỏi / ngày
                </label>
                <input
                  id="ai-limit"
                  type="number"
                  min={5}
                  max={500}
                  step={1}
                  value={perms.dailyAiLimit}
                  onChange={(e) =>
                    onUpdatePermissions({
                      ...perms,
                      dailyAiLimit: Math.max(5, Number(e.target.value) || 50),
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-slate-500" />
                <h3 className="text-base font-semibold">
                  Nhật ký hành động AI ({state.lumi.actionLogs.length})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('finance')}
                className="text-xs text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
              >
                Kiểm tra Tài chính
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {state.lumi.actionLogs.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Chưa có hành động nào được xác nhận hoặc hủy từ LUMI AI.
                </p>
              ) : (
                state.lumi.actionLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {log.description}
                      </p>
                      <p className="text-slate-500 font-mono mt-0.5">{log.timestamp}</p>
                    </div>
                    <span
                      className={`font-semibold shrink-0 ${
                        log.status === 'confirmed'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : log.status === 'cancelled'
                            ? 'text-slate-400'
                            : 'text-red-600'
                      }`}
                    >
                      {log.status === 'confirmed'
                        ? 'Đã lưu'
                        : log.status === 'cancelled'
                          ? 'Đã hủy'
                          : 'Thất bại'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
