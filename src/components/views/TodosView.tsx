import React, { useMemo, useState } from 'react';
import { Check, Edit3, Plus, Trash2 } from 'lucide-react';
import {
  LifeMasterState,
  PriorityLevel,
  TodoItem,
  TodoStatus,
} from '../../types/lifemaster';
import {
  classifyTodoBucket,
  formatVNDate,
  TodoBucket,
} from '../../utils/calculations';

interface TodosViewProps {
  state: LifeMasterState;
  todayStr: string;
  isoMinute: string;
  onSaveTodo: (todo: TodoItem, isEdit: boolean) => void;
  onToggleTodo: (id: string) => void;
  onDeleteTodo: (id: string) => void;
}

const BUCKET_TABS: Array<{ id: 'all' | TodoBucket; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'hom_nay', label: 'Hôm nay' },
  { id: 'ngay_mai', label: 'Ngày mai' },
  { id: 'trong_tuan', label: 'Trong tuần' },
  { id: 'trong_thang', label: 'Trong tháng' },
  { id: 'chua_co_han', label: 'Chưa có thời hạn' },
];

export const TodosView: React.FC<TodosViewProps> = ({
  state,
  todayStr,
  isoMinute,
  onSaveTodo,
  onToggleTodo,
  onDeleteTodo,
}) => {
  const [bucketFilter, setBucketFilter] = useState<'all' | TodoBucket>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [dueDate, setDueDate] = useState(todayStr);
  const [reminderTime, setReminderTime] = useState('');
  const [repeat, setRepeat] = useState<'khong' | 'hang_ngay' | 'hang_tuan' | 'hang_thang'>('khong');
  const [importance, setImportance] = useState<PriorityLevel>('trung_binh');
  const [status, setStatus] = useState<TodoStatus>('chua_xong');
  const [notes, setNotes] = useState('');

  const filteredTodos = useMemo(() => {
    return state.todos
      .filter((t) => {
        if (bucketFilter === 'all') return true;
        return classifyTodoBucket(t, todayStr) === bucketFilter;
      })
      .sort((a, b) => {
        if (a.status === 'hoan_thanh' && b.status !== 'hoan_thanh') return 1;
        if (a.status !== 'hoan_thanh' && b.status === 'hoan_thanh') return -1;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      });
  }, [state.todos, bucketFilter, todayStr]);

  const openNew = () => {
    setEditingId(null);
    setTitle('');
    setDetails('');
    setDueDate(todayStr);
    setReminderTime('');
    setRepeat('khong');
    setImportance('trung_binh');
    setStatus('chua_xong');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (t: TodoItem) => {
    setEditingId(t.id);
    setTitle(t.title);
    setDetails(t.details);
    setDueDate(t.dueDate);
    setReminderTime(t.reminderTime);
    setRepeat(t.repeat);
    setImportance(t.importance);
    setStatus(t.status);
    setNotes(t.notes);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const existing = editingId ? state.todos.find((x) => x.id === editingId) : undefined;
    onSaveTodo(
      {
        id: editingId ?? `td-${Date.now()}`,
        title: title.trim(),
        details: details.trim(),
        createdAt: existing?.createdAt ?? isoMinute,
        dueDate,
        reminderTime,
        repeat,
        importance,
        status,
        notes: notes.trim(),
        isSample: false,
      },
      Boolean(editingId),
    );
    setFormOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
          {BUCKET_TABS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setBucketFilter(b.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                bucketFilter === b.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {b.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Thêm việc cần làm
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold">
            {editingId ? 'Cập nhật công việc' : 'Tạo việc cần làm mới'}
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="td-title" className="block text-xs text-slate-500 mb-1">
                Tên công việc *
              </label>
              <input
                id="td-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label htmlFor="td-imp" className="block text-xs text-slate-500 mb-1">
                Mức độ quan trọng
              </label>
              <select
                id="td-imp"
                value={importance}
                onChange={(e) => setImportance(e.target.value as PriorityLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="cao">Cao</option>
                <option value="trung_binh">Trung bình</option>
                <option value="thap">Thấp</option>
              </select>
            </div>
            <div>
              <label htmlFor="td-due" className="block text-xs text-slate-500 mb-1">
                Ngày cần hoàn thành
              </label>
              <input
                id="td-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="td-rem" className="block text-xs text-slate-500 mb-1">
                Thời gian nhắc nhở
              </label>
              <input
                id="td-rem"
                type="datetime-local"
                value={reminderTime}
                onChange={(e) => setReminderTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="td-rep" className="block text-xs text-slate-500 mb-1">
                Lặp lại nhắc nhở
              </label>
              <select
                id="td-rep"
                value={repeat}
                onChange={(e) =>
                  setRepeat(e.target.value as 'khong' | 'hang_ngay' | 'hang_tuan' | 'hang_thang')
                }
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="khong">Không lặp</option>
                <option value="hang_ngay">Hằng ngày</option>
                <option value="hang_tuan">Hằng tuần</option>
                <option value="hang_thang">Hằng tháng</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="td-det" className="block text-xs text-slate-500 mb-1">
                Nội dung chi tiết
              </label>
              <input
                id="td-det"
                type="text"
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label htmlFor="td-notes" className="block text-xs text-slate-500 mb-1">
                Ghi chú
              </label>
              <input
                id="td-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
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
              {editingId ? 'Lưu cập nhật' : 'Thêm công việc'}
            </button>
          </div>
        </form>
      )}

      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 divide-y divide-slate-100 dark:divide-slate-800">
        {filteredTodos.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Không có việc cần làm nào trong nhóm này.
          </p>
        ) : (
          filteredTodos.map((t) => (
            <div key={t.id} className="py-3.5 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <button
                  type="button"
                  aria-label={`Đánh dấu hoàn thành ${t.title}`}
                  onClick={() => onToggleTodo(t.id)}
                  className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 cursor-pointer ${
                    t.status === 'hoan_thanh'
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'border-slate-300 dark:border-slate-600 text-transparent'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <div className="min-w-0">
                  <p
                    className={`font-medium text-sm ${
                      t.status === 'hoan_thanh'
                        ? 'line-through text-slate-400'
                        : 'text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {t.title}
                  </p>
                  {t.details && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {t.details}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 mt-1">
                    {t.dueDate ? `Hạn ${formatVNDate(t.dueDate)}` : 'Chưa đặt hạn'}
                    {' · '}
                    Ưu tiên {t.importance === 'cao' ? 'Cao' : t.importance === 'trung_binh' ? 'Trung bình' : 'Thấp'}
                    {t.reminderTime ? ` · Nhắc lúc ${t.reminderTime.replace('T', ' ')}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-label={`Chỉnh sửa công việc ${t.title}`}
                  onClick={() => openEdit(t)}
                  className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Xóa công việc ${t.title}`}
                  onClick={() => onDeleteTodo(t.id)}
                  className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
};
