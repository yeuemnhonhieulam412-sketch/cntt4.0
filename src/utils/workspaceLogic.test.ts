import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReportFromConversation,
  buildReportFromProject,
  filterCommandPaletteItems,
  filterDocuments,
  getActiveMemories,
  getCommandPaletteItems,
  getProjectProgress,
  groupProjectsByStatus,
  reorderSections,
} from './workspaceLogic.ts';
import type { LumiMemoryItem, ProjectItem, TodoItem, WorkspaceDocument } from '../types/lifemaster.ts';

describe('workspaceLogic', () => {
  const sampleProject: ProjectItem = {
    id: 'p-1',
    title: 'Ra mắt nền tảng LIFE MASTER 7.0',
    description: 'Triển khai kiến trúc đa người dùng',
    status: 'dang_thuc_hien',
    priority: 'cao',
    startDate: '2026-12-01',
    dueDate: '2026-12-30',
    tags: ['san-pham', 'ai'],
    notes: '',
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };

  const sampleTodos: TodoItem[] = [
    {
      id: 't-1',
      title: 'Cấu hình OpenAI Responses API',
      details: '',
      createdAt: '2026-12-01',
      dueDate: '2026-12-10',
      reminderTime: '',
      repeat: 'khong',
      importance: 'cao',
      status: 'hoan_thanh',
      projectId: 'p-1',
      notes: '',
    },
    {
      id: 't-2',
      title: 'Kiểm thử xuất PDF tiếng Việt',
      details: '',
      createdAt: '2026-12-02',
      dueDate: '2026-12-20',
      reminderTime: '',
      repeat: 'khong',
      importance: 'cao',
      status: 'dang_lam',
      projectId: 'p-1',
      notes: '',
    },
  ];

  it('computes project progress from linked tasks', () => {
    const progress = getProjectProgress(sampleProject, sampleTodos);
    assert.equal(progress.totalTasks, 2);
    assert.equal(progress.doneTasks, 1);
    assert.equal(progress.inProgressTasks, 1);
    assert.equal(progress.percent, 50);
  });

  it('groups projects into kanban columns', () => {
    const groups = groupProjectsByStatus([
      sampleProject,
      { ...sampleProject, id: 'p-2', status: 'hoan_thanh' },
    ]);
    assert.equal(groups.dang_thuc_hien.length, 1);
    assert.equal(groups.hoan_thanh.length, 1);
    assert.equal(groups.ke_hoach.length, 0);
  });

  it('filters documents by keyword, category and projectId', () => {
    const docs: WorkspaceDocument[] = [
      {
        id: 'd-1',
        fileName: 'Ke-hoach-Q4.pdf',
        mimeType: 'application/pdf',
        category: 'Dự án',
        tags: ['q4'],
        projectId: 'p-1',
        summary: 'Mục tiêu doanh thu và tăng trưởng người dùng',
        extractedText: 'Chi tiết kế hoạch quý 4',
        version: 1,
        pageCount: 4,
        sizeBytes: 12000,
        createdAt: '2026-12-01',
        updatedAt: '2026-12-01',
      },
    ];
    assert.equal(filterDocuments(docs, 'tăng trưởng', 'Dự án', 'p-1').length, 1);
    assert.equal(filterDocuments(docs, 'khác', 'Dự án', 'p-1').length, 0);
  });

  it('filters expired or disabled memories in 6-type Memory Engine', () => {
    const memories: LumiMemoryItem[] = [
      { id: 'm-1', memoryType: 'ngan_han', memoryType6: 'short_term', category: 'Tạm', content: 'Nhắc gọi khách', createdAt: '2026-12-01', expiresAt: '2026-12-05', enabled: true },
      { id: 'm-2', memoryType: 'dai_han', memoryType6: 'project', category: 'Dự án', content: 'Ưu tiên tiếng Việt 100%', createdAt: '2026-12-01', enabled: true },
      { id: 'm-3', memoryType: 'dai_han', memoryType6: 'profile', category: 'Hồ sơ', content: 'Đã tắt', createdAt: '2026-12-01', enabled: false },
    ];
    const active = getActiveMemories(memories, '2026-12-18');
    assert.equal(active.length, 1);
    assert.equal(active[0].id, 'm-2');
  });

  it('reorders report sections and builds reports from conversation & project', () => {
    const reordered = reorderSections(
      [
        { id: 'a', title: 'A', sectionType: 'text', content: '' },
        { id: 'b', title: 'B', sectionType: 'text', content: '' },
      ],
      0,
      'down',
    );
    assert.equal(reordered[0].id, 'b');

    const projReport = buildReportFromProject({
      project: sampleProject,
      todos: sampleTodos,
      documents: [],
      authorName: 'Nguyễn Phạm Đức Huy',
    });
    assert.equal(projReport.reportType, 'du_an');
    assert.ok(projReport.sections.length >= 2);

    const chatReport = buildReportFromConversation({
      title: 'Phân tích Q4',
      authorName: 'Nguyễn Phạm Đức Huy',
      messages: [{ id: '1', role: 'user', text: 'Tóm tắt tài chính', timestamp: '2026-12-18' }],
    });
    assert.equal(chatReport.reportType, 'hoi_thoai');
    assert.equal(chatReport.sections.length, 1);
  });

  it('supports slash commands in Command Palette matcher', () => {
    const all = getCommandPaletteItems(false);
    assert.equal(filterCommandPaletteItems(all, '/help')[0]?.actionKey, 'show_help');
    assert.ok(filterCommandPaletteItems(all, '/report').length >= 1);
    assert.equal(getCommandPaletteItems(true).some((i) => i.targetTab === 'admin'), true);
    assert.equal(getCommandPaletteItems(false).some((i) => i.targetTab === 'admin'), false);
  });
});
