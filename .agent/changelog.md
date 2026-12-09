# Agent Changelog

## 2026-12-09 — Khóa cứng Google OAuth theo email `@ncb-bank.vn` (39 thành viên) & giữ hiển thị `disabled` cho người đã được chọn

- **`server/guestDirectory.js` & `server/db.js`**: Loại bỏ hoàn toàn `Nguyễn Hoài Nam` (`namnh10@ncb-bank.vn`) khỏi danh bạ mặc định (còn 39 thành viên) và tự động xóa bản ghi này khỏi cơ sở dữ liệu hiện có khi khởi động.
- **`server/googleAuth.js`**: Bắt buộc tài khoản Google đăng nhập phải có địa chỉ email trùng khớp chính xác với cột `email` (`@ncb-bank.vn` ở cột D file Excel); từ chối `403` ngay lập tức mọi email cá nhân ngoài danh sách và khóa hẳn endpoint tự liên kết Gmail cá nhân.
- **`server/secretSanta.js` & `src/components/PickRecipientBoard.tsx`**: Trả về đầy đủ danh sách 38 đồng nghiệp còn lại trong `pool.candidates`; những người đã được Santa khác chọn (hoặc khóa chống kẹt lượt cuối) không còn biến mất mà hiển thị ở trạng thái mờ (`disabled`), không thể bấm chọn.
- **`src/components/GoogleLoginCard.tsx`, `src/components/AdminGoogleSettingsPanel.tsx`, `src/components/AdminPage.tsx`**: Tinh gọn giao diện đăng nhập Google và quản trị `/admin` theo chuẩn khớp cứng email `@ncb-bank.vn`.
