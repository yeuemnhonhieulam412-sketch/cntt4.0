import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Download,
  History,
  LayoutTemplate,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAuth } from '../../hooks/useAuth';
import type {
  LifeMasterState,
  ReportSection,
  ReportSectionType,
  ReportTemplate,
  ReportType,
  StudioReport,
} from '../../types/lifemaster';
import {
  buildSystemSnapshotReport,
  reorderSections,
} from '../../utils/workspaceLogic';
import {
  createReportFromTemplate,
  getBuiltInReportTemplates,
} from '../../utils/ecosystemLogic';

interface ReportStudioViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  initialReportId?: string | null;
}

const REPORT_TYPE_LABELS: Record<ReportType, string> = {
  tong_hop: 'Tổng hợp toàn hệ thống',
  du_an: 'Dự án',
  tai_chinh: 'Tài chính cá nhân',
  hoc_tap: 'Học tập',
  sinh_hoat: 'Sinh hoạt',
  tai_lieu: 'Tài liệu',
  hoi_thoai: 'Từ LUMI AI',
  tuan: 'Báo cáo tuần',
  thang: 'Báo cáo tháng',
  nam: 'Báo cáo năm',
};

const SECTION_TYPE_LABELS: Record<ReportSectionType, string> = {
  heading: 'Tiêu đề',
  text: 'Đoạn văn',
  bullets: 'Danh sách chấm',
  numbered: 'Danh sách số',
  table: 'Bảng dữ liệu',
  metrics: 'Chỉ số KPI',
  chart: 'Biểu đồ cột',
  page_break: 'Ngắt trang PDF',
};

