import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Edit3,
  Flame,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DailyDeviceLog,
  HabitItem,
  LifeMasterState,
  PriorityLevel,
  RoutineActivity,
  RoutineCategory,
} from '../../types/lifemaster';
import {
  calculateHabitStreak,
  getHabitLast7Days,
  getHabitWeeklyRate,
} from '../../utils/ecosystemLogic';
import {
  addDays,
  analyzeTimeAllocation,
  detectTimeOverlaps,
  formatVNDate,
  getWeekBounds,
  minutesToDurationLabel,
  timeToMinutes,
} from '../../utils/calculations';

interface RoutineViewProps {
  state: LifeMasterState;
  todayStr: string;
  onSaveRoutine: (activity: RoutineActivity, isEdit: boolean) => void;
  onToggleRoutine: (id: string) => void;
  onDeleteRoutine: (id: string) => void;
  onSaveDeviceLog: (log: DailyDeviceLog) => void;
  onUpdateWakeSleep: (wakeTime: string, sleepTime: string) => void;
  onUpdateHabits?: (habits: HabitItem[]) => void;
}

const CATEGORY_OPTIONS: Array<{ value: RoutineCategory; label: string }> = [
  { value: 'thuc_day', label: 'Thức dậy' },
  { value: 'di_ngu', label: 'Đi ngủ' },
  { value: 'an_uong', label: 'Ăn uống (Sáng/Trưa/Tối)' },
  { value: 'the_duc', label: 'Tập thể dục' },
  { value: 'nghi_ngoi', label: 'Nghỉ ngơi' },
  { value: 'giai_tri', label: 'Giải trí' },
  { value: 'lam_viec', label: 'Làm việc cá nhân' },
  { value: 'khac', label: 'Hoạt động khác' },
];

const PRIORITY_LABELS: Record<PriorityLevel, string> = {
  cao: 'Cao',
  trung_binh: 'Trung bình',
  thap: 'Thấp',
};

