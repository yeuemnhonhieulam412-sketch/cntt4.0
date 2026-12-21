import React from 'react';
import { BookOpen, FileText, ShieldCheck, X } from 'lucide-react';

export type LegalTab = 'privacy' | 'terms' | 'help';

interface LegalSupportModalProps {
  openTab: LegalTab | null;
  onChangeTab: (tab: LegalTab) => void;
  onClose: () => void;
}

export const LegalSupportModal: React.FC<LegalSupportModalProps> = ({
  openTab,
  onChangeTab,
  onClose,
}) => {
  if (!openTab) return null;

  const tabs: Array<{ id: LegalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'help', label: 'Trung tâm hướng dẫn', icon: BookOpen },
    { id: 'privacy', label: 'Chính sách bảo mật', icon: ShieldCheck },
    { id: 'terms', label: 'Điều khoản sử dụng', icon: FileText },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Hỗ trợ & Pháp lý — LIFEMASTER ULTRA 4.0
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Founder: Nguyễn Phạm Đức Huy • Múi giờ Asia/Ho_Chi_Minh
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-slate-200 bg-slate-50 px-5 py-2 dark:border-slate-800 dark:bg-slate-950/50">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = openTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onChangeTab(t.id)}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="overflow-y-auto px-6 py-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          {openTab === 'help' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Phím tắt & Lệnh nhanh</h3>
                <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                  <li><span className="font-mono font-semibold text-slate-800 dark:text-slate-200">⌘K / Ctrl+K</span> — Mở Command Palette để điều hướng và tạo nhanh.</li>
                  <li><span className="font-mono font-semibold text-slate-800 dark:text-slate-200">/report</span> — Tạo nhanh báo cáo tổng hợp trong Report Studio.</li>
                  <li><span className="font-mono font-semibold text-slate-800 dark:text-slate-200">/search</span> — Chuyển nhanh tới thanh tìm kiếm toàn hệ thống.</li>
                  <li><span className="font-mono font-semibold text-slate-800 dark:text-slate-200">/help</span> — Mở lại trung tâm hướng dẫn này.</li>
                </ul>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">LUMI AI & OpenAI Responses API</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  LUMI AI hỗ trợ 6 chế độ làm việc: Trò chuyện, Suy luận, Công việc, Nghiên cứu, Báo cáo và Học tập.
                  Mọi hành động tạo/sửa dữ liệu do AI đề xuất đều hiển thị thẻ xác nhận trước khi áp dụng vào tài khoản của bạn.
                  Nếu máy chủ chưa cấu hình biến môi trường <span className="font-mono">OPENAI_API_KEY</span>, hệ thống sẽ thông báo rõ ràng và dùng bộ phân tích dữ liệu nội bộ để bảo đảm tính minh bạch.
                </p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Tài liệu & Xuất báo cáo chuyên nghiệp</h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Document Center đọc trực tiếp tệp PDF, DOCX, XLSX, CSV, PPTX, TXT/MD/JSON và trích xuất dẫn nguồn theo trang/slide/sheet.
                  Report Studio xuất tệp thật ở định dạng PDF (font tiếng Việt Unicode), Word (.docx), Excel (.xlsx) và CSV UTF-8.
                </p>
              </div>
            </div>
          )}

          {openTab === 'privacy' && (
            <div className="space-y-3 text-xs leading-6 text-slate-600 dark:text-slate-400">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Cô lập dữ liệu theo từng tài khoản
              </h3>
              <p>
                Toàn bộ dữ liệu sinh hoạt, tài chính, học tập, công việc, dự án, tài liệu, báo cáo và lịch sử hội thoại của mỗi người dùng được lưu riêng trong Cloud Firestore dưới nhánh định danh của chính tài khoản đó.
                Người dùng khác không có quyền xem hoặc chỉnh sửa dữ liệu cá nhân của bạn.
              </p>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. Kiểm soát Bộ nhớ AI & Quyền đọc dữ liệu
              </h3>
              <p>
                Bạn toàn quyền bật/tắt quyền đọc của LUMI AI đối với từng phân hệ (Tài chính, Sinh hoạt, Học tập, Công việc, Ghi chú, Kế hoạch) và xóa/chỉnh sửa hoặc tắt từng mục ghi nhớ trong Bộ nhớ 6 loại bất cứ lúc nào.
              </p>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                3. Bảo mật khóa API & Quyền xóa tài khoản
              </h3>
              <p>
                Mọi khóa kết nối dịch vụ AI được giữ hoàn toàn tại máy chủ và không bao giờ gửi xuống trình duyệt.
                Bạn có thể xuất bản sao lưu JSON hoặc xóa vĩnh viễn tài khoản cùng toàn bộ dữ liệu trực tiếp trong mục Cài đặt.
              </p>
            </div>
          )}

          {openTab === 'terms' && (
            <div className="space-y-3 text-xs leading-6 text-slate-600 dark:text-slate-400">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                1. Phạm vi sử dụng dịch vụ
              </h3>
              <p>
                LIFEMASTER ULTRA 4.0 là nền tảng quản lý công việc, tài liệu, báo cáo và cuộc sống cá nhân do Nguyễn Phạm Đức Huy sáng lập.
                Người dùng cam kết đăng nhập bằng tài khoản hợp pháp và chịu trách nhiệm đối với nội dung tài liệu tải lên không gian làm việc của mình.
              </p>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                2. Giới hạn & trách nhiệm đối với phản hồi AI
              </h3>
              <p>
                LUMI AI là công cụ hỗ trợ phân tích và soạn thảo. Đối với các quyết định tài chính, pháp lý hoặc học thuật quan trọng, người dùng nên kiểm chứng lại thông tin trước khi thực hiện.
              </p>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                3. Hạn mức sử dụng công bằng
              </h3>
              <p>
                Mỗi tài khoản tiêu chuẩn có hạn mức truy vấn AI mỗi ngày nhằm bảo đảm hiệu năng ổn định cho cộng đồng. Quản trị viên có thể điều chỉnh hạn mức theo nhu cầu thực tế.
              </p>
            </div>
          )}
        </div>

        <div className="flex justify-end border-t border-slate-200 px-5 py-3 dark:border-slate-800">
          <button
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 dark:bg-teal-700 dark:hover:bg-teal-600"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};
