import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Edit3, ExternalLink, Layers, Pause, Play, Plus, RotateCcw, Timer, Trash2 } from 'lucide-react';
import {
  Assignment,
  AssignmentStatus,
  FlashcardItem,
  LifeMasterState,
  PomodoroRecord,
  PriorityLevel,
  StudyGrade,
  StudyMaterial,
  StudySession,
  StudySessionType,
  Subject,
} from '../../types/lifemaster';
import {
  calculateStudyMetrics,
  formatVNDate,
  resolveAssignmentStatus,
  timeToMinutes,
} from '../../utils/calculations';
import { getDueFlashcards, reviewFlashcardSM2 } from '../../utils/ecosystemLogic';

interface StudyViewProps {
  state: LifeMasterState;
  todayStr: string;
  isoMinute: string;
  onSaveSubject: (sub: Subject, isEdit: boolean) => void;
  onDeleteSubject: (id: string) => void;
  onSaveSession: (sess: StudySession, isEdit: boolean) => void;
  onToggleSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onSaveAssignment: (asg: Assignment, isEdit: boolean) => void;
  onDeleteAssignment: (id: string) => void;
  onSaveGrade: (grade: StudyGrade) => void;
  onDeleteGrade: (id: string) => void;
  onSaveMaterial: (material: StudyMaterial) => void;
  onDeleteMaterial: (id: string) => void;
  onUpdateFlashcards?: (cards: FlashcardItem[]) => void;
  onAddPomodoro?: (record: PomodoroRecord) => void;
}

const SESSION_TYPE_LABELS: Record<StudySessionType, string> = {
  tren_lop: 'Học trên lớp',
  hoc_them: 'Học thêm',
  tu_hoc: 'Tự học',
  kiem_tra: 'Kiểm tra',
  thi: 'Lịch thi',
};

const ASSIGN_STATUS_LABELS: Record<AssignmentStatus, string> = {
  chua_bat_dau: 'Chưa bắt đầu',
  dang_thuc_hien: 'Đang thực hiện',
  da_hoan_thanh: 'Đã hoàn thành',
  qua_han: 'Quá hạn',
};

