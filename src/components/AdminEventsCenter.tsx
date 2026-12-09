import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  Save,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  AdminLeaderboardEntry,
  AdminStats,
  EventPhaseKey,
  EventPhasesMap,
} from '../types';

/**
 * Thuộc tính cho Trung Tâm Điều Phối Chuỗi Sự Kiện & Quản Trị Leaderboard trên /admin.
 */
export interface AdminEventsCenterProps {
  phases: EventPhasesMap;
  leaderboard: AdminLeaderboardEntry[];
  stats: AdminStats;
  onReload: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', text: string) => void;
}

/**
 * Bảng điều khiển đóng/mở 6 Event, xử lý Đấu Giá Kín, Menu Đặt Nước + Xuất CSV và Bảng Xếp Hạng Tổng Điểm.
 */
export function AdminEventsCenter({
  phases,
  leaderboard,
  stats,
  onReload,
  onFeedback,
}: AdminEventsCenterProps) {
  const [busyKey, setBusyKey] = useState('');

  const drinkCfg = phases.drink_order?.config || {};
  const [shopName, setShopName] = useState(String(drinkCfg.shopName || ''));
  const [menuText, setMenuText] = useState(
    Array.isArray(drinkCfg.menuItems)
      ? drinkCfg.menuItems.map(String).join('\n')
      : ''
  );

  useEffect(() => {
    const cfg = phases.drink_order?.config || {};
    setShopName(String(cfg.shopName || ''));
    setMenuText(
      Array.isArray(cfg.menuItems) ? cfg.menuItems.map(String).join('\n') : ''
    );
  }, [phases.drink_order]);

  const togglePhase = async (phaseKey: EventPhaseKey, nextStatus: 'open' | 'closed') => {
    setBusyKey(phaseKey);
    try {
      await api.updateAdminPhase(phaseKey, { status: nextStatus });
      await onReload();
      onFeedback(
        'success',
        `Đã ${nextStatus === 'open' ? 'MỞ' : 'ĐÓNG'} sự kiện "${phaseKey}".`
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể đổi trạng thái sự kiện.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveDrinkMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('drink_menu');
    try {
      const menuItems = menuText
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean);
      await api.updateAdminPhase('drink_order', {
        config: { shopName: shopName.trim(), menuItems },
      });
      await onReload();
      onFeedback(
        'success',
        `Đã lưu Menu quán "${shopName.trim()}" (${menuItems.length} món).`
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể lưu Menu nước.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleStartAuction = async () => {
    setBusyKey('start_auction');
    try {
      const res = await api.startAdminAuction();
      await onReload();
      onFeedback(
        'success',
        `Đã khóa Sàn Túi Mù 2A: Tự động chốt ${res.autoLockedCount} cặp 1-1 không trùng; có ${res.contestedTargetsCount} mục tiêu trùng (${res.auctionBiddersCount} Santa) vào Đấu Giá Kín!`
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể mở phiên Đấu Giá.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleResolveAuction = async () => {
    setBusyKey('resolve_auction');
    try {
      const res = await api.resolveAdminAuction();
      await onReload();
      onFeedback(
        'success',
        `Đã chốt Đấu Giá Kín: ${res.winnersCount} Santa thắng đấu giá, ${res.losersCount} Santa hoàn 100% Xu chuyển sang Vòng Chọn Bù 1-1!`
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể chốt phiên Đấu Giá.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleAutoMatchStragglers = async () => {
    setBusyKey('auto_match');
    try {
      const res = await api.autoMatchAdminStragglers();
      await onReload();
      onFeedback(
        'success',
        res.matchedCount > 0
          ? `Đã tự động ghép ngẫu nhiên 1-1 cho ${res.matchedCount} thành viên còn sót!`
          : 'Tất cả thành viên active đều đã có cặp 1-1 đầy đủ!'
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể ghép tự động.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleScoreGuesses = async () => {
    setBusyKey('score_guesses');
    try {
      const res = await api.scoreAdminSantaGuesses();
      await onReload();
      onFeedback(
        'success',
        `Đã chấm điểm Event Đoán Santa: ${res.hit1Count} người trúng Nghi phạm #1 (+250 Điểm), ${res.hit2Count} người trúng Nghi phạm #2 (+120 Điểm), ${res.missCount} người đoán trật.`
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể chấm điểm Đoán Santa.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const handleToggleFreezeLeaderboard = async (nextFrozen: boolean) => {
    setBusyKey('freeze_lb');
    try {
      await api.updateAdminPhase('leaderboard', {
        config: { frozen: nextFrozen },
      });
      await onReload();
      onFeedback(
        'success',
        nextFrozen
          ? 'Đã đóng băng điểm Top 10 công khai để giữ bí mật trước giờ vinh danh!'
          : 'Đã mở cập nhật trực tiếp điểm Top 10 công khai!'
      );
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái Freeze.'
      );
    } finally {
      setBusyKey('');
    }
  };

  const auctionResolved = Boolean(phases.auction?.config?.resolved);
  const fallbackOpen = Boolean(phases.auction?.config?.fallbackOpen);
  const guessScored = Boolean(phases.guess_santa?.config?.scored);
  const lbFrozen = Boolean(phases.leaderboard?.config?.frozen);

  const PhaseRow = ({
    phaseKey,
    title,
    desc,
    metric,
  }: {
    phaseKey: EventPhaseKey;
    title: string;
    desc: string;
    metric?: string;
  }) => {
    const isOpen = phases[phaseKey]?.status === 'open';
    return (
      <div
        style={{
          padding: '14px 16px',
          borderRadius: '12px',
          border: isOpen
            ? '1.5px solid rgba(20, 107, 83, 0.35)'
            : '1px solid rgba(120, 80, 40, 0.18)',
          background: isOpen ? 'rgba(20, 107, 83, 0.04)' : '#fff',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <div style={{ flex: 1, minWidth: '240px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <strong>{title}</strong>
            <span className={isOpen ? 'badge badge-success' : 'badge badge-neutral'}>
              {isOpen ? 'Đang mở' : 'Đang đóng'}
            </span>
            {metric && <span className="badge badge-warn">{metric}</span>}
          </div>
          <p className="field-hint" style={{ marginTop: '4px' }}>
            {desc}
          </p>
        </div>

        <button
          type="button"
          className={`btn ${isOpen ? 'btn-outline' : 'btn-forest'} btn-sm`}
          disabled={busyKey === phaseKey}
          onClick={() => togglePhase(phaseKey, isOpen ? 'closed' : 'open')}
        >
          <span>{isOpen ? 'Tạm đóng cổng' : 'Mở cổng ngay'}</span>
        </button>
      </div>
    );
  };

  return (
    <div id="admin-events-center">
      {/* 1. Bảng Công Tắc Điều Phối 6 Event */}
      <div className="admin-panel">
        <h2 className="admin-panel-title">
          Bảng Điều Phối Chuỗi 6 Sự Kiện (BTC Điều Khiển Đồng Loạt)
        </h2>
        <p className="field-hint" style={{ marginBottom: '14px' }}>
          Bật mở từng Event đúng thời điểm bạn hô hào trên group chat để cả 39 thành viên cùng tham gia một lượt!
        </p>

        <div style={{ display: 'grid', gap: '12px' }}>
          <PhaseRow
            phaseKey="profile_quest"
            title="Event 1: Khai Hồ Sơ Đua Top (>= 3 sở thích + Chia sẻ + Không thích)"
            desc="Top 1–5 (+200 Điểm/Xu) · Top 6–15 (+160) · Top 16–28 (+130) · Top 29–39 (+100)."
            metric={`${stats.profileCompletedCount || 0}/${stats.totalActive} đã đạt chuẩn`}
          />

          <PhaseRow
            phaseKey="blind_box"
            title="Event 2A: Sàn 38 Túi Mù Đồng Loạt + Lọc Tag (-30 Xu) + Reroll (-50/-80 Xu)"
            desc="Mọi người dùng Xu lọc gu, xé túi xem thử và chốt mục tiêu (+50 Điểm/Xu). Ngoài vỏ túi hiện số Santa đang nhắm."
            metric={`${stats.blindBoxLockedCount || 0} người đã chốt 2A`}
          />

          {/* Khối điều khiển Đấu Giá Kín & Chọn Bù 1-1 */}
          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              border: '1.5px solid rgba(181, 18, 27, 0.3)',
              background: '#fffaf6',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: '8px',
                marginBottom: '6px',
              }}
            >
              <strong>Event 2B: Phiên Đấu Giá Kín Bằng Xu &amp; Vòng Chọn Bù 1-1</strong>
              <span className="badge badge-burgundy">
                Đã chốt cứng: {stats.pickedCount}/{stats.totalActive} cặp 1-1
              </span>
              {(stats.auctionActiveBiddersCount || 0) > 0 && (
                <span className="badge badge-warn">
                  {stats.auctionActiveBiddersCount} Santa đang đấu giá
                </span>
              )}
              {fallbackOpen && (
                <span className="badge badge-success">Đang mở Chọn Bù 1-1</span>
              )}
            </div>
            <p className="field-hint" style={{ marginBottom: '12px' }}>
              Bước 1: Bấm <strong>Khóa Túi Mù &amp; Mở Đấu Giá</strong> (các ca 1-1 tự chốt ngay, ca trùng vào đặt Xu kín). Bước 2: Sau khi các Santa đặt Xu xong, bấm <strong>Chốt Đấu Giá &amp; Mở Chọn Bù</strong>. Bước 3 (cuối giờ): Bấm <strong>Ghép tự động người còn sót</strong> để đủ 100% 39 cặp!
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
              <button
                type="button"
                id="admin-start-auction-btn"
                className="btn btn-primary btn-sm"
                disabled={Boolean(busyKey)}
                onClick={handleStartAuction}
              >
                <Sparkles size={14} />
                <span>1. Khóa Túi Mù 2A &amp; Mở Đấu Giá Kín</span>
              </button>

              <button
                type="button"
                id="admin-resolve-auction-btn"
                className="btn btn-forest btn-sm"
                disabled={Boolean(busyKey) || (phases.auction?.status !== 'open' && auctionResolved)}
                onClick={handleResolveAuction}
              >
                <CheckCircle2 size={14} />
                <span>2. Chốt Đấu Giá &amp; Mở Chọn Bù 1-1</span>
              </button>

              <button
                type="button"
                id="admin-auto-match-stragglers-btn"
                className="btn btn-outline btn-sm"
                disabled={Boolean(busyKey) || stats.pickedCount >= stats.totalActive}
                onClick={handleAutoMatchStragglers}
              >
                <Shuffle size={14} />
                <span>
                  3. Ghép ngẫu nhiên tự động người còn sót (
                  {Math.max(0, stats.totalActive - stats.pickedCount)} người)
                </span>
              </button>
            </div>
          </div>

          <PhaseRow
            phaseKey="drink_order"
            title="Event 3: Đặt Nước Hợp Gu Cho Người Nhận Bí Mật (+100 Điểm/Xu)"
            desc="Santa chọn món trong Menu bên dưới cho người nhận của mình. BTC tải file Excel/CSV tổng hợp ẩn tên người đặt."
            metric={`${stats.drinkOrdersCount || 0}/${stats.totalActive} ly đã đặt`}
          />

          <PhaseRow
            phaseKey="secret_whisper"
            title="Event 4: Gửi Thiệp Thông Điệp (+80 Điểm/Xu) & Hồi Âm (+40 Điểm/Xu)"
            desc="Gửi mật thư vào hộp thư riêng của người nhận (tính năng nộp ảnh Tủ Quà Noel vẫn mở xuyên suốt ở tab Tủ quà)."
          />

          <PhaseRow
            phaseKey="fortune_match"
            title="Event 5: Quẻ Bói Độ Hợp Cạ Với Santa Của Bạn (+50 Điểm/Xu)"
            desc="Người nhận bấm rút quẻ xem % hợp cạ và danh sách Tag sở thích trùng nhau với Santa tặng mình."
          />

          <div
            style={{
              padding: '14px 16px',
              borderRadius: '12px',
              border: '1px solid rgba(120, 80, 40, 0.2)',
              background: '#fff',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong>
                    Event 6: Phòng Thám Tử Soi Ngược Sở Thích &amp; Đoán Santa (+250 / +120 Điểm)
                  </strong>
                  <span
                    className={
                      phases.guess_santa?.status === 'open'
                        ? 'badge badge-success'
                        : 'badge badge-neutral'
                    }
                  >
                    {phases.guess_santa?.status === 'open'
                      ? 'Đang mở'
                      : guessScored
                        ? 'Đã chấm điểm'
                        : 'Đang đóng'}
                  </span>
                  <span className="badge badge-warn">
                    {stats.guessesSubmittedCount || 0} hồ sơ dự đoán
                  </span>
                </div>
                <p className="field-hint" style={{ marginTop: '4px' }}>
                  Mở Sổ tay sở thích 39 người + bán Hint Tag ẩn (-45 Xu) / Không thích (-60 Xu). Khi hết giờ đoán, bấm Chấm Điểm Hàng Loạt bên phải!
                </p>
              </div>

              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`btn ${phases.guess_santa?.status === 'open' ? 'btn-outline' : 'btn-forest'} btn-sm`}
                  disabled={Boolean(busyKey)}
                  onClick={() =>
                    togglePhase(
                      'guess_santa',
                      phases.guess_santa?.status === 'open' ? 'closed' : 'open'
                    )
                  }
                >
                  <span>
                    {phases.guess_santa?.status === 'open'
                      ? 'Tạm đóng cổng đoán'
                      : 'Mở cổng Đoán Santa'}
                  </span>
                </button>

                <button
                  type="button"
                  id="admin-score-santa-guesses-btn"
                  className="btn btn-primary btn-sm"
                  disabled={Boolean(busyKey)}
                  onClick={handleScoreGuesses}
                >
                  <CheckCircle2 size={14} />
                  <span>Khóa &amp; Chấm Điểm Đoán Santa</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Cấu Hình Menu Đặt Nước & Xuất File Đặt Nước */}
      <div className="admin-panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '12px',
          }}
        >
          <h2 className="admin-panel-title" style={{ marginBottom: 0 }}>
            Menu Quán Nước &amp; Xuất File Tổng Hợp Đặt Nước
          </h2>

          <a
            href="/api/admin/export/drinks.csv"
            id="admin-export-drinks-csv-btn"
            className="btn btn-primary btn-sm"
          >
            <Download size={15} />
            <span>
              Tải File Excel/CSV Đặt Nước ({stats.drinkOrdersCount || 0}/{stats.totalActive} đơn)
            </span>
          </a>
        </div>

        <form onSubmit={handleSaveDrinkMenu} className="form-stack">
          <div className="field">
            <label className="field-label" htmlFor="admin-drink-shop-name">
              Tên quán nước hôm nay
            </label>
            <input
              id="admin-drink-shop-name"
              type="text"
              className="input"
              placeholder="Ví dụ: Phê La / Phúc Long / Katinat..."
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
            />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="admin-drink-menu-textarea">
              Danh sách các món cho phép chọn (Mỗi dòng 1 món)
            </label>
            <textarea
              id="admin-drink-menu-textarea"
              className="textarea"
              style={{ minHeight: '120px' }}
              value={menuText}
              onChange={(e) => setMenuText(e.target.value)}
            />
          </div>
          <div>
            <button
              type="submit"
              className="btn btn-forest"
              disabled={busyKey === 'drink_menu'}
            >
              <Save size={15} />
              <span>Lưu Menu Quán Nước</span>
            </button>
          </div>
        </form>
      </div>

      {/* 3. Bảng Xếp Hạng Tổng Điểm 39 Thành Viên (Dành Riêng Cho BTC Trao Giải) */}
      <div className="admin-panel">
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            marginBottom: '14px',
          }}
        >
          <div>
            <h2 className="admin-panel-title" style={{ marginBottom: 0 }}>
              Bảng Tổng Sắp Điểm Xếp Hạng 39 Thành Viên (Chỉ BTC Xem Tên)
            </h2>
            <p className="field-hint">
              Ngoài trang chủ chỉ hiện Top 10 ẩn tên &amp; ẩn Xu. BTC có thể đóng băng Top 10 công khai trước lễ trao giải và tải file Excel tại đây.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busyKey === 'freeze_lb'}
              onClick={() => handleToggleFreezeLeaderboard(!lbFrozen)}
            >
              <Lock size={14} />
              <span>
                {lbFrozen
                  ? 'Bỏ Đóng Băng Top 10 Công Khai'
                  : 'Đóng Băng (Freeze) Top 10 Công Khai'}
              </span>
            </button>

            <a
              href="/api/admin/export/leaderboard.csv"
              id="admin-export-leaderboard-csv-btn"
              className="btn btn-primary btn-sm"
            >
              <Download size={15} />
              <span>Tải Excel/CSV Bảng Xếp Hạng Trao Giải</span>
            </a>
          </div>
        </div>

        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Hạng</th>
                <th>Thành viên</th>
                <th>Email NCB</th>
                <th>Mốc Khai Hồ Sơ</th>
                <th>Tổng Điểm (XP)</th>
                <th>Xu Khả Dụng</th>
              </tr>
            </thead>
            <tbody>
              {leaderboard.map((row) => (
                <tr key={row.guestId}>
                  <td>
                    <strong>#{row.rank}</strong>
                  </td>
                  <td>
                    <strong>{row.name}</strong>
                    {row.nickname && (
                      <div className="field-hint">{row.nickname}</div>
                    )}
                  </td>
                  <td>{row.email}</td>
                  <td>
                    {row.profileCompletedRank ? (
                      <span className="badge badge-success">
                        Hoàn tất #{row.profileCompletedRank}
                      </span>
                    ) : (
                      <span className="badge badge-neutral">Chưa đủ chuẩn</span>
                    )}
                  </td>
                  <td>
                    <strong style={{ color: 'var(--burgundy)', fontSize: '1rem' }}>
                      {row.xpTotal.toLocaleString('vi-VN')} điểm
                    </strong>
                  </td>
                  <td>{row.coinsBalance.toLocaleString('vi-VN')} Xu</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
