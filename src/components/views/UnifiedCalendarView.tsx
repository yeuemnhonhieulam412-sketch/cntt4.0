import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { LifeMasterState } from '../../types/lifemaster';
import {
  buildUnifiedCalendarEvents,
  formatVNDate,
} from '../../utils/calculations';

interface UnifiedCalendarViewProps {
  state: LifeMasterState;
  todayStr: string;
}

const LAYER_META: Array<{
  key: 'routine' | 'study' | 'assignment' | 'todo' | 'plan';
  label: string;
  colorClass: string;
}> = [
  { key: 'routine', label: 'Lịch sinh hoạt', colorClass: 'bg-teal-600' },
  { key: 'study', label: 'Lịch học', colorClass: 'bg-blue-600' },
  { key: 'assignment', label: 'Hạn nộp bài', colorClass: 'bg-amber-600' },
  { key: 'todo', label: 'Việc cần làm', colorClass: 'bg-emerald-600' },
  { key: 'plan', label: 'Dự định tương lai', colorClass: 'bg-indigo-600' },
];

export const UnifiedCalendarView: React.FC<UnifiedCalendarViewProps> = ({
  state,
  todayStr,
}) => {
  const [currentMonth, setCurrentMonth] = useState(todayStr.slice(0, 7)); // YYYY-MM
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [layers, setLayers] = useState<
    Record<'routine' | 'study' | 'assignment' | 'todo' | 'plan', boolean>
  >({
    routine: true,
    study: true,
    assignment: true,
    todo: true,
    plan: true,
  });

  const events = useMemo(
    () => buildUnifiedCalendarEvents(state, layers),
    [state, layers],
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, typeof events>();
    for (const ev of events) {
      const arr = map.get(ev.date) ?? [];
      arr.push(ev);
      map.set(ev.date, arr);
    }
    return map;
  }, [events]);

  const calendarDays = useMemo(() => {
    const [y, m] = currentMonth.split('-').map(Number);
    const firstDay = new Date(Date.UTC(y, m - 1, 1));
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    // Monday = 0 ... Sunday = 6
    const startOffset = (firstDay.getUTCDay() + 6) % 7;
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${currentMonth}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [currentMonth]);

  const shiftMonth = (delta: number) => {
    const [y, m] = currentMonth.split('-').map(Number);
    const next = new Date(Date.UTC(y, m - 1 + delta, 1));
    setCurrentMonth(next.toISOString().slice(0, 7));
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) ?? [];

  return (
    <div className="space-y-6">
      {/* Layer Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {LAYER_META.map((lm) => {
            const active = layers[lm.key];
            return (
              <button
                key={lm.key}
                type="button"
                onClick={() => setLayers((prev) => ({ ...prev, [lm.key]: !prev[lm.key] }))}
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${active ? lm.colorClass : 'bg-slate-300'}`} />
                {lm.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            aria-label="Tháng trước"
            onClick={() => shiftMonth(-1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-sm font-semibold font-mono tabular-nums px-2">
            Tháng {currentMonth.slice(5)}/{currentMonth.slice(0, 4)}
          </span>
          <button
            type="button"
            aria-label="Tháng sau"
            onClick={() => shiftMonth(1)}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Month Grid */}
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="grid grid-cols-7 text-center text-xs font-medium text-slate-500 pb-2 border-b border-slate-100 dark:border-slate-800">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 mt-2">
            {calendarDays.map((cell, idx) => {
              if (!cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-20 sm:h-24 rounded-lg" />;
              }
              const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedDate(cell.dateStr!)}
                  className={`h-20 sm:h-24 rounded-lg border p-1.5 text-left flex flex-col justify-between transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-teal-600 bg-teal-50/60 dark:bg-teal-950/30'
                      : 'border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <span
                    className={`text-xs font-mono tabular-nums font-semibold ${
                      isToday ? 'text-teal-700 dark:text-teal-400' : 'text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {cell.dayNum}
                  </span>

                  <div className="space-y-0.5 overflow-hidden">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <p
                        key={ev.id}
                        className="text-[10px] truncate text-slate-700 dark:text-slate-300 leading-tight"
                      >
                        {ev.startTime ? `${ev.startTime} ` : ''}
                        {ev.title}
                      </p>
                    ))}
                    {dayEvents.length > 2 && (
                      <p className="text-[10px] text-teal-700 dark:text-teal-400 font-medium">
                        +{dayEvents.length - 2} mục nữa
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Selected Day Agenda */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="pb-3 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-semibold">
              Chi tiết ngày {formatVNDate(selectedDate)}
            </h3>
            <p className="text-xs text-slate-500">
              {selectedDayEvents.length} sự kiện / lịch trình trong ngày
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {selectedDayEvents.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Không có sự kiện nào trong ngày này.
              </p>
            ) : (
              selectedDayEvents.map((ev) => (
                <div key={ev.id} className="py-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {ev.layerLabel}
                    </span>
                    <span className="text-xs text-slate-500">
                      {ev.completed ? 'Đã hoàn thành' : 'Chưa xong'}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {ev.title}
                  </p>
                  <p className="text-xs text-slate-500 font-mono">{ev.meta}</p>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