export const RoutineView: React.FC<RoutineViewProps> = ({
  state,
  todayStr,
  onSaveRoutine,
  onToggleRoutine,
  onDeleteRoutine,
  onSaveDeviceLog,
  onUpdateWakeSleep,
  onUpdateHabits,
}) => {
  const [habitTitle, setHabitTitle] = useState('');
  const [habitCategory, setHabitCategory] = useState<HabitItem['category']>('suc_khoe');
  const [habitTarget, setHabitTarget] = useState('7');
  const habits = state.habits ?? [];
  const [viewMode, setViewMode] = useState<'ngay' | 'tuan' | 'thang'>('ngay');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Activity form fields
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayStr);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('09:00');
  const [category, setCategory] = useState<RoutineCategory>('lam_viec');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<PriorityLevel>('trung_binh');
  const [notes, setNotes] = useState('');
  const [repeat, setRepeat] = useState<'khong' | 'hang_ngay' | 'hang_tuan'>('khong');
  const [remindBeforeMinutes, setRemindBeforeMinutes] = useState(15);

  // Device log for selectedDate
  const existingLog = state.deviceLogs.find((d) => d.date === selectedDate);
  const [phoneMins, setPhoneMins] = useState<string>(
    String(existingLog?.phoneMinutes ?? 0),
  );
  const [pcMins, setPcMins] = useState<string>(
    String(existingLog?.computerMinutes ?? 0),
  );
  const [wakeInput, setWakeInput] = useState(
    existingLog?.wakeTime ?? state.profile.wakeTime,
  );
  const [sleepInput, setSleepInput] = useState(
    existingLog?.sleepTime ?? state.profile.sleepTime,
  );

  const handleDateSelect = (newDate: string) => {
    setSelectedDate(newDate);
    const log = state.deviceLogs.find((d) => d.date === newDate);
    setPhoneMins(String(log?.phoneMinutes ?? 0));
    setPcMins(String(log?.computerMinutes ?? 0));
    setWakeInput(log?.wakeTime ?? state.profile.wakeTime);
    setSleepInput(log?.sleepTime ?? state.profile.sleepTime);
  };

  const openNewForm = () => {
    setEditingId(null);
    setTitle('');
    setDate(selectedDate);
    setStartTime('08:30');
    setEndTime('09:30');
    setCategory('lam_viec');
    setDescription('');
    setPriority('trung_binh');
    setNotes('');
    setRepeat('khong');
    setRemindBeforeMinutes(15);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (r: RoutineActivity) => {
    setEditingId(r.id);
    setTitle(r.title);
    setDate(r.date);
    setStartTime(r.startTime);
    setEndTime(r.endTime);
    setCategory(r.category);
    setDescription(r.description);
    setPriority(r.priority);
    setNotes(r.notes);
    setRepeat(r.repeat);
    setRemindBeforeMinutes(r.remindBeforeMinutes);
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFormError('Vui lòng nhập tên hoạt động.');
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setFormError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }

    const existing = editingId
      ? state.routines.find((r) => r.id === editingId)
      : undefined;

    const activity: RoutineActivity = {
      id: editingId ?? `rt-${Date.now()}`,
      title: title.trim(),
      date,
      startTime,
      endTime,
      category,
      description: description.trim(),
      priority,
      completed: existing?.completed ?? false,
      notes: notes.trim(),
      repeat,
      remindBeforeMinutes: Math.max(0, Number(remindBeforeMinutes) || 0),
      isSample: false,
    };

    onSaveRoutine(activity, Boolean(editingId));
    setFormOpen(false);
  };

  const handleDuplicateNextDay = (r: RoutineActivity) => {
    const nextDate = addDays(r.date, 1);
    onSaveRoutine(
      {
        ...r,
        id: `rt-${Date.now()}`,
        date: nextDate,
        completed: false,
        isSample: false,
      },
      false,
    );
  };

  const dayRoutines = useMemo(
    () =>
      state.routines
        .filter((r) => r.date === selectedDate)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    [state.routines, selectedDate],
  );

  const weekBounds = useMemo(() => getWeekBounds(selectedDate), [selectedDate]);
  const weekDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekBounds.start, i)),
    [weekBounds.start],
  );

  const monthRoutines = useMemo(
    () =>
      state.routines
        .filter((r) => r.date.slice(0, 7) === selectedDate.slice(0, 7))
        .sort((a, b) =>
          a.date !== b.date
            ? a.date.localeCompare(b.date)
            : a.startTime.localeCompare(b.startTime),
        ),
    [state.routines, selectedDate],
  );

  const overlaps = useMemo(() => {
    const relevant =
      viewMode === 'ngay'
        ? dayRoutines
        : viewMode === 'tuan'
          ? state.routines.filter(
              (r) => r.date >= weekBounds.start && r.date <= weekBounds.end,
            )
          : monthRoutines;
    return detectTimeOverlaps(relevant);
  }, [viewMode, dayRoutines, state.routines, weekBounds, monthRoutines]);

  const analysis = useMemo(() => analyzeTimeAllocation(dayRoutines), [dayRoutines]);

  const handleDeviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveDeviceLog({
      date: selectedDate,
      phoneMinutes: Math.max(0, Number(phoneMins) || 0),
      computerMinutes: Math.max(0, Number(pcMins) || 0),
      wakeTime: wakeInput,
      sleepTime: sleepInput,
      notes: '',
    });
    onUpdateWakeSleep(wakeInput, sleepInput);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {(['ngay', 'tuan', 'thang'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === mode
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                }`}
              >
                {mode === 'ngay' ? 'Theo ngày' : mode === 'tuan' ? 'Theo tuần' : 'Theo tháng'}
              </button>
            ))}
          </div>

          <input
            type="date"
            aria-label="Chọn ngày xem lịch sinh hoạt"
            value={selectedDate}
            onChange={(e) => handleDateSelect(e.target.value)}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
          />
        </div>

        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Thêm hoạt động sinh hoạt
        </button>
      </div>

      {/* Overlap Alert */}
      {overlaps.length > 0 && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3"
        >
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="text-sm text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-semibold">Phát hiện hoạt động bị trùng giờ:</p>
            {overlaps.map((ov) => (
              <p key={`${ov.firstId}-${ov.secondId}`}>
                {formatVNDate(ov.date)}: &ldquo;{ov.firstTitle}&rdquo; và &ldquo;{ov.secondTitle}&rdquo; trùng khung {ov.overlapWindow}.
              </p>
            ))}
          </div>
        </div>
      )}

      {/* Add / Edit Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {editingId ? 'Chỉnh sửa hoạt động sinh hoạt' : 'Tạo hoạt động sinh hoạt mới'}
          </h3>
          {formError && (
            <p className="text-sm text-red-600 dark:text-red-400 font-medium">{formError}</p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="rt-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tên hoạt động *
              </label>
              <input
                id="rt-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ví dụ: Tập thể dục buổi sáng"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>

            <div>
              <label htmlFor="rt-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Nhóm hoạt động
              </label>
              <select
                id="rt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as RoutineCategory)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rt-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Ngày thực hiện
              </label>
              <input
                id="rt-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="rt-start" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Thời gian bắt đầu
              </label>
              <input
                id="rt-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="rt-end" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Thời gian kết thúc
              </label>
              <input
                id="rt-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>

            <div>
              <label htmlFor="rt-priority" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Mức độ ưu tiên
              </label>
              <select
                id="rt-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="cao">Cao</option>
                <option value="trung_binh">Trung bình</option>
                <option value="thap">Thấp</option>
              </select>
            </div>

            <div>
              <label htmlFor="rt-repeat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Lặp lại
              </label>
              <select
                id="rt-repeat"
                value={repeat}
                onChange={(e) => setRepeat(e.target.value as 'khong' | 'hang_ngay' | 'hang_tuan')}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="khong">Không lặp</option>
                <option value="hang_ngay">Hằng ngày</option>
                <option value="hang_tuan">Hằng tuần</option>
              </select>
            </div>

            <div>
              <label htmlFor="rt-remind" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Nhắc trước (phút)
              </label>
              <input
                id="rt-remind"
                type="number"
                min={0}
                max={120}
                value={remindBeforeMinutes}
                onChange={(e) => setRemindBeforeMinutes(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="rt-desc" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Mô tả
              </label>
              <input
                id="rt-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Chi tiết nội dung hoạt động"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label htmlFor="rt-notes" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Ghi chú
              </label>
              <input
                id="rt-notes"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Lưu ý thêm nếu có"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
            >
              {editingId ? 'Lưu thay đổi' : 'Thêm hoạt động'}
            </button>
          </div>
        </form>
      )}

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Timeline / Week / Month View */}
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          {viewMode === 'ngay' && (
            <>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Dòng thời gian ngày {formatVNDate(selectedDate)}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hoàn thành {analysis.completedCount}/{analysis.totalCount} hoạt động ({analysis.completionRate}%)
                  </p>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Tổng: {minutesToDurationLabel(analysis.totalMinutes)}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                {dayRoutines.length === 0 ? (
                  <div className="py-10 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Ngày {formatVNDate(selectedDate)} chưa có lịch sinh hoạt.
                    </p>
                    <button
                      type="button"
                      onClick={openNewForm}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Thêm hoạt động đầu tiên
                    </button>
                  </div>
                ) : (
                  dayRoutines.map((r) => {
                    const dur = Math.max(0, timeToMinutes(r.endTime) - timeToMinutes(r.startTime));
                    const catLabel =
                      CATEGORY_OPTIONS.find((c) => c.value === r.category)?.label ?? r.category;
                    return (
                      <div
                        key={r.id}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            aria-label={`Hoàn thành ${r.title}`}
                            onClick={() => onToggleRoutine(r.id)}
                            className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 cursor-pointer ${
                              r.completed
                                ? 'bg-teal-700 border-teal-700 text-white'
                                : 'border-slate-300 dark:border-slate-600 text-transparent hover:border-teal-600'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono tabular-nums text-xs font-semibold text-teal-700 dark:text-teal-400">
                                {r.startTime} – {r.endTime}
                              </span>
                              <span className="text-xs text-slate-400">·</span>
                              <span
                                className={`text-sm font-medium ${
                                  r.completed
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-900 dark:text-slate-100'
                                }`}
                              >
                                {r.title}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {catLabel} · {minutesToDurationLabel(dur)} · Ưu tiên {PRIORITY_LABELS[r.priority]}
                              {r.description ? ` · ${r.description}` : ''}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                          <button
                            type="button"
                            aria-label={`Lặp lại sang ngày mai: ${r.title}`}
                            title="Nhân bản sang ngày mai"
                            onClick={() => handleDuplicateNextDay(r)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Chỉnh sửa ${r.title}`}
                            onClick={() => openEditForm(r)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Xóa ${r.title}`}
                            onClick={() => onDeleteRoutine(r.id)}
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          )}

          {viewMode === 'tuan' && (
            <>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-slate-800">
                Lịch sinh hoạt tuần ({formatVNDate(weekBounds.start)} – {formatVNDate(weekBounds.end)})
              </h3>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {weekDays.map((day) => {
                  const items = state.routines
                    .filter((r) => r.date === day)
                    .sort((a, b) => a.startTime.localeCompare(b.startTime));
                  return (
                    <div
                      key={day}
                      className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleDateSelect(day);
                          setViewMode('ngay');
                        }}
                        className="text-xs font-semibold font-mono text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        {formatVNDate(day)} ({items.length})
                      </button>
                      {items.length === 0 ? (
                        <p className="text-xs text-slate-400">Trống</p>
                      ) : (
                        <ul className="space-y-1">
                          {items.map((it) => (
                            <li key={it.id} className="text-xs text-slate-700 dark:text-slate-300 truncate">
                              <span className="font-mono text-slate-500">{it.startTime}</span> {it.title}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {viewMode === 'thang' && (
            <>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-slate-800">
                Tất cả hoạt động trong tháng {selectedDate.slice(5, 7)}/{selectedDate.slice(0, 4)} ({monthRoutines.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {monthRoutines.length === 0 ? (
                  <p className="py-6 text-sm text-slate-500">Không có hoạt động trong tháng này.</p>
                ) : (
                  monthRoutines.map((r) => (
                    <div key={r.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                      <div className="min-w-0">
                        <span className="font-mono text-xs text-slate-500 mr-2">
                          {formatVNDate(r.date)} · {r.startTime}–{r.endTime}
                        </span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{r.title}</span>
                      </div>
                      <span className="text-xs text-slate-500 shrink-0">
                        {r.completed ? 'Đã xong' : 'Chưa xong'}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </section>

        {/* Right Column: Wake/Sleep & Screen Time + Time Allocation Analysis */}
        <div className="space-y-6">
          <form
            onSubmit={handleDeviceSubmit}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Giờ giấc & Thiết bị ({formatVNDate(selectedDate)})
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="wake-in" className="block text-xs text-slate-500 mb-1">
                  Giờ thức dậy
                </label>
                <input
                  id="wake-in"
                  type="time"
                  value={wakeInput}
                  onChange={(e) => setWakeInput(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="sleep-in" className="block text-xs text-slate-500 mb-1">
                  Giờ đi ngủ
                </label>
                <input
                  id="sleep-in"
                  type="time"
                  value={sleepInput}
                  onChange={(e) => setSleepInput(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="phone-mins" className="block text-xs text-slate-500 mb-1">
                  Điện thoại (phút)
                </label>
                <input
                  id="phone-mins"
                  type="number"
                  min={0}
                  max={1440}
                  value={phoneMins}
                  onChange={(e) => setPhoneMins(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
              <div>
                <label htmlFor="pc-mins" className="block text-xs text-slate-500 mb-1">
                  Máy tính (phút)
                </label>
                <input
                  id="pc-mins"
                  type="number"
                  min={0}
                  max={1440}
                  value={pcMins}
                  onChange={(e) => setPcMins(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full h-9 rounded-lg bg-slate-900 dark:bg-teal-700 text-white text-xs font-medium hover:opacity-90 cursor-pointer"
            >
              Lưu nhật ký giờ giấc
            </button>
          </form>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Nhận xét phân bổ thời gian
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              {analysis.commentary.map((line, i) => (
                <li key={i} className="leading-relaxed">
                  • {line}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {/* Habit Tracker Section */}
      {onUpdateHabits && (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Habit Tracker — Theo dõi thói quen &amp; chuỗi ngày
              </h3>
            </div>
            <span className="text-xs text-slate-500">
              {habits.length} thói quen đang theo dõi
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!habitTitle.trim()) return;
              const newHabit: HabitItem = {
                id: `hab-${Date.now()}`,
                title: habitTitle.trim(),
                category: habitCategory,
                targetPerWeek: Math.max(1, Math.min(7, Number(habitTarget) || 7)),
                completedDates: [],
                notes: '',
                createdAt: new Date().toISOString(),
              };
              onUpdateHabits([newHabit, ...habits]);
              setHabitTitle('');
            }}
            className="grid grid-cols-1 gap-2 sm:grid-cols-12"
          >
            <input
              value={habitTitle}
              onChange={(e) => setHabitTitle(e.target.value)}
              placeholder="Tên thói quen (VD: Đọc sách 20 phút, Uống 2L nước)..."
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 text-xs sm:col-span-6"
            />
            <select
              value={habitCategory}
              onChange={(e) => setHabitCategory(e.target.value as HabitItem['category'])}
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs sm:col-span-2"
            >
              <option value="suc_khoe">Sức khỏe</option>
              <option value="hoc_tap">Học tập</option>
              <option value="nang_suat">Năng suất</option>
              <option value="tai_chinh">Tài chính</option>
              <option value="tinh_than">Tinh thần</option>
            </select>
            <input
              type="number"
              min={1}
              max={7}
              value={habitTarget}
              onChange={(e) => setHabitTarget(e.target.value)}
              title="Mục tiêu số ngày/tuần"
              className="h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-mono sm:col-span-2"
            />
            <button
              type="submit"
              className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 sm:col-span-2 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm
            </button>
          </form>

          {habits.length === 0 ? (
            <p className="text-xs text-slate-500">Chưa có thói quen nào. Hãy tạo thói quen đầu tiên để bắt đầu chuỗi streak.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {habits.map((h) => {
                const doneToday = h.completedDates.includes(todayStr);
                const streak = calculateHabitStreak(h.completedDates, todayStr);
                const last7 = getHabitLast7Days(h.completedDates, todayStr);
                const weeklyRate = getHabitWeeklyRate(h, todayStr);
                return (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const nextDates = doneToday
                              ? h.completedDates.filter((d) => d !== todayStr)
                              : [...h.completedDates, todayStr];
                            onUpdateHabits(habits.map((x) => (x.id === h.id ? { ...x, completedDates: nextDates } : x)));
                          }}
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border cursor-pointer ${
                            doneToday
                              ? 'border-teal-700 bg-teal-700 text-white'
                              : 'border-slate-300 dark:border-slate-600 text-transparent hover:border-teal-600'
                          }`}
                          aria-label={`Đánh dấu thói quen ${h.title}`}
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {h.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {last7.map((d) => (
                          <span
                            key={d.date}
                            title={`${d.date}: ${d.done ? 'Hoàn thành' : 'Chưa làm'}`}
                            className={`h-2.5 w-2.5 rounded-full ${
                              d.done ? 'bg-teal-600' : 'bg-slate-200 dark:bg-slate-700'
                            }`}
                          />
                        ))}
                        <span className="ml-2 font-mono text-[11px] text-slate-500">
                          Streak {streak} ngày • {weeklyRate}% tuần
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateHabits(habits.filter((x) => x.id !== h.id))}
                      className="rounded p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      aria-label={`Xóa thói quen ${h.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
