import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  FileDiff,
  FileText,
  GraduationCap,
  MessageSquarePlus,
  Plus,
  Search,
  StickyNote,
  Trash2,
} from 'lucide-react';
import type {
  KnowledgeBookmark,
  LifeMasterState,
  NavTab,
  WorkspaceDocument,
} from '../../types/lifemaster';
import { compareTwoDocuments } from '../../utils/ecosystemLogic';

interface KnowledgeViewProps {
  state: LifeMasterState;
  updateState: (updater: (prev: LifeMasterState) => LifeMasterState, successMsg?: string) => void;
  pushToast: (type: 'success' | 'error' | 'info', text: string) => void;
  onNavigate: (tab: NavTab) => void;
  onSendDocumentToLumi: (doc: WorkspaceDocument) => void;
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const KnowledgeView: React.FC<KnowledgeViewProps> = ({
  state,
  updateState,
  pushToast,
  onNavigate,
  onSendDocumentToLumi,
}) => {
  const docs = state.workspaceDocuments ?? [];
  const notes = state.notes ?? [];
  const materials = state.studyMaterials ?? [];
  const bookmarks = state.knowledgeBookmarks ?? [];
  const projects = state.projects ?? [];

  const [subTab, setSubTab] = useState<'all' | 'docs' | 'notes' | 'materials' | 'bookmarks' | 'compare'>('all');
  const [query, setQuery] = useState('');

  // Bookmark form
  const [bmTitle, setBmTitle] = useState('');
  const [bmUrl, setBmUrl] = useState('');
  const [bmCategory, setBmCategory] = useState('Tham khảo');
  const [bmProjectId, setBmProjectId] = useState('');
  const [bmNotes, setBmNotes] = useState('');

  // Compare docs
  const [docAId, setDocAId] = useState(docs[0]?.id ?? '');
  const [docBId, setDocBId] = useState(docs[1]?.id ?? '');

  const q = query.trim().toLowerCase();

  const filteredDocs = useMemo(
    () => docs.filter((d) => !q || `${d.fileName} ${d.summary} ${d.extractedText} ${d.tags.join(' ')}`.toLowerCase().includes(q)),
    [docs, q],
  );
  const filteredNotes = useMemo(
    () => notes.filter((n) => !q || `${n.title} ${n.content} ${n.tags.join(' ')}`.toLowerCase().includes(q)),
    [notes, q],
  );
  const filteredMaterials = useMemo(
    () => materials.filter((m) => !q || `${m.title} ${m.contentOrUrl}`.toLowerCase().includes(q)),
    [materials, q],
  );
  const filteredBookmarks = useMemo(
    () => bookmarks.filter((b) => !q || `${b.title} ${b.url} ${b.notes} ${b.category}`.toLowerCase().includes(q)),
    [bookmarks, q],
  );

  const comparison = useMemo(() => {
    const a = docs.find((d) => d.id === docAId);
    const b = docs.find((d) => d.id === docBId);
    if (!a || !b || a.id === b.id) return null;
    return { a, b, result: compareTwoDocuments(a, b) };
  }, [docs, docAId, docBId]);

  const addBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bmTitle.trim() || !isSafeHttpUrl(bmUrl)) {
      pushToast('error', 'Vui lòng nhập tiêu đề và đường dẫn http(s):// hợp lệ.');
      return;
    }
    const newBm: KnowledgeBookmark = {
      id: `bm-${Date.now()}`,
      title: bmTitle.trim(),
      url: bmUrl.trim(),
      category: bmCategory.trim() || 'Tham khảo',
      tags: [],
      projectId: bmProjectId || undefined,
      notes: bmNotes.trim(),
      createdAt: new Date().toISOString(),
    };
    updateState(
      (prev) => ({ ...prev, knowledgeBookmarks: [newBm, ...(prev.knowledgeBookmarks ?? [])] }),
      'Đã lưu liên kết vào Knowledge Center.',
    );
    setBmTitle('');
    setBmUrl('');
    setBmNotes('');
  };

  const removeBookmark = (id: string) => {
    updateState(
      (prev) => ({ ...prev, knowledgeBookmarks: (prev.knowledgeBookmarks ?? []).filter((b) => b.id !== id) }),
      'Đã xóa liên kết.',
    );
  };

  const tabs: Array<{ id: typeof subTab; label: string; count?: number }> = [
    { id: 'all', label: 'Tất cả' },
    { id: 'docs', label: 'Tài liệu', count: filteredDocs.length },
    { id: 'notes', label: 'Ghi chú', count: filteredNotes.length },
    { id: 'materials', label: 'Học liệu', count: filteredMaterials.length },
    { id: 'bookmarks', label: 'Bookmarks', count: filteredBookmarks.length },
    { id: 'compare', label: 'So sánh 2 tài liệu' },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Knowledge Center
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Hợp nhất Tài liệu, Ghi chú, Học liệu và Bookmarks. Tìm kiếm dẫn nguồn, so sánh 2 tài liệu và chuyển thẳng sang LUMI AI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onNavigate('documents')}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            Mở tải lên tài liệu
          </button>
          <button
            onClick={() => onNavigate('reports')}
            className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Mở Report Studio
          </button>
        </div>
      </div>

      {/* Search & Sub-tabs */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm kiếm toàn bộ kho tri thức (tên tệp, nội dung trích xuất, ghi chú, học liệu, URL)..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-teal-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setSubTab(t.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                subTab === t.id
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {t.label}
              {typeof t.count === 'number' ? ` (${t.count})` : ''}
            </button>
          ))}
        </div>
      </div>

      {/* Compare 2 Documents Panel */}
      {subTab === 'compare' && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <FileDiff className="h-4 w-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              So sánh 2 tài liệu trong Document Center
            </h2>
          </div>
          {docs.length < 2 ? (
            <p className="text-xs text-slate-500">
              Cần ít nhất 2 tài liệu đã tải lên để so sánh. Hãy vào Document Center để tải thêm.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={docAId}
                  onChange={(e) => setDocAId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Chọn tài liệu A...</option>
                  {docs.map((d) => <option key={d.id} value={d.id}>{d.fileName}</option>)}
                </select>
                <select
                  value={docBId}
                  onChange={(e) => setDocBId(e.target.value)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="">Chọn tài liệu B...</option>
                  {docs.map((d) => <option key={d.id} value={d.id}>{d.fileName}</option>)}
                </select>
              </div>
              {comparison ? (
                <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-3">
                  <div className="rounded-lg bg-emerald-50/70 p-3.5 dark:bg-emerald-950/30">
                    <h3 className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Từ khóa chung</h3>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {comparison.result.commonKeywords.length > 0 ? comparison.result.commonKeywords.join(', ') : 'Không có từ khóa chung nổi bật.'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-sky-50/70 p-3.5 dark:bg-sky-950/30">
                    <h3 className="text-xs font-semibold text-sky-800 dark:text-sky-300">Chỉ có ở {comparison.a.fileName}</h3>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {comparison.result.onlyInA.length > 0 ? comparison.result.onlyInA.join(', ') : '—'}
                    </p>
                  </div>
                  <div className="rounded-lg bg-amber-50/70 p-3.5 dark:bg-amber-950/30">
                    <h3 className="text-xs font-semibold text-amber-800 dark:text-amber-300">Chỉ có ở {comparison.b.fileName}</h3>
                    <p className="mt-1.5 text-xs text-slate-700 dark:text-slate-300">
                      {comparison.result.onlyInB.length > 0 ? comparison.result.onlyInB.join(', ') : '—'}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">Chọn 2 tài liệu khác nhau để xem khác biệt.</p>
              )}
            </>
          )}
        </div>
      )}

      {/* Bookmarks Add Form */}
      {(subTab === 'bookmarks' || subTab === 'all') && (
        <form
          onSubmit={addBookmark}
          className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:grid-cols-12"
        >
          <input
            value={bmTitle}
            onChange={(e) => setBmTitle(e.target.value)}
            placeholder="Tiêu đề bookmark..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-3"
          />
          <input
            value={bmUrl}
            onChange={(e) => setBmUrl(e.target.value)}
            placeholder="https://..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-3"
          />
          <select
            value={bmProjectId}
            onChange={(e) => setBmProjectId(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-2"
          >
            <option value="">Không gắn dự án</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
          </select>
          <input
            value={bmNotes}
            onChange={(e) => setBmNotes(e.target.value)}
            placeholder="Ghi chú ngắn..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 md:col-span-2"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 md:col-span-2"
          >
            <Plus className="h-3.5 w-3.5" />
            Lưu Bookmark
          </button>
        </form>
      )}

      {/* Documents List */}
      {(subTab === 'all' || subTab === 'docs') && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <FileText className="h-3.5 w-3.5" />
            Tài liệu ({filteredDocs.length})
          </div>
          {filteredDocs.length === 0 ? (
            <p className="text-xs text-slate-500">Không tìm thấy tài liệu phù hợp.</p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900 dark:text-white">{doc.fileName}</span>
                      <span className="font-mono text-[11px] text-slate-400">v{doc.version}</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{doc.summary}</p>
                    {doc.citations && doc.citations.length > 0 && (
                      <p className="mt-1.5 text-[11px] text-teal-700 dark:text-teal-400">
                        Nguồn đầu tiên: {doc.citations[0].label}
                      </p>
                    )}
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <button
                      onClick={() => onSendDocumentToLumi(doc)}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-800"
                    >
                      <MessageSquarePlus className="h-3 w-3" />
                      Hỏi LUMI AI
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Notes */}
      {(subTab === 'all' || subTab === 'notes') && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <StickyNote className="h-3.5 w-3.5" />
            Ghi chú cá nhân ({filteredNotes.length})
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {filteredNotes.slice(0, subTab === 'all' ? 6 : 50).map((note) => (
              <div key={note.id} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{note.title}</p>
                <p className="mt-1 line-clamp-3 text-xs text-slate-500 dark:text-slate-400">{note.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Study Materials */}
      {(subTab === 'all' || subTab === 'materials') && filteredMaterials.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <GraduationCap className="h-3.5 w-3.5" />
            Học liệu ({filteredMaterials.length})
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {filteredMaterials.slice(0, subTab === 'all' ? 6 : 50).map((m) => (
              <div key={m.id} className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">{m.title}</p>
                <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400">{m.contentOrUrl}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bookmarks */}
      {(subTab === 'all' || subTab === 'bookmarks') && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Bookmark className="h-3.5 w-3.5" />
            Bookmarks đã lưu ({filteredBookmarks.length})
          </div>
          {filteredBookmarks.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              <BookOpen className="h-4 w-4" />
              Chưa có bookmark nào. Hãy thêm tài nguyên tham khảo ở biểu mẫu phía trên.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {filteredBookmarks.map((b) => (
                <div key={b.id} className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="min-w-0">
                    {isSafeHttpUrl(b.url) ? (
                      <a
                        href={b.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-sm font-semibold text-teal-700 hover:underline dark:text-teal-400"
                      >
                        {b.title}
                      </a>
                    ) : (
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">{b.title}</p>
                    )}
                    <p className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{b.url}</p>
                    {b.notes && <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{b.notes}</p>}
                  </div>
                  <button
                    onClick={() => removeBookmark(b.id)}
                    className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                    title="Xóa bookmark"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