export const StudyView: React.FC<StudyViewProps> = ({
  state,
  todayStr,
  isoMinute,
  onSaveSubject,
  onDeleteSubject,
  onSaveSession,
  onToggleSession,
  onDeleteSession,
  onSaveAssignment,
  onDeleteAssignment,
  onSaveGrade,
  onDeleteGrade,
  onSaveMaterial,
  onDeleteMaterial,
  onUpdateFlashcards,
  onAddPomodoro,
}) => {
  const [subTab, setSubTab] = useState<'tkb' | 'bai_tap' | 'mon_hoc' | 'tai_lieu' | 'tien_do' | 'focus_cards'>('tkb');

  // Pomodoro state
  const [pomoMode, setPomoMode] = useState<25 | 5 | 15>(25);
  const [pomoSeconds, setPomoSeconds] = useState(25 * 60);
  const [pomoRunning, setPomoRunning] = useState(false);
  const [pomoLabel, setPomoLabel] = useState('Phiên tập trung sâu');

  useEffect(() => {
    if (!pomoRunning) return;
    const timer = window.setInterval(() => {
      setPomoSeconds((prev) => {
        if (prev <= 1) {
          setPomoRunning(false);
          if (onAddPomodoro && pomoMode === 25) {
            onAddPomodoro({
              id: `pomo-${Date.now()}`,
              label: pomoLabel.trim() || 'Pomodoro 25 phút',
              durationMinutes: pomoMode,
              completedAt: isoMinute,
            });
          }
          return pomoMode * 60;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [pomoRunning, pomoMode, pomoLabel, isoMinute, onAddPomodoro]);

  // SM-2 Flashcards state
  const flashcards = state.flashcards ?? [];
  const dueCards = useMemo(() => getDueFlashcards(flashcards, todayStr), [flashcards, todayStr]);
  const [fcDeck, setFcDeck] = useState('Tổng hợp');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcReveal, setFcReveal] = useState(false);

  // Material form
  const [matSubj, setMatSubj] = useState(state.subjects[0]?.id ?? '');
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<'lien_ket' | 'ghi_chu' | 'tep'>('ghi_chu');
  const [matContent, setMatContent] = useState('');

  // Subject form
  const [subFormOpen, setSubFormOpen] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');
  const [subInstructor, setSubInstructor] = useState('');
  const [subLocation, setSubLocation] = useState('');
  const [subDuration, setSubDuration] = useState('90');
  const [subGoal, setSubGoal] = useState('');
  const [subNotes, setSubNotes] = useState('');

  // Session form
  const [sessFormOpen, setSessFormOpen] = useState(false);
  const [sessTitle, setSessTitle] = useState('');
  const [sessSubjectId, setSessSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [sessType, setSessType] = useState<StudySessionType>('tren_lop');
  const [sessDate, setSessDate] = useState(todayStr);
  const [sessStart, setSessStart] = useState('08:00');
  const [sessEnd, setSessEnd] = useState('09:30');
  const [sessRoom, setSessRoom] = useState('');
  const [sessError, setSessError] = useState<string | null>(null);

  // Assignment form
  const [asgFormOpen, setAsgFormOpen] = useState(false);
  const [asgTitle, setAsgTitle] = useState('');
  const [asgSubjectId, setAsgSubjectId] = useState(state.subjects[0]?.id ?? '');
  const [asgDesc, setAsgDesc] = useState('');
  const [asgDue, setAsgDue] = useState(`${todayStr}T23:59`);
  const [asgPriority, setAsgPriority] = useState<PriorityLevel>('cao');
  const [asgLink, setAsgLink] = useState('');
  const [asgNotes, setAsgNotes] = useState('');

  // Grade form
  const [gradeSubj, setGradeSubj] = useState(state.subjects[0]?.id ?? '');
  const [gradeName, setGradeName] = useState('');
  const [gradeScore, setGradeScore] = useState('');
  const [gradeMax, setGradeMax] = useState('10');

  const metrics = useMemo(
    () =>
      calculateStudyMetrics(
        state.studySessions,
        state.assignments,
        state.subjects,
        state.profile.weeklyStudyGoalHours,
        state.profile.monthlyStudyGoalHours,
        isoMinute,
      ),
    [
      state.studySessions,
      state.assignments,
      state.subjects,
      state.profile.weeklyStudyGoalHours,
      state.profile.monthlyStudyGoalHours,
      isoMinute,
    ],
  );

  const subjectMap = useMemo(
    () => new Map(state.subjects.map((s) => [s.id, s])),
    [state.subjects],
  );

  const handleSaveSubjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subName.trim()) return;
    onSaveSubject(
      {
        id: editingSubId ?? `sub-${Date.now()}`,
        name: subName.trim(),
        code: subCode.trim(),
        instructor: subInstructor.trim(),
        location: subLocation.trim(),
        durationMinutes: Math.max(15, Number(subDuration) || 60),
        goal: subGoal.trim(),
        notes: subNotes.trim(),
        color: '#0F766E',
        isSample: false,
      },
      Boolean(editingSubId),
    );
    setSubFormOpen(false);
    setEditingSubId(null);
    setSubName('');
    setSubCode('');
    setSubInstructor('');
    setSubLocation('');
    setSubGoal('');
    setSubNotes('');
  };

  const handleSaveSessionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessTitle.trim()) {
      setSessError('Vui lòng nhập tên buổi học.');
      return;
    }
    if (timeToMinutes(sessEnd) <= timeToMinutes(sessStart)) {
      setSessError('Giờ kết thúc phải sau giờ bắt đầu.');
      return;
    }
    onSaveSession(
      {
        id: `ss-${Date.now()}`,
        subjectId: sessSubjectId || state.subjects[0]?.id || '',
        title: sessTitle.trim(),
        sessionType: sessType,
        date: sessDate,
        startTime: sessStart,
        endTime: sessEnd,
        room: sessRoom.trim(),
        completed: false,
        remindBeforeMinutes: 15,
        notes: '',
        isSample: false,
      },
      false,
    );
    setSessFormOpen(false);
    setSessTitle('');
    setSessRoom('');
    setSessError(null);
  };

  const handleSaveAssignmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!asgTitle.trim()) return;
    onSaveAssignment(
      {
        id: `asg-${Date.now()}`,
        title: asgTitle.trim(),
        subjectId: asgSubjectId || state.subjects[0]?.id || '',
        description: asgDesc.trim(),
        assignedDate: todayStr,
        dueDate: asgDue,
        priority: asgPriority,
        status: 'chua_bat_dau',
        referenceLink: asgLink.trim(),
        notes: asgNotes.trim(),
        isSample: false,
      },
      false,
    );
    setAsgFormOpen(false);
    setAsgTitle('');
    setAsgDesc('');
    setAsgLink('');
    setAsgNotes('');
  };

  return (
    <div className="space-y-6">
      {/* Study Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Số giờ học hôm nay</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">{metrics.dailyHours} giờ</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Mục tiêu tuần</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">
            {metrics.weeklyHours} / {metrics.weeklyGoalHours} giờ ({metrics.weeklyProgressPercent}%)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Hoàn thành bài tập</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-teal-700 dark:text-teal-400">
            {metrics.assignmentCompletionRate}% ({metrics.completedAssignments}/{metrics.totalAssignments})
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500">Bài tập quá hạn</p>
          <p
            className={`mt-1 text-xl font-bold font-mono tabular-nums ${
              metrics.overdueAssignments > 0 ? 'text-red-600' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {metrics.overdueAssignments} bài
          </p>
        </div>
      </section>

      {/* Sub-tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex flex-wrap p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800 gap-1">
          {[
            { id: 'tkb', label: 'Thời khóa biểu' },
            { id: 'bai_tap', label: 'Bài tập & Nhiệm vụ' },
            { id: 'mon_hoc', label: 'Môn học' },
            { id: 'tai_lieu', label: 'Tài liệu học tập' },
            { id: 'tien_do', label: 'Tiến độ & Kết quả' },
            { id: 'focus_cards', label: `Pomodoro & Flashcards (${dueCards.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id as typeof subTab)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${
                subTab === t.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSubTab('tkb');
              setSessSubjectId(state.subjects[0]?.id ?? '');
              setSessFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm buổi học
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('bai_tap');
              setAsgSubjectId(state.subjects[0]?.id ?? '');
              setAsgFormOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Thêm bài tập
          </button>
        </div>
      </div>

      {/* TIMETABLE TAB */}
      {subTab === 'tkb' && (
        <div className="space-y-4">
          {sessFormOpen && (
            <form
              onSubmit={handleSaveSessionSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h3 className="text-base font-semibold">Thêm lịch học / kiểm tra</h3>
              {sessError && <p className="text-sm text-red-600">{sessError}</p>}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="ss-title" className="block text-xs text-slate-500 mb-1">
                    Nội dung buổi học *
                  </label>
                  <input
                    id="ss-title"
                    type="text"
                    required
                    value={sessTitle}
                    onChange={(e) => setSessTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="ss-subj" className="block text-xs text-slate-500 mb-1">
                    Môn học
                  </label>
                  <select
                    id="ss-subj"
                    value={sessSubjectId}
                    onChange={(e) => setSessSubjectId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {state.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ss-type" className="block text-xs text-slate-500 mb-1">
                    Hình thức
                  </label>
                  <select
                    id="ss-type"
                    value={sessType}
                    onChange={(e) => setSessType(e.target.value as StudySessionType)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {Object.entries(SESSION_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ss-date" className="block text-xs text-slate-500 mb-1">
                    Ngày học
                  </label>
                  <input
                    id="ss-date"
                    type="date"
                    required
                    value={sessDate}
                    onChange={(e) => setSessDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="ss-start" className="block text-xs text-slate-500 mb-1">
                    Bắt đầu
                  </label>
                  <input
                    id="ss-start"
                    type="time"
                    required
                    value={sessStart}
                    onChange={(e) => setSessStart(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="ss-end" className="block text-xs text-slate-500 mb-1">
                    Kết thúc
                  </label>
                  <input
                    id="ss-end"
                    type="time"
                    required
                    value={sessEnd}
                    onChange={(e) => setSessEnd(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="ss-room" className="block text-xs text-slate-500 mb-1">
                  Phòng học / Đường dẫn học trực tuyến
                </label>
                <input
                  id="ss-room"
                  type="text"
                  value={sessRoom}
                  onChange={(e) => setSessRoom(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSessFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
                >
                  Lưu buổi học
                </button>
              </div>
            </form>
          )}

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <h3 className="text-base font-semibold pb-3 border-b border-slate-100 dark:border-slate-800">
              Danh sách thời khóa biểu & Lịch thi
            </h3>
            <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
              {state.studySessions.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500">Chưa có buổi học nào.</p>
              ) : (
                [...state.studySessions]
                  .sort((a, b) =>
                    a.date !== b.date
                      ? a.date.localeCompare(b.date)
                      : a.startTime.localeCompare(b.startTime),
                  )
                  .map((s) => {
                    const subj = subjectMap.get(s.subjectId);
                    return (
                      <div key={s.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <button
                            type="button"
                            aria-label={`Đánh dấu đã học ${s.title}`}
                            onClick={() => onToggleSession(s.id)}
                            className={`mt-0.5 w-5 h-5 rounded-md flex items-center justify-center border shrink-0 cursor-pointer ${
                              s.completed
                                ? 'bg-teal-700 border-teal-700 text-white'
                                : 'border-slate-300 dark:border-slate-600 text-transparent'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <div className="min-w-0">
                            <p
                              className={`text-sm font-medium ${
                                s.completed ? 'line-through text-slate-400' : ''
                              }`}
                            >
                              {s.title}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              <span className="font-mono tabular-nums">
                                {formatVNDate(s.date)} · {s.startTime}–{s.endTime}
                              </span>
                              {' · '}
                              {SESSION_TYPE_LABELS[s.sessionType]}
                              {subj ? ` · ${subj.name}` : ''}
                              {s.room ? ` · ${s.room}` : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Xóa buổi học ${s.title}`}
                          onClick={() => onDeleteSession(s.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          </section>
        </div>
      )}

      {/* ASSIGNMENTS TAB */}
      {subTab === 'bai_tap' && (
        <div className="space-y-4">
          {asgFormOpen && (
            <form
              onSubmit={handleSaveAssignmentSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h3 className="text-base font-semibold">Thêm bài tập / Nhiệm vụ học tập</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="asg-title" className="block text-xs text-slate-500 mb-1">
                    Tên bài tập *
                  </label>
                  <input
                    id="asg-title"
                    type="text"
                    required
                    value={asgTitle}
                    onChange={(e) => setAsgTitle(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="asg-subj" className="block text-xs text-slate-500 mb-1">
                    Môn học liên quan
                  </label>
                  <select
                    id="asg-subj"
                    value={asgSubjectId}
                    onChange={(e) => setAsgSubjectId(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {state.subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="asg-due" className="block text-xs text-slate-500 mb-1">
                    Hạn hoàn thành
                  </label>
                  <input
                    id="asg-due"
                    type="datetime-local"
                    required
                    value={asgDue}
                    onChange={(e) => setAsgDue(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="asg-prio" className="block text-xs text-slate-500 mb-1">
                    Mức độ ưu tiên
                  </label>
                  <select
                    id="asg-prio"
                    value={asgPriority}
                    onChange={(e) => setAsgPriority(e.target.value as PriorityLevel)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="cao">Cao</option>
                    <option value="trung_binh">Trung bình</option>
                    <option value="thap">Thấp</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="asg-link" className="block text-xs text-slate-500 mb-1">
                    Tài liệu / Liên kết tham khảo
                  </label>
                  <input
                    id="asg-link"
                    type="url"
                    value={asgLink}
                    onChange={(e) => setAsgLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="asg-desc" className="block text-xs text-slate-500 mb-1">
                  Nội dung yêu cầu
                </label>
                <input
                  id="asg-desc"
                  type="text"
                  value={asgDesc}
                  onChange={(e) => setAsgDesc(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAsgFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
                >
                  Lưu bài tập
                </button>
              </div>
            </form>
          )}

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 divide-y divide-slate-100 dark:divide-slate-800">
            {state.assignments.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Chưa có bài tập nào.</p>
            ) : (
              state.assignments.map((a) => {
                const resolved = resolveAssignmentStatus(a, isoMinute);
                const subj = subjectMap.get(a.subjectId);
                return (
                  <div
                    key={a.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100">{a.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {subj?.name ?? 'Môn học'} · Hạn:{' '}
                        <span className="font-mono">
                          {formatVNDate(a.dueDate)} {a.dueDate.slice(11, 16)}
                        </span>
                        {a.description ? ` · ${a.description}` : ''}
                      </p>
                      {a.referenceLink && (
                        <a
                          href={a.referenceLink}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline mt-1"
                        >
                          Tài liệu tham khảo <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label={`Trạng thái bài tập ${a.title}`}
                        value={resolved}
                        onChange={(e) =>
                          onSaveAssignment(
                            { ...a, status: e.target.value as AssignmentStatus },
                            true,
                          )
                        }
                        className={`h-8 px-2.5 rounded-lg border text-xs font-medium ${
                          resolved === 'qua_han'
                            ? 'border-red-300 text-red-700 bg-red-50 dark:bg-red-950/30 dark:text-red-400'
                            : resolved === 'da_hoan_thanh'
                              ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-400'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                        }`}
                      >
                        {Object.entries(ASSIGN_STATUS_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        aria-label={`Xóa bài tập ${a.title}`}
                        onClick={() => onDeleteAssignment(a.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </section>
        </div>
      )}

      {/* SUBJECTS TAB */}
      {subTab === 'mon_hoc' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingSubId(null);
                setSubName('');
                setSubCode('');
                setSubInstructor('');
                setSubLocation('');
                setSubDuration('90');
                setSubGoal('');
                setSubNotes('');
                setSubFormOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-medium text-white cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" /> Thêm môn học
            </button>
          </div>

          {subFormOpen && (
            <form
              onSubmit={handleSaveSubjectSubmit}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <h3 className="text-base font-semibold">
                {editingSubId ? 'Chỉnh sửa môn học' : 'Thêm môn học mới'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="subj-name" className="block text-xs text-slate-500 mb-1">
                    Tên môn học *
                  </label>
                  <input
                    id="subj-name"
                    type="text"
                    required
                    value={subName}
                    onChange={(e) => setSubName(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="subj-code" className="block text-xs text-slate-500 mb-1">
                    Mã môn học
                  </label>
                  <input
                    id="subj-code"
                    type="text"
                    value={subCode}
                    onChange={(e) => setSubCode(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="subj-inst" className="block text-xs text-slate-500 mb-1">
                    Giảng viên
                  </label>
                  <input
                    id="subj-inst"
                    type="text"
                    value={subInstructor}
                    onChange={(e) => setSubInstructor(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="subj-loc" className="block text-xs text-slate-500 mb-1">
                    Địa điểm học
                  </label>
                  <input
                    id="subj-loc"
                    type="text"
                    value={subLocation}
                    onChange={(e) => setSubLocation(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="subj-dur" className="block text-xs text-slate-500 mb-1">
                    Thời lượng mặc định (phút)
                  </label>
                  <input
                    id="subj-dur"
                    type="number"
                    min={15}
                    value={subDuration}
                    onChange={(e) => setSubDuration(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="subj-goal" className="block text-xs text-slate-500 mb-1">
                    Mục tiêu học tập
                  </label>
                  <input
                    id="subj-goal"
                    type="text"
                    value={subGoal}
                    onChange={(e) => setSubGoal(e.target.value)}
                    className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-medium cursor-pointer"
                >
                  Lưu môn học
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {state.subjects.map((sub) => (
              <div
                key={sub.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                      {sub.name}
                    </h4>
                    <p className="text-xs font-mono text-slate-500">
                      {sub.code || 'Không có mã'} · {sub.durationMinutes} phút/buổi
                    </p>
                  </div>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      aria-label={`Sửa môn ${sub.name}`}
                      onClick={() => {
                        setEditingSubId(sub.id);
                        setSubName(sub.name);
                        setSubCode(sub.code);
                        setSubInstructor(sub.instructor);
                        setSubLocation(sub.location);
                        setSubDuration(String(sub.durationMinutes));
                        setSubGoal(sub.goal);
                        setSubNotes(sub.notes);
                        setSubFormOpen(true);
                      }}
                      className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Xóa môn ${sub.name}`}
                      onClick={() => onDeleteSubject(sub.id)}
                      className="p-1.5 rounded-md text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Giảng viên: {sub.instructor || 'Chưa cập nhật'} · {sub.location || 'Chưa rõ'}
                </p>
                {sub.goal && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
                    Mục tiêu: {sub.goal}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PROGRESS & GRADES TAB */}
      {subTab === 'tien_do' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-base font-semibold">Tiến độ theo từng môn học</h3>
            <div className="space-y-4">
              {metrics.bySubject.map((item) => (
                <div key={item.subjectId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{item.subjectName}</span>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {item.completedHours}/{item.plannedHours} giờ · BT {item.assignmentsDone}/{item.assignmentsTotal}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full"
                      style={{
                        width: `${
                          item.plannedHours > 0
                            ? Math.min(100, Math.round((item.completedHours / item.plannedHours) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h3 className="text-base font-semibold">Ghi nhận kết quả học tập</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!gradeName.trim() || !gradeScore) return;
                onSaveGrade({
                  id: `grd-${Date.now()}`,
                  subjectId: gradeSubj || state.subjects[0]?.id || '',
                  assessmentName: gradeName.trim(),
                  score: Number(gradeScore),
                  maxScore: Math.max(1, Number(gradeMax) || 10),
                  date: todayStr,
                  notes: '',
                  isSample: false,
                });
                setGradeName('');
                setGradeScore('');
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2"
            >
              <select
                aria-label="Chọn môn ghi điểm"
                value={gradeSubj}
                onChange={(e) => setGradeSubj(e.target.value)}
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                {state.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={gradeName}
                onChange={(e) => setGradeName(e.target.value)}
                placeholder="Bài kiểm tra..."
                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
              <div className="flex gap-1">
                <input
                  type="number"
                  step="0.1"
                  required
                  value={gradeScore}
                  onChange={(e) => setGradeScore(e.target.value)}
                  placeholder="Điểm"
                  className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
                <input
                  type="number"
                  step="0.5"
                  value={gradeMax}
                  onChange={(e) => setGradeMax(e.target.value)}
                  placeholder="Thang"
                  className="w-1/2 h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3 rounded-lg bg-teal-700 text-white text-xs font-medium cursor-pointer"
              >
                Lưu điểm
              </button>
            </form>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {(state.studyGrades ?? []).map((g) => (
                <div key={g.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-medium">{g.assessmentName}</p>
                    <p className="text-xs text-slate-500">
                      {subjectMap.get(g.subjectId)?.name ?? 'Môn học'} · {formatVNDate(g.date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono tabular-nums font-semibold text-teal-700 dark:text-teal-400">
                      {g.score}/{g.maxScore}
                    </span>
                    <button
                      type="button"
                      aria-label={`Xóa kết quả ${g.assessmentName}`}
                      onClick={() => onDeleteGrade(g.id)}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* MATERIALS TAB */}
      {subTab === 'tai_lieu' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!matTitle.trim() || !matContent.trim()) return;
              onSaveMaterial({
                id: `mat-${Date.now()}`,
                subjectId: matSubj || state.subjects[0]?.id || '',
                title: matTitle.trim(),
                materialType: matType,
                contentOrUrl: matContent.trim(),
                createdAt: todayStr,
                isSample: false,
              });
              setMatTitle('');
              setMatContent('');
            }}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h3 className="text-base font-semibold">Thêm tài liệu học tập</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div>
                <label htmlFor="mat-subj" className="block text-xs text-slate-500 mb-1">
                  Môn học
                </label>
                <select
                  id="mat-subj"
                  value={matSubj}
                  onChange={(e) => setMatSubj(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {state.subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mat-type" className="block text-xs text-slate-500 mb-1">
                  Loại tài liệu
                </label>
                <select
                  id="mat-type"
                  value={matType}
                  onChange={(e) => setMatType(e.target.value as typeof matType)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="ghi_chu">Ghi chú tóm tắt</option>
                  <option value="lien_ket">Liên kết tài liệu</option>
                  <option value="tep">Tên tệp / Giáo trình</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label htmlFor="mat-title" className="block text-xs text-slate-500 mb-1">
                  Tên tài liệu *
                </label>
                <input
                  id="mat-title"
                  type="text"
                  required
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  placeholder="Ví dụ: Đề cương ôn tập chương 1-4"
                  className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="mat-content" className="block text-xs text-slate-500 mb-1">
                Nội dung hoặc đường dẫn *
              </label>
              <input
                id="mat-content"
                type="text"
                required
                value={matContent}
                onChange={(e) => setMatContent(e.target.value)}
                placeholder="Nhập đường dẫn https://... hoặc ghi chú trọng tâm"
                className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-medium text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Lưu tài liệu
              </button>
            </div>
          </form>

          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 divide-y divide-slate-100 dark:divide-slate-800">
            {(state.studyMaterials ?? []).length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Chưa có tài liệu học tập nào.</p>
            ) : (
              (state.studyMaterials ?? []).map((mat) => (
                <div key={mat.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-medium text-sm text-slate-900 dark:text-slate-100">
                      {mat.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {subjectMap.get(mat.subjectId)?.name ?? 'Môn học'} ·{' '}
                      {mat.materialType === 'lien_ket'
                        ? 'Liên kết'
                        : mat.materialType === 'tep'
                          ? 'Giáo trình / Tệp'
                          : 'Ghi chú'}
                      {' · '}
                      {formatVNDate(mat.createdAt)}
                    </p>
                    {mat.materialType === 'lien_ket' ? (
                      <a
                        href={mat.contentOrUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-teal-700 dark:text-teal-400 hover:underline mt-1"
                      >
                        {mat.contentOrUrl} <ExternalLink className="w-3 h-3" />
                      </a>
                    ) : (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {mat.contentOrUrl}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Xóa tài liệu ${mat.title}`}
                    onClick={() => onDeleteMaterial(mat.id)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </section>
        </div>
      )}

      {/* POMODORO & SM-2 FLASHCARDS TAB */}
      {subTab === 'focus_cards' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Pomodoro Timer */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-5">
            <div className="flex items-center gap-2">
              <Timer className="h-4 w-4 text-teal-700 dark:text-teal-400" />
              <h3 className="text-base font-semibold">Pomodoro Timer</h3>
            </div>
            <div className="flex gap-1.5">
              {([25, 5, 15] as const).map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setPomoRunning(false);
                    setPomoMode(mins);
                    setPomoSeconds(mins * 60);
                  }}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                    pomoMode === mins
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {mins === 25 ? 'Học 25p' : mins === 5 ? 'Nghỉ ngắn 5p' : 'Nghỉ dài 15p'}
                </button>
              ))}
            </div>
            <input
              value={pomoLabel}
              onChange={(e) => setPomoLabel(e.target.value)}
              placeholder="Nội dung phiên tập trung..."
              className="w-full h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
            />
            <div className="py-4 text-center font-mono text-5xl font-bold tabular-nums text-slate-900 dark:text-white">
              {String(Math.floor(pomoSeconds / 60)).padStart(2, '0')}:
              {String(pomoSeconds % 60).padStart(2, '0')}
            </div>
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setPomoRunning((r) => !r)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
              >
                {pomoRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {pomoRunning ? 'Tạm dừng' : 'Bắt đầu'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPomoRunning(false);
                  setPomoSeconds(pomoMode * 60);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Đặt lại
              </button>
            </div>
            <p className="text-center text-[11px] text-slate-500">
              Tổng phiên đã ghi nhận: {(state.pomodoroSessions ?? []).length} phiên (
              {(state.pomodoroSessions ?? []).reduce((s, p) => s + (p.durationMinutes || 0), 0)} phút)
            </p>
          </section>

          {/* SM-2 Flashcards */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                <h3 className="text-base font-semibold">Flashcards ôn tập (SM-2)</h3>
              </div>
              <span className="font-mono text-xs text-slate-500">
                Đến hạn: {dueCards.length} / {flashcards.length} thẻ
              </span>
            </div>

            {dueCards.length > 0 && onUpdateFlashcards ? (
              <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4 dark:border-teal-900/50 dark:bg-teal-950/20">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Bộ thẻ: {dueCards[0].deck}
                </p>
                <p className="text-base font-semibold text-slate-900 dark:text-white">
                  {dueCards[0].front}
                </p>
                {fcReveal ? (
                  <div className="space-y-3 border-t border-teal-200/70 pt-3 dark:border-teal-900/50">
                    <p className="text-sm text-slate-700 dark:text-slate-300">{dueCards[0].back}</p>
                    <div className="flex flex-wrap gap-2">
                      {([
                        { q: 1 as const, label: 'Quên (1 ngày)', cls: 'bg-rose-600 text-white' },
                        { q: 3 as const, label: 'Khó', cls: 'bg-amber-500 text-white' },
                        { q: 4 as const, label: 'Tốt', cls: 'bg-teal-700 text-white' },
                        { q: 5 as const, label: 'Rất dễ', cls: 'bg-emerald-600 text-white' },
                      ]).map((opt) => (
                        <button
                          key={opt.q}
                          type="button"
                          onClick={() => {
                            const updated = reviewFlashcardSM2(dueCards[0], opt.q, todayStr);
                            onUpdateFlashcards(flashcards.map((c) => (c.id === updated.id ? updated : c)));
                            setFcReveal(false);
                          }}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${opt.cls}`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setFcReveal(true)}
                    className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white dark:bg-teal-700 cursor-pointer"
                  >
                    Hiện đáp án
                  </button>
                )}
              </div>
            ) : (
              <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-950">
                Bạn đã hoàn thành toàn bộ thẻ Flashcard đến hạn hôm nay!
              </p>
            )}

            {onUpdateFlashcards && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!fcFront.trim() || !fcBack.trim()) return;
                  const newCard: FlashcardItem = {
                    id: `fc-${Date.now()}`,
                    deck: fcDeck.trim() || 'Tổng hợp',
                    front: fcFront.trim(),
                    back: fcBack.trim(),
                    repetitions: 0,
                    intervalDays: 0,
                    easeFactor: 2.5,
                    nextReviewDate: todayStr,
                    createdAt: new Date().toISOString(),
                  };
                  onUpdateFlashcards([newCard, ...flashcards]);
                  setFcFront('');
                  setFcBack('');
                }}
                className="grid grid-cols-1 gap-2 border-t border-slate-200 pt-4 dark:border-slate-800 sm:grid-cols-2"
              >
                <input
                  value={fcDeck}
                  onChange={(e) => setFcDeck(e.target.value)}
                  placeholder="Tên bộ thẻ..."
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800 sm:col-span-2"
                />
                <input
                  value={fcFront}
                  onChange={(e) => setFcFront(e.target.value)}
                  placeholder="Mặt trước (câu hỏi / thuật ngữ)..."
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <input
                  value={fcBack}
                  onChange={(e) => setFcBack(e.target.value)}
                  placeholder="Mặt sau (đáp án / giải thích)..."
                  className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 text-xs font-semibold text-white hover:bg-teal-800 sm:col-span-2 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Thêm Flashcard mới
                </button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
