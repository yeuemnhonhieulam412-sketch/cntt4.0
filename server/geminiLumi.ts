import { GoogleGenAI } from '@google/genai';
import type { LumiWorkMode } from '../src/types/lifemaster.ts';
import {
  buildLumiSystemInstruction,
  classifyAiError,
  isValidKeyValue,
  type AiErrorCode,
} from './aiProvider.ts';
import { LUMI_RESPONSES_TOOLS, type LumiToolCallItem } from './openaiLumi.ts';

export interface GeminiConfigStatus {
  configured: boolean;
  provider: 'gemini_api';
  model: string;
}

export interface GeminiUsageMetrics {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface GeminiLumiTurnResult {
  configured: boolean;
  sourceMode: 'gemini_api' | 'local_analytics';
  modelUsed?: string;
  responseId?: string;
  answer: string;
  toolCalls: LumiToolCallItem[];
  usage?: GeminiUsageMetrics;
  latencyMs: number;
  error?: string;
  errorCode?: AiErrorCode;
  retryable?: boolean;
}

const DEFAULT_GEMINI_MODEL = 'gemini-helium';

export function getGeminiConfigStatus(): GeminiConfigStatus {
  const configured = isValidKeyValue(process.env.GEMINI_API_KEY, ['MY_GEMINI', 'YOUR_GEMINI']);
  const customModel = (process.env.GEMINI_MODEL ?? '').trim();
  return {
    configured,
    provider: 'gemini_api',
    model: customModel || DEFAULT_GEMINI_MODEL,
  };
}

function createGeminiClient(): { ai: GoogleGenAI; config: GeminiConfigStatus } | null {
  const config = getGeminiConfigStatus();
  if (!config.configured) return null;
  const ai = new GoogleGenAI({
    apiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return { ai, config };
}

function thinkingLevelForMode(mode: LumiWorkMode): 'low' | 'medium' | 'high' {
  switch (mode) {
    case 'think':
    case 'research':
      return 'high';
    case 'work':
    case 'report':
    case 'study':
      return 'medium';
    default:
      return 'low';
  }
}

function buildGeminiTools() {
  return LUMI_RESPONSES_TOOLS.map((t) => {
    const rawParams = (t.parameters ?? {}) as Record<string, unknown>;
    const cleanParams: Record<string, unknown> = {
      type: 'object',
      properties: (rawParams.properties as Record<string, unknown>) ?? {},
      ...(Array.isArray(rawParams.required) && rawParams.required.length > 0
        ? { required: rawParams.required }
        : {}),
    };
    return {
      type: 'function' as const,
      name: t.name,
      description: t.description,
      parameters: cleanParams,
    };
  });
}

function buildInputPayload(
  question: string,
  contextText: string | undefined,
  history: Array<{ role: 'user' | 'assistant'; text: string }>,
): Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }> | string {
  const safeContext = (contextText ?? '').trim().slice(0, 14000);
  const currentText = safeContext
    ? `[NGỮ CẢNH ĐƯỢC NGƯỜI DÙNG CẤP PHÉP]\n${safeContext}\n\n[YÊU CẦU HIỆN TẠI]\n${question}`
    : question;

  const trimmedHistory = history.slice(-10).filter((h) => h.text.trim().length > 0);
  if (trimmedHistory.length === 0) {
    return currentText;
  }

  const turns: Array<{ type: 'user_input' | 'model_output'; content: Array<{ type: 'text'; text: string }> }> =
    trimmedHistory.map((h) => ({
      type: h.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text: h.text.slice(0, 3500) }],
    }));

  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: currentText }],
  });
  return turns;
}

function extractUsage(raw: unknown): GeminiUsageMetrics | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const u = raw as Record<string, unknown>;
  const inputTokens = Number(u.total_input_tokens ?? u.input_tokens ?? u.prompt_token_count ?? 0);
  const outputTokens = Number(u.total_output_tokens ?? u.output_tokens ?? u.candidates_token_count ?? 0);
  const totalTokens = Number(u.total_tokens ?? u.total_token_count ?? inputTokens + outputTokens);
  if (!Number.isFinite(totalTokens) || (inputTokens === 0 && outputTokens === 0 && totalTokens === 0)) {
    return undefined;
  }
  return {
    inputTokens: Math.max(0, Math.round(inputTokens)),
    outputTokens: Math.max(0, Math.round(outputTokens)),
    totalTokens: Math.max(0, Math.round(totalTokens)),
  };
}

