# Agent Changelog

## 2026-12-09 — Chuyển sang xác thực chính chủ Google OAuth 2.0 (Sign in with Google)

- **`server/googleAuth.js`** *(mới)*: Xác thực chữ ký mật mã RS256 của Google ID Token qua chứng chỉ công khai Google JWKS bằng `node:crypto` thuần (không cài thêm thư viện ngoài); hỗ trợ khớp thẳng theo `google_sub` / `google_email` / `email` và luồng liên kết 1-1 cố định Gmail cá nhân ở lần đăng nhập đầu tiên, kèm API Admin quản lý `googleClientId`, bật/tắt tự liên kết và gỡ liên kết Gmail.
- **`server/db.js`**: Nâng cấp tự động bảng `guests` (`google_email`, `google_sub`, `google_name`) và `event_settings` (`google_client_id`, `allow_google_self_link`); khi Factory Reset vẫn giữ nguyên `google_client_id` đã cấu hình.
- **`server/index.js`**: Khóa toàn bộ các endpoint đăng nhập PIN và Mã nhân sự cũ (`403`), chỉ cho phép đăng nhập qua Google OAuth 2.0.
- **`src/components/GoogleLoginCard.tsx`** *(mới)* & **`src/components/AdminGoogleSettingsPanel.tsx`** *(mới)*: Tích hợp nút **Sign in with Google** chuẩn Google Identity Services, giao diện chọn tên liên kết 1 lần minh bạch và bảng dán `Google Client ID` kèm hướng dẫn 4 bước ngay trên `/admin`.
- **`server/test.mjs`**: Kiểm thử mật mã RS256 thật với cặp khóa RSA-2048, chống giả mạo token, chống chiếm tài khoản đã liên kết và mô phỏng 40 thành viên đăng nhập Google.