export const ReportStudioView: React.FC<ReportStudioViewProps> = ({
  state,
  updateState,
  pushToast,
  initialReportId,
}) => {
  const { getIdToken } = useAuth();
  const reports = state.studioReports ?? [];
  const [selectedId, setSelectedId] = useState<string | null>(initialReportId ?? reports[0]?.id ?? null);
  const [exportingFormat, setExportingFormat] = useState<string | null>(null);
  const [aiInstruction, setAiInstruction] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const builtInTemplates = useMemo(() => getBuiltInReportTemplates(), []);
  const customTemplates = state.reportTemplates ?? [];
  const allTemplates = useMemo(() => [...customTemplates, ...builtInTemplates], [customTemplates, builtInTemplates]);

  const applyTemplate = (tpl: ReportTemplate) => {
    const rpt = createReportFromTemplate(tpl, state.profile.name);
    updateState(
      (prev) => ({ ...prev, studioReports: [rpt, ...(prev.studioReports ?? [])] }),
      `Đã tạo báo cáo từ mẫu "${tpl.name}".`,
    );
    setSelectedId(rpt.id);
    setTemplateOpen(false);
    setPreviewMode(false);
  };

  const saveAsCustomTemplate = (report: StudioReport) => {
    const tpl: ReportTemplate = {
      id: `tpl-custom-${Date.now()}`,
      name: `${report.title} (Mẫu riêng)`,
      reportType: report.reportType,
      description: report.summary || 'Mẫu báo cáo tùy chỉnh do người dùng lưu.',
      sections: report.sections,
      headerText: report.headerText,
      footerText: report.footerText,
      isCustom: true,
    };
    updateState(
      (prev) => ({ ...prev, reportTemplates: [tpl, ...(prev.reportTemplates ?? [])] }),
      'Đã lưu cấu trúc này thành mẫu báo cáo riêng.',
    );
  };

  const activeReport = useMemo(
    () => reports.find((r) => r.id === selectedId) ?? reports[0] ?? null,
    [reports, selectedId],
  );

  const createSnapshot = (type: ReportType) => {
    const rpt = buildSystemSnapshotReport(state, type, state.profile.name);
    updateState(
      (prev) => ({
        ...prev,
        studioReports: [rpt, ...(prev.studioReports ?? [])],
      }),
      `Đã tạo báo cáo "${rpt.title}".`,
    );
    setSelectedId(rpt.id);
    setPreviewMode(false);
  };

  const patchReport = (id: string, patch: Partial<StudioReport>) => {
    updateState((prev) => ({
      ...prev,
      studioReports: (prev.studioReports ?? []).map((r) =>
        r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r,
      ),
    }));
  };

  const updateSection = (report: StudioReport, secId: string, patch: Partial<ReportSection>) => {
    patchReport(report.id, {
      sections: report.sections.map((s) => (s.id === secId ? { ...s, ...patch } : s)),
    });
  };

  const addSection = (report: StudioReport) => {
    const next: ReportSection = {
      id: `sec-${Date.now()}`,
      title: `Mục mới ${report.sections.length + 1}`,
      sectionType: 'text',
      content: '',
    };
    patchReport(report.id, { sections: [...report.sections, next] });
  };

  const deleteSection = (report: StudioReport, secId: string) => {
    patchReport(report.id, { sections: report.sections.filter((s) => s.id !== secId) });
  };

  const moveSection = (report: StudioReport, idx: number, dir: 'up' | 'down') => {
    patchReport(report.id, { sections: reorderSections(report.sections, idx, dir) });
  };

  const deleteReport = (id: string) => {
    updateState(
      (prev) => ({
        ...prev,
        studioReports: (prev.studioReports ?? []).filter((r) => r.id !== id),
      }),
      'Đã xóa báo cáo.',
    );
    if (selectedId === id) setSelectedId(null);
  };

  const handleExport = async (format: 'pdf' | 'docx' | 'xlsx' | 'csv') => {
    if (!activeReport) return;
    setExportingFormat(format);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/reports/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ format, report: activeReport }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || `Lỗi xuất ${format.toUpperCase()}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disposition = res.headers.get('Content-Disposition') || '';
      const nameMatch = disposition.match(/filename="([^"]+)"/);
      a.download = nameMatch?.[1] || `bao-cao.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast('success', `Đã xuất báo cáo thành tệp ${format.toUpperCase()} thực tế.`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Xuất báo cáo thất bại.');
    } finally {
      setExportingFormat(null);
    }
  };

  const handleAiEdit = async () => {
    if (!activeReport || !aiInstruction.trim()) return;
    setAiBusy(true);
    try {
      const token = await getIdToken();
      const res = await fetch('/api/reports/ai-edit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: activeReport.title,
          sections: activeReport.sections,
          instruction: aiInstruction.trim(),
        }),
      });
      const json = await res.json();
      if (!json.configured) {
        pushToast('info', json.error || 'OPENAI_API_KEY chưa cấu hình trên máy chủ.');
        return;
      }
      if (json.error) {
        pushToast('error', json.error);
        return;
      }
      // Keep previous version snapshot before applying AI edit
      const nextVersionNum = (activeReport.versions?.length ?? 0) + 1;
      const prevSnapshot = {
        versionNumber: nextVersionNum,
        savedAt: new Date().toISOString(),
        authorName: activeReport.authorName || state.profile.name,
        note: `Trước chỉnh sửa AI: ${aiInstruction.trim().slice(0, 60)}`,
        sections: activeReport.sections,
      };
      patchReport(activeReport.id, {
        summary: json.updatedSummary || activeReport.summary,
        sections: json.updatedSections || activeReport.sections,
        versions: [prevSnapshot, ...(activeReport.versions ?? [])].slice(0, 15),
      });
      setAiInstruction('');
      pushToast('success', `LUMI AI đã biên tập báo cáo và lưu bản cũ (v${nextVersionNum}).`);
    } catch {
      pushToast('error', 'Không thể gọi biên tập AI lúc này.');
    } finally {
      setAiBusy(false);
    }
  };

  const restoreVersion = (report: StudioReport, versionIndex: number) => {
    const v = report.versions[versionIndex];
    if (!v) return;
    patchReport(report.id, { sections: v.sections });
    pushToast('info', `Đã khôi phục phiên bản v${v.versionNumber}.`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Report Studio
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Biên tập báo cáo chuyên nghiệp, lưu phiên bản và xuất tệp thật PDF, Word, Excel, CSV.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setTemplateOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-teal-600/50 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100/70 dark:bg-teal-950/30 dark:text-teal-300"
          >
            <LayoutTemplate className="h-3.5 w-3.5" />
            Mẫu báo cáo ({allTemplates.length})
          </button>
          <button
            onClick={() => createSnapshot('tong_hop')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Báo cáo tổng hợp
          </button>
          <button
            onClick={() => createSnapshot('tai_chinh')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Tài chính
          </button>
          <button
            onClick={() => createSnapshot('du_an')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Dự án
          </button>
        </div>
      </div>

      {/* 8 Built-in + Custom Template Picker */}
      {templateOpen && (
        <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:grid-cols-2 lg:grid-cols-4">
          {allTemplates.map((tpl) => (
            <button
              key={tpl.id}
              onClick={() => applyTemplate(tpl)}
              className="flex flex-col rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-teal-600 hover:bg-white dark:border-slate-700 dark:bg-slate-950/60"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-white">{tpl.name}</span>
                {tpl.isCustom && (
                  <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[9px] font-semibold text-teal-800 dark:bg-teal-950 dark:text-teal-300">
                    Riêng
                  </span>
                )}
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                {tpl.description}
              </p>
            </button>
          ))}
        </div>
      )}

      {reports.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            Chưa có báo cáo nào trong Report Studio.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Tạo báo cáo từ dữ liệu sống của hệ thống, từ một dự án hoặc trực tiếp từ hội thoại LUMI AI.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left list */}
          <div className="space-y-2 lg:col-span-3">
            {reports.map((r) => {
              const active = activeReport?.id === r.id;
              return (
                <button
                  key={r.id}
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/50 dark:border-teal-500 dark:bg-teal-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {r.title}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    {REPORT_TYPE_LABELS[r.reportType] ?? r.reportType} • {r.sections.length} mục
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right studio editor / preview */}
          <div className="lg:col-span-9">
            {activeReport && (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                {/* Export toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPreviewMode(false)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        !previewMode
                          ? 'bg-slate-900 text-white dark:bg-teal-700'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Soạn thảo
                    </button>
                    <button
                      onClick={() => setPreviewMode(true)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                        previewMode
                          ? 'bg-slate-900 text-white dark:bg-teal-700'
                          : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      Xem bản in
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(['pdf', 'docx', 'xlsx', 'csv'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        disabled={Boolean(exportingFormat)}
                        onClick={() => void handleExport(fmt)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold uppercase text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
                      >
                        <Download className="h-3 w-3" />
                        {exportingFormat === fmt ? '...' : fmt}
                      </button>
                    ))}
                    <button
                      onClick={() => deleteReport(activeReport.id)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:text-rose-600 dark:border-slate-700"
                      title="Xóa báo cáo"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {previewMode ? (
                  <div className="mx-auto max-w-3xl space-y-5 rounded-xl border border-slate-200 bg-white p-8 text-slate-900 shadow-xs">
                    <div className="border-t-4 border-teal-700 pt-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                        {activeReport.headerText || 'LIFEMASTER ULTRA 4.0 — Report Studio'}
                      </p>
                      <h2 className="mt-2 text-2xl font-bold">{activeReport.title}</h2>
                      <p className="mt-1 text-xs text-slate-500">
                        Tác giả: {activeReport.authorName} • {REPORT_TYPE_LABELS[activeReport.reportType]}
                      </p>
                    </div>
                    {activeReport.summary && (
                      <p className="rounded-lg bg-teal-50 p-3.5 text-sm italic text-teal-950">
                        {activeReport.summary}
                      </p>
                    )}
                    {activeReport.includeToc && activeReport.sections.length > 0 && (
                      <div className="rounded-lg border border-slate-200 p-3.5">
                        <p className="text-xs font-bold uppercase text-slate-600">Mục lục</p>
                        <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-xs text-slate-700">
                          {activeReport.sections.map((s) => (
                            <li key={s.id}>{s.title}</li>
                          ))}
                        </ol>
                      </div>
                    )}
                    {activeReport.sections.map((sec, idx) => (
                      <div key={sec.id} className="space-y-2">
                        {sec.sectionType === 'page_break' ? (
                          <div className="my-4 border-t-2 border-dashed border-slate-300 pt-1 text-center text-[10px] uppercase tracking-wider text-slate-400">
                            Ngắt trang khi xuất PDF
                          </div>
                        ) : (
                          <>
                            <h3 className="border-b border-slate-200 pb-1 text-base font-bold">
                              {idx + 1}. {sec.title}
                            </h3>
                            {sec.content && <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{sec.content}</p>}
                            {sec.bullets && sec.bullets.length > 0 && (
                              sec.sectionType === 'numbered' ? (
                                <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-700">
                                  {sec.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                                </ol>
                              ) : (
                                <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
                                  {sec.bullets.map((b, bi) => <li key={bi}>{b}</li>)}
                                </ul>
                              )
                            )}
                            {sec.chartData && sec.chartData.length > 0 && (
                              <div className="h-52 rounded-lg border border-slate-200 p-3">
                                <ResponsiveContainer width="100%" height="100%">
                                  <BarChart data={sec.chartData}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                                    <YAxis tick={{ fontSize: 11 }} />
                                    <Tooltip />
                                    <Bar dataKey="value" fill="#0f766e" radius={[4, 4, 0, 0]} />
                                  </BarChart>
                                </ResponsiveContainer>
                              </div>
                            )}
                            {sec.metrics && sec.metrics.length > 0 && (
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                {sec.metrics.map((m, mi) => (
                                  <div key={mi} className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                                    <p className="text-[11px] text-slate-500">{m.label}</p>
                                    <p className="mt-0.5 font-mono text-sm font-bold text-teal-700">{m.value}</p>
                                  </div>
                                ))}
                              </div>
                            )}
                            {sec.tableHeaders && sec.tableHeaders.length > 0 && (
                              <div className="overflow-x-auto">
                                <table className="w-full border-collapse text-xs">
                                  <thead>
                                    <tr className="bg-teal-700 text-white">
                                      {sec.tableHeaders.map((h, i) => (
                                        <th key={i} className="border border-slate-300 px-2 py-1.5 text-left">{h}</th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {(sec.tableRows ?? []).map((row, ri) => (
                                      <tr key={ri}>
                                        {sec.tableHeaders!.map((_, ci) => (
                                          <td key={ci} className="border border-slate-200 px-2 py-1.5">{row[ci] ?? ''}</td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            )}
                            {sec.footnote && (
                              <p className="text-[11px] italic text-slate-500">* {sec.footnote}</p>
                            )}
                          </>
                        )}
                      </div>
                    ))}
                    {activeReport.signatureText && (
                      <div className="flex justify-end pt-6">
                        <div className="w-56 text-center text-xs">
                          <p className="font-semibold text-slate-700">Người lập báo cáo</p>
                          <div className="my-5 border-b border-dotted border-slate-400" />
                          <p className="font-bold text-slate-900">{activeReport.signatureText}</p>
                        </div>
                      </div>
                    )}
                    <p className="border-t border-slate-200 pt-3 text-center text-[11px] text-slate-400">
                      {activeReport.footerText}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500">Tiêu đề báo cáo</label>
                        <input
                          value={activeReport.title}
                          onChange={(e) => patchReport(activeReport.id, { title: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-slate-500">Tác giả</label>
                        <input
                          value={activeReport.authorName}
                          onChange={(e) => patchReport(activeReport.id, { authorName: e.target.value })}
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-[11px] font-medium text-slate-500">Tóm tắt điều hành</label>
                      <textarea
                        rows={2}
                        value={activeReport.summary}
                        onChange={(e) => patchReport(activeReport.id, { summary: e.target.value })}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <input
                        value={activeReport.headerText}
                        onChange={(e) => patchReport(activeReport.id, { headerText: e.target.value })}
                        placeholder="Header..."
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        value={activeReport.footerText}
                        onChange={(e) => patchReport(activeReport.id, { footerText: e.target.value })}
                        placeholder="Footer..."
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <input
                        value={activeReport.signatureText ?? ''}
                        onChange={(e) => patchReport(activeReport.id, { signatureText: e.target.value })}
                        placeholder="Chữ ký người lập báo cáo..."
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950">
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={activeReport.includeToc}
                            onChange={(e) => patchReport(activeReport.id, { includeToc: e.target.checked })}
                          />
                          Mục lục
                        </label>
                        <label className="flex items-center gap-1.5">
                          <input
                            type="checkbox"
                            checked={Boolean(activeReport.includeCoverPage)}
                            onChange={(e) => patchReport(activeReport.id, { includeCoverPage: e.target.checked })}
                          />
                          Trang bìa
                        </label>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => saveAsCustomTemplate(activeReport)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:text-slate-300"
                      >
                        <BookmarkPlus className="h-3.5 w-3.5" />
                        Lưu làm mẫu báo cáo riêng
                      </button>
                    </div>

                    {/* AI Edit bar */}
                    <div className="flex flex-wrap gap-2 rounded-xl border border-teal-200 bg-teal-50/50 p-3 dark:border-teal-900/50 dark:bg-teal-950/30">
                      <input
                        value={aiInstruction}
                        onChange={(e) => setAiInstruction(e.target.value)}
                        placeholder="Nhờ LUMI AI biên tập (VD: viết trang trọng hơn, thêm kết luận hành động)..."
                        className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                      />
                      <button
                        disabled={aiBusy || !aiInstruction.trim()}
                        onClick={() => void handleAiEdit()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {aiBusy ? 'Đang biên tập...' : 'AI chỉnh sửa (lưu bản cũ)'}
                      </button>
                    </div>

                    {/* Sections */}
                    <div className="space-y-3">
                      {activeReport.sections.map((sec, idx) => (
                        <div
                          key={sec.id}
                          className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <input
                              value={sec.title}
                              onChange={(e) => updateSection(activeReport, sec.id, { title: e.target.value })}
                              className="min-w-[180px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-900"
                            />
                            <select
                              value={sec.sectionType}
                              onChange={(e) => {
                                const nextType = e.target.value as ReportSectionType;
                                updateSection(activeReport, sec.id, {
                                  sectionType: nextType,
                                  chartData: nextType === 'chart' && !(sec.chartData?.length)
                                    ? [{ label: 'Tháng 1', value: 120 }, { label: 'Tháng 2', value: 180 }, { label: 'Tháng 3', value: 150 }]
                                    : sec.chartData,
                                });
                              }}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                            >
                              {(Object.keys(SECTION_TYPE_LABELS) as ReportSectionType[]).map((st) => (
                                <option key={st} value={st}>{SECTION_TYPE_LABELS[st]}</option>
                              ))}
                            </select>
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => moveSection(activeReport, idx, 'up')}
                                disabled={idx === 0}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => moveSection(activeReport, idx, 'down')}
                                disabled={idx === activeReport.sections.length - 1}
                                className="rounded p-1 text-slate-500 hover:bg-slate-200 disabled:opacity-30 dark:hover:bg-slate-800"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => deleteSection(activeReport, sec.id)}
                                className="rounded p-1 text-slate-500 hover:text-rose-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                          {sec.sectionType !== 'page_break' && (
                            <>
                              <textarea
                                rows={2}
                                value={sec.content}
                                onChange={(e) => updateSection(activeReport, sec.id, { content: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                placeholder="Nội dung chi tiết của mục..."
                              />
                              {(sec.sectionType === 'bullets' || sec.sectionType === 'numbered') && (
                                <textarea
                                  rows={2}
                                  value={(sec.bullets ?? []).join('\n')}
                                  onChange={(e) => updateSection(activeReport, sec.id, { bullets: e.target.value.split('\n').filter((line) => line.trim()) })}
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                                  placeholder="Mỗi dòng một ý..."
                                />
                              )}
                              {sec.sectionType === 'chart' && (
                                <textarea
                                  rows={2}
                                  value={(sec.chartData ?? []).map((d) => `${d.label}: ${d.value}`).join('\n')}
                                  onChange={(e) => {
                                    const parsed = e.target.value
                                      .split('\n')
                                      .map((line) => {
                                        const [lbl, val] = line.split(':');
                                        if (!lbl || !lbl.trim()) return null;
                                        return { label: lbl.trim(), value: Number(val) || 0 };
                                      })
                                      .filter((x): x is { label: string; value: number } => Boolean(x));
                                    updateSection(activeReport, sec.id, { chartData: parsed });
                                  }}
                                  className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                  placeholder="Mỗi dòng: Nhãn: Giá trị (VD: Tháng 1: 120)"
                                />
                              )}
                              <input
                                value={sec.footnote ?? ''}
                                onChange={(e) => updateSection(activeReport, sec.id, { footnote: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-900"
                                placeholder="Chú thích chân mục (footnote, tùy chọn)..."
                              />
                            </>
                          )}
                        </div>
                      ))}
                      <button
                        onClick={() => addSection(activeReport)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-teal-600 hover:text-teal-700 dark:border-slate-700 dark:text-slate-300"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Thêm mục mới
                      </button>
                    </div>

                    {/* Version history */}
                    {activeReport.versions && activeReport.versions.length > 0 && (
                      <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
                        <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                          <History className="h-3.5 w-3.5" />
                          Lịch sử phiên bản ({activeReport.versions.length})
                        </h3>
                        <div className="mt-2 space-y-1.5">
                          {activeReport.versions.map((v, i) => (
                            <div
                              key={`${v.versionNumber}-${i}`}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950/60"
                            >
                              <span className="text-slate-700 dark:text-slate-300">
                                <strong>v{v.versionNumber}</strong> — {v.note}
                              </span>
                              <button
                                onClick={() => restoreVersion(activeReport, i)}
                                className="font-medium text-teal-700 hover:underline dark:text-teal-400"
                              >
                                Khôi phục
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
