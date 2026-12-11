import {
  ArrowLeft,
  Award,
  BookOpen,
  Coins,
  Coffee,
  Eye,
  Gift,
  Lock,
  MessageCircleHeart,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type { EventPhasesMap } from '../types';

/**
 * Thuộc tính cho Trang Thể Lệ Event (chỉ hiển thị những sự kiện đã được BTC mở cổng).
 */
export interface EventRulesPageProps {
  eventTitle: string;
  phases: EventPhasesMap;
  onRefresh: () => Promise<void>;
  onGoHome: () => void;
  onGoParticipate: () => void;
}

interface RuleBlock {
  key: string;
  badge: string;
  title: string;
  rewardSummary: string;
  icon: React.ReactNode;
  bullets: string[];
}

/**
 * Trang Thể Lệ Chuỗi Sự Kiện & Cơ Chế Tính Điểm:
 * Tuân thủ nghiêm ngặt nguyên tắc "Sự kiện nào BTC chưa mở thì chưa hiển thị" để giữ bất ngờ cho từng chặng.
 */
export function EventRulesPage({
  eventTitle,
  phases,
  onRefresh,
  onGoHome,
  onGoParticipate,
}: EventRulesPageProps) {
  const isProfileOpen = phases.profile_quest?.status === 'open';
  const isWheelOpen = phases.blind_box?.status === 'open';
  const isDrinkOpen = phases.drink_order?.status === 'open';
  const isWhisperOpen = phases.secret_whisper?.status === 'open';
  const isFortuneOpen = phases.fortune_match?.status === 'open';
  const isGuessOpen =
    phases.guess_santa?.status === 'open' ||
    Boolean(phases.guess_santa?.config?.scored);

  const visibleRules: RuleBlock[] = [];

  if (isProfileOpen) {
    visibleRules.push({
      key: 'profile_quest',
      badge: 'Đang mở',
      title: 'Khai Báo Hồ Sơ Cá Nhân & Đua Top Hoàn Thành Sớm',
      rewardSummary: '+100 đến +200 Điểm & Xu',
      icon: <UserCheck size={20} style={{ color: 'var(--forest)' }} />,
      bullets: [
        'Đăng nhập chính chủ bằng tài khoản Google đúng với email đã đăng ký với Ban Tổ Chức.',
        'Hoàn thiện đủ 3 mục bắt buộc: Chọn tối thiểu 3 thẻ sở thích + Chia sẻ thêm về gu cá nhân + Điều không thích / cần tránh.',
        'Hoàn thành càng sớm thưởng càng cao: Top 1–5 nhận +200 Điểm & +200 Xu · Top 6–15 nhận +160 Điểm & +160 Xu · Top 16–28 nhận +130 Điểm & +130 Xu · Từ hạng 29 trở đi nhận +100 Điểm & +100 Xu.',
      ],
    });
  }

  if (isWheelOpen) {
    const rawDpCost = phases.blind_box?.config?.directPickCost;
    const directPickCost =
      rawDpCost !== undefined && Number.isFinite(Number(rawDpCost))
        ? Math.max(0, Math.trunc(Number(rawDpCost)))
        : 120;

    visibleRules.push({
      key: 'blind_box',
      badge: 'Đang mở',
      title: 'Vòng Quay May Mắn, Lọc Sở Thích & Mua Chỉ Định Secret Santa',
      rewardSummary: '+50 Điểm & +50 Xu khi khóa người nhận',
      icon: <Shuffle size={20} style={{ color: 'var(--burgundy)' }} />,
      bullets: [
        'Người chơi được xem trước danh sách sở thích và gu cá nhân (ẩn tên) của toàn bộ đồng nghiệp. Hồ sơ nào đã có người chọn sẽ hiện trạng thái Khóa (Disabled), không biến mất khỏi bảng.',
        'Dùng 30 Xu / Tag để mở khóa và bật bộ lọc sở thích nhằm thu gọn trực tiếp số người nằm trong Vòng Quay May Mắn (nếu không có hồ sơ trống nào khớp Tag, hệ thống không trừ Xu).',
        'Bấm Quay Vòng Quay May Mắn (lượt đầu miễn phí 0 Xu): Khi kim dừng sẽ bật Popup thông báo kết quả để bạn tự quyết định Quay Lại (lần 1: -50 Xu, lần 2: -80 Xu, tối đa 2 lần) hoặc bấm Chấp Nhận & Khóa Luôn.',
        `Đặc quyền Mua Chỉ Định Trực Tiếp (-${directPickCost} Xu): Người chơi đủ Xu có thể bỏ qua Vòng Quay để chọn đích danh đồng nghiệp hoặc khóa thẳng 1 thẻ Hồ sơ sở thích còn trống (không bị trừ Điểm Xếp Hạng!).`,
        'Chọn xong là khóa cứng 1-1 ngay lập tức (+50 Điểm & +50 Xu) — đồng nghiệp khác sẽ không thể quay trúng hay chọn lại người đó nữa.',
      ],
    });

    visibleRules.push({
      key: 'cabinet_and_gift',
      badge: 'Nhiệm vụ xuyên suốt',
      title: 'Tủ Quà Noel Bí Mật & Nộp Hộp Quà Chính',
      rewardSummary: 'Lên tới +390 Điểm & Xu + Quỹ tài trợ TT',
      icon: <Gift size={20} style={{ color: 'var(--forest)' }} />,
      bullets: [
        'Trong suốt hành trình, bạn có thể bí mật bỏ quà nhỏ, snack, thiệp hoặc bất ngờ vào Tủ Quà Noel cho người nhận và chụp ảnh kê khai trên web.',
        'Điểm thưởng khi được BTC duyệt ảnh Tủ Quà Noel: Lần 1 (+100 Điểm & +100 Xu) · Lần 2 (+80 Điểm & +80 Xu) · Lần 3–5 (+50 Điểm & +50 Xu mỗi lần) · Thưởng thêm Sáng tạo đặc biệt (+60 Điểm & +60 Xu), đi kèm quỹ tài trợ 50.000đ – 100.000đ của Trung tâm.',
        'Nộp hộp quà chính có dán Mã Thẻ Quà ẩn danh (NOEL-XXXX) đúng hạn cho BTC: nhận thêm +100 Điểm & +100 Xu.',
      ],
    });
  }

  if (isDrinkOpen) {
    visibleRules.push({
      key: 'drink_order',
      badge: 'Đang mở',
      title: 'Event Đặt Nước Hợp Gu Cho Người Nhận Bí Mật',
      rewardSummary: '+100 Điểm & +100 Xu',
      icon: <Coffee size={20} style={{ color: 'var(--burgundy)' }} />,
      bullets: [
        'Dựa trên hồ sơ sở thích và mục không thích của người nhận mà bạn đã khóa, hãy bí mật chọn hộ người ấy 1 ly nước hợp gu nhất trong Menu của BTC.',
        'Tùy chỉnh mức đường, mức đá, topping và gửi kèm 1 lời nhắn ẩn danh dán trên thân ly.',
        'Đặc quyền tiêu Xu: Santa có thể chi thêm -50 Xu để tích chọn "Nâng cấp Ly Nước VIP (Upsize / Full Topping)" cho người nhận (hiển thị nhãn VIP trên đơn của BTC và báo tin vui ẩn danh tới người nhận).',
        'Hoàn thành đơn đặt nước nhận ngay +100 Điểm & +100 Xu (file tổng hợp đặt nước của BTC ẩn tuyệt đối tên Santa đặt để giữ bí mật).',
      ],
    });
  }

  if (isWhisperOpen) {
    visibleRules.push({
      key: 'secret_whisper',
      badge: 'Đang mở',
      title: 'Event Gửi Thiệp Thông Điệp & Hồi Âm Ẩn Danh',
      rewardSummary: '+80 Điểm/Xu khi gửi · +40 Điểm/Xu khi hồi âm',
      icon: <MessageCircleHeart size={20} style={{ color: 'var(--burgundy)' }} />,
      bullets: [
        'Santa chọn màu thiệp và gửi mật thư chúc Giáng Sinh hoặc gợi ý vui vào hộp thư riêng của người nhận (lần đầu nhận +80 Điểm & +80 Xu).',
        'Người nhận đọc thiệp trong Hộp thư mật và gửi lời hồi âm ẩn danh tới Ông Già Noel của mình (lần đầu nhận +40 Điểm & +40 Xu).',
        'Đặc quyền tiêu Xu hai chiều: Bất cứ khi nào đã có Santa nhận tặng, bạn có thể chi -25 Xu bấm "Nhắn cho Santa của tôi" để chủ động gửi thư trực tiếp vào hộp thư của Santa (Santa có thể phản hồi ẩn danh lại cho bạn!).',
      ],
    });
  }

  if (isFortuneOpen) {
    visibleRules.push({
      key: 'fortune_match',
      badge: 'Đang mở',
      title: 'Event Quẻ Bói Độ Hợp Cạ Với Ông Già Noel Của Bạn',
      rewardSummary: '+50 Điểm & +50 Xu',
      icon: <Sparkles size={20} style={{ color: 'var(--forest)' }} />,
      bullets: [
        'Người nhận bấm gieo quẻ để hệ thống tự động đối chiếu hồ sơ sở thích của bạn với hồ sơ của Santa đang âm thầm chuẩn bị quà cho bạn.',
        'Quẻ bói tiết lộ tỷ lệ % hợp cạ và liệt kê chính xác những Tag sở thích trùng nhau giữa hai người.',
        'Rút quẻ thành công nhận ngay +50 Điểm & +50 Xu.',
      ],
    });
  }

  if (isGuessOpen) {
    visibleRules.push({
      key: 'guess_santa',
      badge:
        phases.guess_santa?.status === 'open' ? 'Đang mở' : 'Đã chốt kết quả',
      title: 'Event Phòng Thám Tử: Soi Ngược Sở Thích & Đoán Santa',
      rewardSummary: 'Trúng #1: +250 Điểm · Trúng #2: +120 Điểm',
      icon: <Eye size={20} style={{ color: 'var(--burgundy)' }} />,
      bullets: [
        'Dựa trên manh mối từ ly nước, thiệp mật thư và sở thích của Santa tặng quà cho bạn, hãy đối chiếu với Sổ tay sở thích đồng nghiệp để tìm ra Ông Già Noel của mình.',
        'Các công cụ phá án bằng Xu: Mở thêm 1 Tag sở thích ẩn của Santa (-45 Xu) · Mở mục "Điều Santa không thích" (-60 Xu) · Quét Radar Loại Trừ Nhiễu (-60 Xu / lượt, tối đa 3 lượt — mỗi lượt gạch tên 5 người chắc chắn KHÔNG PHẢI Santa của bạn).',
        'Mỗi người được chốt tối đa 2 Nghi phạm trước khi BTC khóa sổ chấm điểm: Đoán trúng ở Nghi phạm #1 nhận +250 Điểm Xếp Hạng; trúng ở Nghi phạm #2 nhận +120 Điểm Xếp Hạng.',
        'Tinh thần vui là chính: Chỉ thưởng điểm cho thám tử đoán trúng — Santa bị lộ danh tính hoàn toàn KHÔNG bị trừ điểm!',
      ],
    });
  }

  const hasHiddenFutureEvents =
    !isProfileOpen ||
    !isWheelOpen ||
    !isDrinkOpen ||
    !isWhisperOpen ||
    !isFortuneOpen ||
    !isGuessOpen;

  return (
    <div className="container section" id="event-rules-page">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          marginBottom: '22px',
        }}
      >
        <div>
          <p className="section-kicker" style={{ marginBottom: '4px' }}>
            Cẩm Nang Người Chơi · {eventTitle}
          </p>
          <h1
            className="font-script"
            style={{
              fontSize: 'clamp(2.1rem, 4vw, 2.9rem)',
              color: 'var(--xmas-red)',
            }}
          >
            Thể Lệ Chuỗi Sự Kiện &amp; Tính Điểm
          </h1>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            id="refresh-rules-btn"
            className="btn btn-outline btn-sm"
            onClick={() => void onRefresh()}
          >
            <RefreshCw size={15} />
            <span>Cập nhật sự kiện mới mở</span>
          </button>

          <button
            type="button"
            id="back-home-from-rules-btn"
            className="btn btn-outline btn-sm"
            onClick={onGoHome}
          >
            <ArrowLeft size={15} />
            <span>Về thiệp mời</span>
          </button>

          <button
            type="button"
            id="participate-now-from-rules-btn"
            className="btn btn-primary btn-sm"
            onClick={onGoParticipate}
          >
            <Sparkles size={15} />
            <span>Vào tham gia ngay</span>
          </button>
        </div>
      </div>

      {/* PHẦN I: QUY CHẾ CHUNG VÍ ĐIỂM & VÍ XU */}
      <div
        className="guest-selector-card"
        style={{
          marginBottom: '24px',
          padding: '22px',
          background: 'linear-gradient(180deg, #fffdf9 0%, #fbf3e6 100%)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <BookOpen size={20} style={{ color: 'var(--burgundy)' }} />
          <h2 style={{ fontSize: '1.3rem', fontWeight: 800 }}>
            1. Cơ Chế Hai Ví Độc Lập &amp; Bảng Xếp Hạng Top 10 Ẩn Danh
          </h2>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: '14px',
          }}
        >
          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: '#ffffff',
              border: '1.5px solid rgba(181, 18, 27, 0.22)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 800,
                color: 'var(--burgundy)',
                marginBottom: '6px',
              }}
            >
              <Award size={18} />
              <span>Điểm Xếp Hạng (Chỉ tăng, không giảm)</span>
            </div>
            <p className="field-hint" style={{ lineHeight: 1.6 }}>
              Tích lũy qua từng nhiệm vụ để đua <strong>Bảng Xếp Hạng Top 10</strong> nhận giải thưởng cuối mùa. Khi bạn tiêu Xu để mua tính năng hỗ trợ,{' '}
              <strong>Điểm Xếp Hạng tuyệt đối không bị trừ</strong>!
            </p>
          </div>

          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: '#ffffff',
              border: '1.5px solid rgba(20, 107, 83, 0.25)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 800,
                color: 'var(--forest)',
                marginBottom: '6px',
              }}
            >
              <Coins size={18} />
              <span>Ví Xu Noel (Dùng mua Hint &amp; Tính năng)</span>
            </div>
            <p className="field-hint" style={{ lineHeight: 1.6 }}>
              Mỗi nhiệm vụ hoàn thành đều thưởng thêm Xu vào ví riêng. Bạn có thể dùng Xu để lọc sở thích, quay lại Vòng Quay, mua Chỉ Định, nâng cấp Ly Nước VIP, gửi thư trực tiếp tới Santa của mình, quét Radar phá án hoặc{' '}
              <strong>Tặng Xu Chỉ Định cho đồng nghiệp</strong> mà không bao giờ làm giảm Điểm Xếp Hạng.
            </p>
          </div>

          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              background: '#ffffff',
              border: '1.5px solid rgba(120, 80, 40, 0.22)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 800,
                marginBottom: '6px',
              }}
            >
              <ShieldCheck size={18} style={{ color: 'var(--forest)' }} />
              <span>Top 10 Ẩn Danh &amp; Không Phạt Điểm</span>
            </div>
            <p className="field-hint" style={{ lineHeight: 1.6 }}>
              Bảng xếp hạng công khai <strong>ẩn hoàn toàn Tên và Số Xu</strong> (chỉ hiện điểm của Top 10) để giữ kịch tính tới đêm trao giải. Không trừ điểm người bận chưa tham gia và không phạt người để lộ hint.
            </p>
          </div>
        </div>
      </div>

      {/* PHẦN II: DANH SÁCH THỂ LỆ CÁC EVENT ĐÃ MỞ */}
      <div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, marginBottom: '14px' }}>
          2. Thể Lệ Các Sự Kiện Đang Mở ({visibleRules.length} hạng mục)
        </h2>

        {visibleRules.length === 0 ? (
          <div className="guest-selector-card" style={{ textAlign: 'center', padding: '32px 20px' }}>
            <Lock size={28} style={{ color: 'var(--burgundy)', margin: '0 auto 10px' }} />
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: '6px' }}>
              Ban Tổ Chức đang chuẩn bị phát hiệu lệnh mở chặng đầu tiên!
            </h3>
            <p className="field-hint">
              Ngay khi BTC mở cổng sự kiện trên hệ thống, toàn bộ thể lệ và mức thưởng của chặng đó sẽ hiển thị tại đây.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '16px' }}>
            {visibleRules.map((rule, index) => (
              <article
                key={rule.key}
                id={`event-rule-card-${rule.key}`}
                className="guest-selector-card"
                style={{ padding: '20px 22px' }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    marginBottom: '10px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {rule.icon}
                    <h3 style={{ fontSize: '1.18rem', fontWeight: 800 }}>
                      Hạng mục #{index + 1}: {rule.title}
                    </h3>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    <span className="badge badge-success">{rule.badge}</span>
                    <span className="badge badge-warn">{rule.rewardSummary}</span>
                  </div>
                </div>

                <ul
                  style={{
                    marginLeft: '20px',
                    display: 'grid',
                    gap: '6px',
                    fontSize: '0.93rem',
                    lineHeight: 1.65,
                  }}
                >
                  {rule.bullets.map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        )}

        {hasHiddenFutureEvents && (
          <div
            className="alert alert-warn"
            id="sealed-future-events-notice"
            style={{ marginTop: '18px' }}
          >
            <Lock size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              <strong>Các sự kiện tiếp theo đang được niêm phong bí mật:</strong> Thể lệ chi tiết của từng chặng mới sẽ tự động mở khóa tại trang này ngay khi Ban Tổ Chức phát hiệu lệnh bắt đầu trên group chat!
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
