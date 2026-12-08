# Đêm Giáng Sinh Ấm Áp — Thiệp Mời & Secret Santa

Trang web thiệp mời tiệc Noel thân mật và hệ thống trao quà **Secret Santa 1-1** đầy đủ backend SQLite tích hợp sẵn.

## Tính năng chính

- **Thiệp mời Giáng Sinh ấm cúng (Warm Holiday Editorial)**:
  - Đồng hồ đếm ngược live tới giờ khai tiệc.
  - Thông tin thời gian, địa điểm (kèm link Google Maps), bảng màu dresscode trực quan, ngân sách & thể lệ trao quà.
  - Lịch trình buổi tiệc theo từng khung giờ.
  - Hiệu ứng tuyết rơi nhẹ có nút bật/tắt.
- **Đăng nhập bằng mã PIN 4 số riêng tư**:
  - Gửi 1 link chung vào group chat; mỗi khách chọn tên mình từ danh sách có sẵn và tự đặt mã PIN 4 số ở lần đầu tiên.
- **Hồ sơ cá nhân & Wishlist linh hoạt**:
  - Cập nhật trạng thái tham dự (RSVP), thẻ sở thích, ghi chú gu/size, danh sách món quà gợi ý (kèm link tham khảo) và điều cần tránh/dị ứng.
  - Không bắt buộc điền wishlist trước mới được chọn Secret Santa — người tặng luôn thấy wishlist cập nhật mới nhất theo thời gian thực.
- **Luật Secret Santa 1-1 chặt chẽ & chống kẹt lượt cuối**:
  - Khách xem trước sở thích và wishlist của những người còn trống hợp lệ, sau đó **chọn đích danh** hoặc bấm **Chọn Ngẫu Nhiên (Random)**.
  - Tự động chặn tình huống người cuối cùng bị kẹt với chính mình và khóa giao dịch SQLite chống chọn trùng đồng thời.
  - Chọn xong là khóa cứng; thẻ nhiệm vụ bí mật có nút **Ẩn / Hiện tên** chống nhìn trộm màn hình.
- **Trang Quản lý (`/admin`) không lộ spoiler**:
  - Mặc định mật khẩu là `noel2026` (nên đổi qua biến môi trường `ADMIN_PASSWORD`).
  - Dán nhanh danh sách khách thật hàng loạt (có thể thay thế toàn bộ danh sách mẫu).
  - Theo dõi tiến độ đã đặt PIN, RSVP, wishlist, đã chọn quà — **tuyệt đối ẩn cặp ghép** để chủ tiệc chơi chung.
  - Hỗ trợ reset PIN, reset lượt chọn từng người hoặc cả nhóm, và chỉnh sửa trực tiếp toàn bộ thông tin tiệc & lịch trình trên web.

## Chạy ở máy cá nhân (Development / Local)

Yêu cầu: **Node.js >= 22** (để dùng built-in `node:sqlite`).

```bash
npm install
cp .env.example .env
# Chạy chế độ dev (Vite HMR + Express API)
npm run dev
```

Hoặc build production và chạy trực tiếp một server duy nhất:

```bash
npm run build
npm start
```

Mặc định ứng dụng chạy tại cổng `3000` (`PORT=3000`).

## Kiểm thử tự động

```bash
npm run typecheck
npm run build
npm test
```

## Triển khai lên mạng (Deploy cho bạn bè vào chung)

Bạn có thể deploy nhanh bằng `Dockerfile` có sẵn lên **Railway**, **Render**, **Fly.io** hoặc VPS:

1. Thiết lập các biến môi trường:
   - `ADMIN_PASSWORD`: mật khẩu trang `/admin` (ví dụ `tiecnoelnhaminh`)
   - `SESSION_SECRET`: chuỗi ký tự ngẫu nhiên dài để ký cookie đăng nhập
   - `DB_PATH`: `/app/data/noel.sqlite`
   - `COOKIE_SECURE`: đặt `true` nếu chạy sau HTTPS (Railway/Render đều có HTTPS sẵn)
2. Gắn một **Persistent Volume** tại `/app/data` để dữ liệu SQLite không bị mất khi khởi động lại container.
3. Sau khi deploy xong, vào `/admin` -> **Dán nhanh danh sách hàng loạt** (tích chọn *"Thay thế toàn bộ danh sách cũ & dữ liệu mẫu"*) để nạp danh sách bạn bè thật và sửa thông tin tiệc thật trước khi gửi link cho nhóm!
