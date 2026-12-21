import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLumiSystemInstruction,
  classifyAiError,
  isValidKeyValue,
  selectActiveAiProvider,
  shouldFallbackToGemini,
  summarizeAiUsage,
  type AiUsageRecord,
} from './aiProvider.ts';

test('shouldFallbackToGemini triggers on non-abort errors only when Gemini is configured', () => {
  assert.equal(shouldFallbackToGemini('quota_exceeded', true), true);
  assert.equal(shouldFallbackToGemini('invalid_key', true), true);
  assert.equal(shouldFallbackToGemini('timeout', true), true);
  assert.equal(shouldFallbackToGemini('aborted', true), false);
  assert.equal(shouldFallbackToGemini('quota_exceeded', false), false);
});

test('isValidKeyValue rejects empty, short, and placeholder values', () => {
  assert.equal(isValidKeyValue(undefined), false);
  assert.equal(isValidKeyValue(''), false);
  assert.equal(isValidKeyValue('short'), false);
  assert.equal(isValidKeyValue('MY_OPENAI_API_KEY_HERE', ['MY_OPENAI']), false);
  assert.equal(isValidKeyValue('YOUR_GEMINI_KEY_12345', ['YOUR_GEMINI']), false);
  assert.equal(isValidKeyValue('AIzaSyRealLookingKey123456', ['MY_GEMINI']), true);
});

test('selectActiveAiProvider prefers OpenAI, falls back to Gemini, else none', () => {
  assert.equal(
    selectActiveAiProvider({
      OPENAI_API_KEY: 'sk-valid-openai-key-12345',
      GEMINI_API_KEY: 'AIzaSyValidGeminiKey12345',
    }),
    'openai_responses',
  );
  assert.equal(
    selectActiveAiProvider({
      OPENAI_API_KEY: '',
      GEMINI_API_KEY: 'AIzaSyValidGeminiKey12345',
    }),
    'gemini_api',
  );
  assert.equal(
    selectActiveAiProvider({
      OPENAI_API_KEY: 'MY_OPENAI_KEY',
      GEMINI_API_KEY: 'MY_GEMINI_KEY',
    }),
    'none',
  );
});

test('buildLumiSystemInstruction returns distinct Vietnamese instructions for all 6 modes', () => {
  const modes = ['chat', 'think', 'work', 'research', 'report', 'study'] as const;
  const outputs = new Set(modes.map((m) => buildLumiSystemInstruction(m)));
  assert.equal(outputs.size, 6);
  for (const out of outputs) {
    assert.match(out, /LUMI AI/);
    assert.match(out, /tiếng Việt/);
  }
});

test('classifyAiError categorizes common failure codes honestly in Vietnamese', () => {
  const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
  assert.equal(classifyAiError(abortErr).code, 'aborted');
  assert.equal(classifyAiError(new Error('API_KEY_INVALID (400)'), 'Gemini').code, 'invalid_key');
  assert.equal(classifyAiError(new Error('RESOURCE_EXHAUSTED: 429 quota'), 'Gemini').code, 'quota_exceeded');
  assert.equal(classifyAiError(new Error('Model not found (404)'), 'Gemini').code, 'model_unavailable');
  assert.equal(classifyAiError(new Error('Request timed out'), 'OpenAI').code, 'timeout');
  assert.equal(classifyAiError(new Error('fetch failed ECONNRESET'), 'OpenAI').code, 'network');
  assert.equal(classifyAiError(new Error('Unexpected token in JSON parse'), 'AI').code, 'parse_error');
  assert.equal(classifyAiError(new Error('Something weird'), 'Gemini').code, 'upstream_error');
});

test('summarizeAiUsage aggregates real tokens and latency without fake costs', () => {
  const records: AiUsageRecord[] = [
    {
      id: '1',
      uid: 'u1',
      emailMasked: 'a***@gmail.com',
      provider: 'gemini_api',
      model: 'gemini-helium',
      mode: 'chat',
      endpoint: 'stream',
      inputTokens: 120,
      outputTokens: 80,
      totalTokens: 200,
      latencyMs: 1000,
      status: 'success',
      timestamp: '2026-12-19T00:00:00.000Z',
    },
    {
      id: '2',
      uid: 'u2',
      emailMasked: 'b***@gmail.com',
      provider: 'gemini_api',
      model: 'gemini-helium',
      mode: 'think',
      endpoint: 'respond',
      inputTokens: null,
      outputTokens: null,
      totalTokens: null,
      latencyMs: 2000,
      status: 'error',
      errorCode: 'quota_exceeded',
      timestamp: '2026-12-19T00:01:00.000Z',
    },
  ];
  const s = summarizeAiUsage(records);
  assert.equal(s.totalRequests, 2);
  assert.equal(s.successCount, 1);
  assert.equal(s.errorCount, 1);
  assert.equal(s.totalInputTokens, 120);
  assert.equal(s.totalOutputTokens, 80);
  assert.equal(s.totalTokens, 200);
  assert.equal(s.avgLatencyMs, 1500);
  assert.equal(s.byProvider.gemini_api.requests, 2);
  assert.equal(s.byProvider.gemini_api.errors, 1);
  assert.equal(s.costStatus, 'billing_api_not_connected');
});
