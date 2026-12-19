import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  FileBarChart2,
  GanttChartSquare,
  Kanban,
  List,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  LifeMasterState,
  PriorityLevel,
  ProjectItem,
  ProjectStatus,
} from '../../types/lifemaster';
import {
  getProjectProgress,
  groupProjectsByStatus,
  PROJECT_STATUS_META,
} from '../../utils/workspaceLogic';

interface ProjectsViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  onCreateProjectReport: (project: ProjectItem) => void;
}

type ProjectViewMode = 'kanban' | 'list' | 'calendar' | 'timeline' | 'stats';

const STATUS_ORDER: ProjectStatus[] = [
  'ke_hoach',
  'dang_thuc_hien',
  'cho_duyet',
  'hoan_thanh',
  'tam_dung',
];

const PRIORITY_LABEL: Record<PriorityLevel, string> = {
  cao: 'Cao',
  trung_binh: 'Trung bình',
  thap: 'Thấp',
};

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  state,
  updateState,
  onCreateProjectReport,
}) => {
  const projects = state.projects ?? [];
  const [viewMode, setViewMode] = useState<ProjectViewMode>('kanban');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<ProjectItem | null>(null);

  const [form, setForm] = useState<{
    title: string;
    description: string;
    status: ProjectStatus;
    priority: PriorityLevel;
    startDate: string;
    dueDate: string;
    tags: string;
    notes: string;
  }>({
    title: '',
    description: '',
    status: 'ke_hoach',
    priority: 'trung_binh',
    startDate: new Date().toISOString().slice(0, 10),
    dueDate: '',
    tags: '',
    notes: '',
  });

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) =>
      `${p.title} ${p.description} ${(p.tags ?? []).join(' ')}`.toLowerCase().includes(q),
    );
  }, [projects, search]);

  const grouped = useMemo(() => groupProjectsByStatus(filteredProjects), [filteredProjects]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      status: 'ke_hoach',
      priority: 'trung_binh',
      startDate: new Date().toISOString().slice(0, 10),
      dueDate: '',
      tags: '',
      notes: '',
    });
    setShowModal(true);
  };

  const openEdit = (p: ProjectItem) => {
    setEditing(p);
    setForm({
      title: p.title,
      description: p.description,
      status: p.status,
      priority: p.priority,
      startDate: p.startDate,
      dueDate: p.dueDate,
      tags: (p.tags ?? []).join(', '),
      notes: p.notes,
    });
    setShowModal(true);
  };

  const saveProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    const nowIso = new Date().toISOString();
    const tags = form.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12);

    if (editing) {
      updateState(
        (prev) => ({
          ...prev,
          projects: (prev.projects ?? []).map((p) =>
            p.id === editing.id
              ? {
                  ...p,
                  title: form.title.trim(),
                  description: form.description.trim(),
                  status: form.status,
                  priority: form.priority,
                  startDate: form.startDate,
                  dueDate: form.dueDate,
                  tags,
                  notes: form.notes.trim(),
                  updatedAt: nowIso,
                }
              : p,
          ),
        }),
        'Đã cập nhật dự án.',
      );
    } else {
      const next: ProjectItem = {
        id: `proj-${Date.now()}`,
        title: form.title.trim(),
        description: form.description.trim(),
        status: form.status,
        priority: form.priority,
        startDate: form.startDate,
        dueDate: form.dueDate,
        tags,
        notes: form.notes.trim(),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      updateState(
        (prev) => ({
          ...prev,
          projects: [next, ...(prev.projects ?? [])],
        }),
        'Đã tạo dự án mới.',
      );
    }
    setShowModal(false);
  };

  const moveStatus = (id: string, status: ProjectStatus) => {
    updateState((prev) => ({
      ...prev,
      projects: (prev.projects ?? []).map((p) =>
        p.id === id ? { ...p, status, updatedAt: new Date().toISOString() } : p,
      ),
    }));
  };

  const deleteProject = (id: string) => {
    updateState(
      (prev) => ({
        ...prev,
        projects: (prev.projects ?? []).filter((p) => p.id !== id),
      }),
      'Đã xóa dự án.',
    );
  };

  const avgProgress = projects.length
    ? Math.round(
        projects.reduce((sum, p) => sum + getProjectProgress(p, state.todos).percent, 0) /
          projects.length,
      )
    : 0;

  const modes: Array<{ id: ProjectViewMode; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'kanban', label: 'Kanban', icon: Kanban },
    { id: 'list', label: 'Danh sách', icon: List },
    { id: 'calendar', label: 'Lịch hạn', icon: Calendar },
    { id: 'timeline', label: 'Timeline', icon: GanttChartSquare },
    { id: 'stats', label: 'Thống kê', icon: BarChart3 },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Trung tâm Dự án
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Quản lý tiến độ, liên kết công việc, tài liệu và xuất báo cáo dự án.
          </p>
        </div>
        <button
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          <Plus className="h-4 w-4" />
          Tạo dự án mới
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap gap-1">
          {modes.map((m) => {
            const Icon = m.icon;
            const active = viewMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setViewMode(m.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-teal-700'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {m.label}
              </button>
            );
          })}
        </div>
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Tìm theo tên hoặc thẻ dự án..."
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-teal-600 sm:w-64 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>

      {filteredProjects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Chưa có dự án nào phù hợp.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hãy tạo dự án đầu tiên để theo dõi trên Kanban, Timeline và xuất báo cáo chuyên nghiệp.
          </p>
          <button
            onClick={openCreate}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Tạo dự án ngay
          </button>
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-5">
          {STATUS_ORDER.map((statusKey) => {
            const list = grouped[statusKey];
            const meta = PROJECT_STATUS_META[statusKey];
            return (
              <div
                key={statusKey}
                className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className={`text-xs font-semibold ${meta.color}`}>{meta.label}</span>
                  <span className="font-mono text-xs tabular-nums text-slate-500">{list.length}</span>
                </div>
                <div className="space-y-2.5">
                  {list.map((p) => {
                    const prog = getProjectProgress(p, state.todos);
                    return (
                      <div
                        key={p.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-teal-500/60 dark:border-slate-800 dark:bg-slate-900"
                      >
                        <button
                          onClick={() => openEdit(p)}
                          className="w-full text-left text-sm font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-400"
                        >
                          {p.title}
                        </button>
                        {p.description && (
                          <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                            {p.description}
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Ưu tiên: {PRIORITY_LABEL[p.priority]}</span>
                          <span className="font-mono tabular-nums">{prog.percent}%</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-teal-600 transition-all"
                            style={{ width: `${prog.percent}%` }}
                          />
                        </div>
                        <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2 dark:border-slate-800">
                          <select
                            value={p.status}
                            onChange={(e) => moveStatus(p.id, e.target.value as ProjectStatus)}
                            className="max-w-[125px] rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {STATUS_ORDER.map((s) => (
                              <option key={s} value={s}>
                                {PROJECT_STATUS_META[s].label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => onCreateProjectReport(p)}
                              title="Tạo báo cáo dự án"
                              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-teal-700 dark:hover:bg-slate-800"
                            >
                              <FileBarChart2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => deleteProject(p.id)}
                              title="Xóa dự án"
                              className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold">Dự án</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 font-semibold">Ưu tiên</th>
                  <th className="px-4 py-3 font-semibold">Hạn chót</th>
                  <th className="px-4 py-3 font-semibold">Tiến độ</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredProjects.map((p) => {
                  const prog = getProjectProgress(p, state.todos);
                  return (
                    <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <button
                          onClick={() => openEdit(p)}
                          className="font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100"
                        >
                          {p.title}
                        </button>
                      </td>
                      <td className={`px-4 py-3 font-medium ${PROJECT_STATUS_META[p.status].color}`}>
                        {PROJECT_STATUS_META[p.status].label}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {PRIORITY_LABEL[p.priority]}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-600 dark:text-slate-400">
                        {p.dueDate || '—'}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {prog.percent}% ({prog.doneTasks}/{prog.totalTasks})
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => onCreateProjectReport(p)}
                          className="mr-2 text-teal-700 hover:underline dark:text-teal-400"
                        >
                          Báo cáo
                        </button>
                        <button
                          onClick={() => deleteProject(p.id)}
                          className="text-rose-600 hover:underline dark:text-rose-400"
                        >
                          Xóa
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : viewMode === 'calendar' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[...filteredProjects]
            .sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'))
            .map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
              >
                <p className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                  {p.dueDate || 'Chưa đặt hạn hoàn thành'}
                </p>
                <button
                  onClick={() => openEdit(p)}
                  className="mt-1 text-left text-sm font-semibold text-slate-900 hover:text-teal-700 dark:text-white"
                >
                  {p.title}
                </button>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {PROJECT_STATUS_META[p.status].label} • {PRIORITY_LABEL[p.priority]}
                </p>
              </div>
            ))}
        </div>
      ) : viewMode === 'timeline' ? (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          {filteredProjects.map((p) => {
            const prog = getProjectProgress(p, state.todos);
            return (
              <div key={p.id} className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <button
                    onClick={() => openEdit(p)}
                    className="font-semibold text-slate-900 hover:text-teal-700 dark:text-slate-100"
                  >
                    {p.title}
                  </button>
                  <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {p.startDate || '—'} → {p.dueDate || '—'} ({prog.percent}%)
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="h-full rounded-full bg-teal-600 transition-all"
                    style={{ width: `${Math.max(6, prog.percent)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tổng dự án</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{projects.length}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Đang thực hiện</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-teal-700 dark:text-teal-400">
              {grouped.dang_thuc_hien.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Đã hoàn thành</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {grouped.hoan_thanh.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-xs text-slate-500 dark:text-slate-400">Tiến độ trung bình</p>
            <p className="mt-2 font-mono text-2xl font-bold tabular-nums">{avgProgress}%</p>
          </div>
        </div>
      )}

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowModal(false)}
        >
          <form
            onSubmit={saveProject}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editing ? 'Chỉnh sửa dự án' : 'Tạo dự án mới'}
              </h2>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Tên dự án</label>
              <input
                required
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                placeholder="Ví dụ: Ra mắt báo cáo tài chính Quý 4"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Mô tả</label>
              <textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Trạng thái</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as ProjectStatus }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>{PROJECT_STATUS_META[s].label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Ưu tiên</label>
                <select
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value as PriorityLevel }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="cao">Cao</option>
                  <option value="trung_binh">Trung bình</option>
                  <option value="thap">Thấp</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Ngày bắt đầu</label>
                <input
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setForm((f) => ({ ...f, startDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Hạn hoàn thành</label>
                <input
                  type="date"
                  value={form.dueDate}
                  onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Thẻ (cách nhau bằng dấu phẩy)</label>
              <input
                value={form.tags}
                onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
                placeholder="ai, báo cáo, quý-4"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                {editing ? 'Lưu thay đổi' : 'Tạo dự án'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
