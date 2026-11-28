import React, { useMemo, useState } from 'react';
import { Edit3, Pin, Plus, Search, Trash2 } from 'lucide-react';
import { LifeMasterState, NoteCategory, PersonalNote } from '../../types/lifemaster';
import { formatVNDate } from '../../utils/calculations';

interface NotesViewProps {
  state: LifeMasterState;
  isoMinute: string;
  onSaveNote: (note: PersonalNote, isEdit: boolean) => void;
  onDeleteNote: (id: string) => void;
}

const NOTE_CAT_LABELS: Record<NoteCategory, string> = {
  ghi_chu_nhanh: 'Ghi chú nhanh',
  y_tuong: 'Ý tưởng',
  quan_trong: 'Quan trọng',
  can_nho: 'Thông tin cần nhớ',
};

export const NotesView: React.FC<NotesViewProps> = ({
  state,
  isoMinute,
  onSaveNote,
  onDeleteNote,
}) => {
  const [catFilter, setCatFilter] = useState<'all' | NoteCategory>('all');
  const [query, setQuery] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<NoteCategory>('ghi_chu_nhanh');
  const [tagsInput, setTagsInput] = useState('');
  const [pinned, setPinned] = useState(false);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...state.notes]
      .filter((n) => {
        if (catFilter !== 'all' && n.category !== catFilter) return false;
        if (
          q &&
          !n.title.toLowerCase().includes(q) &&
          !n.content.toLowerCase().includes(q) &&
          !n.tags.some((t) => t.toLowerCase().includes(q))
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [state.notes, catFilter, query]);

  const openNew = () => {
    setEditingId(null);
    setTitle('');
    setContent('');
    setCategory('ghi_chu_nhanh');
    setTagsInput('');
    setPinned(false);
    setFormOpen(true);
  };

  const openEdit = (n: PersonalNote) => {
    setEditingId(n.id);
    setTitle(n.title);
    setContent(n.content);
    setCategory(n.category);
    setTagsInput(n.tags.join(', '));
    setPinned(n.pinned);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const existing = editingId ? state.notes.find((x) => x.id === editingId) : undefined;
    const tags = tagsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    onSaveNote(
      {
        id: editingId ?? `nt-${Date.now()}`,
        title: title.trim(),
        content: content.trim(),
        category,
        tags,
        pinned,
        createdAt: existing?.createdAt ?? isoMinute,
        updatedAt: isoMinute,
        isSample: false,
      },
      Boolean(editingId),
    );
    setFormOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
            <button
              type="button"
              onClick={() => setCatFilter('all')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                catFilter === 'all'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Tất cả
            </button>
            {Object.entries(NOTE_CAT_LABELS).map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCatFilter(k as NoteCategory)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                  catFilter === k
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Tìm kiếm ghi chú"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm tiêu đề, thẻ..."
              className="h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Tạo ghi chú mới
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold">
            {editingId ? 'Chỉnh sửa ghi chú' : 'Thêm ghi chú cá nhân'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="nt-title" className="block text-xs text-slate-500 mb-1">
                Tiêu đề *
              </label>
              <input
                id="nt-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label htmlFor="nt-cat" className="block text-xs text-slate-500 mb-1">
                Phân loại
              </label>
              <select
                id="nt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as NoteCategory)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {Object.entries(NOTE_CAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="nt-body" className="block text-xs text-slate-500 mb-1">
              Nội dung ghi chú *
            </label>
            <textarea
              id="nt-body"
              rows={4}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="text"
              aria-label="Thẻ phân loại"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Thẻ cách nhau bằng dấu phẩy (vd: tài chính, học tập)"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
              />
              Ghim lên đầu
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
            >
              Lưu ghi chú
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredNotes.length === 0 ? (
          <div className="md:col-span-2 lg:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-sm text-slate-500">
            Không có ghi chú nào phù hợp.
          </div>
        ) : (
          filteredNotes.map((n) => (
            <article
              key={n.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                    {n.title}
                  </h4>
                  <button
                    type="button"
                    aria-label={n.pinned ? `Bỏ ghim ${n.title}` : `Ghim ${n.title}`}
                    onClick={() => onSaveNote({ ...n, pinned: !n.pinned }, true)}
                    className={`p-1 rounded cursor-pointer ${
                      n.pinned ? 'text-teal-700 dark:text-teal-400' : 'text-slate-400'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  {NOTE_CAT_LABELS[n.category]} · Cập nhật {formatVNDate(n.updatedAt)}
                </p>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                  {n.content}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <span className="text-xs text-slate-500 truncate">
                  {n.tags.length > 0 ? n.tags.map((tg) => `#${tg}`).join(' · ') : 'Không gắn thẻ'}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Sửa ghi chú ${n.title}`}
                    onClick={() => openEdit(n)}
                    className="p-1.5 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Xóa ghi chú ${n.title}`}
                    onClick={() => onDeleteNote(n.id)}
                    className="p-1.5 rounded text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
};
