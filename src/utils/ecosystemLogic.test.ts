import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateHabitStreak,
  compareTwoDocuments,
  computeEcosystemAnalytics,
  createReportFromTemplate,
  getBuiltInReportTemplates,
  getDueFlashcards,
  resolveNaturalCommand,
  reviewFlashcardSM2,
} from './ecosystemLogic.ts';
import { createInitialSeedState } from './seedData.ts';
import type { FlashcardItem, WorkspaceDocument } from '../types/lifemaster.ts';

describe('ecosystemLogic (LIFE MASTER 8.0)', () => {
  it('calculates habit streaks accurately', () => {
    assert.equal(calculateHabitStreak(['2026-12-16', '2026-12-17', '2026-12-18'], '2026-12-18'), 3);
    assert.equal(calculateHabitStreak(['2026-12-15', '2026-12-17'], '2026-12-18'), 1);
    assert.equal(calculateHabitStreak([], '2026-12-18'), 0);
  });

  it('updates SM-2 spaced repetition intervals and ease factor', () => {
    const card: FlashcardItem = {
      id: 'fc-1',
      deck: 'IELTS',
      front: 'Resilient',
      back: 'Kiên cường, phục hồi nhanh',
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      nextReviewDate: '2026-12-18',
      createdAt: '2026-12-18',
    };
    const r1 = reviewFlashcardSM2(card, 4, '2026-12-18');
    assert.equal(r1.repetitions, 1);
    assert.equal(r1.intervalDays, 1);
    assert.equal(r1.nextReviewDate, '2026-12-19');

    const r2 = reviewFlashcardSM2(r1, 5, '2026-12-19');
    assert.equal(r2.repetitions, 2);
    assert.equal(r2.intervalDays, 6);

    const reset = reviewFlashcardSM2(r2, 1, '2026-12-25');
    assert.equal(reset.repetitions, 0);
    assert.equal(reset.intervalDays, 1);

    assert.equal(getDueFlashcards([card, r1], '2026-12-18').length, 1);
  });

  it('computes honest analytics with real, inference, and forecast insights', () => {
    const seed = createInitialSeedState(new Date('2026-12-18T10:00:00+07:00'));
    const summary = computeEcosystemAnalytics(seed);
    assert.ok(summary.finance.incomeMonth >= 0);
    assert.ok(summary.insights.some((i) => i.kind === 'thuc_te'));
    assert.ok(summary.insights.some((i) => i.kind === 'du_bao'));
  });

  it('provides 8 built-in Report Studio templates and builds reports cleanly', () => {
    const templates = getBuiltInReportTemplates();
    assert.equal(templates.length, 8);
    const rpt = createReportFromTemplate(templates[0], 'Nguyễn Phạm Đức Huy');
    assert.equal(rpt.authorName, 'Nguyễn Phạm Đức Huy');
    assert.ok(rpt.sections.length >= 2);
  });

  it('matches natural Vietnamese commands without slash syntax', () => {
    assert.equal(resolveNaturalCommand('Lập báo cáo tháng này')?.actionKey, 'new_report');
    assert.equal(resolveNaturalCommand('Phân tích ngân sách')?.targetTab, 'finance');
    assert.equal(resolveNaturalCommand('Kiểm tra lịch ngày mai')?.targetTab, 'calendar');
    assert.equal(resolveNaturalCommand('Mở flashcard ôn thi')?.targetTab, 'study');
  });

  it('compares two documents by keyword overlap and length difference', () => {
    const docA: WorkspaceDocument = {
      id: 'a',
      fileName: 'a.txt',
      mimeType: 'text/plain',
      category: 'Chung',
      tags: [],
      summary: 'Kế hoạch tăng trưởng doanh thu quý 4',
      extractedText: 'Kế hoạch tăng trưởng doanh thu quý 4 tập trung khách hàng mới',
      version: 1,
      pageCount: 1,
      sizeBytes: 100,
      createdAt: '',
      updatedAt: '',
    };
    const docB: WorkspaceDocument = {
      ...docA,
      id: 'b',
      fileName: 'b.txt',
      extractedText: 'Kế hoạch tăng trưởng sản phẩm quý 4 tập trung tự động hóa',
    };
    const cmp = compareTwoDocuments(docA, docB);
    assert.ok(cmp.commonKeywords.includes('hoạch'));
    assert.ok(cmp.onlyInA.includes('doanh'));
    assert.ok(cmp.onlyInB.includes('phẩm'));
  });
});
