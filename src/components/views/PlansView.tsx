import React, { useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import {
  FuturePlan,
  LifeMasterState,
  PlanCategory,
  PlanStatus,
  PriorityLevel,
} from '../../types/lifemaster';
import { calculatePlanProgress, formatVNDate } from '../../utils/calculations';

interface PlansViewProps {
  state: LifeMasterState;
  todayStr: string;
  onSavePlan: (plan: FuturePlan, isEdit: boolean) => void;
  onDeletePlan: (id: string) => void;
}

const PLAN_CAT_LABELS: Record<PlanCategory, string> = {
  hoc_tap: 'Kế hoạch học tập',
  mua_sam: 'Kế hoạch mua sắm',
  tiet_kiem: 'Kế hoạch tiết kiệm',
  du_lich: 'Kế hoạch du lịch',
  phat_trien: 'Phát triển bản thân',
  muc_tieu: 'Mục tiêu cá nhân',
  khac: 'Dự định tương lai khác',
};

const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  du_kien: 'Dự kiến',
  dang_thuc_hien: 'Đang thực hiện',
  hoan_thanh: 'Hoàn thành',
  tam_dung: 'Tạm dừng',
};

export const PlansView: React.FC<PlansViewProps> = ({
  state,
  todayStr,
  onSavePlan,
  onDeletePlan,
}) => {
  const [formOpen, setFormOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<PlanCategory>('phat_trien');
  const [description, setDescription] = useState('');
  const [startDate, setStartDate] = useState(todayStr);
  const [targetDate, setTargetDate] = useState(todayStr);
  const [priority, setPriority] = useState<PriorityLevel>('cao');
  const [stepsText, setStepsText] = useState('');
  const [newStepInputs, setNewStepInputs] = useState<Record<string, string>>({});

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const steps = stepsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s, idx) => ({ id: `ps-${Date.now()}-${idx}`, title: s, done: false }));

    onSavePlan(
      {
        id: `pl-${Date.now()}`,
        title: title.trim(),
        category,
        description: description.trim(),
        startDate,
        targetDate,
        steps,
        priority,
        status: 'du_kien',
        isSample: false,
      },
      false,
    );
    setFormOpen(false);
    setTitle('');
    setDescription('');
    setStepsText('');
  };

  const toggleStep = (plan: FuturePlan, stepId: string) => {
    const nextSteps = plan.steps.map((st) =>
      st.id === stepId ? { ...st, done: !st.done } : st,
    );
    const allDone = nextSteps.length > 0 && nextSteps.every((s) => s.done);
    onSavePlan(
      {
        ...plan,
        steps: nextSteps,
        status: allDone ? 'hoan_thanh' : plan.status === 'hoan_thanh' ? 'dang_thuc_hien' : plan.status,
      },
      true,
    );
  };

  const addStepToPlan = (plan: FuturePlan) => {
    const text = (newStepInputs[plan.id] ?? '').trim();
    if (!text) return;
    onSavePlan(
      {
        ...plan,
        steps: [...plan.steps, { id: `ps-${Date.now()}`, title: text, done: false }],
      },
      true,
    );
    setNewStepInputs((prev) => ({ ...prev, [plan.id]: '' }));
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-semibold">Kế hoạch & Dự định tương lai</h2>
          <p className="text-xs text-slate-500">
            Theo dõi từng bước thực hiện và tiến độ mục tiêu dài hạn
          </p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Tạo kế hoạch mới
        </button>
      </div>

      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
        >
          <h3 className="text-base font-semibold">Lập kế hoạch tương lai</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="pl-title" className="block text-xs text-slate-500 mb-1">
                Tên kế hoạch *
              </label>
              <input
                id="pl-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label htmlFor="pl-cat" className="block text-xs text-slate-500 mb-1">
                Lĩnh vực
              </label>
              <select
                id="pl-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as PlanCategory)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                {Object.entries(PLAN_CAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="pl-start" className="block text-xs text-slate-500 mb-1">
                Ngày bắt đầu
              </label>
              <input
                id="pl-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="pl-end" className="block text-xs text-slate-500 mb-1">
                Ngày dự kiến hoàn thành
              </label>
              <input
                id="pl-end"
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="pl-prio" className="block text-xs text-slate-500 mb-1">
                Mức độ ưu tiên
              </label>
              <select
                id="pl-prio"
                value={priority}
                onChange={(e) => setPriority(e.target.value as PriorityLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="cao">Cao</option>
                <option value="trung_binh">Trung bình</option>
                <option value="thap">Thấp</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="pl-desc" className="block text-xs text-slate-500 mb-1">
              Mô tả mục tiêu
            </label>
            <input
              id="pl-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label htmlFor="pl-steps" className="block text-xs text-slate-500 mb-1">
              Các bước thực hiện (mỗi bước một dòng)
            </label>
            <textarea
              id="pl-steps"
              rows={3}
              value={stepsText}
              onChange={(e) => setStepsText(e.target.value)}
              placeholder={'Bước 1: Nghiên cứu tài liệu\nBước 2: Lập ngân sách'}
              className="w-full p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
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
              Lưu kế hoạch
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {state.plans.map((pl) => {
          const progress = calculatePlanProgress(pl);
          return (
            <section
              key={pl.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-semibold text-slate-900 dark:text-slate-100">{pl.title}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {PLAN_CAT_LABELS[pl.category]} · {formatVNDate(pl.startDate)} → {formatVNDate(pl.targetDate)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Trạng thái kế hoạch ${pl.title}`}
                    value={pl.status}
                    onChange={(e) =>
                      onSavePlan({ ...pl, status: e.target.value as PlanStatus }, true)
                    }
                    className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    {Object.entries(PLAN_STATUS_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    aria-label={`Xóa kế hoạch ${pl.title}`}
                    onClick={() => onDeletePlan(pl.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {pl.description && (
                <p className="text-sm text-slate-600 dark:text-slate-400">{pl.description}</p>
              )}

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-500">Tiến độ hoàn thành</span>
                  <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                    {progress}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-teal-700 rounded-full transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {pl.steps.map((st) => (
                  <div key={st.id} className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label={`Bước ${st.title}`}
                      onClick={() => toggleStep(pl, st.id)}
                      className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 cursor-pointer ${
                        st.done
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'border-slate-300 dark:border-slate-600 text-transparent'
                      }`}
                    >
                      <Check className="w-3 h-3" />
                    </button>
                    <span
                      className={`text-sm ${
                        st.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {st.title}
                    </span>
                  </div>
                ))}

                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="text"
                    aria-label={`Thêm bước mới cho ${pl.title}`}
                    value={newStepInputs[pl.id] ?? ''}
                    onChange={(e) =>
                      setNewStepInputs((prev) => ({ ...prev, [pl.id]: e.target.value }))
                    }
                    placeholder="Thêm bước thực hiện mới..."
                    className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => addStepToPlan(pl)}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Thêm bước
                  </button>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
