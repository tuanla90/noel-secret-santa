import { useState, type CSSProperties } from 'react';
import {
  Award,
  CalendarClock,
  Coffee,
  Gift,
  HelpCircle,
  Lightbulb,
  MapPin,
  Palette,
  PartyPopper,
  PhoneCall,
  Play,
  ScrollText,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { EventSettings } from '../types';
import { ChibiRoadLandmark, ChibiSantaSleigh } from './ChibiIllustrations';

interface MilestoneAndInfoProps {
  event: EventSettings;
}

const LANDMARK_LABELS: Record<
  'register' | 'surprise' | 'dropoff' | 'party',
  string
> = {
  register: 'Cột gửi thư',
  surprise: 'Cây thông',
  dropoff: 'Cửa hàng quà',
  party: 'Nhà tiệc Noel',
};

export function MilestoneAndInfo({ event }: MilestoneAndInfoProps) {
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const count = Math.max(event.milestones.length, 1);
  const targetPct = pinnedIdx !== null ? ((pinnedIdx + 0.5) / count) * 100 : 0;
  const activeMilestone = pinnedIdx !== null ? event.milestones[pinnedIdx] : undefined;

  return (
    <>
      {/* Festive Red Band: Chibi Santa Sleigh Road Journey */}
      <section className="milestones-red-band" id="hanh-trinh">
        <div className="container">
          <div className="section-header">
            <p className="section-kicker">Hành Trình Giáng Sinh</p>
            <h2 className="section-title">Các Mốc Thời Gian Bí Mật</h2>
            <p className="section-desc">
              Đừng bỏ lỡ từng chặng nhỏ từ lúc khai hồ sơ, gửi bất ngờ vào Tủ quà Noel cho tới giây phút khui quà!
            </p>
          </div>

          <div className="santa-journey" id="milestones-grid">
            {/* Animated Santa Road Stage */}
            <div className="santa-road-stage">
              <svg
                viewBox="0 0 1000 160"
                preserveAspectRatio="none"
                className="santa-horizon-bg"
                aria-hidden="true"
              >
                <g fill="#FFF4CC" opacity="0.65">
                  <circle cx="75" cy="24" r="2.2" />
                  <circle cx="195" cy="18" r="1.8" />
                  <circle cx="330" cy="28" r="2.5" />
                  <circle cx="495" cy="16" r="2" />
                  <circle cx="660" cy="24" r="2.4" />
                  <circle cx="810" cy="19" r="1.8" />
                  <circle cx="935" cy="26" r="2.2" />
                </g>
                <path
                  d="M0,126 Q140,94 280,118 T560,112 T840,120 T1000,110 L1000,160 L0,160 Z"
                  fill="#FFFFFF"
                  opacity="0.1"
                />
                <g fill="#FFFFFF" opacity="0.14">
                  <polygon points="44,126 56,88 68,126" />
                  <polygon points="455,122 465,92 475,122" />
                  <polygon points="922,124 934,88 946,124" />
                </g>
              </svg>

              {/* Big Free-Standing Landmarks sitting ON TOP of the snowy road */}
              <div className="santa-landmarks-row">
                {event.milestones.map((m, idx) => (
                  <button
                    key={`${m.key}-landmark-${idx}`}
                    type="button"
                    className={`santa-landmark-btn ${
                      pinnedIdx === idx ? 'is-active' : pinnedIdx === null ? 'is-auto' : ''
                    }`}
                    style={
                      {
                        left: `${((idx + 0.5) / count) * 100}%`,
                        '--stop-index': idx,
                      } as CSSProperties
                    }
                    aria-label={`${LANDMARK_LABELS[m.chibi]} — ${m.title}`}
                    title={`${LANDMARK_LABELS[m.chibi]}: ${m.title}`}
                    aria-pressed={pinnedIdx === idx}
                    onClick={() => setPinnedIdx((prev) => (prev === idx ? null : idx))}
                  >
                    <ChibiRoadLandmark kind={m.chibi} />
                  </button>
                ))}
              </div>

              {/* Snowy Road Surface + Tiny Stop Dots */}
              <div className="santa-road-bar">
                <div className="santa-road-dashes" aria-hidden="true" />
                {event.milestones.map((m, idx) => (
                  <button
                    key={`${m.key}-dot-${idx}`}
                    type="button"
                    className={`santa-road-dot ${
                      pinnedIdx === idx ? 'is-active' : pinnedIdx === null ? 'is-auto' : ''
                    }`}
                    style={
                      {
                        left: `${((idx + 0.5) / count) * 100}%`,
                        '--stop-index': idx,
                      } as CSSProperties
                    }
                    aria-label={`Điểm dừng ${LANDMARK_LABELS[m.chibi]}`}
                    title={LANDMARK_LABELS[m.chibi]}
                    aria-pressed={pinnedIdx === idx}
                    onClick={() => setPinnedIdx((prev) => (prev === idx ? null : idx))}
                  />
                ))}
              </div>

              {/* Chibi Santa Sleigh cruising along the road in front */}
              <div
                className={`santa-vehicle ${pinnedIdx === null ? 'is-cruising' : 'is-pinned'}`}
                style={
                  pinnedIdx !== null
                    ? ({ '--target-pct': `${targetPct}%` } as CSSProperties)
                    : undefined
                }
              >
                <div className="santa-vehicle-bob">
                  <ChibiSantaSleigh />
                </div>
              </div>
            </div>

            {/* Interactive Journey Status Bar */}
            <div className="santa-journey-status">
              {pinnedIdx === null || !activeMilestone ? (
                <span className="santa-status-text">
                  <Sparkles size={14} />
                  <span>Ông già Noel đang vi vu qua các cột mốc — bấm vào từng trạm để xe ghé dừng!</span>
                </span>
              ) : (
                <>
                  <span className="santa-status-text">
                    <Sparkles size={14} />
                    <span>
                      Xe tuần lộc đang dừng tại{' '}
                      <strong>{`${LANDMARK_LABELS[activeMilestone.chibi]}: ${activeMilestone.title}`}</strong>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="santa-resume-btn"
                    onClick={() => setPinnedIdx(null)}
                  >
                    <Play size={13} />
                    <span>Cho xe chạy tiếp</span>
                  </button>
                </>
              )}
            </div>

            {/* 4 Interactive Milestone Stop Cards */}
            <div className="milestone-stops-grid">
              {event.milestones.map((m, idx) => (
                <button
                  type="button"
                  key={`${m.key}-${idx}`}
                  className={`milestone-chibi-card ${pinnedIdx === idx ? 'is-active' : ''}`}
                  aria-pressed={pinnedIdx === idx}
                  onClick={() => setPinnedIdx((prev) => (prev === idx ? null : idx))}
                >
                  <span className="milestone-connector-stem" aria-hidden="true" />
                  <span className="milestone-step-pill">{LANDMARK_LABELS[m.chibi]}</span>
                  <span className="milestone-avatar-circle">
                    <ChibiRoadLandmark kind={m.chibi} />
                  </span>
                  <span className="milestone-date-badge">{m.dateRange}</span>
                  <span className="milestone-card-title">{m.title}</span>
                  <span className="milestone-card-desc">{m.description}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Event Details & Rules Band */}
      <section className="section info-section" id="thong-tin-tiec">
        <div className="container">
          <div className="section-header">
            <p className="section-kicker">Chi Tiết Sự Kiện</p>
            <h2 className="section-title">Thông Tin Buổi Tiệc</h2>
            <p className="section-desc">
              Chuẩn bị sẵn tinh thần Noel rực rỡ và đọc kỹ quy chế chuỗi ngày bất ngờ góp quỹ hoạt động TT nhé.
            </p>
          </div>

          <div className="details-grid">
            <div className="detail-item">
              <div className="detail-head">
                <CalendarClock size={16} />
                <span>Thời gian dự kiến</span>
              </div>
              <div className="detail-title" id="event-time-display">
                {event.eventDateLabel || 'Dự kiến 18:00 · Thứ Năm, 24/12/2026'}
              </div>
              <p className="detail-body">
                Giờ G mở quà và giao lưu đêm Giáng Sinh cùng toàn thể TT Data &amp; AIML.
              </p>
            </div>

            <div className="detail-item">
              <div className="detail-head">
                <MapPin size={16} />
                <span>Địa điểm</span>
              </div>
              <div className="detail-title" id="event-venue-display">
                {event.venueName}
              </div>
              <p className="detail-body">{event.venueAddress}</p>
              {event.mapsUrl ? (
                <div>
                  <a
                    href={event.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm"
                    id="event-maps-link"
                  >
                    Mở chỉ đường Google Maps
                  </a>
                </div>
              ) : (
                <div>
                  <span className="badge badge-warn">
                    <Sparkles size={12} />
                    <span>BTC sẽ thông báo địa điểm tiệc sau</span>
                  </span>
                </div>
              )}
            </div>

            <div className="detail-item">
              <div className="detail-head">
                <Palette size={16} />
                <span>Dresscode</span>
              </div>
              <div className="detail-title">{event.dresscodeTitle}</div>
              <p className="detail-body">{event.dresscodeDesc}</p>
              {event.dresscodeSwatches.length > 0 && (
                <div className="swatches-row" aria-label="Bảng màu gợi ý">
                  {event.dresscodeSwatches.map((swatch, idx) => (
                    <span key={`${swatch.name}-${idx}`} className="swatch-chip">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                      <span>{swatch.name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="detail-item">
              <div className="detail-head">
                <Gift size={16} />
                <span>Ngân sách Quà Chính</span>
              </div>
              <div className="detail-title">{event.budgetText}</div>
              <p className="detail-body">
                Khuyến khích kèm thiệp chúc Noel (ký tên hay ẩn danh tuỳ bạn) và chỉ dán duy nhất Mã ID lên hộp quà.
              </p>
            </div>
          </div>

          {event.rules.length > 0 && (
            <div className="rules-panel">
              <h3 className="rules-title">
                <ScrollText size={18} />
                <span>Thể lệ tham gia &amp; dán Mã ID bí mật</span>
              </h3>
              <ol className="rules-list">
                {event.rules.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ol>
            </div>
          )}

          {/* Secret Days Surprise Guide (4.2) & Sponsor TT Fund Rules (4.3) */}
          <div className="secret-days-grid" id="quy-che-bi-mat">
            <article className="surprise-guide-card">
              <h3 className="secret-card-title">
                <Sparkles size={18} />
                <span>Gợi ý hành trình bất ngờ (Tủ quà Noel mở 10:00 mỗi sáng)</span>
              </h3>
              <p className="secret-card-sub">
                Bỏ quà nhỏ, thông điệp hay câu đố vào Tủ quà Noel — Admin mở tủ lúc 10:00 mỗi sáng và trao tận tay người nhận!
              </p>
              <div className="surprise-rows">
                <div className="surprise-row">
                  <span className="surprise-type-pill">
                    <Coffee size={15} />
                    <span>Quà nhỏ</span>
                  </span>
                  <span className="surprise-row-text">
                    Ly trà sữa/cà phê đặt lên bàn kèm note &ldquo;From your Santa&rdquo;; hộp kẹo; chậu cây mini.
                  </span>
                </div>
                <div className="surprise-row">
                  <span className="surprise-type-pill">
                    <Lightbulb size={15} />
                    <span>Hint</span>
                  </span>
                  <span className="surprise-row-text">
                    Mỗi tuần 1 gợi ý về Santa: &ldquo;Santa của bạn ngồi gần cửa sổ&rdquo;, &ldquo;Santa thích màu xanh&rdquo;.
                  </span>
                </div>
                <div className="surprise-row">
                  <span className="surprise-type-pill">
                    <HelpCircle size={15} />
                    <span>Câu đố</span>
                  </span>
                  <span className="surprise-row-text">
                    Câu đố/ô chữ liên quan đến người nhận; giải xong được thêm 1 hint.
                  </span>
                </div>
                <div className="surprise-row">
                  <span className="surprise-type-pill">
                    <PartyPopper size={15} />
                    <span>Bất ngờ</span>
                  </span>
                  <span className="surprise-row-text">
                    Nhờ shipper giao đồ ăn sáng; dán sticker Noel trang trí bàn làm việc; nhạc Noel qua tin nhắn ẩn danh.
                  </span>
                </div>
              </div>
            </article>

            <article className="sponsor-rules-card">
              <h3 className="secret-card-title">
                <Award size={18} />
                <span>Quy định Sponsor – &ldquo;Làm việc tốt, lan toả điều tốt&rdquo;</span>
              </h3>
              <div className="sponsor-tier-grid">
                <div className="sponsor-tier-box">
                  <span className="sponsor-tier-label">Mức 1 · Vào quỹ TT</span>
                  <span className="sponsor-tier-amount">50.000đ</span>
                  <span className="sponsor-tier-desc">
                    &ge; 1 hoạt động bất ngờ có bằng chứng (bill/ảnh).
                  </span>
                </div>
                <div className="sponsor-tier-box">
                  <span className="sponsor-tier-label">Mức 2 · Vào quỹ TT</span>
                  <span className="sponsor-tier-amount">100.000đ</span>
                  <span className="sponsor-tier-desc">
                    &ge; 2 hoạt động, hoặc 1 hoạt động đặc biệt sáng tạo (BTC đánh giá).
                  </span>
                </div>
              </div>

              <ul className="sponsor-bullets">
                <li>
                  Santa <strong>tự bỏ tiền túi</strong> cho các hoạt động bất ngờ.
                </li>
                <li>
                  Santa nộp bằng chứng trên web app (ảnh bill, ảnh món quà/thông điệp trước khi bỏ tủ, mô tả ngắn).{' '}
                  <strong>Hạn nộp: trước ngày tiệc.</strong>
                </li>
                <li>
                  BTC duyệt — khoản hoàn tương ứng <strong>được trả vào quỹ hoạt động TT</strong>, không trả lại cá nhân.{' '}
                  <em>Bạn làm một việc tốt – cả TT nhận thêm một điều tốt.</em>
                </li>
                <li>
                  Tại tiệc công bố <strong>tổng số tiền quỹ</strong> mà các Santa đã &ldquo;góp&rdquo; được.
                </li>
                <li>
                  Tối đa: <strong>40 &times; 100.000đ = 4.000.000đ</strong>.
                </li>
              </ul>

              <div className="btc-contact-bar">
                <span className="btc-contact-item">
                  <ShieldCheck size={16} />
                  <span>Luật vàng: Giữ bí mật tuyệt đối!</span>
                </span>
                <span className="btc-contact-item">
                  <PhoneCall size={15} />
                  <span>Thắc mắc liên hệ BTC: Phương</span>
                </span>
              </div>
            </article>
          </div>
        </div>
      </section>
    </>
  );
}

