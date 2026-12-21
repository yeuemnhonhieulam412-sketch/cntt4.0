import React, { useState } from 'react';
import {
  ArrowRight,
  FileSpreadsheet,
  FolderKanban,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { LegalSupportModal, type LegalTab } from './LegalSupportModal';

export const AuthScreen: React.FC = () => {
  const { signInWithGoogle, authBusy, authError } = useAuth();
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);

  const capabilities = [
    {
      icon: Sparkles,
      title: 'LUMI AI — Không gian đa chế độ',
      desc: 'Tích hợp OpenAI Responses API với 6 chế độ làm việc, bộ nhớ 6 loại và công cụ thực thi có xác nhận.',
    },
    {
      icon: FolderKanban,
      title: 'Trung tâm Dự án & Công việc',
      desc: 'Quản lý theo Kanban, Danh sách, Lịch, Timeline và tự động tính tiến độ theo đầu việc liên kết.',
    },
    {
      icon: FileSpreadsheet,
      title: 'Document Center & Report Studio',
      desc: 'Phân tích PDF, DOCX, XLSX, PPTX có trích dẫn nguồn và xuất báo cáo thật PDF, Word, Excel, CSV.',
    },
    {
      icon: Wallet,
      title: 'Quản lý cuộc sống toàn diện',
      desc: 'Sinh hoạt, Tài chính VNĐ, Học tập, Ghi chú và Lịch hợp nhất theo múi giờ Asia/Ho_Chi_Minh.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <div className="mx-auto grid min-h-screen max-w-6xl grid-cols-1 lg:grid-cols-12">
        {/* Left brand & value proposition */}
        <section className="order-2 flex flex-col justify-between border-t border-slate-200 px-6 py-10 sm:px-10 lg:order-1 lg:col-span-7 lg:border-t-0 lg:border-r lg:py-14 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-3">
              <img
                src="/icon.svg"
                alt="LIFEMASTER ULTRA 4.0 Logo"
                className="h-10 w-10 rounded-xl shadow-xs"
              />
              <div>
                <p className="text-sm font-bold tracking-normal text-slate-900 dark:text-slate-100">
                  LIFEMASTER ULTRA 4.0
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage Your Life. Master Your Future.
                </p>
              </div>
            </div>

            <h1 className="mt-10 max-w-xl text-3xl font-bold leading-tight text-slate-900 sm:text-4xl dark:text-white">
              Một không gian duy nhất cho công việc, tri thức, báo cáo và cuộc sống.
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Kết hợp trợ lý LUMI AI, quản lý dự án chuyên nghiệp, trung tâm xử lý tài liệu và hệ thống theo dõi tài chính, sinh hoạt, học tập cá nhân trong cùng một nền tảng bảo mật đa người dùng.
            </p>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2">
              {capabilities.map((cap) => {
                const Icon = cap.icon;
                return (
                  <div
                    key={cap.title}
                    className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <Icon className="h-5 w-5 text-teal-700 dark:text-teal-400" />
                    <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {cap.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {cap.desc}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-10 flex flex-col gap-1 border-t border-slate-200 pt-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:text-slate-400">
            <span>Founder: Nguyễn Phạm Đức Huy · Manage Your Life. Master Your Future.</span>
            <span className="shrink-0">Tiếng Việt · VNĐ · Asia/Ho_Chi_Minh</span>
          </div>
        </section>

        {/* Right sign-in panel */}
        <section className="order-1 flex flex-col items-center justify-center px-6 py-10 sm:px-10 lg:order-2 lg:col-span-5 lg:py-12">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Đăng nhập Workspace
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              Dữ liệu cá nhân, dự án, tài liệu và báo cáo của bạn được cô lập an toàn trên Cloud Firestore theo từng tài khoản.
            </p>

            {authError && (
              <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
                {authError}
              </div>
            )}

            <button
              onClick={() => void signInWithGoogle()}
              disabled={authBusy}
              className="mt-6 flex w-full items-center justify-center gap-2.5 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {authBusy ? (
                <span>Đang xác thực...</span>
              ) : (
                <>
                  <span>Tiếp tục với tài khoản Google</span>
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>

            <div className="mt-5 flex items-start gap-2.5 rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-slate-950/60 dark:text-slate-400">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
              <p>
                Chỉ lưu trữ thông tin cần thiết để đồng bộ không gian làm việc. Bạn có thể xuất sao lưu hoặc xóa tài khoản bất kỳ lúc nào.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-slate-200 pt-4 text-xs dark:border-slate-800">
              <button
                onClick={() => setLegalTab('help')}
                className="text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400"
              >
                Hướng dẫn
              </button>
              <button
                onClick={() => setLegalTab('privacy')}
                className="text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400"
              >
                Bảo mật
              </button>
              <button
                onClick={() => setLegalTab('terms')}
                className="text-slate-500 hover:text-teal-700 dark:text-slate-400 dark:hover:text-teal-400"
              >
                Điều khoản
              </button>
            </div>
          </div>
        </section>
      </div>

      <LegalSupportModal
        openTab={legalTab}
        onChangeTab={(tab) => setLegalTab(tab)}
        onClose={() => setLegalTab(null)}
      />
    </div>
  );
};
