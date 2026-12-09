# Agent Changelog

## 2026-12-09 — Chuỗi 6 Sự Kiện, Hệ Kinh Tế Điểm/Xu Kép, Sàn Túi Mù + Đấu Giá Kín & Bảng Top 10 Ẩn Danh

- **`server/gamificationDb.js` & `server/pointsEngine.js`** *(mới)*: Triển khai schema SQLite tự nâng cấp và sổ cái kép tách biệt **Điểm Xếp Hạng (`xp_total` - chỉ tăng)** và **Xu Noel (`coins_balance` - chi tiêu tính năng)**; xuất Bảng Top 10 công khai ẩn Tên & ẩn Xu (có chế độ Freeze trước lễ trao giải).
- **`server/blindBoxAuction.js`** *(mới)*: Xây dựng Sàn 38 Túi Mù xáo trộn riêng theo từng người chơi, nhãn số Santa đang nhắm mục tiêu, mua bộ lọc Tag (`-30 Xu`), Reroll tối đa 2 lần (`-50 / -80 Xu`), Đấu Giá Kín (Sealed Bid) cho các mục tiêu trùng, Vòng Chọn Bù khóa 1-1 trực tiếp (giữ hiển thị `disabled` các túi đã chốt) và nút Admin tự động ghép người còn sót.
- **`server/eventsRoutes.js` & `server/adminRoutes.js`** *(mới)*: Xây dựng API cho Event Đặt Nước + Xuất CSV UTF-8 BOM ẩn tên Santa đặt, Thiệp Thông Điệp & Hồi Âm, Quẻ Bói Độ Hợp Cạ, Phòng Thám Tử Soi Ngược Sở Thích & Đoán Santa, Xuất CSV Bảng Xếp Hạng và tách gọn `server/index.js` xuống dưới 600 dòng.
- **`src/components/LeaderboardBanner.tsx`, `src/components/BlindBoxArena.tsx`, `src/components/EventsHub.tsx`, `src/components/AdminEventsCenter.tsx`** *(mới)*: Giao diện hoàn chỉnh cho người chơi và Trung Tâm Điều Phối 6 Sự Kiện của BTC (tuân thủ 100% SVG/Lucide Icons, không dùng Emoji/Unicode symbols, TypeScript strict không dùng `any`).

## 2026-12-09 — Vòng Quay May Mắn Lọc Theo Sở Thích & Điểm Thưởng Tủ Quà Noel

- **`src/components/LuckyWheelGraphic.tsx` & `src/components/BlindBoxArena.tsx`**: Bổ sung Vòng Quay May Mắn SVG động (`LuckyWheelGraphic.tsx`) cho phép xem trước danh sách hồ sơ sở thích của toàn bộ đồng nghiệp (`Hồ sơ #01..#38`), dùng Xu mở khóa/bật tắt thẻ sở thích để thu gọn trực tiếp số múi ứng viên trên vòng quay, và bấm quay có hiệu ứng gia tốc + âm thanh.
- **`server/blindBoxAuction.js` & `server/eventsRoutes.js`**: Trả về `hobbiesTags`, `hobbiesNote`, `wishlistCount` ẩn tên cho từng hồ sơ và hỗ trợ `activeFilterTags` khi quay vòng quay hoặc reroll.
- **`server/pointsEngine.js`, `src/components/SecretMissionCard.tsx`, `src/components/EventsHub.tsx`, `src/components/AdminPage.tsx`**: Mở rộng tính Điểm Xếp Hạng & Xu Noel cho **Tủ Quà Noel** (lượt 1: `+100`, lượt 2: `+80`, lượt 3–5: `+50`, thưởng Sáng tạo đặc biệt: `+60` Điểm & Xu) và hiển thị rõ ràng trên giao diện người chơi lẫn trang duyệt của Admin.
- **`src/components/SpinResultModal.tsx`, `server/adminEventsRoutes.js`, `server/blindBoxAuction.js`**: Bổ sung Popup thông báo kết quả ngay sau khi kim Vòng Quay dừng lại (hiển thị hồ sơ vừa trúng kèm 2 lựa chọn **Quay Lại bằng Xu** hoặc **Chấp Nhận Người Nhận**), thống nhất chế độ xem trước (`preview`) cho cả Vòng Quay Chính lẫn Vòng Chọn Bù (không bao giờ tự động chốt cặp khi chưa bấm Chấp Nhận), và tách riêng `server/adminEventsRoutes.js` để mọi tệp mã nguồn dưới 850 dòng.
