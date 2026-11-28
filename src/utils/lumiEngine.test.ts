import test from 'node:test';
import assert from 'node:assert/strict';
import { getVNNow } from './calculations';
import {
  applyConfirmedLumiAction,
  buildPermittedLumiContext,
  generateLifeEvaluationReport,
  runLocalLumiEngine,
} from './lumiEngine';
import { createInitialSeedState } from './seedData';

test('buildPermittedLumiContext strictly excludes disabled modules (finance, notes, memory)', () => {
  const refDate = new Date('2026-11-18T10:00:00+07:00');
  const nowInfo = getVNNow(refDate);
  const state = createInitialSeedState(refDate);

  state.lumi.permissions.finance = false;
  state.lumi.permissions.notes = false;
  state.lumi.permissions.allowMemory = false;

  const context = buildPermittedLumiContext(state, nowInfo);
  assert.ok(context.includes('chưa cấp quyền truy cập phân hệ Tài chính'));
  assert.ok(!context.includes('14.500.000'));
  assert.ok(!context.includes('[GHI CHÚ]'));
  assert.ok(!context.includes('[BỘ NHỚ CÁ NHÂN ĐƯỢC PHÉP]'));
});

test('runLocalLumiEngine answers spending, category tables, savings feasibility, study hours and emits pending proposals', () => {
  const refDate = new Date('2026-11-18T10:00:00+07:00');
  const nowInfo = getVNNow(refDate);
  const state = createInitialSeedState(refDate);

  // 1. Spending query
  const spendReply = runLocalLumiEngine(state, 'Tháng này tôi đã tiêu bao nhiêu tiền?', nowInfo);
  assert.ok(spendReply.text.includes('Tổng chi tiêu'));

  // 2. Top expense categories table
  const catReply = runLocalLumiEngine(state, 'Khoản nào tốn nhiều nhất?', nowInfo);
  assert.ok(catReply.tableData && catReply.tableData.rows.length > 0);

  // 3. Savings feasibility + proposal
  const saveReply = runLocalLumiEngine(
    state,
    'Nếu muốn tiết kiệm 2 triệu trong 3 tháng tới thì có khả thi không?',
    nowInfo,
  );
  assert.ok(saveReply.text.includes('2.000.000'));
  assert.equal(saveReply.proposedActions?.[0]?.actionType, 'create_savings_goal');
  assert.equal(saveReply.proposedActions?.[0]?.status, 'pending');

  // 4. Natural expense command produces confirmation-pending proposal without auto-mutating state
  const prevTxCount = state.transactions.length;
  const cmdReply = runLocalLumiEngine(
    state,
    'Thêm khoản chi 50.000 đồng tiền ăn sáng hôm nay',
    nowInfo,
  );
  assert.equal(state.transactions.length, prevTxCount);
  assert.equal(cmdReply.proposedActions?.[0]?.actionType, 'create_transaction');
  assert.equal(cmdReply.proposedActions?.[0]?.payload.amount, 50000);
  assert.equal(cmdReply.proposedActions?.[0]?.status, 'pending');

  // 5. Study hours query
  const studyReply = runLocalLumiEngine(state, 'Tuần này tôi đã học bao nhiêu giờ?', nowInfo);
  assert.ok(studyReply.text.includes('Tuần này:'));

  // 6. Tomorrow schedule query
  const tomorrowReply = runLocalLumiEngine(state, 'Ngày mai tôi có những lịch gì?', nowInfo);
  assert.ok(tomorrowReply.text.includes('Tổng hợp lịch ngày mai'));
});

test('applyConfirmedLumiAction mutates state accurately and writes actionLogs', () => {
  const refDate = new Date('2026-11-18T10:00:00+07:00');
  const nowInfo = getVNNow(refDate);
  const state = createInitialSeedState(refDate);
  const reply = runLocalLumiEngine(
    state,
    'Thêm khoản chi 50.000 đồng tiền ăn sáng hôm nay',
    nowInfo,
  );
  const action = reply.proposedActions![0];

  const updated = applyConfirmedLumiAction(state, action, nowInfo);
  assert.equal(updated.transactions.length, state.transactions.length + 1);
  assert.equal(updated.transactions[0].amount, 50000);
  assert.equal(updated.lumi.actionLogs.length, 1);
  assert.equal(updated.lumi.actionLogs[0].status, 'confirmed');
});

test('generateLifeEvaluationReport returns all 4 life pillars grounded in state', () => {
  const refDate = new Date('2026-11-18T10:00:00+07:00');
  const nowInfo = getVNNow(refDate);
  const state = createInitialSeedState(refDate);

  const report = generateLifeEvaluationReport(state, nowInfo, 'thang');
  assert.equal(report.pillars.length, 4);
  assert.deepEqual(
    report.pillars.map((p) => p.key),
    ['time', 'finance', 'study', 'work'],
  );
});
