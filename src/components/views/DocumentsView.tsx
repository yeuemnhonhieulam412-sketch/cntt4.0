import React, { useMemo, useRef, useState } from 'react';
import {
  FileText,
  FolderOpen,
  MessageSquarePlus,
  Search,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import type { LifeMasterState, WorkspaceDocument } from '../../types/lifemaster';
import { filterDocuments } from '../../utils/workspaceLogic';

interface DocumentsViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onSendDocumentToLumi: (doc: WorkspaceDocument) => void;
}

const DOC_CATEGORIES = ['Tài liệu chung', 'Dự án', 'Tài chính', 'Học tập', 'Báo cáo', 'Hợp đồng'];

export const DocumentsView: React.FC<DocumentsViewProps> = ({
  state,
  updateState,
  pushToast,
  onSendDocumentToLumi,
}) => {
  const { getIdToken } = useAuth();
  const docs = state.workspaceDocuments ?? [];
  const projects = state.projects ?? [];
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [queryText, setQueryText] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [projectFilter, setProjectFilter] = useState('all');
  const [uploading, setUploading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(docs[0]?.id ?? null);

  const filtered = useMemo(
    () => filterDocuments(docs, queryText, catFilter, projectFilter),
    [docs, queryText, catFilter, projectFilter],
  );

  const selectedDoc = useMemo(
    () => docs.find((d) => d.id === selectedId) ?? filtered[0] ?? null,
    [docs, filtered, selectedId],
  );

  const handleFileSelected = async (file: File) => {
    if (file.size > 15 * 1024 * 1024) {
      pushToast('error', 'Tệp vượt quá giới hạn 15MB.');
      return;
    }
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Không đọc được tệp cục bộ'));
        reader.readAsDataURL(file);
      });

      const token = await getIdToken();
      const res = await fetch('/api/documents/parse', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.document) {
        throw new Error(json?.error || 'Không thể phân tích tài liệu.');
      }

      const parsed = json.document as Omit<WorkspaceDocument, 'id' | 'category' | 'tags' | 'version' | 'createdAt' | 'updatedAt'>;
      const nowIso = new Date().toISOString();
      const existingSameName = docs.find((d) => d.fileName.toLowerCase() === parsed.fileName.toLowerCase());

      const newDoc: WorkspaceDocument = {
        id: `doc-${Date.now()}`,
        fileName: parsed.fileName,
        mimeType: parsed.mimeType,
        category: existingSameName?.category || 'Tài liệu chung',
        tags: existingSameName?.tags || [],
        projectId: existingSameName?.projectId,
        summary: parsed.summary,
        extractedText: parsed.extractedText,
        version: existingSameName ? existingSameName.version + 1 : 1,
        pageCount: parsed.pageCount || 1,
        sizeBytes: parsed.sizeBytes || file.size,
        citations: parsed.citations ?? [],
        warnings: parsed.warnings ?? [],
        tables: parsed.tables ?? [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      updateState(
        (prev) => ({
          ...prev,
          workspaceDocuments: [newDoc, ...(prev.workspaceDocuments ?? [])],
        }),
        `Đã phân tích "${newDoc.fileName}" (v${newDoc.version}).`,
      );
      setSelectedId(newDoc.id);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Lỗi tải tài liệu lên.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const updateDocMeta = (id: string, patch: Partial<WorkspaceDocument>) => {
    updateState((prev) => ({
      ...prev,
      workspaceDocuments: (prev.workspaceDocuments ?? []).map((d) =>
        d.id === id ? { ...d, ...patch, updatedAt: new Date().toISOString() } : d,
      ),
    }));
  };

  const deleteDoc = (id: string) => {
    updateState(
      (prev) => ({
        ...prev,
        workspaceDocuments: (prev.workspaceDocuments ?? []).filter((d) => d.id !== id),
      }),
      'Đã xóa tài liệu khỏi Document Center.',
    );
    if (selectedId === id) setSelectedId(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Document Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Tải lên và trích xuất PDF, DOCX, XLSX, CSV, PPTX, TXT/MD có dẫn nguồn trang/slide/sheet.
          </p>
        </div>
        <div>
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".pdf,.docx,.xlsx,.xls,.csv,.pptx,.txt,.md,.json,.png,.jpg,.jpeg,.webp"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFileSelected(f);
            }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            <Upload className="h-4 w-4" />
            {uploading ? 'Đang trích xuất...' : 'Tải tài liệu lên'}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-slate-400" />
          <input
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Tìm theo tên tệp, thẻ hoặc nội dung trích xuất..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <select
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">Tất cả danh mục</option>
          {DOC_CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          value={projectFilter}
          onChange={(e) => setProjectFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        >
          <option value="all">Mọi dự án</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.title}</option>
          ))}
        </select>
      </div>

      {docs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <FolderOpen className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
            Chưa có tài liệu nào trong Document Center.
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Hỗ trợ tệp tối đa 15MB: PDF, DOCX, XLSX, CSV, PPTX, TXT, MD, JSON và hình ảnh.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Document List */}
          <div className="space-y-2 lg:col-span-5">
            {filtered.map((doc) => {
              const active = selectedDoc?.id === doc.id;
              return (
                <button
                  key={doc.id}
                  onClick={() => setSelectedId(doc.id)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-teal-600 bg-teal-50/50 dark:border-teal-500 dark:bg-teal-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {doc.fileName}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] text-slate-500">v{doc.version}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                    {doc.summary}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                    <span>{doc.category}</span>
                    <span>{doc.pageCount} trang/mục</span>
                    <span>{(doc.sizeBytes / 1024).toFixed(1)} KB</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Preview & Citations */}
          <div className="lg:col-span-7">
            {selectedDoc ? (
              <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-semibold text-slate-900 dark:text-white">
                      {selectedDoc.fileName}
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Phiên bản v{selectedDoc.version} • {selectedDoc.pageCount} trang/mục • {(selectedDoc.sizeBytes / 1024).toFixed(1)} KB
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => onSendDocumentToLumi(selectedDoc)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      Gửi cho LUMI AI
                    </button>
                    <button
                      onClick={() => deleteDoc(selectedDoc.id)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:text-rose-600 dark:border-slate-700"
                      title="Xóa tài liệu"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Danh mục</label>
                    <select
                      value={selectedDoc.category}
                      onChange={(e) => updateDocMeta(selectedDoc.id, { category: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {DOC_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-500">Gắn với dự án</label>
                    <select
                      value={selectedDoc.projectId || ''}
                      onChange={(e) => updateDocMeta(selectedDoc.id, { projectId: e.target.value || undefined })}
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      <option value="">Không gắn dự án</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>{p.title}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {selectedDoc.warnings && selectedDoc.warnings.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
                    {selectedDoc.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Tóm tắt trích xuất</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {selectedDoc.summary}
                  </p>
                </div>

                {selectedDoc.citations && selectedDoc.citations.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Trích dẫn nguồn ({selectedDoc.citations.length})
                    </h3>
                    <div className="mt-2 space-y-1.5">
                      {selectedDoc.citations.slice(0, 8).map((c, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg bg-slate-50 p-2.5 text-xs dark:bg-slate-950/60"
                        >
                          <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                            {c.label}:
                          </span>{' '}
                          <span className="text-slate-600 dark:text-slate-400">{c.excerpt}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedDoc.tables && selectedDoc.tables.length > 0 && (
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Xem trước bảng ({selectedDoc.tables[0].name})
                    </h3>
                    <div className="mt-2 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-slate-600 dark:bg-slate-950 dark:text-slate-300">
                          <tr>
                            {selectedDoc.tables[0].headers.map((h, i) => (
                              <th key={i} className="px-2.5 py-1.5 font-semibold whitespace-nowrap">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {selectedDoc.tables[0].rows.slice(0, 8).map((r, ri) => (
                            <tr key={ri}>
                              {r.map((cell, ci) => (
                                <td key={ci} className="px-2.5 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Văn bản trích xuất</h3>
                  <pre className="mt-1.5 max-h-60 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    {selectedDoc.extractedText || 'Không có văn bản trích xuất.'}
                  </pre>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