function parseFunctionArgs(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function runGeminiLumiTurn(params: {
  question: string;
  mode: LumiWorkMode;
  contextText?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  allowTools: boolean;
  signal?: AbortSignal;
}): Promise<GeminiLumiTurnResult> {
  const startedAt = Date.now();
  const setup = createGeminiClient();
  if (!setup) {
    return {
      configured: false,
      sourceMode: 'local_analytics',
      answer: '',
      toolCalls: [],
      latencyMs: Date.now() - startedAt,
      errorCode: 'api_key_missing',
      error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.',
      retryable: false,
    };
  }

  const { ai, config } = setup;
  try {
    const requestBody = {
      model: config.model,
      input: buildInputPayload(params.question, params.contextText, params.history),
      system_instruction: buildLumiSystemInstruction(params.mode),
      generation_config: {
        thinking_level: thinkingLevelForMode(params.mode),
      },
      ...(params.allowTools ? { tools: buildGeminiTools() } : {}),
      store: false,
    };

    const interaction = await ai.interactions.create(
      requestBody as unknown as Parameters<typeof ai.interactions.create>[0],
      params.signal ? { signal: params.signal } : undefined,
    ) as unknown as {
      id?: string;
      output_text?: string;
      steps?: Array<Record<string, unknown>>;
      usage?: unknown;
    };

    const toolCalls: LumiToolCallItem[] = [];
    for (const step of interaction.steps ?? []) {
      if (step && step.type === 'function_call' && typeof step.name === 'string') {
        toolCalls.push({
          callId: typeof step.id === 'string' ? step.id : `gc-${Date.now()}-${toolCalls.length}`,
          name: step.name,
          args: parseFunctionArgs(step.arguments),
        });
      }
    }

    const answer = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
    return {
      configured: true,
      sourceMode: 'gemini_api',
      modelUsed: config.model,
      responseId: typeof interaction.id === 'string' ? interaction.id : undefined,
      answer,
      toolCalls,
      usage: extractUsage(interaction.usage),
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const classified = classifyAiError(err, 'Gemini API');
    return {
      configured: true,
      sourceMode: 'local_analytics',
      modelUsed: config.model,
      answer: '',
      toolCalls: [],
      latencyMs: Date.now() - startedAt,
      error: classified.userMessage,
      errorCode: classified.code,
      retryable: classified.retryable,
    };
  }
}

export async function streamGeminiLumiTurn(params: {
  question: string;
  mode: LumiWorkMode;
  contextText?: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  allowTools: boolean;
  signal?: AbortSignal;
  onMeta?: (meta: { provider: 'gemini_api'; modelUsed: string; responseId?: string }) => void;
  onDelta: (chunk: string) => void;
  onToolCall?: (toolCall: LumiToolCallItem) => void;
}): Promise<GeminiLumiTurnResult> {
  const startedAt = Date.now();
  const setup = createGeminiClient();
  if (!setup) {
    return {
      configured: false,
      sourceMode: 'local_analytics',
      answer: '',
      toolCalls: [],
      latencyMs: Date.now() - startedAt,
      errorCode: 'api_key_missing',
      error: 'GEMINI_API_KEY chưa được cấu hình trên máy chủ.',
      retryable: false,
    };
  }

  const { ai, config } = setup;
  let fullAnswer = '';
  let responseId: string | undefined;
  let usage: GeminiUsageMetrics | undefined;
  const toolCalls: LumiToolCallItem[] = [];

  params.onMeta?.({ provider: 'gemini_api', modelUsed: config.model });

  try {
    const requestBody = {
      model: config.model,
      input: buildInputPayload(params.question, params.contextText, params.history),
      system_instruction: buildLumiSystemInstruction(params.mode),
      generation_config: {
        thinking_level: thinkingLevelForMode(params.mode),
      },
      ...(params.allowTools ? { tools: buildGeminiTools() } : {}),
      stream: true,
      store: false,
    };

    const stream = (await ai.interactions.create(
      requestBody as unknown as Parameters<typeof ai.interactions.create>[0],
      params.signal ? { signal: params.signal } : undefined,
    )) as unknown as AsyncIterable<Record<string, unknown>>;

    for await (const event of stream) {
      if (params.signal?.aborted) {
        return {
          configured: true,
          sourceMode: 'gemini_api',
          modelUsed: config.model,
          responseId,
          answer: fullAnswer,
          toolCalls,
          usage,
          latencyMs: Date.now() - startedAt,
          errorCode: 'aborted',
          error: 'Đã dừng phản hồi theo yêu cầu của bạn.',
          retryable: true,
        };
      }

      const evType = typeof event.event_type === 'string' ? event.event_type : '';
      if (evType === 'interaction.created' || evType === 'interaction.completed') {
        const inter = event.interaction as Record<string, unknown> | undefined;
        if (inter && typeof inter.id === 'string') {
          responseId = inter.id;
        }
        if (inter?.usage) {
          usage = extractUsage(inter.usage) ?? usage;
        }
        if (evType === 'interaction.completed' && Array.isArray(inter?.steps)) {
          for (const step of inter.steps as Array<Record<string, unknown>>) {
            if (step?.type === 'function_call' && typeof step.name === 'string') {
              const callId = typeof step.id === 'string' ? step.id : `gc-${Date.now()}-${toolCalls.length}`;
              if (!toolCalls.some((t) => t.callId === callId)) {
                const tc: LumiToolCallItem = {
                  callId,
                  name: step.name,
                  args: parseFunctionArgs(step.arguments),
                };
                toolCalls.push(tc);
                params.onToolCall?.(tc);
              }
            }
          }
        }
      } else if (evType === 'step.delta') {
        const delta = event.delta as Record<string, unknown> | undefined;
        if (delta?.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
          fullAnswer += delta.text;
          params.onDelta(delta.text);
        }
      } else if (evType === 'step.stop') {
        const step = event.step as Record<string, unknown> | undefined;
        if (step?.type === 'function_call' && typeof step.name === 'string') {
          const callId = typeof step.id === 'string' ? step.id : `gc-${Date.now()}-${toolCalls.length}`;
          if (!toolCalls.some((t) => t.callId === callId)) {
            const tc: LumiToolCallItem = {
              callId,
              name: step.name,
              args: parseFunctionArgs(step.arguments),
            };
            toolCalls.push(tc);
            params.onToolCall?.(tc);
          }
        }
      }
    }

    return {
      configured: true,
      sourceMode: 'gemini_api',
      modelUsed: config.model,
      responseId,
      answer: fullAnswer.trim(),
      toolCalls,
      usage,
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    const classified = classifyAiError(err, 'Gemini API');
    return {
      configured: true,
      sourceMode: classified.code === 'aborted' ? 'gemini_api' : 'local_analytics',
      modelUsed: config.model,
      responseId,
      answer: fullAnswer.trim(),
      toolCalls,
      usage,
      latencyMs: Date.now() - startedAt,
      error: classified.userMessage,
      errorCode: classified.code,
      retryable: classified.retryable,
    };
  }
}
