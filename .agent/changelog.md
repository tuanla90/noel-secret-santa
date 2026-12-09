# Agent Changelog

## 2026-12-09 — Chuyển đổi xác thực sang Email `@ncb-bank.vn` & Mã nhân sự + Factory Reset

- **`server/guestDirectory.js`** *(mới)*: Khởi tạo danh bạ chuẩn hóa cho 40 thành viên TT Data & AIML trích xuất từ `Trung tâm Dữ liệu và AIML.xlsx` (gồm Email `@ncb-bank.vn` và Mã nhân sự), hỗ trợ tự nối `@ncb-bank.vn` khi nhập username và phân tích cú pháp dán hàng loạt từ Excel.
- **`server/db.js`**: Bổ sung cột `email` và `employee_code` vào bảng `guests`, tích hợp `migrateGuestsAuthColumns()` tự động nâng cấp và điền email/mã nhân sự cho SQLite hiện có mà không mất dữ liệu cũ, kèm hàm `factoryResetDatabase()`.
- **`server/emailAuth.js`** *(mới)*: Xây dựng API `/api/auth/email/check`, `/api/auth/email/login` (đối chiếu cả mã nhân sự đầy đủ `1.2024.A10734` lẫn mã ngắn `A10734`, hỗ trợ PIN 4 số cá nhân cho 3 bạn TTS/CTV chưa có mã nhân sự, có rate limit chống dò mã) và `/api/admin/factory-reset`.
- **`server/index.js`**: Kích hoạt xác thực Email NCB, khóa các endpoint chọn tên nhập PIN cũ (`/api/auth/setup-pin`, `/api/auth/login` trả về `403`), mở rộng CRUD khách mời trên `/admin` với trường `email` và `employeeCode`.
- **`src/types.ts` & `src/api.ts`**: Cập nhật đầy đủ kiểu TypeScript nghiêm ngặt (không dùng `any`) và client API mới.
- **`src/components/EmailLoginCard.tsx`** *(mới)* & **`src/components/SecretSantaSection.tsx`**: Thay thế lưới chọn tên nhập PIN cũ bằng thẻ đăng nhập Email `@ncb-bank.vn` + Mã nhân sự và bảng xem tiến độ Wishlist chỉ đọc.
- **`src/components/AdminFactoryResetModal.tsx`** *(mới)* & **`src/components/AdminPage.tsx`**: Bổ sung quản lý Email & Mã nhân sự cho từng khách mời, hỗ trợ dán trực tiếp từ Excel và nút Factory Reset toàn bộ Database có xác nhận mật khẩu Admin.
- **`server/test.mjs`**: Cập nhật và mở rộng kiểm thử tự động toàn diện cho đăng nhập Email + Mã nhân sự, auto-migration, ẩn email khỏi public API, Factory Reset và mô phỏng bốc thăm đủ 40 thành viên.
